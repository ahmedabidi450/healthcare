/**
 * SahaLink — Orchestrateur d'urgence (Partie A du projet).
 * Client des 4 services (gRPC, SOAP, REST, GraphQL), moteur du workflow d'urgence, relais temps réel (SSE).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { appelGrpc, CONFIG, fluxPermanent } from './clients.js';
import { journal } from './journal.js';
import { metriques, middlewareMetriques } from './metriques.js';
import { FluxSSE } from './sse.js';
import { Orchestrateur } from './workflow.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8085);
const seed = JSON.parse(fs.readFileSync(process.env.SEED_PATH || path.resolve(ici, '../../seed/donnees-demo.json'), 'utf8'));
const SCENARIOS = ['STABLE', 'TACHYCARDIE', 'DETRESSE_RESPIRATOIRE', 'CHUTE', 'ARRET_CARDIAQUE'];

const sse = new FluxSSE();
const orchestrateur = new Orchestrateur({
  seed,
  diffuser: (evenement, donnees) => sse.diffuser('alertes', evenement, donnees),
  config: { seuil: process.env.CIRCUIT_SEUIL_ECHECS, delaiMs: process.env.CIRCUIT_DELAI_REOUVERTURE_MS, tentatives: process.env.RETRY_TENTATIVES },
});

// ------------------------------------------------------------------ abonnements gRPC (flux serveur)
const alertesRecentes = [];
const fluxAlertes = fluxPermanent('SAbonnerAlertes', { abonne: 'orchestrateur-urgence', niveauMinimum: 'INFO' }, (a) => {
  const alerte = { ...a, patient: orchestrateur.patients.get(a.patientId)?.nom };
  alertesRecentes.unshift(alerte);
  if (alertesRecentes.length > 100) alertesRecentes.pop();
  metriques.alertes.inc({ niveau: a.niveau });
  sse.diffuser('alertes', 'alerte', alerte);
  const wf = orchestrateur.surAlerte(alerte);
  if (wf) metriques.workflows.inc({ declencheur: 'AUTOMATIQUE' });
}, 'SAbonnerAlertes');
const fluxConstantes = fluxPermanent('SurveillerConstantes', { abonne: 'orchestrateur-relais-sse' }, (m) => {
  sse.diffuser('constantes', 'mesure', { ...m, patient: orchestrateur.patients.get(m.patientId)?.nom });
}, 'SurveillerConstantes');
journal('info', `abonné aux flux gRPC SAbonnerAlertes et SurveillerConstantes (${CONFIG.grpcAdresse})`);
setInterval(() => orchestrateur.rejouer().catch(() => {}), 20000).unref();

// ------------------------------------------------------------------ HTTP
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20kb' }));
app.use(middlewareMetriques);

const identite = (req) => ({
  role: req.get('x-user-role') || 'SERVICE',
  utilisateur: req.get('x-user-id') || 'service',
  medecinId: req.get('x-medecin-id') || null,
});
const exiger = (...roles) => (req, res, next) => {
  const { role } = identite(req);
  if (role === 'SERVICE' || roles.includes(role)) return next();
  res.status(403).json({ erreur: { code: 'ACCES_REFUSE', message: 'Votre rôle ne permet pas cette action' } });
};
const erreur = (res, e) => res.status(e.status || (e.metier ? 422 : 502)).json({ erreur: { code: e.status === 404 ? 'INTROUVABLE' : e.status === 409 ? 'CONFLIT' : 'ERREUR', message: e.message } });

const api = express.Router();
api.get('/workflows', exiger('MEDECIN', 'ADMIN', 'AMBULANCIER'), (req, res) => {
  const { statut, patientId } = req.query;
  const limite = Math.min(Number(req.query.limite) || 30, 100);
  res.json(orchestrateur.workflows
    .filter((w) => (!statut || w.statut === statut) && (!patientId || w.patientId === patientId))
    .slice(0, limite)
    .map((w) => orchestrateur.resume(w)));
});
api.get('/workflows/:id', exiger('MEDECIN', 'ADMIN', 'AMBULANCIER'), (req, res) => {
  const wf = orchestrateur.workflows.find((w) => w.id === req.params.id || w.correlationId === req.params.id);
  return wf ? res.json(wf) : res.status(404).json({ erreur: { code: 'INTROUVABLE', message: 'Workflow introuvable' } });
});
api.post('/workflows', exiger('MEDECIN', 'ADMIN'), async (req, res) => {
  try {
    const wf = await orchestrateur.lancerManuellement(req.body?.patientId, identite(req).utilisateur);
    metriques.workflows.inc({ declencheur: 'MANUEL' });
    res.status(201).location(`/api/orchestration/workflows/${wf.id}`).json(wf);
  } catch (e) { erreur(res, e); }
});
api.post('/workflows/:id/cloture', exiger('MEDECIN'), async (req, res) => {
  try {
    const { medecinId, utilisateur } = identite(req);
    res.json(await orchestrateur.cloturer(req.params.id, { medecinId, utilisateur, commentaire: String(req.body?.commentaire ?? '').slice(0, 500) }));
  } catch (e) { erreur(res, e); }
});

api.get('/alertes', exiger('MEDECIN', 'ADMIN', 'AMBULANCIER'), (req, res) => res.json(alertesRecentes.slice(0, Math.min(Number(req.query.limite) || 50, 100))));
api.get('/constantes/:patientId', exiger('MEDECIN', 'ADMIN'), async (req, res) => {
  try {
    res.json((await appelGrpc('DernieresMesures', { patientId: req.params.patientId, limite: Math.min(Number(req.query.limite) || 60, 300) })).mesures);
  } catch (e) { erreur(res, e.metier ? Object.assign(e, { status: 404 }) : e); }
});
api.get('/capteurs', exiger('MEDECIN', 'ADMIN'), async (req, res) => {
  try { res.json((await appelGrpc('ListerCapteurs', {})).capteurs); } catch (e) { erreur(res, e); }
});

api.get('/config', (req, res) => res.json({ modeAuto: orchestrateur.modeAuto, antiRebondMs: orchestrateur.antiRebondMs }));
api.put('/config', exiger('ADMIN'), (req, res) => {
  if (typeof req.body?.modeAuto !== 'boolean') return res.status(400).json({ erreur: { code: 'VALIDATION', message: 'modeAuto (booléen) attendu' } });
  orchestrateur.modeAuto = req.body.modeAuto;
  journal('info', `mode automatique ${orchestrateur.modeAuto ? 'activé' : 'désactivé'}`);
  res.json({ modeAuto: orchestrateur.modeAuto, antiRebondMs: orchestrateur.antiRebondMs });
});

api.get('/resilience', exiger('MEDECIN', 'ADMIN'), (req, res) => res.json(orchestrateur.etatResilience()));
api.put('/resilience/pannes/:service', exiger('ADMIN'), (req, res) => {
  const d = orchestrateur.disjoncteurs[req.params.service];
  if (!d) return res.status(404).json({ erreur: { code: 'INTROUVABLE', message: 'Services : soap, rest, graphql' } });
  d.panneSimulee = !!req.body?.active;
  journal('warn', `panne simulée ${d.panneSimulee ? 'activée' : 'levée'} sur ${d.service}`);
  sse.diffuser('alertes', 'resilience', orchestrateur.etatResilience());
  res.json(d.etatPublic());
});
api.post('/resilience/rejeu', exiger('MEDECIN', 'ADMIN'), async (req, res) => res.json(await orchestrateur.rejouer()));
app.use('/api/orchestration', api);

// Scénarios de démonstration (« notre touche » 7.5) : relayés au capteur via gRPC DeclencherScenario
const demo = express.Router();
demo.get('/scenarios', (req, res) => res.json(SCENARIOS));
demo.post('/scenarios', exiger('ADMIN'), async (req, res) => {
  const { patientId, scenario, dureeSecondes = 40 } = req.body ?? {};
  if (!SCENARIOS.includes(scenario)) return res.status(400).json({ erreur: { code: 'VALIDATION', message: `Scénarios : ${SCENARIOS.join(', ')}` } });
  try {
    const r = await appelGrpc('DeclencherScenario', { patientId, scenario, dureeSecondes: Number(dureeSecondes) });
    if (!r.accepte) return res.status(409).json({ erreur: { code: 'CAPTEUR_DECONNECTE', message: r.message } });
    journal('info', `scénario ${scenario} lancé pour ${patientId}`);
    res.status(202).json(r);
  } catch (e) { erreur(res, e.metier ? Object.assign(e, { status: 404 }) : e); }
});
app.use('/api/demo', demo);

// Flux temps réel (SSE)
app.get('/flux/alertes', (req, res) => {
  const client = sse.ouvrir(req, res, 'alertes');
  sse.envoyer(client, 'instantane', { alertes: alertesRecentes.slice(0, 30), workflows: orchestrateur.workflows.slice(0, 20).map((w) => orchestrateur.resume(w)), resilience: orchestrateur.etatResilience() });
});
app.get('/flux/constantes', (req, res) => {
  const ids = String(req.query.patientId ?? '').split(',').filter(Boolean);
  sse.ouvrir(req, res, 'constantes', (m) => !ids.length || ids.includes(m.patientId));
});

app.get('/metrics', async (req, res) => {
  metriques.clientsSse.set(sse.nombre());
  res.type(metriques.registre.contentType).send(await metriques.registre.metrics());
});
app.get('/health', (req, res) => res.json({
  service: 'orchestrateur-urgence', statut: 'UP', protocole: 'Orchestration (gRPC + SOAP + REST + GraphQL) + SSE',
  fluxGrpc: { alertes: fluxAlertes.connecte, constantes: fluxConstantes.connecte },
  modeAuto: orchestrateur.modeAuto, workflows: orchestrateur.workflows.length, fileRejeu: orchestrateur.fileRejeu.length,
  disjoncteurs: Object.fromEntries(Object.entries(orchestrateur.disjoncteurs).map(([k, d]) => [k, d.etat])),
  clientsSse: sse.nombre(), uptimeSecondes: Math.floor(process.uptime()),
}));

const serveur = app.listen(PORT, () => journal('info', `orchestrateur à l'écoute sur le port ${PORT}`));
function arreter() { serveur.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); }
process.on('SIGTERM', arreter);
process.on('SIGINT', arreter);
