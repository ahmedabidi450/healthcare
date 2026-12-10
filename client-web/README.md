# client-web — Client web SahaLink (React)

Client web unique de la plateforme. **Il n'appelle que l'API Gateway** (`VITE_API_URL`), jamais un service directement.

| | |
|---|---|
| Pile | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui (Radix), Lucide, Recharts, TanStack Query, React Router, React Hook Form, Zod |
| Port | `4200` (nginx, Docker) — `5173` en développement (`npm run dev`) |
| Configuration | `VITE_API_URL` (défaut `http://localhost:8080`), intégrée au build |

## Modules et rôles
s
| Rôle (compte de démo) | Navigation | Services utilisés via la Gateway |
|---|---|---|
| Patient (`najet.belkhiria`) | Accueil, mes rendez-vous (modifier / annuler), prendre rendez-vous, ordonnances, profil | REST |
| Médecin (`dr.chaabane`, `dr.saadaoui`) | Vue d'ensemble, patients (filtres service / pathologie / risque), dossier consolidé avec constantes en direct, surveillance, interventions (validation et clôture) | GraphQL, SSE, REST (orchestrateur) |
| Équipe ambulance (`ambulancier.nour1`) | Mes missions (avancement du statut), surveillance | REST, SSE |
| Administration (`admin.facturation`) | État de la plateforme, assurance CNAM (droits, feuilles de soins, historique, comparaison), scénarios de démo, pannes et résilience | SOAP (vraies enveloppes XML), REST, orchestrateur |

Mot de passe des comptes de démonstration : variable `DEMO_PASSWORD` du fichier `.env` (généré par `node scripts/generer-env.mjs`).

## Système de design

- **Couleurs** : navy `#0C1B33` (navigation), bleu médical `#1D5BD6` (actions), sarcelle `#0E9384` (télémétrie, état stable),
  ambre (ALERTE) et **rouge réservé au CRITIQUE** (`#C8202E`). Jetons dans [`src/index.css`](src/index.css).
- **Typographie** : Atkinson Hyperlegible Next (Braille Institute), chiffres tabulaires pour les constantes et montants.
- **Signature** : le « rail des protocoles » ([`src/components/protocol-rail.tsx`](src/components/protocol-rail.tsx)) retrace
  chaque intervention étape par étape (gRPC → triage → SOAP → REST → GraphQL → SSE), avec durées et messages échangés.
- Composants partagés : états de chargement / vide / erreur ([`etats.tsx`](src/components/etats.tsx)), badges cliniques
  ([`statut.tsx`](src/components/statut.tsx)), constantes et graphique ([`vitals.tsx`](src/components/vitals.tsx)).

## Temps réel

Une connexion SSE `/flux/alertes` par session (alertes, workflows, bandeau rouge + signal sonore, résilience) et
`/flux/constantes` pour les graphiques. Le navigateur ne parle jamais gRPC : l'orchestrateur relaie les flux gRPC en SSE.
Le jeton passe en `?token=` (EventSource ne peut pas poser d'en-tête) et est renouvelé à chaque reconnexion.

## Qualité

- Chaque page charge à la demande (routes `lazy`) ; erreurs d'API normalisées (code, message, référence de corrélation).
- Accessibilité : navigation au clavier, lien d'évitement, focus visible, libellés de formulaires, états annoncés
  (`role="alert"` pour l'urgence), couleur jamais seule porteuse d'information, `prefers-reduced-motion` respecté.
- Filtres dans l'URL (patients, interventions), confirmation avant de quitter un formulaire modifié.
- Vérifié avec Playwright : parcours des 4 rôles sans erreur console, scénario complet admin → médecin dans deux navigateurs.

## Développement

```bash
npm install
echo "VITE_API_URL=http://localhost:8080" > .env.local   # adresse de la Gateway
npm run dev          # http://localhost:5173
npm run build        # contrôle TypeScript + build de production
npm run lint
```
