/**
 * SahaLink — API Gateway : point d'entrée unique de la plateforme (Partie B).
 *
 *  - routage vers les microservices (table ROUTES, publiée sur /api/gateway/routes) ;
 *  - authentification (Keycloak ou JWT local) et contrôle d'accès par rôle ;
 *  - l'identité vérifiée est transmise aux services par en-têtes (X-User-Role, X-Patient-Id, ...),
 *    les mêmes en-têtes venant de l'extérieur sont supprimés ;
 *  - corrélation (X-Correlation-Id), CORS, en-têtes de sécurité, limitation des tentatives de connexion,
 *    santé consolidée et métriques Prometheus.
 */
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import client from 'prom-client';
import { controlerAcces, estPublic } from './acces.js';
import { comptesDemo, connecter, deconnecter, ErreurAuth, MODE, rafraichir, urlKeycloak, verifierJeton } from './auth.js';
import { inscrire } from './inscription.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const CIBLES = {
  rest: { url: process.env.REST_URL || 'http://localhost:8082', nom: 'Portail patient & rendez-vous', protocole: 'REST' },
  soap: { url: process.env.SOAP_URL || 'http://localhost:8081', nom: 'Dossier patient & assurance CNAM', protocole: 'SOAP' },
  graphql: { url: process.env.GRAPHQL_URL || 'http://localhost:4000', nom: 'Tableau de bord médical', protocole: 'GraphQL' },
  orchestrateur: { url: process.env.ORCHESTRATEUR_URL || 'http://localhost:8085', nom: 'Orchestrateur d\'urgence', protocole: 'Orchestration + SSE' },
};

/** Table de routage (documentation vivante, voir aussi README). */
export const ROUTES = [
  { chemins: ['/api/patients', '/api/rendez-vous', '/api/creneaux', '/api/medecins', '/api/ambulances'], cible: 'rest', acces: 'jeton' },
  { chemins: ['/docs', '/openapi.json', '/openapi.yaml'], cible: 'rest', acces: 'public' },
  { chemins: ['/soap'], cible: 'soap', acces: 'jeton (WSDL et XSD publics)' },
  { chemins: ['/graphql'], cible: 'graphql', acces: 'jeton (HTTP + WebSocket ?token=)', ws: true },
  { chemins: ['/schema.graphql'], cible: 'graphql', acces: 'public' },
  { chemins: ['/api/orchestration', '/api/demo'], cible: 'orchestrateur', acces: 'jeton' },
  { chemins: ['/flux'], cible: 'orchestrateur', acces: 'jeton (?token=, Server-Sent Events)' },
];

const journal = (niveau, message, d = {}) => console[niveau === 'error' ? 'error' : 'log'](JSON.stringify({ ts: new Date().toISOString(), niveau, service: 'api-gateway', message, ...d }));
const ENTETES_IDENTITE = ['x-user-role', 'x-user-id', 'x-patient-id', 'x-medecin-id', 'x-ambulance-id'];

