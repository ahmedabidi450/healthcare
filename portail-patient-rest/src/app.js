/**
 * Application Express du portail patient (séparée du démarrage pour les tests).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { requete } from './db.js';
import { gestionnaireErreurs } from './http.js';
import { contexte, journal } from './journal.js';
import { routeur as ambulances } from './routes/ambulances.js';
import { routeur as patients } from './routes/patients.js';
import { routeur as rendezVous } from './routes/rendezVous.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const openapiTexte = fs.readFileSync(path.resolve(ici, '../openapi.yaml'), 'utf8');
const openapi = YAML.parse(openapiTexte);

export function creerApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));

  // Corrélation : le correlationId reçu (Gateway / orchestrateur) suit la requête dans les journaux
  app.use((req, res, next) => {
    const correlationId = req.get('x-correlation-id') || req.get('x-request-id') || crypto.randomUUID();
    res.setHeader('X-Correlation-Id', correlationId);
    const t0 = process.hrtime.bigint();
    res.on('finish', () => {
      if (req.path === '/health') return;
      journal.info('requête', { methode: req.method, chemin: req.originalUrl, statut: res.statusCode, dureeMs: Number(process.hrtime.bigint() - t0) / 1e6 });
    });
    contexte.run({ correlationId }, next);
  });

  // Documentation OpenAPI (contrat) + Swagger UI
  app.get('/openapi.yaml', (req, res) => res.type('text/yaml').send(openapiTexte));
  app.get('/openapi.json', (req, res) => res.json(openapi));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: 'SahaLink — API REST portail patient' }));

  app.get('/health', async (req, res) => {
    try {
      await requete('SELECT 1');
      res.json({ service: 'portail-patient-rest', statut: 'UP', protocole: 'REST / OpenAPI 3', base: 'UP', uptimeSecondes: Math.floor(process.uptime()) });
    } catch {
      res.status(503).json({ service: 'portail-patient-rest', statut: 'DOWN', base: 'DOWN' });
    }
  });

  app.use('/api', patients, rendezVous, ambulances);
  app.use('/api', (req, res) => res.status(404).json({ erreur: { code: 'ROUTE_INCONNUE', message: `${req.method} ${req.originalUrl} n'existe pas` } }));
  app.use(gestionnaireErreurs);
  return app;
}
