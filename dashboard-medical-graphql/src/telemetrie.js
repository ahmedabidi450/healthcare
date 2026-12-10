/**
 * Client gRPC du service de télémétrie :
 *  - DernieresMesures (unaire) pour les constantes du tableau de bord ;
 *  - SAbonnerAlertes (flux serveur) pour alimenter la subscription GraphQL `alerteRecue` ;
 *  - ListerCapteurs, AcquitterAlerte (unaires).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { versAlerte } from './risque.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const PROTO = process.env.PROTO_PATH || path.resolve(ici, '../../telemetrie-grpc/proto/telemetrie.proto');
const ADRESSE = process.env.GRPC_TELEMETRIE || 'localhost:50051';
const DELAI_MS = 1500;

const definition = protoLoader.loadSync(PROTO, { keepCase: false, longs: Number, enums: String, defaults: true });
const { TelemetrieService } = grpc.loadPackageDefinition(definition).sahalink.telemetrie.v1;
const stub = new TelemetrieService(ADRESSE, grpc.credentials.createInsecure());

const echeance = () => ({ deadline: Date.now() + DELAI_MS });
const appel = (methode, requete) => new Promise((ok, ko) => stub[methode](requete, echeance(), (e, r) => (e ? ko(e) : ok(r))));

export const dernieresMesures = async (patientId, limite = 30) => (await appel('DernieresMesures', { patientId, limite })).mesures;
export const listerCapteurs = async () => (await appel('ListerCapteurs', {})).capteurs;
export const acquitterAlerte = (alerteId, par) => appel('AcquitterAlerte', { alerteId, par });

/** Mémoire des alertes reçues (vue consolidée ; la source de vérité reste le service gRPC). */
export const alertesRecentes = [];
const MAX_ALERTES = 300;

/**
 * S'abonne au flux d'alertes et appelle `surAlerte(alerte)` pour chacune ; se reconnecte automatiquement.
 */
export function abonnerAlertes(surAlerte) {
  let relance = false;
  const flux = stub.SAbonnerAlertes({ abonne: 'dashboard-medical-graphql', niveauMinimum: 'INFO' });
  flux.on('data', (a) => {
    const alerte = versAlerte(a);
    alertesRecentes.unshift(alerte);
    if (alertesRecentes.length > MAX_ALERTES) alertesRecentes.pop();
    surAlerte(alerte);
  });
  const relancer = () => {
    if (relance) return;
    relance = true;
    setTimeout(() => abonnerAlertes(surAlerte), 3000);
  };
  flux.on('error', relancer);
  flux.on('end', relancer);
  console.log(JSON.stringify({ niveau: 'info', service: 'dashboard-medical-graphql', message: `abonné au flux gRPC SAbonnerAlertes (${ADRESSE})` }));
}
