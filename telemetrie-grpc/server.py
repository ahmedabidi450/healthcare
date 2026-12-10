"""
SahaLink — Service 4 : Télémétrie médicale & alertes temps réel (gRPC, Python grpcio).

Centrale de surveillance : reçoit les mesures des capteurs IoT (flux client / bidirectionnel),
calcule le NEWS2 simplifié et le niveau d'alerte, et diffuse en flux serveur :
  - les alertes (SAbonnerAlertes) : consommées par l'orchestrateur et le service GraphQL ;
  - les mesures (SurveillerConstantes) : relayées au navigateur par l'orchestrateur (SSE).

Stockage : en mémoire (fenêtre glissante de 5 minutes par patient).
"""
import asyncio
import json
import logging
import os
import signal
import time
import uuid
from collections import deque
from datetime import datetime, timezone
from pathlib import Path

import grpc
from grpc_health.v1 import health, health_pb2, health_pb2_grpc
from grpc_reflection.v1alpha import reflection

import telemetrie_pb2 as pb
import telemetrie_pb2_grpc as pb_grpc
from anomalie import DetecteurAnomalies
from regles import ALERTE, CRITIQUE, INFO, Constantes, Deduplicateur, evaluer

PORT = int(os.getenv("GRPC_PORT", "50051"))
HISTORIQUE_MAX = 300                       # 5 minutes à une mesure par seconde
SEED_PATH = Path(os.getenv("SEED_PATH", Path(__file__).resolve().parent.parent / "seed" / "donnees-demo.json"))

logging.basicConfig(level=logging.INFO, format="%(asctime)s [gRPC] %(levelname)s %(message)s")
log = logging.getLogger("telemetrie")


def maintenant_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def charger_patients() -> dict:
    donnees = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    return {p["id"]: p for p in donnees["patients"]}


