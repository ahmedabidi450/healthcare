import { creerApp } from './app.js';
import { chargerSeed, completerCreneaux, initialiser, pool } from './db.js';
import { journal } from './journal.js';
import { demarrerSimulation } from './simulation.js';

const PORT = Number(process.env.PORT || 8082);

await initialiser();
if (process.env.SIMULATION_MISSIONS === 'true') demarrerSimulation();
const serveur = creerApp().listen(PORT, () => journal.info(`portail patient REST à l'écoute sur le port ${PORT} — Swagger UI : /docs`));

// Les créneaux glissent : on complète l'horizon de 2 semaines toutes les heures
const seed = chargerSeed();
const minuterie = setInterval(() => completerCreneaux(seed).catch((e) => journal.error('créneaux', { erreur: e.message })), 3600e3);

function arreter() {
  clearInterval(minuterie);
  serveur.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', arreter);
process.on('SIGINT', arreter);
