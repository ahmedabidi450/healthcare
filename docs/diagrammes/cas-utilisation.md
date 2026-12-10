# Cas d'utilisation

Mermaid n'a pas de diagramme UML de cas d'utilisation : on le représente par un graphe acteurs → cas.

```mermaid
flowchart LR
  P(["👤 Patient"])
  M(["👤 Médecin"])
  A(["👤 Agent administratif"])
  B(["👤 Équipe ambulance"])
  I(["⚙ Capteur IoT"])
  O(["⚙ Orchestrateur"])

  subgraph SahaLink
    UC1["Prendre, modifier, annuler un rendez-vous"]
    UC2["Consulter ses ordonnances"]
    UC3["Mettre à jour son profil"]
    UC4["Filtrer les patients (service, pathologie, risque)"]
    UC5["Consulter le dossier consolidé et les constantes en direct"]
    UC6["Recevoir et acquitter les alertes"]
    UC7["Valider et clôturer une intervention"]
    UC8["Vérifier les droits CNAM"]
    UC9["Émettre une feuille de soins certifiée"]
    UC10["Consulter l'historique et comparer deux prises en charge"]
    UC11["Suivre et faire avancer une mission"]
    UC12["Transmettre des mesures"]
    UC13["Prendre en charge une alerte critique (workflow)"]
    UC14["Lancer un scénario de démonstration, simuler une panne"]
  end

  P --> UC1 & UC2 & UC3
  M --> UC4 & UC5 & UC6 & UC7
  A --> UC8 & UC9 & UC10 & UC14
  B --> UC11 & UC6
  I --> UC12
  UC12 -. alerte CRITIQUE .-> UC13
  O --> UC13
  UC13 -. include .-> UC8
  UC13 -. include .-> UC11
  UC7 -. include .-> UC9
```

| Acteur | Rôle Keycloak | Protocoles touchés |
|---|---|---|
| Patient | `PATIENT` | REST |
| Médecin | `MEDECIN` | GraphQL, REST, SSE (flux gRPC relayés) |
| Agent administratif / facturation | `ADMIN` | SOAP, REST |
| Équipe ambulance | `AMBULANCIER` | REST, SSE |
| Capteur IoT (script) | — | gRPC |
