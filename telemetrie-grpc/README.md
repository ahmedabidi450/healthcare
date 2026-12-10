# telemetrie-grpc — Télémétrie médicale & alertes temps réel (gRPC)

Service 4 de SahaLink, en **Python (grpcio, asyncio)**. Centrale de surveillance des patients à domicile.

| | |
|---|---|
| Port | `50051` (HTTP/2, réseau Docker interne) |
| Contrat | [`proto/telemetrie.proto`](proto/telemetrie.proto) (copie : `docs/contrats/`) |
| Stockage | mémoire : fenêtre glissante de 300 mesures (5 min) par patient, 300 dernières alertes |
| Santé | protocole standard `grpc.health.v1` (`python sante.py`) + réflexion gRPC (Postman, grpcurl) |

## RPC

| RPC | Mode | Utilisé par |
|---|---|---|
| `EnvoyerMesures(stream Mesure) → Accuse` | flux client | `capteur_simule.py --mode lot` |
| `SAbonnerAlertes(FiltreAlerte) → stream Alerte` | flux serveur | orchestrateur (workflow d'urgence), GraphQL (subscription `alerteRecue`) |
| `DernieresMesures(PatientId) → ListeMesures` | unaire | GraphQL (tableau de bord), orchestrateur (triage) |
| `SurveillerConstantes(FiltrePatients) → stream Mesure` | flux serveur | orchestrateur → navigateur (SSE) |
| `PiloterCapteur(stream Mesure) ↔ stream Consigne` | bidirectionnel | `capteur_simule.py` (mode pilote) |
| `DeclencherScenario`, `AcquitterAlerte`, `ListerCapteurs` | unaire | orchestrateur (page admin, médecin) |

## Règles de détection (`regles.py`) — valeurs de démonstration

- **NEWS2 simplifié** (FR, SpO2 avec échelle 2 pour les patients BPCO, TA systolique, FC, conscience ACVPU, température).
- **CRITIQUE** : FC > 130 ou < 40 (0 = arrêt cardiaque), SpO2 < 90 % (< 85 % en BPCO), FR ≥ 30 ou ≤ 8, chute, TA < 90, conscience V/P/U.
- **ALERTE** : FC 111–130 ou 40–49, SpO2 juste sous la cible, FR 25–29, TA ≥ 180, T ≥ 39 °C ou ≤ 35 °C, confusion, NEWS2 ≥ 5.
- **INFO** : NEWS2 3–4, ou dérive détectée par le modèle IA.
- **Déduplication** : une alerte quand le niveau d'un patient monte, puis un rappel par minute tant qu'il reste élevé.
- **IA (priorité 2)** : `anomalie.py`, un Isolation Forest par patient appris sur ses 60 premières mesures normales,
  signale une dérive persistante avant le seuil (`ANOMALIE_IA=off` pour désactiver).

> Le score est **inspiré du NEWS2, simplifié, non validé médicalement**.

## Capteur simulé

```bash
python capteur_simule.py                                          # tous les patients, flux bidirectionnel
python capteur_simule.py --patients 134751389 --scenario DETRESSE_RESPIRATOIRE
python capteur_simule.py --mode lot --patients 143061904 --scenario TACHYCARDIE --nombre 20
```

Scénarios : `STABLE`, `TACHYCARDIE`, `DETRESSE_RESPIRATOIRE`, `CHUTE`, `ARRET_CARDIAQUE`.
En mode pilote, la page **Admin → Scénarios de démo** déclenche les scénarios à distance (`DeclencherScenario`).

## Développement local

```bash
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt grpcio-tools==1.76.0 pytest
.venv/Scripts/python -m grpc_tools.protoc -Iproto --python_out=. --pyi_out=. --grpc_python_out=. proto/telemetrie.proto
.venv/Scripts/python -m pytest -q tests          # tests unitaires des règles
.venv/Scripts/python server.py                   # centrale
.venv/Scripts/python capteur_simule.py           # capteurs
```
