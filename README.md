# SahaLink — Plateforme Smart Healthcare

**Hôpital connecté et suivi de santé à domicile** — projet de Service Oriented Computing, 3e année ING GINF, 2026–2027.

Quatre services interopérables (**SOAP, REST, GraphQL, gRPC**), un **orchestrateur** de prise en charge d'urgence,
une **API Gateway**, un **client web** React et **Keycloak**, le tout lancé par une seule commande Docker.

> Toutes les données sont **fictives** (Hôpital Universitaire Nour, patients 172386110 à 218806153). Le score de risque est
> **inspiré du NEWS2, simplifié, non validé médicalement**.

---

## Démarrage

Prérequis : Docker Desktop (8 Go de mémoire recommandés).

```bash
git clone <dépôt> smart-healthcare-soc && cd smart-healthcare-soc
node scripts/generer-env.mjs       # crée .env avec des secrets aléatoires et affiche le mot de passe des comptes
docker compose up --build          # premier lancement : 5 à 10 minutes (images et dépendances)
```

| Adresse | Contenu |
|---|---|
| **http://localhost:4200** | Client web |
| http://localhost:8080 | API Gateway (seule porte d'entrée des services) |
| http://localhost:8080/docs | Swagger UI (REST) |
| http://localhost:8080/soap/dossier?wsdl | WSDL (SOAP) |
| http://localhost:8080/schema.graphql | SDL (GraphQL) |
| http://localhost:8080/contrats/telemetrie.proto | Contrat Protobuf (gRPC) |
| http://localhost:8025 | MailHog : e-mails d'alerte simulés |

Observabilité (facultatif) : `docker compose --profile observabilite up --build` puis Prometheus http://localhost:9090
et Grafana http://localhost:3000 (tableau de bord « SahaLink — plateforme »).

### Comptes de démonstration (mot de passe : valeur `DEMO_PASSWORD` de votre `.env`, affichée par `node scripts/generer-env.mjs`)

L'interface est présentée comme un produit en exploitation : aucun libellé technique (protocoles, services, identifiants internes) ni mention de démonstration. Pour afficher la liste des comptes sur l'écran de connexion, construire le client avec `VITE_ACCES_RAPIDE=true` (variable `.env`, transmise au build).

| Identifiant | Rôle | Espace |
|---|---|---|
| `najet.belkhiria` … `hayet.guesmi` | PATIENT | Rendez-vous, ordonnances, profil |

Un patient peut aussi **créer son espace** depuis la page de connexion (« Créer mon espace patient ») : dossier ouvert avec un IPP, compte Keycloak créé, session ouverte.
| `dr.chaabane`, `dr.saadaoui` | MEDECIN | Patients, dossier consolidé, surveillance, interventions |
| `admin.facturation` | ADMIN | Assurance CNAM, scénarios de démo, pannes, état de la plateforme |
| `ambulancier.nour1` | AMBULANCIER | Missions de l'équipage NOUR 1 |

### Configuration

Les ports et URL ont une valeur par défaut. **Aucun secret n'est versionné** : mots de passe des bases, de Keycloak,
WS-Security, clé de signature HMAC, secret JWT et secret du compte de service sont générés dans `.env` par
`node scripts/generer-env.mjs` (le démarrage s'arrête avec un message clair s'il en manque un).

**Renouveler les secrets** (par exemple après une fuite) : `node scripts/generer-env.mjs --renouveler`, puis
`docker compose down -v && docker compose up -d --build` (les bases sont recréées avec les nouveaux mots de passe).
- Port 8080 déjà pris sur la machine : `GATEWAY_PORT=8088` et `VITE_API_URL=http://localhost:8088` dans `.env`.
- Antivirus ou proxy qui inspecte le HTTPS (erreur « unable to verify the first certificate » pendant le build) :
  déposer son certificat racine dans [`.certs/`](.certs/README.md).

---

## Conformité au sujet

