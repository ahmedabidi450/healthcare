/**
 * Clients des 4 services. Chaque appel propage le correlationId :
 *  - SOAP : en-tête HTTP X-Correlation-Id + referenceExterne de la feuille de soins ;
 *  - REST / GraphQL : en-tête HTTP X-Correlation-Id ;
 *  - gRPC : métadonnée x-correlation-id.
 * Les messages réellement échangés (enveloppes SOAP, requêtes HTTP) sont renvoyés pour la timeline.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import soap from 'soap';
import { ErreurMetier } from './resilience.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
export const CONFIG = {
  soapUrl: process.env.SOAP_URL || 'http://localhost:8081',
  restUrl: process.env.REST_URL || 'http://localhost:8082',
  graphqlUrl: process.env.GRAPHQL_URL || 'http://localhost:4000/graphql',
  grpcAdresse: process.env.GRPC_TELEMETRIE || 'localhost:50051',
  wsUser: process.env.SOAP_WS_USER || 'sahalink-orchestrateur',
  wsPassword: process.env.SOAP_WS_PASSWORD || 'ws-demo-2026',
  timeoutMs: Number(process.env.APPEL_TIMEOUT_MS || 2500),
};

// ------------------------------------------------------------------ SOAP
let clientSoap = null;
const masquer = (xml) => xml?.replace(/(<wsse:Password[^>]*>)[^<]*(<\/wsse:Password>)/, '$1••••••$2');

async function soapClient() {
  if (clientSoap) return clientSoap;
  const c = await soap.createClientAsync(`${CONFIG.soapUrl}/soap/dossier?wsdl`, {
    endpoint: `${CONFIG.soapUrl}/soap/dossier`, wsdl_options: { timeout: CONFIG.timeoutMs },
  });
  c.setSecurity(new soap.WSSecurity(CONFIG.wsUser, CONFIG.wsPassword, { passwordType: 'PasswordText', hasTimeStamp: false }));
  clientSoap = c;
  return c;
}

/** Appel SOAP. Les fautes métier déclarées dans le WSDL deviennent des ErreurMetier (pas des pannes). */
export async function appelSoap(operation, args, correlationId) {
  const c = await soapClient();
  try {
    const [resultat, , , xmlRequete] = await c[`${operation}Async`](args, { timeout: CONFIG.timeoutMs }, { 'X-Correlation-Id': correlationId });
    return { operation, resultat, xmlRequete: masquer(xmlRequete), xmlReponse: c.lastResponse };
  } catch (e) {
    const corps = typeof e.body === 'string' ? e.body : '';
    const faute = corps.match(/<(?:\w+:)?(PatientInconnuFault|DroitsExpiresFault|RequeteInvalideFault)\b/)?.[1];
    if (faute) {
      const message = corps.match(/<faultstring>([^<]*)<\/faultstring>/)?.[1] ?? faute;
      throw new ErreurMetier(message, { faute, xmlRequete: masquer(c.lastRequest), xmlReponse: corps });
    }
    if (e.response?.status === 401) clientSoap = null;
    throw e;
  }
}

// ------------------------------------------------------------------ REST et GraphQL
async function http(url, { methode = 'GET', corps, correlationId }) {
  const r = await fetch(url, {
    method: methode,
    headers: { 'content-type': 'application/json', 'x-correlation-id': correlationId },
    body: corps ? JSON.stringify(corps) : undefined,
    signal: AbortSignal.timeout(CONFIG.timeoutMs),
  });
  const reponse = r.status === 204 ? null : await r.json().catch(() => null);
  // 503 AUCUNE_AMBULANCE : le service a répondu, c'est une situation métier (pas une panne)
  if (r.status === 503 && reponse?.erreur?.code === 'AUCUNE_AMBULANCE') throw new ErreurMetier(reponse.erreur.message, { status: 503, code: 'AUCUNE_AMBULANCE' });
  if (r.status >= 500) throw new Error(`HTTP ${r.status} ${reponse?.erreur?.message ?? ''}`.trim());
  if (!r.ok) throw new ErreurMetier(reponse?.erreur?.message ?? `HTTP ${r.status}`, { status: r.status, reponse });
  return { status: r.status, reponse, requete: { methode, url: url.replace(CONFIG.restUrl, ''), corps } };
}

export const appelRest = (methode, chemin, corps, correlationId) => http(`${CONFIG.restUrl}${chemin}`, { methode, corps, correlationId });

export async function appelGraphql(query, variables, correlationId) {
  const { reponse } = await http(CONFIG.graphqlUrl, { methode: 'POST', corps: { query, variables }, correlationId });
  if (reponse?.errors?.length) {
    const msg = reponse.errors.map((e) => e.message).join(' ; ');
    if (reponse.errors.some((e) => ['BAD_USER_INPUT', 'NOT_FOUND', 'FORBIDDEN', 'GRAPHQL_VALIDATION_FAILED'].includes(e.extensions?.code))) throw new ErreurMetier(msg);
    throw new Error(msg);
  }
  return reponse.data;
}

// ------------------------------------------------------------------ gRPC
const PROTO = process.env.PROTO_PATH || path.resolve(ici, '../../telemetrie-grpc/proto/telemetrie.proto');
const def = protoLoader.loadSync(PROTO, { keepCase: false, longs: Number, enums: String, defaults: true });
const { TelemetrieService } = grpc.loadPackageDefinition(def).sahalink.telemetrie.v1;
export const stubGrpc = new TelemetrieService(CONFIG.grpcAdresse, grpc.credentials.createInsecure(), {
  'grpc.keepalive_time_ms': 20000, 'grpc.keepalive_permit_without_calls': 1,
});

export function appelGrpc(methode, requete, correlationId) {
  const meta = new grpc.Metadata();
  if (correlationId) meta.set('x-correlation-id', correlationId);
  return new Promise((ok, ko) => stubGrpc[methode](requete, meta, { deadline: Date.now() + CONFIG.timeoutMs }, (e, r) => {
    if (!e) return ok(r);
    if ([grpc.status.NOT_FOUND, grpc.status.INVALID_ARGUMENT].includes(e.code)) return ko(new ErreurMetier(e.details, { code: e.code }));
    ko(e);
  }));
}

/**
 * Ouvre un flux serveur gRPC (SAbonnerAlertes, SurveillerConstantes) avec reconnexion automatique.
 * Renvoie une fonction d'état { connecte }.
 */
export function fluxPermanent(methode, requete, surDonnee, nom) {
  const etat = { connecte: false, depuis: null, reconnexions: 0 };
  const ouvrir = () => {
    let relance = false;
    const flux = stubGrpc[methode](requete);
    flux.on('metadata', () => { etat.connecte = true; etat.depuis = new Date().toISOString(); });
    flux.on('data', (d) => { etat.connecte = true; surDonnee(d); });
    const relancer = (e) => {
      if (relance) return;
      relance = true;
      etat.connecte = false;
      etat.reconnexions++;
      if (e && e.code !== grpc.status.CANCELLED) {
        console.warn(JSON.stringify({ niveau: 'warn', service: 'orchestrateur-urgence', message: `flux gRPC ${nom} interrompu, reconnexion dans 3 s`, erreur: e.details || e.message }));
      }
      setTimeout(ouvrir, 3000);
    };
    flux.on('error', relancer);
    flux.on('end', () => relancer());
  };
  ouvrir();
  return etat;
}
