"""
Génère docs/tests/SahaLink.postman_collection.json (format Postman v2.1).
Toutes les requêtes passent par l'API Gateway ({{baseUrl}}). La requête « Connexion » enregistre le jeton.

Usage : python docs/tests/generer_postman.py
"""
import json
import uuid
from pathlib import Path

NS = "http://sahalink.tn/dossier-assurance/v1"


def test_statut(*codes):
    attendu = " || ".join(f"pm.response.code === {c}" for c in codes)
    return [f"pm.test('Statut {' ou '.join(map(str, codes))}', () => pm.expect({attendu}).to.be.true);"]


def req(nom, methode, chemin, corps=None, tests=None, brut=None, entetes=None, auth=True, description=""):
    r = {
        "name": nom,
        "request": {
            "method": methode,
            "header": [{"key": k, "value": v} for k, v in (entetes or {}).items()],
            "url": {"raw": "{{baseUrl}}" + chemin, "host": ["{{baseUrl}}"], "path": [p for p in chemin.split("?")[0].split("/") if p]},
            "description": description,
        },
        "event": [{"listen": "test", "script": {"type": "text/javascript", "exec": tests or test_statut(200)}}],
    }
    if "?" in chemin:
        r["request"]["url"]["query"] = [{"key": k, "value": v} for k, v in ((q.split("=", 1) + [""])[:2] for q in chemin.split("?", 1)[1].split("&"))]
    if not auth:
        r["request"]["auth"] = {"type": "noauth"}
    if corps is not None:
        r["request"]["body"] = {"mode": "raw", "raw": json.dumps(corps, ensure_ascii=False, indent=2), "options": {"raw": {"language": "json"}}}
    if brut is not None:
        r["request"]["body"] = {"mode": "raw", "raw": brut, "options": {"raw": {"language": "xml"}}}
    return r


def connexion(nom, identifiant):
    return req(nom, "POST", "/api/auth/login", {"identifiant": identifiant, "motDePasse": "{{motDePasse}}"}, auth=False, tests=[
        "pm.test('Connexion réussie', () => pm.response.to.have.status(200));",
        "const d = pm.response.json();",
        "pm.collectionVariables.set('jeton', d.jeton);",
        f"pm.test('Rôle attendu', () => pm.expect(d.utilisateur.identifiant).to.eql('{identifiant}'));",
    ])


def soap(operation, champs):
    corps = "\n".join(f"      <da:{k}>{v}</da:{k}>" for k, v in champs.items())
    return f"""<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:da="{NS}">
  <soap:Body>
    <da:{operation}Request>
{corps}
    </da:{operation}Request>
  </soap:Body>
</soap:Envelope>"""


def gql(query, variables=None):
    return {"query": query, "variables": variables or {}}


ENTETES_SOAP = {"Content-Type": "text/xml; charset=utf-8"}