class Centrale(pb_grpc.TelemetrieServiceServicer):
    def __init__(self, patients: dict):
        self.patients = patients
        self.historique: dict[str, deque] = {pid: deque(maxlen=HISTORIQUE_MAX) for pid in patients}
        self.alertes: deque = deque(maxlen=300)
        self.abonnes_alertes: dict = {}        # id(queue) -> (queue, filtre)
        self.abonnes_mesures: dict = {}        # id(queue) -> (queue, filtre)
        self.capteurs: dict[str, dict] = {}    # patient -> {capteur_id, consignes, depuis, scenario}
        self.dedup = Deduplicateur()
        self.ia = DetecteurAnomalies()

    # ------------------------------------------------------------------ traitement d'une mesure
    def traiter(self, m: pb.Mesure) -> tuple[bool, int]:
        """Enrichit la mesure, la stocke, la diffuse. Retourne (acceptée, alertes émises)."""
        p = self.patients.get(m.patient_id)
        if p is None:
            return False, 0
        c = Constantes(fc=m.frequence_cardiaque, spo2=m.spo2, fr=m.frequence_respiratoire,
                       sys=m.tension_systolique, dia=m.tension_diastolique, temp=round(m.temperature, 1),
                       conscience=m.conscience or "A", chute=m.chute)
        ev = evaluer(c, echelle2=p["service"] == "PNEUMOLOGIE" and any("BPCO" in x for x in p["pathologies"]))
        m.score_news2 = ev.score_news2
        m.niveau = ev.niveau
        m.temperature = round(m.temperature, 1)
        if not m.horodatage:
            m.horodatage = maintenant_iso()
        if not m.conscience:
            m.conscience = "A"
        m.score_anomalie = self.ia.score(m.patient_id, c, apprendre=ev.niveau == 0)
        self.historique[m.patient_id].append(m)

        for q, filtre in list(self.abonnes_mesures.values()):
            if not filtre.patient_ids or m.patient_id in filtre.patient_ids:
                self._deposer(q, m)

        emises = 0
        principale = ev.principale
        if principale is None and self.ia.est_anomalie(m.patient_id):
            # Le modèle IA repère une dérive avant tout seuil : alerte INFO d'anticipation
            if self.dedup.doit_emettre(m.patient_id, INFO, time.monotonic()):
                self._emettre(m, INFO, "DERIVE_DETECTEE_IA", f"score {m.score_anomalie:.2f}",
                              "Dérive inhabituelle des constantes détectée par le modèle (Isolation Forest)", pb.MODELE_IA)
                emises += 1
        elif self.dedup.doit_emettre(m.patient_id, ev.niveau, time.monotonic()) and principale:
            autres = [a.message for a in ev.anomalies if a is not principale and a.niveau >= ALERTE]
            description = principale.message + (f" ; {', '.join(autres)}" if autres else "")
            self._emettre(m, ev.niveau, principale.type, principale.valeur, description, pb.SEUIL)
            emises += 1
        return True, emises

    def _emettre(self, m: pb.Mesure, niveau: int, type_: str, valeur: str, description: str, origine) -> pb.Alerte:
        alerte = pb.Alerte(
            id=f"ALR-{uuid.uuid4().hex[:10].upper()}", patient_id=m.patient_id, niveau=niveau, type=type_,
            valeur=valeur, description=description, horodatage=maintenant_iso(), score_news2=m.score_news2,
            origine=origine, mesure=m, acquittee=False,
        )
        self.alertes.appendleft(alerte)
        log.warning("Alerte %s %s pour %s (%s, NEWS2 %d)", pb.NiveauAlerte.Name(niveau), type_, m.patient_id, valeur, m.score_news2)
        for q, filtre in list(self.abonnes_alertes.values()):
            if niveau >= (filtre.niveau_minimum or INFO) and (not filtre.patient_ids or m.patient_id in filtre.patient_ids):
                self._deposer(q, alerte)
        return alerte

    @staticmethod
    def _deposer(q: asyncio.Queue, item):
        try:
            q.put_nowait(item)
        except asyncio.QueueFull:  # abonné trop lent : on abandonne la plus ancienne
            q.get_nowait()
            q.put_nowait(item)

    # ------------------------------------------------------------------ RPC du cahier des charges
    async def EnvoyerMesures(self, request_iterator, context):
        recues = rejetees = alertes = 0
        async for m in request_iterator:
            ok, n = self.traiter(m)
            recues += ok
            rejetees += not ok
            alertes += n
        return pb.Accuse(recues=recues, rejetees=rejetees, alertes_emises=alertes,
                         message=f"{recues} mesure(s) enregistrée(s), {rejetees} rejetée(s) (patient inconnu)")

    async def SAbonnerAlertes(self, request, context):
        q: asyncio.Queue = asyncio.Queue(maxsize=500)
        self.abonnes_alertes[id(q)] = (q, request)
        await context.send_initial_metadata(())  # l'abonné sait immédiatement que le flux est établi
        log.info("Abonné aux alertes : %s (niveau min %s)", request.abonne or "anonyme", pb.NiveauAlerte.Name(request.niveau_minimum or INFO))
        try:
            while True:
                yield await q.get()
        finally:
            self.abonnes_alertes.pop(id(q), None)
            log.info("Désabonnement des alertes : %s", request.abonne or "anonyme")

    async def DernieresMesures(self, request, context):
        if request.patient_id not in self.patients:
            await context.abort(grpc.StatusCode.NOT_FOUND, f"Patient inconnu : {request.patient_id}")
        limite = min(max(request.limite or 30, 1), HISTORIQUE_MAX)
        mesures = list(self.historique[request.patient_id])[-limite:]
        return pb.ListeMesures(patient_id=request.patient_id, mesures=mesures)

    # ------------------------------------------------------------------ extras
    async def SurveillerConstantes(self, request, context):
        q: asyncio.Queue = asyncio.Queue(maxsize=1000)
        self.abonnes_mesures[id(q)] = (q, request)
        await context.send_initial_metadata(())
        log.info("Surveillance des constantes : %s", request.abonne or "anonyme")
        try:
            while True:
                yield await q.get()
        finally:
            self.abonnes_mesures.pop(id(q), None)

    async def PiloterCapteur(self, request_iterator, context):
        consignes: asyncio.Queue = asyncio.Queue()
        etat = {"patient": None}

        async def lire():
            try:
                async for m in request_iterator:
                    if etat["patient"] is None:
                        if m.patient_id not in self.patients:
                            log.warning("Capteur %s refusé : patient inconnu %s", m.capteur_id, m.patient_id)
                            break
                        etat["patient"] = m.patient_id
                        self.capteurs[m.patient_id] = {"capteur_id": m.capteur_id, "consignes": consignes,
                                                       "depuis": maintenant_iso(), "scenario": pb.STABLE}
                        log.info("Capteur connecté : %s (%s)", m.capteur_id, m.patient_id)
                    self.traiter(m)
            finally:
                await consignes.put(None)

        lecteur = asyncio.create_task(lire())
        try:
            while True:
                c = await consignes.get()
                if c is None:
                    break
                yield c
        finally:
            lecteur.cancel()
            pid = etat["patient"]
            if pid and self.capteurs.get(pid, {}).get("consignes") is consignes:
                del self.capteurs[pid]
                log.info("Capteur déconnecté : %s", pid)

    async def DeclencherScenario(self, request, context):
        if request.patient_id not in self.patients:
            await context.abort(grpc.StatusCode.NOT_FOUND, f"Patient inconnu : {request.patient_id}")
        if request.scenario == pb.SCENARIO_INCONNU:
            await context.abort(grpc.StatusCode.INVALID_ARGUMENT, "Scénario obligatoire")
        capteur = self.capteurs.get(request.patient_id)
        if capteur is None:
            return pb.ReponseScenario(accepte=False, message=f"Aucun capteur connecté pour {request.patient_id} : lancez capteur_simule.py")
        duree = min(max(request.duree_secondes or 40, 10), 180)
        capteur["scenario"] = request.scenario
        await capteur["consignes"].put(pb.Consigne(patient_id=request.patient_id, scenario=request.scenario, duree_secondes=duree))
        nom = pb.Scenario.Name(request.scenario)
        log.info("Scénario %s envoyé au capteur de %s (%d s)", nom, request.patient_id, duree)
        return pb.ReponseScenario(accepte=True, message=f"Scénario {nom} transmis au capteur {capteur['capteur_id']} pour {duree} s")

    async def AcquitterAlerte(self, request, context):
        for a in self.alertes:
            if a.id == request.alerte_id:
                a.acquittee = True
                a.acquittee_par = request.par or "inconnu"
                return a
        await context.abort(grpc.StatusCode.NOT_FOUND, f"Alerte inconnue : {request.alerte_id}")

    async def ListerCapteurs(self, request, context):
        return pb.ListeCapteurs(capteurs=[
            pb.Capteur(capteur_id=c["capteur_id"], patient_id=pid, connecte_depuis=c["depuis"], scenario_en_cours=c["scenario"])
            for pid, c in sorted(self.capteurs.items())
        ])


