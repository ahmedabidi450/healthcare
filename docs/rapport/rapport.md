# Rapport technique — SahaLink, plateforme Smart Healthcare

Projet de Service Oriented Computing — 3e année ING GINF — 2026–2027
*Brouillon à compléter par l'équipe (introduction personnelle, répartition du travail, conclusion).*

---

## 1. Contexte et objectifs

Les systèmes de santé sont hétérogènes : dossiers et assurance en SOAP (systèmes institutionnels normés), portail patient
en REST, tableaux de bord en GraphQL, télémétrie IoT en gRPC (faible latence). SahaLink fait coopérer ces quatre mondes
pour un hôpital fictif, l'Hôpital Universitaire Nour, et ses patients suivis à domicile.

Objectifs du sujet : quatre services (un par protocole), un service intégrateur qui orchestre un processus métier
(Partie A), une architecture microservices avec API Gateway et client web unique, un Dockerfile par service (Partie B),
et la documentation des contrats (WSDL, OpenAPI, SDL, .proto).

## 2. Périmètre fonctionnel et acteurs

| Acteur | Besoins couverts |
|---|---|
| Patient | Prendre, déplacer, annuler un rendez-vous ; consulter ses ordonnances ; mettre à jour ses coordonnées |
| Médecin | Suivre ses patients par niveau de risque ; dossier consolidé avec constantes en direct ; alertes ; valider les interventions |
| Agent administratif | Droits CNAM, feuilles de soins certifiées, historique, comparaison de prises en charge |
| Équipe ambulance | Recevoir et faire avancer ses missions |
| Capteur IoT (script) | Transmettre fréquence cardiaque, SpO2, fréquence respiratoire, tension, température, chute |

Hors périmètre : vraie CNAM, vrais capteurs, paiement, application mobile. Données entièrement fictives.

## 3. Architecture

Voir [`docs/diagrammes/architecture.md`](../diagrammes/architecture.md). Principes :

