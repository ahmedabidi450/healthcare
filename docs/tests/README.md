# Tests

Toutes les requêtes passent par l'API Gateway (`http://localhost:8080` par défaut).

## Postman — [`SahaLink.postman_collection.json`](SahaLink.postman_collection.json)

46 requêtes et 58 assertions, organisées par service : Gateway, REST (patient), REST (urgences, ambulances),
GraphQL, SOAP (dont les fautes `PatientInconnuFault` et `DroitsExpiresFault`), orchestration.
Chaque dossier commence par une connexion qui enregistre le jeton dans la variable `jeton`.

```bash
npx newman run docs/tests/SahaLink.postman_collection.json --env-var motDePasse=<DEMO_PASSWORD de .env>   # Gateway sur 8080
npx newman run docs/tests/SahaLink.postman_collection.json --env-var motDePasse=<DEMO_PASSWORD de .env> --env-var baseUrl=http://localhost:8088
```

Régénérer la collection : `python docs/tests/generer_postman.py`.

## SoapUI — [`SahaLink-soapui-project.xml`](SahaLink-soapui-project.xml)

Projet SoapUI 5 : interface chargée depuis `http://localhost:8080/soap/dossier?wsdl`, une requête par opération
et les cas de fautes. La Gateway exige un jeton : renseigner la propriété de projet `jeton` avec la valeur
renvoyée par `POST /api/auth/login` (compte `admin.facturation`). Pour une autre adresse :
`python docs/tests/generer_soapui.py http://localhost:8088`.

> Le fichier est généré et validé comme XML ; il n'a pas été ouvert dans SoapUI pendant le développement.
> Les mêmes enveloppes sont vérifiées automatiquement par la collection Postman et les tests du service SOAP.
> En cas de souci d'import : SoapUI → *New SOAP Project* → WSDL `http://localhost:8080/soap/dossier?wsdl`.

## Bout en bout — [`scenario-bout-en-bout.mjs`](scenario-bout-en-bout.mjs)

```bash
node docs/tests/scenario-bout-en-bout.mjs http://localhost:8080 155765080
```

Lance « détresse respiratoire » sur un capteur, attend le workflow automatique, vérifie l'enchaînement des 4 protocoles,
le délai alerte → notification (< 2 s), la clôture avec feuille de soins, puis la cohérence dans chaque service
(mission REST avec le même `correlationId`, fiche GraphQL clôturée, feuille présente dans l'historique SOAP).

## Tests par service

| Service | Commande | Contenu |
|---|---|---|
| telemetrie-grpc | `python -m pytest -q tests` | NEWS2, seuils INFO/ALERTE/CRITIQUE, échelle BPCO, déduplication |
| portail-patient-rest | `npm test` (PostgreSQL requis pour l'intégration) | créneaux, distances, transitions de mission, simulation ; API : 201/400/403/404/409/204 |
| dossier-assurance-soap | `npm test` (service démarré pour l'intégration) | taux CNAM, plafond, signature ; vrai client SOAP sur les 6 opérations et les fautes |
| dashboard-medical-graphql | `npm test` (service démarré pour l'intégration) | risque, fusion des constantes ; queries, mutations, subscription WebSocket |
| orchestrateur-urgence | `npm test` | triage, disjoncteur (ouverture, demi-ouverture, erreurs métier) |
| api-gateway | `npm test` | règles d'accès par rôle |
