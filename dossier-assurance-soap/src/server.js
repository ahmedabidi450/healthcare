/**
 * SahaLink — Service 1 : Dossier patient & facturation assurance CNAM (SOAP 1.1, WSDL + XSD).
 *
 * Sécurité (deux voies) :
 *  - appels de service à service (orchestrateur) : en-tête WS-Security UsernameToken obligatoire ;
 *  - appels du client web : la Gateway a vérifié le jeton JWT et transmet X-User-Role (ADMIN ou MEDECIN).
 *    Ces en-têtes sont supprimés par la Gateway s'ils viennent de l'extérieur.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import soap from 'soap';
import { initialiser, pool } from './db.js';
import { journal, serviceSoap } from './service.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const CONTRAT = path.resolve(ici, '../contrat');
const PORT = Number(process.env.PORT || 8081);
const WS_USER = process.env.SOAP_WS_USER || 'sahalink-orchestrateur';
// Sans mot de passe configuré, aucun appel de service à service n'est accepté (refus par défaut).
const WS_PASSWORD = process.env.SOAP_WS_PASSWORD || null;
if (!WS_PASSWORD) console.warn(JSON.stringify({ niveau: 'warn', service: 'dossier-assurance-soap', message: 'SOAP_WS_PASSWORD absent : les appels WS-Security seront refusés' }));
const ROLES_AUTORISES = ['ADMIN', 'MEDECIN'];

await initialiser();

const app = express();
app.disable('x-powered-by');
// Le XSD importé par le WSDL (schemaLocation relatif) est publié à côté du point d'accès
app.get('/soap/dossier-assurance.xsd', (req, res) => res.type('application/xml').sendFile(path.join(CONTRAT, 'dossier-assurance.xsd')));
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ service: 'dossier-assurance-soap', statut: 'UP', protocole: 'SOAP 1.1 / WSDL 1.1', base: 'UP', wsdl: '/soap/dossier?wsdl', uptimeSecondes: Math.floor(process.uptime()) });
  } catch {
    res.status(503).json({ service: 'dossier-assurance-soap', statut: 'DOWN', base: 'DOWN' });
  }
});

/**
 * Le contrat source est découpé (WSDL + XSD importé). Le WSDL publié est rendu autonome en y intégrant
 * le schéma : un seul document à charger pour les clients (SoapUI, orchestrateur) et pour le serveur.
 */
function wsdlAutonome() {
  const wsdl = fs.readFileSync(path.join(CONTRAT, 'dossier-assurance.wsdl'), 'utf8');
  const xsd = fs.readFileSync(path.join(CONTRAT, 'dossier-assurance.xsd'), 'utf8')
    .replace(/<\?xml[^>]*\?>/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
  const autonome = wsdl.replace(/<xsd:schema targetNamespace="[^"]*">\s*<xsd:import[^>]*\/>\s*<\/xsd:schema>/, xsd);
  if (autonome === wsdl) throw new Error('Impossible d\'intégrer le XSD dans le WSDL (bloc <xsd:import> introuvable)');
  return autonome;
}

const serveur = app.listen(PORT, () => {
  const soapServeur = soap.listen(serveur, { path: '/soap/dossier', services: serviceSoap, xml: wsdlAutonome() });

  soapServeur.authenticate = (securite, _cb, req) => {
    const role = req?.headers?.['x-user-role'];
    if (ROLES_AUTORISES.includes(role)) return true;
    const jeton = securite?.UsernameToken;
    const mdp = jeton && (typeof jeton.Password === 'object' ? jeton.Password.$value : jeton.Password);
    return !!jeton && !!WS_PASSWORD && jeton.Username === WS_USER && mdp === WS_PASSWORD;
  };
  soapServeur.on('request', (_xml, operation) => journal('requête SOAP', { operation }));
  soapServeur.log = (type, donnees) => { if (type === 'error') console.error(JSON.stringify({ niveau: 'error', service: 'dossier-assurance-soap', message: String(donnees) })); };
  journal(`service SOAP à l'écoute sur le port ${PORT} — WSDL : /soap/dossier?wsdl`);
});

function arreter() {
  serveur.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', arreter);
process.on('SIGINT', arreter);
