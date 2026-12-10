# dashboard-medical-graphql — Tableau de bord médical & consolidation (GraphQL)

Service 3 de SahaLink, en **Node.js : Apollo Server 5 + MongoDB (Mongoose)**, client gRPC de la télémétrie.

| | |
|---|---|
| Port | `4000` (interne) — via la Gateway : `POST http://localhost:8080/graphql` |
| Contrat | [`schema.graphql`](schema.graphql) (SDL) — aussi servi sur `/schema.graphql` |
| Subscriptions | WebSocket `ws://localhost:8080/graphql` (protocole `graphql-transport-ws`) |
| Explorateur | Apollo Sandbox intégré : ouvrir `http://localhost:4000/graphql` dans un navigateur (développement) |
| Base | MongoDB dédiée : patients (profil clinique), services, médecins, soins, constantes saisies, fiches d'intervention |

## Ce que le service consolide

| Donnée | Source |
|---|---|
| Profil clinique, traitements, historique de soins, fiches d'intervention | MongoDB (ce service) |
| Dernières constantes, capteur connecté | gRPC `DernieresMesures`, `ListerCapteurs` (unaires) |
| Alertes en direct | gRPC `SAbonnerAlertes` (flux serveur) → subscription `alerteRecue` |

Si la télémétrie est indisponible, la requête réussit quand même et la réponse contient
`extensions.sourcesIndisponibles: ["telemetrie-grpc"]`.

## Opérations

- **Queries** : `patient(id)` (profil + dernières constantes + alertes récentes + traitement en une requête),
  `patients(filtre: {service, pathologie, niveauRisque, recherche})` (triés par risque), `historiqueSoins(patientId, depuis, limite)`,
  `fichesIntervention(statut)`, `ficheIntervention(id)`, `services`, `medecins`, `alertes`, `statistiques`.
- **Mutations** : `creerFicheIntervention(input)`, `mettreAJourStatutFiche(id, statut, details)`, `enregistrerConstantes(input)`, `acquitterAlerte(id)`.
- **Subscriptions** : `alerteRecue(niveauMinimum)`, `ficheMiseAJour`.

Le niveau de risque vient du NEWS2 simplifié : 0–4 FAIBLE, 5–6 MOYEN, ≥ 7 ÉLEVÉ (une mesure CRITIQUE, ex. chute, classe en ÉLEVÉ).
Les champs coûteux sont résolus à la demande et les appels gRPC sont mémoïsés par requête.

## Exemple

```graphql
query FichePatient {
  patient(id: "134751389") {
    nom age service { nom } pathologies niveauRisque scoreNews2
    traitements { medicament dosage frequence }
    dernieresConstantes(limite: 30) { horodatage frequenceCardiaque spo2 }
    alertesRecentes(limite: 5) { niveau type valeur horodatage }
  }
}
```

## Développement local

```bash
docker run -d --name sahalink-mongo-dev -p 27018:27017 mongo:8
npm install
npm start      # nécessite aussi le service gRPC sur localhost:50051 pour les constantes
npm test       # 6 tests unitaires + 7 tests d'intégration (dont une subscription WebSocket)
```
