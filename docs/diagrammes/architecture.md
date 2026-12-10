# Architecture microservices — SahaLink

Le navigateur n'a qu'une adresse : l'API Gateway. Seuls la Gateway et le client web sont publiés ; tous les services
vivent sur le réseau Docker privé `sahalink`, chacun avec sa propre base.

```mermaid
flowchart LR
  subgraph Navigateur
    WEB["Client web React<br/>(nginx :4200)"]
  end

  subgraph Docker["Réseau Docker privé « sahalink »"]
    GW["API Gateway<br/>Node.js :8080<br/>routage · JWT · rôles · CORS"]
    KC["Keycloak<br/>realm sahalink<br/>4 rôles"]

    subgraph Services
      REST["portail-patient-rest<br/>REST · Node.js :8082"]
      SOAP["dossier-assurance-soap<br/>SOAP · Node.js :8081"]
      GQL["dashboard-medical-graphql<br/>GraphQL · Apollo :4000"]
      GRPC["telemetrie-grpc<br/>gRPC · Python :50051"]
    end

    ORCH["orchestrateur-urgence<br/>Node.js :8085<br/>workflow · triage · SSE"]
    CAPT["capteur-simule<br/>(IoT, Python)"]

    PGR[("PostgreSQL<br/>portail")]
    PGS[("PostgreSQL<br/>dossier CNAM")]
    MDB[("MongoDB<br/>tableau de bord")]
    MAIL["MailHog<br/>(e-mails simulés)"]
  end

  WEB -- "HTTPS JSON / XML · SSE · WebSocket" --> GW
  GW -- "OIDC : jeton + JWKS" --> KC
  GW -- "/api/patients, /api/rendez-vous, …" --> REST
  GW -- "/soap/dossier" --> SOAP
  GW -- "/graphql (HTTP + WS)" --> GQL
  GW -- "/api/orchestration, /flux/*" --> ORCH

  CAPT -- "PiloterCapteur (bidirectionnel)" --> GRPC
  GRPC -- "SAbonnerAlertes, SurveillerConstantes (flux serveur)" --> ORCH
  GRPC -- "SAbonnerAlertes, DernieresMesures" --> GQL
  ORCH -- "SOAP + WS-Security" --> SOAP
  ORCH -- "REST" --> REST
  ORCH -- "GraphQL (mutations)" --> GQL
  ORCH -- "SMTP" --> MAIL

  REST --- PGR
  SOAP --- PGS
  GQL --- MDB
```

## Pourquoi ces choix

| Choix | Raison |
|---|---|
| Une seule porte d'entrée (Gateway) | Sécurité centralisée (jeton, rôles, CORS), une seule URL pour le client, services non exposés. |
| Une base par service | Indépendance des services : aucun service ne lit la base d'un autre ; chacun est propriétaire de ses entités. |
| gRPC réservé aux échanges internes | Un navigateur ne parle pas gRPC natif (HTTP/2 binaire) : l'orchestrateur est client des flux gRPC et les relaie en **SSE**. |
| Stack polyglotte (Node.js + Python) | Montre l'interopérabilité : les contrats (`.proto`, WSDL/XSD, SDL, OpenAPI) sont la seule dépendance entre services. |
| Keycloak | Gestion standard des identités (OpenID Connect) ; la Gateway vérifie la signature RS256 des jetons avec les clés publiques du realm. |

## Propriété des données

| Service | Base | Entités |
|---|---|---|
| SOAP `dossier-assurance` | PostgreSQL | Assuré (identité, CNAM, ALD), nomenclature, FeuilleDeSoins, LigneFeuille, Séjour |
| REST `portail-patient` | PostgreSQL | Patient (coordonnées), Médecin, Créneau, RendezVous, Ordonnance, Ambulance, Mission |
| GraphQL `dashboard-medical` | MongoDB | ServiceHospitalier, profil clinique, Traitement, Soin, ConstanteSaisie, FicheIntervention |
| gRPC `telemetrie` | mémoire | Mesure (5 min glissantes), Alerte |
| Orchestrateur | mémoire | Workflow, étapes, file de rejeu |
| Keycloak | interne | Utilisateurs, rôles |

L'identifiant patient `172386110…218806153` est commun à tous les services ; chaque service peuple sa base depuis `seed/donnees-demo.json`.
