# api-gateway — Point d'entrée unique (Partie B)

**Node.js (Express 5 + http-proxy-middleware)**. Le client web n'appelle que la Gateway ; seule la Gateway
(et le client web) est publiée hors du réseau Docker.

| | |
|---|---|
| Port | `8080` dans le conteneur ; port hôte `GATEWAY_PORT` (défaut 8080) |
| Authentification | Keycloak (`AUTH_MODE=keycloak`, défaut) ou repli JWT local (`AUTH_MODE=local`) |
| Santé consolidée | `GET /api/gateway/sante` — table de routage : `GET /api/gateway/routes` — métriques : `/metrics` |

## Table de routage

| Chemin | Service cible | Accès |
|---|---|---|
| `/api/auth/login`, `/rafraichir`, `/deconnexion`, `/comptes-demo`, `/config` | Gateway → Keycloak | public |
| `/api/auth/moi` | Gateway | jeton |
| `/api/patients/**`, `/api/rendez-vous/**`, `/api/creneaux`, `/api/medecins`, `/api/ambulances/**` | `portail-patient-rest:8082` | jeton |
| `/docs`, `/openapi.yaml`, `/openapi.json` | `portail-patient-rest:8082` | public (Swagger UI) |
| `/soap/dossier` (POST), `/soap/dossier?wsdl`, `/soap/dossier-assurance.xsd` | `dossier-assurance-soap:8081` | jeton ADMIN/MEDECIN (WSDL, XSD publics) |
| `/graphql` (HTTP + WebSocket), `/schema.graphql` | `dashboard-medical-graphql:4000` | jeton MEDECIN/ADMIN (`?token=` en WebSocket), SDL public |
| `/api/orchestration/**`, `/api/demo/**` | `orchestrateur-urgence:8085` | jeton |
| `/flux/alertes`, `/flux/constantes` | `orchestrateur-urgence:8085` (SSE) | jeton (`?token=`) |
| `/contrats/*` | fichiers statiques (WSDL, XSD, OpenAPI, SDL, .proto) | public |

## Sécurité

- **Keycloak** (realm `sahalink`, rôles `PATIENT`, `MEDECIN`, `ADMIN`, `AMBULANCIER`) : la Gateway échange
  identifiant / mot de passe contre un jeton (client public `sahalink-web`, Direct Access Grant), puis vérifie la signature
  RS256 de chaque jeton avec les clés publiques du realm (JWKS) et l'émetteur.
- **Contrôle d'accès par rôle** ([`src/acces.js`](src/acces.js)) : un patient n'accède qu'à `/api/patients/{son id}` et à ses rendez-vous ;
  l'ambulancier voit les missions et le flux d'alertes ; les pannes et scénarios sont réservés à l'administrateur ;
  la validation médicale (clôture) est réservée au médecin.
- **Propagation de l'identité** : `X-User-Role`, `X-User-Id`, `X-Patient-Id`, `X-Medecin-Id`, `X-Ambulance-Id` sont posés par la Gateway
  et **supprimés s'ils viennent du client** (pas d'usurpation possible).
- Flux SSE et WebSocket : le navigateur ne peut pas poser d'en-tête `Authorization`, le jeton passe en `?token=`.
- CORS limité aux origines du client (`CORS_ORIGINS`), limitation des tentatives de connexion, `X-Correlation-Id` sur chaque réponse.

## Développement local

```bash
npm install
KEYCLOAK_URL=http://localhost:8180 npm start     # ou AUTH_MODE=local npm start (sans Keycloak)
npm test                                         # règles d'accès
```