// ------------------------------------------------------------------ métriques
const registre = new client.Registry();
registre.setDefaultLabels({ service: 'api-gateway' });
client.collectDefaultMetrics({ register: registre });
const histo = new client.Histogram({
  name: 'sahalink_gateway_requete_duree_secondes', help: 'Durée des requêtes par service cible', labelNames: ['cible', 'methode', 'statut'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5], registers: [registre],
});

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// ------------------------------------------------------------------ socle : corrélation, sécurité, CORS
const ORIGINES = (process.env.CORS_ORIGINS || 'http://localhost:4200,http://localhost:5173').split(',').map((s) => s.trim());
app.use(cors({ origin: ORIGINES, credentials: false, exposedHeaders: ['X-Correlation-Id', 'Location'], maxAge: 600 }));
app.use((req, res, next) => {
  const correlationId = req.get('x-correlation-id') || crypto.randomUUID();
  req.headers['x-correlation-id'] = correlationId;
  res.setHeader('X-Correlation-Id', correlationId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const cible = ROUTES.find((r) => r.chemins.some((c) => req.path === c || req.path.startsWith(`${c}/`)))?.cible ?? 'gateway';
  req.cible = cible;
  const fin = histo.startTimer({ cible, methode: req.method });
  const t0 = performance.now();
  res.on('finish', () => {
    fin({ statut: res.statusCode });
    if (req.path === '/health' || req.path === '/metrics') return;
    journal('info', 'requête', { correlationId, methode: req.method, chemin: req.path, cible, statut: res.statusCode, dureeMs: Math.round(performance.now() - t0), utilisateur: req.utilisateur?.identifiant });
  });
  next();
});

const repondreErreur = (res, status, code, message, details) => res.status(status).json({ erreur: { code, message, details, correlationId: res.getHeader('X-Correlation-Id') } });

// ------------------------------------------------------------------ authentification
const tentatives = new Map();
function limiterConnexions(req, res, next) {
  const t = tentatives.get(req.ip) ?? { n: 0, depuis: Date.now() };
  if (Date.now() - t.depuis > 60000) Object.assign(t, { n: 0, depuis: Date.now() });
  t.n++;
  tentatives.set(req.ip, t);
  if (t.n > 15) return repondreErreur(res, 429, 'TROP_DE_TENTATIVES', 'Trop de tentatives de connexion, réessayez dans une minute');
  next();
}

const auth = express.Router();
auth.use(express.json({ limit: '10kb' }));
auth.post('/login', limiterConnexions, async (req, res) => {
  try { res.json(await connecter(req.body?.identifiant, req.body?.motDePasse)); } catch (e) { erreurAuth(res, e); }
});
auth.post('/inscription', limiterConnexions, async (req, res) => {
  try { res.status(201).json(await inscrire(req.body, req.get('x-correlation-id'), journal)); } catch (e) { erreurAuth(res, e); }
});
auth.post('/rafraichir', async (req, res) => {
  try { res.json(await rafraichir(req.body?.jetonRafraichissement)); } catch (e) { erreurAuth(res, e); }
});
auth.post('/deconnexion', async (req, res) => {
  await deconnecter(req.body?.jetonRafraichissement);
  res.status(204).end();
});
auth.get('/comptes-demo', (req, res) => res.json(comptesDemo()));
auth.get('/config', (req, res) => res.json({ mode: MODE, emetteur: urlKeycloak() }));
auth.get('/moi', authentifier, (req, res) => res.json(req.utilisateur));
app.use('/api/auth', auth);

function erreurAuth(res, e) {
  if (e instanceof ErreurAuth) return repondreErreur(res, e.status, e.code, e.message, e.details);
  journal('error', 'erreur d\'authentification', { erreur: e.message });
  repondreErreur(res, 500, 'ERREUR_INTERNE', 'Erreur interne de la Gateway');
}

/** Jeton : en-tête Authorization, ou ?token= pour les flux (EventSource et WebSocket ne peuvent pas poser d'en-tête). */
function jetonDe(req) {
  const h = req.headers.authorization ?? '';
  if (h.startsWith('Bearer ')) return h.slice(7);
  const url = new URL(req.url, 'http://gateway');
  if (url.pathname.startsWith('/flux/') || url.pathname === '/graphql') return url.searchParams.get('token');
  return null;
}

function poserIdentite(req, u) {
  for (const h of ENTETES_IDENTITE) delete req.headers[h];
  req.headers['x-user-role'] = u.role;
  req.headers['x-user-id'] = u.identifiant;
  if (u.patientId) req.headers['x-patient-id'] = u.patientId;
  if (u.medecinId) req.headers['x-medecin-id'] = u.medecinId;
  if (u.ambulanceId) req.headers['x-ambulance-id'] = u.ambulanceId;
}

async function authentifier(req, res, next) {
  for (const h of ENTETES_IDENTITE) delete req.headers[h]; // jamais acceptés depuis l'extérieur
  try {
    const u = await verifierJeton(jetonDe(req));
    const chemin = new URL(req.originalUrl, 'http://gateway').pathname; // chemin complet, même dans un sous-routeur
    const refus = controlerAcces(u, req.method, chemin);
    if (refus) return repondreErreur(res, 403, 'ACCES_REFUSE', refus);
    req.utilisateur = u;
    poserIdentite(req, u);
    delete req.headers.authorization; // les services font confiance à la Gateway
    next();
  } catch (e) { erreurAuth(res, e); }
}

// ------------------------------------------------------------------ santé, routes, métriques
async function sonder(cle) {
  const c = CIBLES[cle];
  const t0 = Date.now();
  try {
    const r = await fetch(`${c.url}/health`, { signal: AbortSignal.timeout(2000) });
    const details = await r.json().catch(() => ({}));
    return { cle, service: c.nom, protocole: c.protocole, statut: r.ok ? 'UP' : 'DOWN', latenceMs: Date.now() - t0, details };
  } catch (e) {
    return { cle, service: c.nom, protocole: c.protocole, statut: 'DOWN', latenceMs: Date.now() - t0, erreur: e.cause?.code ?? e.message };
  }
}

app.get('/health', (req, res) => res.json({ service: 'api-gateway', statut: 'UP', authentification: MODE }));
app.get('/api/gateway/sante', async (req, res) => {
  const services = await Promise.all(Object.keys(CIBLES).map(sonder));
  // La télémétrie gRPC n'a pas d'interface HTTP : son état est celui des flux tenus par l'orchestrateur
  const orch = services.find((s) => s.cle === 'orchestrateur');
  services.push({
    cle: 'grpc', service: 'Télémétrie & alertes', protocole: 'gRPC',
    statut: orch?.details?.fluxGrpc?.alertes ? 'UP' : 'DOWN', latenceMs: null, details: { via: 'flux SAbonnerAlertes de l\'orchestrateur' },
  });
  if (MODE === 'keycloak') {
    const t0 = Date.now();
    const ok = await fetch(urlKeycloak(), { signal: AbortSignal.timeout(2000) }).then((r) => r.ok).catch(() => false);
    services.push({ cle: 'keycloak', service: 'Identités et rôles', protocole: 'OpenID Connect', statut: ok ? 'UP' : 'DOWN', latenceMs: Date.now() - t0 });
  }
  res.json({ statut: services.every((s) => s.statut === 'UP') ? 'OPERATIONNEL' : 'DEGRADE', horodatage: new Date().toISOString(), authentification: MODE, services });
});
app.get('/api/gateway/routes', (req, res) => res.json(ROUTES.map((r) => ({ ...r, cible: `${r.cible} (${CIBLES[r.cible].url})` }))));
app.get('/metrics', async (req, res) => res.type(registre.contentType).send(await registre.metrics()));

// Contrats publiés (WSDL/XSD, OpenAPI, SDL, .proto)
app.use('/contrats', express.static(process.env.CONTRATS_PATH || path.resolve(ici, '../../docs/contrats'), {
  setHeaders: (res, p) => { if (/\.(proto|graphql|yaml)$/.test(p)) res.setHeader('Content-Type', 'text/plain; charset=utf-8'); },
}));

// ------------------------------------------------------------------ routage vers les services
function proxy(cle, chemins, options = {}) {
  return createProxyMiddleware({
    target: CIBLES[cle].url,
    changeOrigin: true,
    pathFilter: chemins,
    proxyTimeout: options.flux ? 0 : 15000,
    timeout: options.flux ? 0 : 15000,
    ws: !!options.ws,
    on: {
      error: (err, req, res) => {
        if (res.writeHead && !res.headersSent) {
          res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erreur: { code: 'SERVICE_INDISPONIBLE', message: `${CIBLES[cle].nom} ne répond pas`, correlationId: req.headers['x-correlation-id'] } }));
        } else if (res.destroy) res.destroy();
      },
    },
  });
}