async def servir():
    patients = charger_patients()
    serveur = grpc.aio.server(options=[("grpc.keepalive_time_ms", 20000), ("grpc.keepalive_permit_without_calls", 1)])
    pb_grpc.add_TelemetrieServiceServicer_to_server(Centrale(patients), serveur)

    # Protocole de santé standard gRPC (healthcheck Docker) + réflexion (Postman, grpcurl)
    sante = health.aio.HealthServicer()
    health_pb2_grpc.add_HealthServicer_to_server(sante, serveur)
    noms = (pb.DESCRIPTOR.services_by_name["TelemetrieService"].full_name, health_pb2.DESCRIPTOR.services_by_name["Health"].full_name, reflection.SERVICE_NAME)
    reflection.enable_server_reflection(noms, serveur)

    serveur.add_insecure_port(f"[::]:{PORT}")  # IPv4 et IPv6
    await serveur.start()
    await sante.set("", health_pb2.HealthCheckResponse.SERVING)
    await sante.set(noms[0], health_pb2.HealthCheckResponse.SERVING)
    log.info("Centrale de télémétrie à l'écoute sur le port %d (%d patients connus)", PORT, len(patients))

    arret = asyncio.Event()
    boucle = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            boucle.add_signal_handler(sig, arret.set)
        except NotImplementedError:  # Windows
            pass
    attente = asyncio.create_task(serveur.wait_for_termination())
    await asyncio.wait([attente, asyncio.create_task(arret.wait())], return_when=asyncio.FIRST_COMPLETED)
    await serveur.stop(grace=2)


if __name__ == "__main__":
    asyncio.run(servir())
