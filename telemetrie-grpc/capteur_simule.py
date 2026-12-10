"""
Capteur IoT virtuel (client gRPC) : simule les objets connectés portés par les patients à domicile.

Modes :
  pilote (défaut) : flux BIDIRECTIONNEL PiloterCapteur, une mesure par seconde et par patient ;
                    le capteur obéit aux consignes de la centrale (scénarios lancés depuis la page admin).
  lot             : flux CLIENT EnvoyerMesures : envoie N mesures d'un scénario puis affiche l'accusé.

Scénarios : STABLE, TACHYCARDIE, DETRESSE_RESPIRATOIRE, CHUTE (+ ARRET_CARDIAQUE).

Exemples :
  python capteur_simule.py                                   # tous les patients, mode pilote
  python capteur_simule.py --patients 172386110,134751389 --scenario TACHYCARDIE
  python capteur_simule.py --mode lot --patients 134751389 --scenario DETRESSE_RESPIRATOIRE --nombre 30
"""
import argparse
import asyncio
import json
import logging
import os
import random
import time
from datetime import datetime, timezone
from pathlib import Path

import grpc

import telemetrie_pb2 as pb
import telemetrie_pb2_grpc as pb_grpc

SEED_PATH = Path(os.getenv("SEED_PATH", Path(__file__).resolve().parent.parent / "seed" / "donnees-demo.json"))
logging.basicConfig(level=logging.INFO, format="%(asctime)s [capteur] %(message)s")
log = logging.getLogger("capteur")

# Valeurs visées au pic de chaque scénario (atteint en RAMPE_S secondes). None = inchangé.
SCENARIOS = {
    "STABLE": {},
    "TACHYCARDIE": {"fc": 158, "spo2": -3, "fr": 24, "sys": -12},
    "DETRESSE_RESPIRATOIRE": {"spo2": 84, "fr": 33, "fc": 122, "temp": 37.9},
    "CHUTE": {"chute": True, "fc": 112, "conscience": "V"},
    "ARRET_CARDIAQUE": {"fc": 0, "spo2": 72, "fr": 4, "sys": 55, "dia": 30, "conscience": "U"},
    # Épisode modéré (niveau ALERTE, jamais CRITIQUE) utilisé par l'activité de fond
    "EPISODE_MODERE": {"fc": 117, "fr": 22},
}
RAMPE_S = 8.0


def maintenant_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class Patient:
    """Constantes d'un patient : marche aléatoire autour de son état de base + épisode éventuel."""

    def __init__(self, p: dict):
        self.id = p["id"]
        self.capteur = p["capteur"]
        self.base = {"fc": p["constantesBase"]["bpm"], **{k: v for k, v in p["constantesBase"].items() if k != "bpm"}}
        self.etat = dict(self.base)
        self.episode = None  # (scenario, début, durée)

    def demarrer(self, scenario: str, duree: float):
        if scenario == "STABLE":
            self.episode = None
            log.info("%s : retour à un état stable", self.id)
        else:
            self.episode = (scenario, time.monotonic(), duree)
            log.info("%s : scénario %s pendant %d s", self.id, scenario, duree)

    def mesure(self) -> pb.Mesure:
        b, e = self.base, self.etat
        bruit = lambda a: random.uniform(-a, a)
        e["fc"] += (b["fc"] - e["fc"]) * 0.2 + bruit(2)
        e["spo2"] += (b["spo2"] - e["spo2"]) * 0.3 + bruit(0.5)
        e["fr"] += (b["fr"] - e["fr"]) * 0.3 + bruit(0.6)
        e["sys"] += (b["sys"] - e["sys"]) * 0.2 + bruit(2)
        e["dia"] += (b["dia"] - e["dia"]) * 0.2 + bruit(1.5)
        e["temp"] += (b["temp"] - e["temp"]) * 0.1 + bruit(0.03)
        v = {**e, "conscience": "A", "chute": False}

        if self.episode:
            scenario, debut, duree = self.episode
            ecoule = time.monotonic() - debut
            if ecoule > duree:
                log.info("%s : fin du scénario %s", self.id, scenario)
                self.episode = None
            else:
                k = min(1.0, ecoule / RAMPE_S)
                for cle, cible in SCENARIOS[scenario].items():
                    if cle == "chute":
                        v["chute"] = ecoule < 3          # l'accéléromètre signale l'impact
                    elif cle == "conscience":
                        v["conscience"] = cible if ecoule > 5 else "A"  # absence de réponse après la chute
                    elif cible < 0:                       # variation relative
                        v[cle] = v[cle] + cible * k
                    else:
                        v[cle] = v[cle] + (cible - v[cle]) * k + (0 if cible == 0 else bruit(1.2))

        borne = lambda x, lo, hi: max(lo, min(hi, x))
        return pb.Mesure(
            patient_id=self.id, capteur_id=self.capteur, horodatage=maintenant_iso(),
            frequence_cardiaque=round(borne(v["fc"], 0, 230)), spo2=round(borne(v["spo2"], 50, 100)),
            frequence_respiratoire=round(borne(v["fr"], 0, 50)),
            tension_systolique=round(borne(v["sys"], 40, 240)), tension_diastolique=round(borne(v["dia"], 25, 140)),
            temperature=round(borne(v["temp"], 34, 42), 1), conscience=v["conscience"], chute=v["chute"],
        )


