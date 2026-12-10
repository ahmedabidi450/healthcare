# portail-patient-rest — Portail patient & rendez-vous (REST)

Service 2 de SahaLink, en **Node.js (Express 5) + PostgreSQL**.

| | |
|---|---|
| Port | `8082` (interne) — exposé via la Gateway `http://localhost:8080/api/...` |
| Contrat | [`openapi.yaml`](openapi.yaml) (OpenAPI 3.0.3) — Swagger UI : `http://localhost:8080/docs` |
| Base | PostgreSQL dédiée (`postgres-rest`), schéma [`db/schema.sql`](db/schema.sql), peuplée depuis `seed/donnees-demo.json` |
| Validation | Zod (erreurs 400 détaillées champ par champ) |

## Ressources

| Méthode + URI | Rôle | Codes |
|---|---|---|
| `GET /api/patients` | liste paginée (personnel) | 200, 403 |
| `GET` / `PUT /api/patients/{id}` | profil et coordonnées | 200, 400, 403, 404 |
| `GET /api/patients/{id}/ordonnances` | historique des prescriptions (paginé) | 200, 403, 404 |
| `GET /api/medecins`, `GET /api/creneaux?medecinId=&date=&service=` | médecins, créneaux libres sur 2 semaines | 200, 400 |
| `GET` / `POST /api/rendez-vous` | liste paginée, prise de rendez-vous | 200, **201 + Location**, 400, 404, **409 créneau pris** |
| `GET` / `PUT` / `DELETE /api/rendez-vous/{id}` | consulter, modifier, annuler (logique) | 200, **204**, 404, 409 |
| `POST /api/rendez-vous/urgence` | créneau d'urgence (orchestrateur) | 201, 403 |
| `GET /api/ambulances` | flotte | 200, 403 |
| `GET` / `POST /api/ambulances/missions` | missions (ambulance la plus proche) | 200 (déjà active), 201, 503 |
| `GET /api/ambulances/missions/{id}` | suivi | 200, 404 |
| `PATCH /api/ambulances/missions/{id}/statut` | ENGAGEE → SUR_PLACE → TRANSPORT → ARRIVEE_HOPITAL → CLOTUREE | 200, 409 |

Toutes les listes sont paginées : `?page=0&taille=20` → `{ contenu, page, taille, totalElements, totalPages }`.
Les réponses contiennent des liens `_links` (HATEOAS).

## Points notables

- **Double réservation impossible** : index unique partiel `(medecin_id, debut) WHERE statut <> 'ANNULE'` ;
  la violation est convertie en `409 CRENEAU_PRIS`, même en cas de requêtes simultanées.
- **Contrôle d'accès** : la Gateway transmet `X-User-Role` / `X-Patient-Id` / `X-Ambulance-Id` après vérification du jeton ;
  un patient ne voit que ses données, un ambulancier ne fait avancer que les missions de son équipage.
- **Corrélation** : `X-Correlation-Id` repris dans chaque ligne de journal JSON.
- Rendez-vous d'urgence : premier créneau libre sous 48 h dans le service du patient (médecin traitant à heure égale),
  sinon ouverture d'un créneau `URGENCE` supplémentaire.

## Développement local

```bash
docker run -d --name sahalink-pg-dev -e POSTGRES_DB=portail_patient -e POSTGRES_USER=rest -e POSTGRES_PASSWORD="$POSTGRES_REST_PASSWORD" -p 55432:5432 postgres:17-alpine
export PGPASSWORD="$POSTGRES_REST_PASSWORD"   # valeur de votre .env
npm install
npm start          # http://localhost:8082/docs
npm test           # 7 tests unitaires + 5 tests d'intégration (base requise)
```