// Contrôle d'accès devant chaque route (les routes publiques passent sans jeton)
app.use((req, res, next) => {
  if (req.cible === 'gateway' || estPublic(req.method, req.path, req.query)) {
    for (const h of ENTETES_IDENTITE) delete req.headers[h];
    return next();
  }
  return authentifier(req, res, next);
});

const proxys = {
  rest: proxy('rest', ['/api/patients', '/api/rendez-vous', '/api/creneaux', '/api/medecins', '/api/ambulances', '/docs', '/openapi.json', '/openapi.yaml']),
  soap: proxy('soap', ['/soap']),
  graphql: proxy('graphql', ['/graphql', '/schema.graphql'], { ws: true }),
  orchestrateur: proxy('orchestrateur', ['/api/orchestration', '/api/demo']),
  flux: proxy('orchestrateur', ['/flux'], { flux: true }),
};
for (const p of Object.values(proxys)) app.use(p);
app.use((req, res) => repondreErreur(res, 404, 'ROUTE_INCONNUE', `${req.method} ${req.path} n'existe pas`));

const serveur = app.listen(PORT, () => journal('info', `Gateway à l'écoute sur le port ${PORT} (authentification : ${MODE})`));

// WebSocket (subscriptions GraphQL) : jeton vérifié avant de relayer la connexion
serveur.on('upgrade', async (req, socket, head) => {
  const url = new URL(req.url, 'http://gateway');
  if (url.pathname !== '/graphql') return socket.destroy();
  try {
    const u = await verifierJeton(url.searchParams.get('token'));
    if (controlerAcces(u, 'GET', '/graphql')) throw new ErreurAuth(403, 'ACCES_REFUSE', 'refusé');
    poserIdentite(req, u);
    proxys.graphql.upgrade(req, socket, head);
  } catch {
    socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    socket.destroy();
  }
});

function arreter() { serveur.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); }
process.on('SIGTERM', arreter);
process.on('SIGINT', arreter);