async def piloter(stub, patient: Patient, periode: float, scenario_initial: str | None, duree: int):
    """Flux bidirectionnel avec reconnexion automatique si la centrale redémarre."""
    if scenario_initial:
        patient.demarrer(scenario_initial, duree)
    while True:
        try:
            async def mesures():
                while True:
                    yield patient.mesure()
                    await asyncio.sleep(periode)

            appel = stub.PiloterCapteur(mesures())
            async for consigne in appel:
                patient.demarrer(pb.Scenario.Name(consigne.scenario), consigne.duree_secondes or 40)
        except grpc.aio.AioRpcError as e:
            log.warning("%s : centrale injoignable (%s), nouvelle tentative dans 3 s", patient.id, e.code().name)
        await asyncio.sleep(3)


async def activite_de_fond(patients: list, intervalle_min: float, intervalle_max: float):
    """Activité clinique réaliste : de temps en temps, un patient présente un épisode modéré et passager
    (tachycardie légère), qui produit une alerte de niveau ALERTE sans déclencher d'urgence."""
    while True:
        await asyncio.sleep(random.uniform(intervalle_min, intervalle_max))
        p = random.choice(patients)
        if p.episode is None:
            p.demarrer("EPISODE_MODERE", random.randint(20, 35))


async def envoyer_lot(stub, patient: Patient, scenario: str, nombre: int):
    # En lot, le scénario est déjà à son pic : les mesures sont envoyées d'un coup
    patient.episode = (scenario, time.monotonic() - RAMPE_S, nombre + RAMPE_S + 5) if scenario != "STABLE" else None

    async def lot():
        for _ in range(nombre):
            yield patient.mesure()

    accuse = await stub.EnvoyerMesures(lot())
    log.info("Accusé de la centrale : %d reçue(s), %d rejetée(s), %d alerte(s) — %s",
             accuse.recues, accuse.rejetees, accuse.alertes_emises, accuse.message)


async def principal():
    donnees = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    tous = {p["id"]: p for p in donnees["patients"]}

    ap = argparse.ArgumentParser(description="Capteur IoT simulé (client gRPC)")
    ap.add_argument("--serveur", default=os.getenv("GRPC_SERVER", "localhost:50051"))
    ap.add_argument("--patients", default=os.getenv("CAPTEUR_PATIENTS", ""), help="172386110,222724007 (vide = tous)")
    ap.add_argument("--mode", choices=["pilote", "lot"], default="pilote")
    ap.add_argument("--scenario", choices=list(SCENARIOS), default=None)
    ap.add_argument("--duree", type=int, default=40, help="durée du scénario initial (s)")
    ap.add_argument("--nombre", type=int, default=20, help="mesures envoyées en mode lot")
    ap.add_argument("--periode", type=float, default=float(os.getenv("CAPTEUR_PERIODE_MS", "1000")) / 1000)
    args = ap.parse_args()

    ids = [x.strip() for x in args.patients.split(",") if x.strip()] or list(tous)
    inconnus = [x for x in ids if x not in tous]
    if inconnus:
        raise SystemExit(f"Patients inconnus : {', '.join(inconnus)}")

    async with grpc.aio.insecure_channel(args.serveur) as canal:
        stub = pb_grpc.TelemetrieServiceStub(canal)
        if args.mode == "lot":
            for pid in ids:
                await envoyer_lot(stub, Patient(tous[pid]), args.scenario or "STABLE", args.nombre)
            return
        log.info("%d capteur(s) en flux bidirectionnel vers %s (une mesure toutes les %.1f s)", len(ids), args.serveur, args.periode)
        taches = []
        capteurs = []
        for i, pid in enumerate(ids):
            await asyncio.sleep(0.05 * (i > 0))
            capteurs.append(Patient(tous[pid]))
            taches.append(asyncio.create_task(piloter(stub, capteurs[-1], args.periode, args.scenario, args.duree)))
        if os.getenv("CAPTEUR_ACTIVITE", "on").lower() != "off" and len(capteurs) > 3:
            taches.append(asyncio.create_task(activite_de_fond(capteurs, 150, 360)))
        await asyncio.gather(*taches)


if __name__ == "__main__":
    try:
        asyncio.run(principal())
    except KeyboardInterrupt:
        pass
