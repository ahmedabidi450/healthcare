# orchestrateur-urgence — Workflow « Prise en charge automatisée d'une alerte à domicile »

**Partie A** du projet : le service intégrateur qui enchaîne les 4 protocoles dans un processus métier.
**Node.js (Express)**, client gRPC, SOAP, REST et GraphQL, relais temps réel SSE vers le navigateur.

| | |
|---|---|
| Port | `8085` (interne) — via la Gateway : `/api/orchestration/**`, `/api/demo/**`, `/flux/**` |
| État | en mémoire (workflows, file de rejeu) ; les données métier restent dans les services |
| Métriques | `/metrics` (Prometheus) |

## Le workflow

```
 Capteur ──gRPC──▶ Télémétrie ──SAbonnerAlertes (flux serveur)──▶ ORCHESTRATEUR
                                                                    │ 1. gRPC    DernieresMesures
                                                                    │ 2. Triage  NEWS2 simplifié → RDV d'urgence | ambulance
                                                                    │ 3. SOAP    consulterDossier, consulterHistorique, verifierDroitsCNAM
                                                                    │ 4. REST    POST /api/rendez-vous/urgence | POST /api/ambulances/missions
                                                                    │ 5. GraphQL creerFicheIntervention
                                                                    │ 6. SSE     bandeau rouge + son sur les tableaux de bord (+ e-mail MailHog)
                                                                    ▼
                                           Médecin valide ──▶ 7. SOAP emettreFeuilleDeSoins → GraphQL fiche CLOTUREE
```

Déroulé mesuré en local : **≈ 1,2 s** de l'alerte gRPC à la fiche publiée (exigence : < 2 s).

### Triage (« notre touche » 7.1)

Pire NEWS2 des 10 dernières mesures (échelle SpO2 n° 2 pour les patients BPCO) :

| Risque | Condition | Décision |
|---|---|---|
| ÉLEVÉ | NEWS2 ≥ 7, ou événement majeur (arrêt cardiaque, chute, trouble de conscience, bradycardie, hypotension) | ambulance (P1 si NEWS2 ≥ 7) |
| MOYEN | NEWS2 5–6, ou alerte CRITIQUE avec un NEWS2 plus bas | rendez-vous d'urgence sous 48 h |
| FAIBLE | sinon (déclenchement manuel) | surveillance |

> Score **inspiré du NEWS2, simplifié, non validé médicalement**.

### Résilience (« notre touche » 7.4)

- **Disjoncteur** par service (SOAP, REST, GraphQL) : ouvert après `CIRCUIT_SEUIL_ECHECS` échecs, essai après `CIRCUIT_DELAI_REOUVERTURE_MS`.
- **Nouvelles tentatives** avec attente exponentielle (`RETRY_TENTATIVES`) ; les erreurs métier (fautes SOAP, 4xx) ne sont ni retentées ni comptées comme pannes.
- **Mode dégradé** : SOAP en panne ou droits expirés → l'urgence continue avec « couverture à régulariser » ; REST en panne → régulation manuelle ;
  GraphQL en panne → fiche en **file de rejeu**.
- **File de rejeu** rejouée automatiquement à la fermeture d'un circuit, toutes les 20 s, ou à la demande.
- **Injection de pannes** depuis la page d'administration (`PUT /api/orchestration/resilience/pannes/{soap|rest|graphql}`).

### Corrélation

Chaque workflow reçoit un `correlationId` (UUID) propagé partout : en-tête HTTP `X-Correlation-Id` (REST, GraphQL, SOAP),
métadonnée gRPC `x-correlation-id`, `referenceExterne` de la feuille de soins, champ `correlationId` du rendez-vous, de la mission et de la fiche,
et chaque ligne de journal JSON.

## API

| Méthode + URI | Rôle |
|---|---|
| `GET /api/orchestration/workflows` · `GET /workflows/{id}` | liste / détail (avec les messages SOAP, REST, GraphQL échangés) |
| `POST /api/orchestration/workflows` `{ patientId }` | déclenchement manuel (médecin) |
| `POST /api/orchestration/workflows/{id}/cloture` `{ commentaire }` | validation médicale → feuille de soins + clôture (médecin) |
| `GET /api/orchestration/alertes` · `GET /constantes/{patientId}` · `GET /capteurs` | données temps réel (relais gRPC) |
| `GET` / `PUT /api/orchestration/config` `{ modeAuto }` | déclenchement automatique on/off (admin) |
| `GET /api/orchestration/resilience` · `PUT /resilience/pannes/{service}` · `POST /resilience/rejeu` | résilience |
| `GET` / `POST /api/demo/scenarios` `{ patientId, scenario, dureeSecondes }` | scénarios de démonstration (admin) → gRPC `DeclencherScenario` |
| `GET /flux/alertes` | SSE : `instantane`, `alerte`, `workflow`, `urgence`, `resilience` |
| `GET /flux/constantes?patientId=172386110` | SSE : `mesure` (constantes en direct) |

## Pourquoi SSE ? (point de soutenance)

Un navigateur ne sait pas parler gRPC natif (HTTP/2 avec trames binaires). Le client web ne consomme donc jamais gRPC :
l'orchestrateur est client des flux gRPC `SAbonnerAlertes` et `SurveillerConstantes` et les relaie au navigateur en
**Server-Sent Events**, via la Gateway (une seule adresse, jeton vérifié).

## Développement local

```bash
npm install
npm start      # nécessite les 4 services (ports 50051, 8081, 8082, 4000)
npm test       # 14 tests unitaires : triage et disjoncteur
```
