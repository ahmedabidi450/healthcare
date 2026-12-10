# Guide de validation — SahaLink

Ce document explique **tout ce qu'il faut savoir pour la validation** : l'architecture, chaque service
(gRPC, SOAP, REST, GraphQL), les contrats, la Gateway, la sécurité, l'orchestration, la résilience,
comment le démontrer et les questions probables. Il se lit en 20 minutes.

---

## 1. Le projet en une phrase

SahaLink relie les **patients suivis à domicile** (capteurs de constantes vitales) à l'**hôpital** :
quand un capteur détecte une situation critique, la plateforme **évalue le risque, vérifie la couverture
CNAM, envoie une ambulance ou réserve une consultation d'urgence, crée une fiche pour les médecins et
prévient les équipes**, en moins d'une seconde. Chaque étape utilise le protocole le plus adapté.

**Pourquoi quatre protocoles ?** Parce que chaque besoin a son outil :

| Besoin | Protocole | Pourquoi ce choix |
|---|---|---|
| Flux continu de mesures (1/s par patient), alertes poussées | **gRPC** | binaire (Protobuf), HTTP/2, **streaming** dans les deux sens, très faible latence |
| Échanges avec la caisse d'assurance (CNAM), feuilles de soins | **SOAP** | contrat strict (WSDL + XSD), fautes typées, WS-Security : le standard des systèmes institutionnels |
| Portail patient : dossiers, rendez-vous, ambulances | **REST** | ressources simples (CRUD), cache HTTP, codes de statut, facile à consommer |
| Tableau de bord médical (beaucoup de données liées) | **GraphQL** | le client demande **exactement** les champs utiles en **une requête** ; abonnements temps réel |

---

## 2. Architecture

```
                         ┌───────────────────────────────┐
  Navigateur (React) ───►│  API Gateway  :8080 (8088 ici)│  JWT Keycloak, rôles, CORS, routage, SSE, WebSocket
                         └──┬──────┬──────┬──────┬───────┘
              /api/patients │      │/soap │/graphql   /api/orchestration, /flux
              /rendez-vous  │      │      │      │
                 ▼          │      ▼      ▼      ▼
   ┌──────────────────┐  ┌──────────────┐ ┌───────────────┐ ┌──────────────────────────┐
   │ portail-patient  │  │ dossier-     │ │ dashboard-    │ │ orchestrateur-urgence    │
   │ REST  :8082      │  │ assurance    │ │ medical       │ │ :8085 (workflow, SSE,    │
   │ Node/Express     │  │ SOAP :8081   │ │ GraphQL :4000 │ │ résilience, e-mails)     │
   │ PostgreSQL       │  │ Node/soap    │ │ Apollo        │ └────────────┬─────────────┘
   └──────────────────┘  │ PostgreSQL   │ │ MongoDB       │              │ client gRPC
                         └──────────────┘ └───────┬───────┘              ▼
                                                  │ client gRPC   ┌───────────────────┐
                                                  └──────────────►│ telemetrie-grpc   │◄── capteurs
                                                                  │ Python :50051     │    (flux gRPC)
                                                                  └───────────────────┘
   Keycloak (interne, identité + jetons JWT)        MailHog :8025 (e-mails)       Prometheus / Grafana (option)
```

- **Une base par service** (PostgreSQL pour REST, PostgreSQL pour SOAP, MongoDB pour GraphQL) : aucun
  service ne lit la base d'un autre. Ils ne communiquent **que par leurs contrats**.
- **Une seule adresse** pour le navigateur : la Gateway. Les services internes ne sont pas exposés.
- Tout démarre avec `docker compose up --build` (13 conteneurs, contrôles de santé, ordre de démarrage).

| Service | Langage / framework | Base | Contrat |
|---|---|---|---|
| telemetrie-grpc | Python, grpc.aio, scikit-learn | mémoire | `telemetrie.proto` |
| dossier-assurance-soap | Node.js, `soap` (node-soap) | PostgreSQL | `dossier-assurance.wsdl` + `.xsd` |
| portail-patient-rest | Node.js, Express 5, Zod | PostgreSQL | `openapi.yaml` (OpenAPI 3) |
| dashboard-medical-graphql | Node.js, Apollo Server 5, Mongoose | MongoDB | `schema.graphql` (SDL) |
| orchestrateur-urgence | Node.js | — | consomme les 4 contrats |
| api-gateway | Node.js, http-proxy-middleware, jose | — | routes + règles d'accès |