- **Point d'entrée unique** : le navigateur n'appelle que la Gateway ; les services ne sont pas publiés.
- **Une base par service**, aucun accès croisé ; l'identifiant patient (172386110…) est le seul lien entre services.
- **Contract-first** : les quatre contrats ont été écrits avant le code ; ils sont la seule dépendance entre services.
- **Polyglotte** : Node.js (SOAP, REST, GraphQL, orchestrateur, Gateway) et Python (gRPC).
- **Sécurité** : Keycloak (OpenID Connect), jetons RS256 vérifiés par la Gateway, rôles propagés aux services par en-têtes
  (supprimés s'ils viennent du client), WS-Security entre l'orchestrateur et le service SOAP.

### Choix technologiques

| Composant | Technologie | Justification |
|---|---|---|
| SOAP | Node.js, module `soap`, PostgreSQL | WSDL 1.1 document/literal, fautes typées, WS-Security |
| REST | Node.js, Express 5, Zod, PostgreSQL | validation déclarative, unicité des créneaux garantie en base |
| GraphQL | Apollo Server 5, graphql-ws, MongoDB | requêtes à la demande, subscriptions WebSocket, documents souples (fiches) |
| gRPC | Python, grpcio (asyncio) | les quatre modes de streaming, protocole de santé standard, IA (scikit-learn) |
| Orchestrateur | Node.js | clients des 4 protocoles dans un même processus, relais SSE |
| Gateway | Node.js, http-proxy-middleware, jose | routage HTTP + WebSocket + SSE, vérification JWKS |
| Client | React, TypeScript, Vite, Tailwind, shadcn/ui, TanStack Query | voir [`client-web/README.md`](../../client-web/README.md) |

Le cahier des charges proposait Java/Spring ; les langages étant libres, nous avons privilégié la couverture fonctionnelle
et la rapidité de démarrage (images légères, démarrage complet en environ une minute après le premier build).

## 4. Les contrats

| Service | Contrat | Points notables |
|---|---|---|
| SOAP | [`dossier-assurance.wsdl`](../contrats/dossier-assurance.wsdl) + [`dossier-assurance.xsd`](../contrats/dossier-assurance.xsd) | 6 opérations ; types restreints (identifiant `P-[0-9]{4}`, lettres-clés énumérées) ; fautes `PatientInconnuFault`, `DroitsExpiresFault`, `RequeteInvalideFault` |
| REST | [`openapi.yaml`](../contrats/openapi.yaml) | 15 opérations, pagination uniforme, schéma d'erreur commun, codes 201/204/400/403/404/409/503 |
| GraphQL | [`schema.graphql`](../contrats/schema.graphql) | 7 types métier dont `Soin` et `Service`, filtres, 4 mutations, 2 subscriptions |
| gRPC | [`telemetrie.proto`](../contrats/telemetrie.proto) | 8 RPC couvrant unaire, flux client, flux serveur et bidirectionnel ; niveaux INFO / ALERTE / CRITIQUE |

### Règles métier CNAM (simulées)

Lettres-clés C, CS, K, B, Z, AMI, FU (valeurs fictives) ; taux de 100 % pour une affection de longue durée (APCI),
80 % en filières publique et privée, 50 % en système de remboursement ; plafond annuel hors ALD ; feuilles signées en HMAC-SHA256.

## 5. Le processus métier (Partie A)

Voir le [diagramme de séquence](../diagrammes/sequence-workflow.md).

1. **gRPC** — l'orchestrateur est abonné à `SAbonnerAlertes` ; une alerte CRITIQUE arrive (ex. SpO2 84 %).
2. **Triage** — pire NEWS2 des dix dernières mesures (`DernieresMesures`) : 5–6 → rendez-vous d'urgence ; ≥ 7 ou événement
   majeur (arrêt cardiaque, chute, trouble de conscience) → ambulance.
3. **SOAP** — dossier, historique, droits CNAM. Droits expirés ou service en panne : la prise en charge continue
   avec la mention « couverture à régulariser ».
4. **REST** — `POST /api/rendez-vous/urgence` (premier créneau sous 48 h) ou `POST /api/ambulances/missions` (ambulance la plus proche).
5. **GraphQL** — `creerFicheIntervention` ; la fiche apparaît chez le médecin.
6. **Temps réel** — événement SSE : bandeau rouge et son sur les tableaux de bord ; e-mail simulé aux proches.
7. **Clôture** — après validation du médecin, `emettreFeuilleDeSoins` puis `mettreAJourStatutFiche(CLOTUREE)`.

Un `correlationId` suit chaque alerte de bout en bout : en-têtes HTTP, métadonnée gRPC, référence de la feuille SOAP,
champs des ressources REST et GraphQL, journaux JSON. Délai mesuré de l'alerte à la notification : 0,2 à 1,2 s.

### Résilience

Disjoncteur par service (ouvert après 3 échecs, essai après 15 s), nouvelles tentatives avec attente exponentielle,
erreurs métier distinguées des pannes, file de rejeu automatique, injection de pannes depuis l'interface.

## 6. Le client web

Une navigation dédiée par rôle, des états de chargement, vide, succès et erreur sur chaque écran, des formulaires validés
(React Hook Form + Zod), le temps réel par SSE et un « rail des protocoles » qui rend visible l'orchestration.

| | |
|---|---|
| ![Connexion](captures/01-connexion.png) | ![Portail patient](captures/02-portail-patient.png) |
| ![Dossier patient](captures/03-dossier-patient.png) | ![Surveillance et bandeau d'urgence](captures/04-surveillance-urgence.png) |
| ![Timeline d'une intervention](captures/05-intervention-timeline.png) | ![Facturation CNAM](captures/06-facturation-cnam.png) |
| ![Résilience](captures/07-resilience.png) | ![Mobile](captures/08-mobile.png) |

## 7. Déploiement

`docker compose up --build` lance 13 conteneurs (+ 2 en observabilité) : 3 bases, Keycloak, 4 services, le capteur simulé,
l'orchestrateur, la Gateway, le client et MailHog. Images multi-stage, healthchecks partout, démarrage ordonné par
`depends_on: condition: service_healthy`, configuration par `.env`. Seuls la Gateway et le client sont publiés.

## 8. Tests et qualité

| Niveau | Outils | Résultat |
|---|---|---|
| Unitaires | pytest, `node:test` | règles cliniques, CNAM, créneaux, triage, disjoncteur, accès |
| Intégration | PostgreSQL réel, vrai client SOAP, GraphQL + WebSocket | tous verts |
| API | Postman / newman | 46 requêtes, 58 assertions, 0 échec |
| Bout en bout | script Node.js, Playwright (deux navigateurs) | scénario complet vérifié dans chaque service |
| Interface | audit Web Interface Guidelines, parcours des 4 rôles | aucune erreur console, pas de débordement mobile |

## 9. Limites et perspectives

- État en mémoire pour la télémétrie et l'orchestrateur ; perspective : Redis pour les mesures, base pour les workflows.
- Keycloak en mode développement ; perspective : base dédiée, HTTPS, rotation des secrets.
- Score et seuils simplifiés ; perspective : validation clinique, seuils personnalisés par patient.
- Perspective : application mobile pour l'équipe ambulance (position GPS réelle).

## 10. Conclusion

*À rédiger par l'équipe.*