| Exigence du sujet | Réalisation |
|---|---|
| Service **SOAP** : droits d'assurance, feuilles de soins certifiées, historique, comparaison ; nomenclatures (identifiant unique, vignette CNAM, lettres-clés, 80 % / 50 %) | [`dossier-assurance-soap`](dossier-assurance-soap/) : `verifierDroitsCNAM`, `emettreFeuilleDeSoins`, `consulterHistorique`, `comparerPrisesEnCharge` (+ 2 opérations), fautes nommées, WS-Security, feuilles signées |
| Service **REST** : créneaux, rendez-vous CRUD, prescriptions, profil | [`portail-patient-rest`](portail-patient-rest/) : 201/204/400/403/404/409, pagination, validation, HATEOAS |
| Service **GraphQL** : profil + constantes + alertes + traitement en une requête, filtres dynamiques, historique agrégé | [`dashboard-medical-graphql`](dashboard-medical-graphql/) : Apollo Server, `patient(id)`, `patients(filtre)`, `historiqueSoins`, subscriptions |
| Service **gRPC** : streaming des capteurs, alertes prioritaires ; capteur = script | [`telemetrie-grpc`](telemetrie-grpc/) (Python) : flux client, flux serveur, unaire et bidirectionnel ; `capteur_simule.py` |
| **Partie A** : intégrateur qui orchestre un workflow métier | [`orchestrateur-urgence`](orchestrateur-urgence/) : alerte gRPC → dossier et couverture SOAP → RDV d'urgence ou ambulance REST → fiche GraphQL → notification temps réel → feuille de soins à la clôture |
| **Partie B** : API Gateway + client web passant par la Gateway | [`api-gateway`](api-gateway/) + [`client-web`](client-web/) (le client n'appelle que la Gateway) |
| Un **Dockerfile par microservice** | 7 Dockerfiles multi-stage + `docker-compose.yml` (healthchecks, `depends_on: service_healthy`) |
| Documentation **OpenAPI, WSDL, SDL, .proto** | [`docs/contrats/`](docs/contrats/), publiés en ligne par la Gateway |

## Conformité au cahier des charges

| Point du cahier | État |
|---|---|
| 4 services + orchestrateur + Gateway + client, ports 8081 / 8082 / 4000 / 50051 / 8085 / 8080 / 4200 | ✔ |
| Une base par service : PostgreSQL ×2, MongoDB ; gRPC en mémoire | ✔ |
| Seed : 20 patients, 5 médecins, 3 services, créneaux sur 2 semaines | ✔ [`seed/`](seed/) |
| Fautes SOAP `PatientInconnuFault`, `DroitsExpiresFault` ; XSD séparé | ✔ (+ `RequeteInvalideFault`) |
| REST : `/api/rendez-vous`, `/urgence`, `/api/ambulances/missions`, `/ordonnances`, `PUT` | ✔ |
| GraphQL : `historiqueSoins`, `enregistrerConstantes`, `mettreAJourStatutFiche`, subscription `alerteRecue`, types `Soin` et `Service` | ✔ |
| gRPC : `EnvoyerMesures`, `SAbonnerAlertes`, `DernieresMesures`, niveaux INFO / ALERTE / CRITIQUE, 4 scénarios | ✔ |
| Workflow : triage, branche RDV / ambulance, « couverture à régulariser », clôture puis feuille de soins, `correlationId` | ✔ |
| Gateway : `/api/**`, `/soap/**`, `/graphql`, `/flux/**` (SSE), CORS, Keycloak + JWT | ✔ |
| Rôles `PATIENT`, `MEDECIN`, `ADMIN`, `AMBULANCIER` | ✔ |
| Alerte propagée jusqu'au navigateur en moins de 2 s | ✔ 0,2 à 1,2 s mesurées |
| **Écart assumé** : technologies | Le cahier proposait Java/Spring et Spring Cloud Gateway. Les langages étant libres, nous avons retenu **Node.js** (SOAP, REST, orchestrateur, Gateway) et **Python** (gRPC) : même périmètre fonctionnel, plateforme polyglotte, démarrage plus rapide. Apollo, PostgreSQL, MongoDB et Keycloak sont conformes. |

### « Notre touche »

| Réf. | Ajout | Où le voir |
|---|---|---|
| 7.1 | Triage par score inspiré du NEWS2 (échelle SpO2 n° 2 pour les BPCO) | Détail d'une intervention, carte « Évaluation clinique » |
| 7.2 | Tableau de bord live : mur des constantes, graphe temps réel, alertes triées, bandeau rouge + son | Médecin → Surveillance en direct, dossier patient |
| 7.3 | Keycloak + JWT, 4 rôles, un patient ne voit que son dossier | Connexion ; navigation propre à chaque rôle |
| 7.4 | Disjoncteurs, nouvelles tentatives, mode dégradé, file de rejeu, injection de pannes | Admin → Continuité de service (« Mettre hors ligne », « Synchroniser maintenant ») |
| 7.5 | Scénarios pilotables depuis le navigateur | Admin → Exercices d'urgence |
| 7.6 | Déroulé horodaté de chaque intervention (étapes métier) ; détail technique par étape dans les journaux, reliés par `correlationId` | Interventions → détail ; `docker compose logs orchestrateur-urgence` |
| 7.7 | E-mail au médecin traitant et au proche (MailHog) | http://localhost:8025 |
| 7.8 | Détection d'anomalie par IA (Isolation Forest par patient) | Alertes « Tendance inhabituelle » |
| 7.9 | Prometheus + Grafana | profil `observabilite` |

---

## Architecture

```mermaid
flowchart LR
  WEB[Client web React] --> GW[API Gateway]
  GW --> KC[Keycloak]
  GW --> REST[REST portail] & SOAP[SOAP dossier CNAM] & GQL[GraphQL tableau de bord] & ORCH[Orchestrateur]
  CAPT[Capteur IoT] -- gRPC --> GRPC[gRPC télémétrie]
  GRPC -- flux d'alertes --> ORCH & GQL
  ORCH --> SOAP & REST & GQL
  ORCH -- SSE --> GW
```

Diagrammes détaillés : [architecture](docs/diagrammes/architecture.md) · [séquence du workflow](docs/diagrammes/sequence-workflow.md) ·
[classes](docs/diagrammes/classes.md) · [cas d'utilisation](docs/diagrammes/cas-utilisation.md).

**Point d'architecture** : un navigateur ne parle pas gRPC natif. Le client web ne consomme donc jamais gRPC :
l'orchestrateur est client des flux gRPC et les relaie au navigateur en Server-Sent Events, via la Gateway.

## Arborescence

```text
smart-healthcare-soc/
├── docker-compose.yml, .env.example
├── seed/                        données de démonstration (source unique) + générateur
├── dossier-assurance-soap/      SOAP — Node.js, PostgreSQL       (contrat/ : WSDL + XSD)
├── portail-patient-rest/        REST — Node.js, PostgreSQL       (openapi.yaml)
├── dashboard-medical-graphql/   GraphQL — Apollo, MongoDB        (schema.graphql)
├── telemetrie-grpc/             gRPC — Python, capteur_simule.py (proto/)
├── orchestrateur-urgence/       workflow d'urgence, triage, résilience, SSE
├── api-gateway/                 routage, Keycloak/JWT, rôles
├── keycloak/                    realm (rôles, comptes)
├── client-web/                  React + TypeScript
├── observabilite/               Prometheus, Grafana
└── docs/  contrats/  diagrammes/  tests/  demo/  rapport/
```

## Tests

| Niveau | Commande | Contenu |
|---|---|---|
| Unitaires et intégration par service | `npm test` dans chaque service Node, `pytest` dans `telemetrie-grpc` | règles NEWS2 et seuils, taux CNAM, créneaux, disjoncteur, triage, règles d'accès ; intégration PostgreSQL, vrai client SOAP, GraphQL + WebSocket |
| API (Postman) | `npx newman run docs/tests/SahaLink.postman_collection.json --env-var motDePasse=<DEMO_PASSWORD>` | 46 requêtes, 58 assertions à travers la Gateway |
| SOAP (SoapUI) | importer `docs/tests/SahaLink-soapui-project.xml` | les 6 opérations et les fautes métier |
| Bout en bout | `node docs/tests/scenario-bout-en-bout.mjs http://localhost:8080` | scénario complet vérifié dans chaque service |

## Démonstration

Script de soutenance en 5 minutes : [`docs/demo/script-demo.md`](docs/demo/script-demo.md).

**À lire avant la validation** : [`docs/GUIDE-VALIDATION.md`](docs/GUIDE-VALIDATION.md) — architecture, gRPC, SOAP, REST, GraphQL, contrats, sécurité, résilience, questions probables.

**Images de l'interface** : déposez vos visuels dans `client-web/public/images/` (liste des emplacements dans [`client-web/public/images/LISEZMOI.md`](client-web/public/images/LISEZMOI.md)).

## Limites connues

- État en mémoire pour la télémétrie (5 minutes glissantes) et l'orchestrateur : un redémarrage efface les workflows en cours
  (les fiches restent consultables depuis le tableau de bord).
- Keycloak tourne en mode développement (`start-dev`) ; les secrets sont des valeurs de démonstration.
- Les valeurs des lettres-clés, les seuils cliniques et le score sont fictifs ou simplifiés.