Tous les contrats sont dans [`docs/contrats/`](contrats/) et **publiés en ligne** par la Gateway
(`/contrats/...`, `/soap/dossier?wsdl`, `/docs`, `/schema.graphql`).

**Approche « contract-first »** : on écrit d'abord le contrat (proto, WSDL/XSD, OpenAPI, SDL), puis le code
qui le respecte. Le contrat est la seule dépendance entre services.

---

## 3. gRPC — Télémétrie et alertes (`telemetrie-grpc`)

**Rôle** : recevoir les constantes de chaque patient (FC, SpO₂, fréquence respiratoire, tension,
température, conscience, chute), calculer un score de risque, détecter les anomalies et **pousser les
alertes** en temps réel.

**Contrat** : [`telemetrie.proto`](contrats/telemetrie.proto) — `service TelemetrieService`.

### Les 4 modes de communication gRPC (tous utilisés)

| Mode | RPC | Qui appelle | Explication |
|---|---|---|---|
| **Unaire** (1 requête → 1 réponse) | `DernieresMesures`, `ListerCapteurs`, `DeclencherScenario`, `AcquitterAlerte` | GraphQL, orchestrateur | comme un appel de fonction classique |
| **Flux client** (n messages → 1 réponse) | `EnvoyerMesures (stream Mesure) returns (Accuse)` | capteur | le capteur envoie une mesure par seconde, la centrale répond par un accusé à la fin |
| **Flux serveur** (1 requête → n messages) | `SAbonnerAlertes`, `SurveillerConstantes` | orchestrateur | l'orchestrateur s'abonne une fois, reçoit chaque alerte dès qu'elle se produit |
| **Bidirectionnel** (n ↔ n) | `PiloterCapteur (stream Mesure) returns (stream Consigne)` | capteur | le capteur pousse ses mesures **et** reçoit des consignes (ex. jouer un scénario) sur la même connexion |

### Messages principaux
- `Mesure` : `patient_id` (IPP 9 chiffres), constantes, horodatage, `chute`.
- `Alerte` : `id`, `patient_id`, `niveau` (`INFO` / `ALERTE` / `CRITIQUE`), `type`, `valeur`, `score_news2`.
- `Consigne` : instruction envoyée au capteur (scénario, retour à la normale).

### Règles d'alerte ([`regles.py`](../telemetrie-grpc/regles.py))
- **CRITIQUE** (seuils du cahier des charges) : FC > 130 ou < 40 ou = 0 (arrêt), SpO₂ < 90 % (< 85 % pour
  un patient BPCO, échelle 2 du NEWS2), FR ≥ 30, TA systolique < 90, chute, trouble de conscience.