collection = {
    "info": {
        "_postman_id": str(uuid.uuid5(uuid.NAMESPACE_URL, "sahalink")),
        "name": "SahaLink — API via la Gateway",
        "description": "Tests manuels et automatisables (Runner / newman) des 4 services et de l'orchestrateur, à travers l'API Gateway. Données fictives.",
        "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    "auth": {"type": "bearer", "bearer": [{"key": "token", "value": "{{jeton}}", "type": "string"}]},
    "variable": [
        {"key": "baseUrl", "value": "http://localhost:8080"},
        {"key": "motDePasse", "value": "Demo2026!"},
        {"key": "jeton", "value": ""},
        {"key": "rdvId", "value": ""},
        {"key": "creneau", "value": ""},
        {"key": "missionId", "value": ""},
    ],
    "item": [
        {"name": "0. Gateway", "item": [
            req("Santé consolidée", "GET", "/api/gateway/sante", auth=False, tests=test_statut(200) + ["pm.test('7 composants', () => pm.expect(pm.response.json().services.length).to.be.at.least(6));"]),
            req("Table de routage", "GET", "/api/gateway/routes", auth=False),
            req("Sans jeton : 401", "GET", "/api/patients/172386110", auth=False, tests=test_statut(401)),
        ]},
        {"name": "1. REST — portail patient (rôle PATIENT)", "item": [
            connexion("Connexion patient najet.belkhiria", "najet.belkhiria"),
            req("Mon profil", "GET", "/api/patients/172386110"),
            req("Profil d'un autre patient : 403", "GET", "/api/patients/222724007", tests=test_statut(403)),
            req("Mettre à jour mes coordonnées (PUT)", "PUT", "/api/patients/172386110", {
                "telephone": "+216 98 111 222", "email": "najet.belkhiria@exemple.tn", "adresse": "Rue de Marseille, Tunis",
                "contactUrgence": {"nom": "Taoufik Belkhiria (époux)", "telephone": "+216 97 869 891"}}),
            req("Coordonnées invalides : 400", "PUT", "/api/patients/172386110", {"telephone": "123"}, tests=test_statut(400)),
            req("Mes ordonnances (paginées)", "GET", "/api/patients/172386110/ordonnances?page=0&taille=5"),
            req("Médecins de cardiologie", "GET", "/api/medecins?service=CARDIOLOGIE"),
            req("Créneaux libres du Dr Chaabane", "GET", "/api/creneaux?medecinId=M-01&taille=5", tests=test_statut(200) + [
                "pm.collectionVariables.set('creneau', pm.response.json().contenu[0].debut);"]),
            req("Prendre rendez-vous : 201", "POST", "/api/rendez-vous", {"medecinId": "M-01", "debut": "{{creneau}}", "motif": "Contrôle (Postman)"}, tests=test_statut(201) + [
                "pm.test('En-tête Location', () => pm.response.to.have.header('Location'));",
                "pm.collectionVariables.set('rdvId', pm.response.json().id);"]),
            req("Même créneau : 409", "POST", "/api/rendez-vous", {"medecinId": "M-01", "debut": "{{creneau}}"}, tests=test_statut(409)),
            req("Consulter le rendez-vous", "GET", "/api/rendez-vous/{{rdvId}}"),
            req("Mes rendez-vous à venir", "GET", "/api/rendez-vous?aVenir=true"),
            req("Annuler le rendez-vous : 204", "DELETE", "/api/rendez-vous/{{rdvId}}", tests=test_statut(204)),
        ]},
        {"name": "2. REST — urgences et ambulances (rôles MEDECIN, AMBULANCIER)", "item": [
            connexion("Connexion médecin", "dr.chaabane"),
            req("Rendez-vous d'urgence : 201", "POST", "/api/rendez-vous/urgence", {"patientId": "193399801", "motif": "TACHYCARDIE", "scoreNews2": 6, "correlationId": "postman"}, tests=test_statut(201)),
            req("Mission ambulance : 201 (ou 200 si déjà active)", "POST", "/api/ambulances/missions", {"patientId": "243737698", "motif": "CHUTE", "priorite": "P2"}, tests=test_statut(200, 201) + [
                "pm.collectionVariables.set('missionId', pm.response.json().id);"]),
            req("Suivre la mission", "GET", "/api/ambulances/missions/{{missionId}}"),
            connexion("Connexion ambulancier", "ambulancier.nour1"),
            req("Missions actives", "GET", "/api/ambulances/missions?actives=true"),
            req("Ambulancier : dossier patient refusé (403)", "GET", "/api/patients/172386110", tests=test_statut(403)),
        ]},
        {"name": "3. GraphQL — tableau de bord (rôle MEDECIN)", "item": [
            connexion("Connexion médecin", "dr.chaabane"),
            req("patient(id) consolidé", "POST", "/graphql", gql("""query ($id: ID!) { patient(id: $id) {
  nom age service { nom } pathologies niveauRisque scoreNews2
  traitements { medicament dosage } derniereConstante { frequenceCardiaque spo2 }
  alertesRecentes(limite: 3) { niveau type valeur } historiqueSoins(limite: 3) { date type libelle } } }""", {"id": "134751389"}),
                tests=test_statut(200) + ["pm.test('Pas d\\'erreur GraphQL', () => pm.expect(pm.response.json().errors).to.be.undefined);"]),
            req("patients(filtre) : pneumologie, risque", "POST", "/graphql", gql('{ patients(filtre: { service: "PNEUMOLOGIE", pathologie: "BPCO" }) { id nom niveauRisque } }')),
            req("historiqueSoins(patientId, depuis, limite)", "POST", "/graphql", gql('{ historiqueSoins(patientId: "172386110", depuis: "2026-01-01", limite: 5) { date type libelle medecin } }')),
            req("fichesIntervention(statut)", "POST", "/graphql", gql("{ fichesIntervention(statut: CLOTUREE) { id patient { nom } decision numeroFeuilleSoins } }")),
            req("enregistrerConstantes (mutation)", "POST", "/graphql", gql("mutation ($i: ConstantesInput!) { enregistrerConstantes(input: $i) { scoreNews2 niveau source } }",
                {"i": {"patientId": "168468256", "frequenceCardiaque": 118, "spo2": 93, "frequenceRespiratoire": 23, "tensionSystolique": 105, "tensionDiastolique": 70, "temperature": 38.4}})),
            req("statistiques", "POST", "/graphql", gql("{ statistiques { totalPatients capteursConnectes parNiveau { niveau total } } }")),
        ]},
        {"name": "4. SOAP — dossier et CNAM (rôle ADMIN)", "item": [
            req("WSDL (public)", "GET", "/soap/dossier?wsdl", auth=False),
            connexion("Connexion administration", "admin.facturation"),
            req("consulterDossier", "POST", "/soap/dossier", brut=soap("consulterDossier", {"identifiantPatient": "222724007"}), entetes=ENTETES_SOAP),
            req("verifierDroitsCNAM (vignette fausse : droits non ouverts)", "POST", "/soap/dossier", brut=soap("verifierDroitsCNAM", {"identifiantPatient": "222724007", "codeVignetteCNAM": "CNAM-00-0000-0000", "codeActe": "CS"}), entetes=ENTETES_SOAP),
            req("verifierDroitsCNAM : DroitsExpiresFault (214413492)", "POST", "/soap/dossier", brut=soap("verifierDroitsCNAM", {"identifiantPatient": "214413492", "codeVignetteCNAM": "x", "codeActe": "C"}), entetes=ENTETES_SOAP,
                tests=test_statut(500) + ["pm.test('Faute nommée', () => pm.expect(pm.response.text()).to.include('DroitsExpiresFault'));"]),
            req("PatientInconnuFault", "POST", "/soap/dossier", brut=soap("consulterDossier", {"identifiantPatient": "999999999"}), entetes=ENTETES_SOAP,
                tests=test_statut(500) + ["pm.test('Faute nommée', () => pm.expect(pm.response.text()).to.include('PatientInconnuFault'));"]),
            req("emettreFeuilleDeSoins", "POST", "/soap/dossier", brut=soap("emettreFeuilleDeSoins", {
                "identifiantPatient": "143061904", "matriculeMedecin": "MED-20431",
                "actes": "<da:acte><da:lettreCle>CS</da:lettreCle><da:coefficient>1</da:coefficient></da:acte>", "dateSoins": "2026-12-10"}), entetes=ENTETES_SOAP,
                tests=test_statut(200) + ["pm.test('Feuille certifiée', () => pm.expect(pm.response.text()).to.include('CERTIFIEE'));"]),
            req("consulterHistorique (période)", "POST", "/soap/dossier", brut=soap("consulterHistorique", {"identifiantPatient": "172386110", "dateDebut": "2026-01-01", "dateFin": "2026-12-31"}), entetes=ENTETES_SOAP),
        ]},
        {"name": "5. Orchestration et démonstration (rôle ADMIN)", "item": [
            connexion("Connexion administration", "admin.facturation"),
            req("Capteurs connectés", "GET", "/api/orchestration/capteurs"),
            req("Lancer « détresse respiratoire » sur 134751389 : 202", "POST", "/api/demo/scenarios", {"patientId": "134751389", "scenario": "DETRESSE_RESPIRATOIRE", "dureeSecondes": 40}, tests=test_statut(202)),
            req("Workflows (attendre ~10 s après le scénario)", "GET", "/api/orchestration/workflows?patientId=134751389"),
            req("État de la résilience", "GET", "/api/orchestration/resilience"),
            req("Simuler une panne SOAP", "PUT", "/api/orchestration/resilience/pannes/soap", {"active": True}),
            req("Lever la panne SOAP", "PUT", "/api/orchestration/resilience/pannes/soap", {"active": False}),
            req("Rejouer la file", "POST", "/api/orchestration/resilience/rejeu"),
        ]},
    ],
}

sortie = Path(__file__).with_name("SahaLink.postman_collection.json")
sortie.write_text(json.dumps(collection, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"{sortie} : {sum(len(d['item']) for d in collection['item'])} requêtes")