- **ALERTE** : FC 110–130, SpO₂ basse, tachypnée, fièvre ≥ 39 °C, hypertension sévère, NEWS2 ≥ 5.
- **Score NEWS2** simplifié (score d'alerte précoce britannique) : somme de points par constante.
- **Déduplication** : une même alerte n'est pas renvoyée à chaque seconde.
- **IA** ([`anomalie.py`](../telemetrie-grpc/anomalie.py)) : un **Isolation Forest par patient** apprend son
  profil habituel et signale une « tendance inhabituelle » (seuil 0,68 sur 6 mesures consécutives).

### Autres points techniques
- Serveur **asynchrone** (`grpc.aio`), protocole **Health Checking** standard et **réflexion** gRPC
  (on peut l'explorer avec `grpcurl` sans le .proto).
- Le `correlationId` circule dans les **métadonnées** gRPC.
- Le navigateur ne parle pas gRPC : l'orchestrateur est **client gRPC** et relaie en **SSE**.

**Démonstration** :
```bash
# Le port gRPC n'est pas exposé à l'extérieur (seule la Gateway l'est) : on interroge depuis le réseau Docker.
docker run --rm --network sahalink_sahalink fullstorydev/grpcurl -plaintext telemetrie-grpc:50051 list
docker run --rm --network sahalink_sahalink fullstorydev/grpcurl -plaintext telemetrie-grpc:50051 describe sahalink.telemetrie.v1.TelemetrieService
docker run --rm --network sahalink_sahalink fullstorydev/grpcurl -plaintext -d '{"patient_id":"172386110"}' telemetrie-grpc:50051 sahalink.telemetrie.v1.TelemetrieService/DernieresMesures
docker compose logs -f telemetrie-grpc
```

---

## 4. SOAP — Dossier patient et assurance CNAM (`dossier-assurance-soap`)

**Rôle** : dossier administratif du patient, **droits CNAM**, calcul du remboursement, **feuilles de
soins certifiées**, historique et comparaison des prises en charge.

**Contrat** : [`dossier-assurance.wsdl`](contrats/dossier-assurance.wsdl) + [`dossier-assurance.xsd`](contrats/dossier-assurance.xsd).
SOAP **1.1**, style **document/literal** (le corps du message est un document XML validé par le XSD).

### Les 6 opérations

| Opération | Ce qu'elle fait |
|---|---|
| `consulterDossier` | identité, filière CNAM, ALD, plafond annuel |
| `verifierDroitsCNAM` | droits ouverts ? taux de remboursement, plafond restant |
| `emettreFeuilleDeSoins` | calcule montant / part CNAM / part patient, numérote (`FS-2026-…`) et **signe** la feuille |
| `verifierFeuilleDeSoins` | contrôle la signature (intégrité) |
| `consulterHistorique` | actes, diagnostics, séjours sur une période |
| `comparerPrisesEnCharge` | compare deux prises en charge, indique la plus avantageuse |

### Fautes SOAP nommées (déclarées dans le WSDL)
- `PatientInconnuFault` — IPP inconnu.
- `DroitsExpiresFault` — droits CNAM échus (patients Monia Boukadida, IPP `214413492`, et Moncef Dhaouadi, IPP `147454565`).
- `RequeteInvalideFault` — paramètre invalide (ex. IPP qui n'a pas 9 chiffres).

Chaque faute a un élément `detail` **qualifié** (namespace du service) : le client sait précisément quoi faire.

### Règles métier CNAM ([`cnam.js`](../dossier-assurance-soap/src/cnam.js))
- **ALD** (affection de longue durée) : 100 %, sans plafond.
- Filière **publique** ou **privée** : 80 %. **Remboursement** : 50 %.
- **Plafond annuel** hors ALD (650 DT par défaut).
- Actes cotés en **lettres-clés** (C, CS, K, B…), comme la nomenclature réelle.

### Sécurité
- **WS-Security UsernameToken** dans l'en-tête SOAP pour les appels de service à service (orchestrateur).
- Pour le navigateur : la Gateway vérifie le JWT et transmet un en-tête de confiance `X-User-Role`
  (ADMIN ou MEDECIN uniquement).
- **Signature HMAC-SHA256** des feuilles de soins : toute modification invalide la feuille.

**Démonstration** : importer [`docs/tests/SahaLink-soapui-project.xml`](tests/SahaLink-soapui-project.xml)
dans SoapUI (6 opérations + fautes), ou ouvrir `http://localhost:8088/soap/dossier?wsdl`.

---

## 5. REST — Portail patient (`portail-patient-rest`)

**Rôle** : patients, médecins, créneaux, **rendez-vous**, ordonnances, **ambulances et missions**.

**Contrat** : [`openapi.yaml`](contrats/openapi.yaml) (OpenAPI 3), documentation interactive Swagger UI
sur `http://localhost:8088/docs`.

### Ressources principales

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/api/patients`, `/api/patients/{ipp}` | liste paginée, fiche patient |
| PUT | `/api/patients/{ipp}` | mise à jour des coordonnées |
| GET | `/api/patients/{ipp}/ordonnances` | prescriptions |
| GET | `/api/medecins`, `/api/creneaux` | médecins, créneaux libres |
| GET/POST | `/api/rendez-vous` | consulter / réserver |
| GET/PUT/DELETE | `/api/rendez-vous/{id}` | détail, déplacer, annuler |
| POST | `/api/rendez-vous/urgence` | consultation d'urgence (orchestrateur) |
| GET | `/api/ambulances` | flotte et disponibilité |
| GET/POST | `/api/ambulances/missions` | missions (l'ambulance **la plus proche** est choisie) |
| PATCH | `/api/ambulances/missions/{id}/statut` | ENGAGEE → SUR_PLACE → TRANSPORT → ARRIVEE_HOPITAL → CLOTUREE |

### Bonnes pratiques REST appliquées
- **Verbes HTTP** et **codes de statut** corrects : 200, 201 (+ en-tête `Location`), 204, 400, 401, 403,
  404, **409** (créneau déjà pris), 503 (aucune ambulance).
- **Pagination** : `{ contenu, page, taille, totalElements, totalPages }`.
- **Validation** des entrées avec Zod (ex. IPP = 9 chiffres), erreurs au format unique
  `{ erreur: { code, message, details, correlationId } }`.
- **HATEOAS** léger : liens `_links` dans les réponses.
- **Intégrité** : un index unique partiel en base empêche la double réservation d'un même créneau, même en
  cas de requêtes simultanées.

**Démonstration** : `npx newman run docs/tests/SahaLink.postman_collection.json --env-var baseUrl=http://localhost:8088`
(46 requêtes, 58 assertions).

---

## 6. GraphQL — Tableau de bord médical (`dashboard-medical-graphql`)

**Rôle** : donner au médecin, **en une requête**, le profil d'un patient + ses dernières constantes + ses
alertes + son traitement + son historique, et pousser les nouveautés en temps réel.

**Contrat** : [`schema.graphql`](contrats/schema.graphql) (SDL).

### Opérations
- **Query** : `patient(id)`, `patients(filtre)` (service, niveau de risque, pathologie, recherche),
  `historiqueSoins`, `fichesIntervention`, `ficheIntervention`, `alertes`, `services`, `medecins`, `statistiques`.
- **Mutation** : `creerFicheIntervention`, `mettreAJourStatutFiche`, `enregistrerConstantes`, `acquitterAlerte`.
- **Subscription** (WebSocket, `graphql-ws`) : `alerteRecue(niveauMinimum)`, `ficheMiseAJour`.

### Pourquoi GraphQL ici
- **Pas de sur-chargement** : le client choisit les champs. **Pas de sous-chargement** : une seule
  requête au lieu de 5 appels REST.
- Les **résolveurs** vont chercher les données où elles sont : MongoDB pour les fiches et l'historique,
  **gRPC** (`DernieresMesures`, `ListerCapteurs`, `AcquitterAlerte`) pour les constantes en direct.
- Le schéma est **typé** et **auto-documenté** (introspection).

Exemple :
```graphql
query {
  patient(id: "172386110") {
    nom  service { nom }  niveauRisque
    dernieresConstantes { frequenceCardiaque spo2 scoreNews2 }
    alertes(limite: 3) { niveau type horodatage }
  }
}
```

---

## 7. L'orchestrateur — le workflow d'urgence (`orchestrateur-urgence`)

C'est le **chef d'orchestre** : il consomme les quatre contrats. Quand une alerte CRITIQUE arrive :

| # | Étape (libellé dans l'interface) | Protocole | Détail |
|---|---|---|---|
| 1 | Alerte reçue | **gRPC** flux serveur `SAbonnerAlertes` | l'alerte arrive en direct |
| 2 | Évaluation du risque | interne + **gRPC** `DernieresMesures` | score NEWS2 → risque ÉLEVÉ / MOYEN / FAIBLE |
| 3 | Couverture vérifiée | **SOAP** `verifierDroitsCNAM` | droits ouverts ? taux ? |
| 4 | Ambulance engagée / Consultation d'urgence réservée | **REST** `POST /missions` ou `/rendez-vous/urgence` | risque élevé → ambulance ; moyen → consultation |
| 5 | Fiche d'intervention créée | **GraphQL** mutation `creerFicheIntervention` | visible par tous les médecins |
| 6 | Équipes notifiées | **SSE** + e-mail (SMTP, MailHog) | bandeau rouge + son, médecin traitant et proche prévenus |
| 7 | Validation médicale → feuille de soins | **SOAP** `emettreFeuilleDeSoins` | quand le médecin clôture |

- Un **`correlationId`** unique suit l'alerte dans **tous** les appels (en-tête HTTP, métadonnée gRPC,
  référence SOAP, champ GraphQL) et dans **chaque ligne de journal** : on retrouve tout le parcours.
- Mesuré : **0,2 à 1,2 s** de l'alerte au navigateur (exigence : < 2 s).
- Journaux techniques : `docker compose logs -f orchestrateur-urgence` (chaque étape avec protocole et durée).

### Résilience (« notre touche »)
- **Disjoncteur** (circuit breaker) par service : FERMÉ → (3 échecs) → OUVERT → (15 s) → DEMI-OUVERT → FERMÉ.
- **Nouvelles tentatives** (2) avec attente progressive.
- **Mode dégradé** : si la CNAM (SOAP) ne répond pas, **l'urgence continue** : ambulance envoyée,
  couverture « à régulariser ». L'urgence passe avant la facturation.
- **File de rejeu** : les opérations échouées (feuille de soins, fiche) sont rejouées automatiquement au
  retour du service (ou via « Synchroniser maintenant »).
- **Injection de pannes** depuis l'interface (Administration → Continuité de service) pour le démontrer.

---

## 8. API Gateway et sécurité

- **Point d'entrée unique** : route `/api/patients…` → REST, `/soap` → SOAP, `/graphql` → GraphQL (y compris
  WebSocket), `/api/orchestration` et `/flux` → orchestrateur.
- **Authentification Keycloak** (OpenID Connect) : la Gateway échange identifiant/mot de passe contre un
  **jeton JWT** signé **RS256**, puis vérifie chaque jeton avec les clés publiques **JWKS** de Keycloak.
- **4 rôles** : PATIENT, MEDECIN, ADMIN, AMBULANCIER. Règles d'accès dans
  [`acces.js`](../api-gateway/src/acces.js) : un patient ne voit **que son propre dossier**.
- La Gateway ajoute des en-têtes d'identité (`X-User-Role`, `X-Patient-Id`…) et **supprime** ceux qu'un
  client tenterait d'envoyer lui-même (anti-usurpation).
- **CORS**, `correlationId` généré à l'entrée, métriques Prometheus (`/metrics`).

---

## 8 bis. Inscription d'un patient (`POST /api/auth/inscription`)

Un patient peut créer son espace depuis la page de connexion (« Créer mon espace patient »). La Gateway
orchestre une **transaction répartie avec compensation (saga)** :
1. **REST** `POST /api/patients` : le portail patient ouvre le dossier et attribue un **IPP** (9 chiffres) ;
2. **Keycloak** (API d'administration, compte de service `sahalink-gateway` limité à la gestion des
   utilisateurs) : création du compte `prenom.nom` avec le rôle PATIENT ; **en cas d'échec, le dossier
   est supprimé** (`DELETE /api/patients/{ipp}`, réservé aux services internes) ;
3. la session est ouverte immédiatement.

Contrôles : validation champ par champ (400 avec le détail), e-mail déjà utilisé (409), homonymes
(`amira.benyoussef2`), mot de passe d'au moins 8 caractères avec lettre et chiffre, consentement obligatoire.
À la connexion suivante, la Gateway retrouve l'IPP du compte auprès du portail patient (`GET /api/patients?compte=`).

## 9. Données

- Patients identifiés par un **IPP** (identifiant permanent du patient, 9 chiffres), comme dans un vrai
  hôpital. L'IPP sert aux échanges entre services mais **n'est jamais affiché** à l'utilisateur.
- Comptes de connexion nominatifs (`prenom.nom`). Mot de passe commun : valeur `DEMO_PASSWORD` du fichier `.env`.
- **Aucun secret dans le dépôt** : mots de passe et clés sont générés localement dans `.env` (`node scripts/generer-env.mjs`).
- Jeu de données cohérent sur 30 jours (20 patients, 5 médecins, 3 services, 4 ambulances, 75 rendez-vous,
  18 interventions passées), généré par [`seed/generer_seed.py`](../seed/generer_seed.py) — **données fictives**.

| Compte | Rôle |
|---|---|
| `dr.chaabane`, `dr.saadaoui` | Médecin |
| `admin.facturation` | Administration / facturation |
| `ambulancier.nour1` | Ambulancier |
| `najet.belkhiria`, `slim.ouertani`, `saloua.mabrouk`, `hatem.zitouni`, `hayet.guesmi` | Patient |

---

## 10. Tests et preuves

| Quoi | Commande | Résultat attendu |
|---|---|---|
| Tests unitaires Node | `npm test` dans chaque service | tous verts |
| Tests gRPC (Python) | `python -m pytest -q` dans `telemetrie-grpc` | 12 tests |
| API (Postman / newman) | voir section 5 | 46 requêtes, 58 assertions |
| SOAP (SoapUI) | importer le projet SoapUI | 6 opérations + fautes |
| Bout en bout | `node docs/tests/scenario-bout-en-bout.mjs http://localhost:8088` | alerte → feuille de soins, vérifiée dans chaque service |

---

## 11. Déroulé conseillé de la démonstration

Voir [`docs/demo/script-demo.md`](demo/script-demo.md). En résumé :
1. Montrer les **contrats** (WSDL, Swagger, SDL, .proto) et la page « État des services ».
2. **Surveillance en direct** : flux gRPC relayé en SSE.
3. **Exercice d'urgence** (admin) → bandeau rouge chez le médecin → **déroulé de l'intervention** ;
   montrer en parallèle les **journaux** avec les protocoles.
4. **Valider et clôturer** → feuille de soins SOAP signée.
5. **Continuité de service** : mettre la CNAM hors ligne → mode dégradé → resynchronisation.
6. Faute SOAP `DroitsExpiresFault` dans SoapUI ; e-mails dans MailHog.

---

## 12. Questions probables (et réponses courtes)

- **Différence SOAP / REST ?** SOAP = protocole avec enveloppe XML, contrat strict (WSDL), fautes typées,
  WS-Security ; REST = style d'architecture sur HTTP, ressources + verbes, JSON, plus léger.
- **Pourquoi gRPC pour la télémétrie ?** Messages binaires compacts (Protobuf), HTTP/2 multiplexé et
  surtout le **streaming** : indispensable pour 1 mesure/s/patient et des alertes poussées.
- **Pourquoi GraphQL pour le tableau de bord ?** Données liées venant de plusieurs sources ; le client
  demande exactement ce qu'il affiche, en une requête, et reçoit les mises à jour par abonnement.
- **Comment le navigateur reçoit-il les alertes gRPC ?** L'orchestrateur est client gRPC (flux serveur) et
  les relaie en **Server-Sent Events** via la Gateway.
- **Que se passe-t-il si un service tombe ?** Disjoncteur + nouvelles tentatives + mode dégradé + file de
  rejeu ; démontrable en direct.
- **Comment suivre une alerte de bout en bout ?** Le `correlationId`, présent dans chaque appel et chaque journal.
- **Comment est sécurisé l'accès ?** Keycloak + JWT RS256 vérifié par JWKS, rôles contrôlés à la Gateway,
  WS-Security côté SOAP, signature HMAC des feuilles de soins.
- **Pourquoi Node.js et Python et pas Java ?** Les langages étaient libres ; les contrats sont la seule
  dépendance entre services (architecture polyglotte). Python pour gRPC + IA (scikit-learn).
- **Pourquoi une base par service ?** Indépendance des microservices : chacun évolue, se déploie et tombe
  en panne sans entraîner les autres.
- **Le score NEWS2 est-il médicalement validé ?** Non : version simplifiée, aide à la décision pour la
  démonstration, ne remplace pas le jugement clinique.
- **Pourquoi l'interface ne montre-t-elle pas les protocoles ?** Un soignant n'en a pas besoin ; la preuve
  technique est dans les contrats, les journaux et les tests.
