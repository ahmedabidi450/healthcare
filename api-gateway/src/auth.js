/**
 * Authentification de la Gateway.
 *
 *  AUTH_MODE=keycloak (défaut) : la Gateway échange identifiant / mot de passe contre un jeton Keycloak
 *    (grant « password » du client public sahalink-web), puis vérifie chaque jeton avec les clés publiques
 *    du realm (JWKS, RS256). Les rôles viennent de realm_access.roles.
 *  AUTH_MODE=local : repli sans Keycloak, jetons HS256 signés par la Gateway (mêmes comptes, mêmes rôles).
 *
 * Dans les deux cas, le profil applicatif (patientId, medecinId, ambulanceId) est rattaché à l'identifiant
 * à partir des comptes de démonstration du seed.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';

const ici = path.dirname(fileURLToPath(import.meta.url));
const seed = JSON.parse(fs.readFileSync(process.env.SEED_PATH || path.resolve(ici, '../../seed/donnees-demo.json'), 'utf8'));
export const COMPTES = new Map(seed.comptes.map((c) => [c.identifiant, c]));
const ROLES = ['PATIENT', 'MEDECIN', 'ADMIN', 'AMBULANCIER'];

export const MODE = process.env.AUTH_MODE === 'local' ? 'local' : 'keycloak';
const KC_URL = process.env.KEYCLOAK_URL || 'http://localhost:8180';
const REALM = process.env.KEYCLOAK_REALM || 'sahalink';
const CLIENT_ID = process.env.KEYCLOAK_CLIENT_ID || 'sahalink-web';
const EMETTEUR = `${KC_URL}/realms/${REALM}`;
const OIDC = `${EMETTEUR}/protocol/openid-connect`;
const jwks = MODE === 'keycloak' ? createRemoteJWKSet(new URL(`${OIDC}/certs`)) : null;

// Mode local : secret fourni par l'environnement, sinon secret éphémère (les sessions ne survivent pas au redémarrage)
const SECRET_LOCAL = process.env.JWT_SECRET ? new TextEncoder().encode(process.env.JWT_SECRET) : crypto.randomBytes(32);
const DUREE_LOCALE_S = 3600;
// Mot de passe des comptes du jeu de données en mode local ; sans lui, ces comptes sont désactivés
const MDP_DEMO = process.env.DEMO_PASSWORD || crypto.randomBytes(24).toString('base64url');
const sel = crypto.randomBytes(16);
const empreinteDemo = crypto.scryptSync(MDP_DEMO, sel, 32);

export class ErreurAuth extends Error {
  constructor(status, code, message, details) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

/** Comptes créés en ligne en mode local (sans Keycloak) : conservés en mémoire. */
export const COMPTES_LOCAUX = new Map();
const REST_URL = process.env.REST_URL || 'http://localhost:8082';
const dossiers = new Map(); // compte -> { patientId, nom, expire }

/** Dossier patient rattaché à un compte créé en ligne (le portail patient tient le registre des patients). */
async function dossierDuCompte(identifiant) {
  const c = dossiers.get(identifiant);
  if (c && c.expire > Date.now()) return c;
  const r = await fetch(`${REST_URL}/api/patients?compte=${encodeURIComponent(identifiant)}`, { signal: AbortSignal.timeout(3000) })
    .catch(() => { throw new ErreurAuth(503, 'SERVICE_INDISPONIBLE', 'Dossier patient momentanément inaccessible'); });
  const p = r.ok ? (await r.json()).contenu?.[0] : null;
  const d = { patientId: p?.id ?? null, nom: p?.nom ?? null, expire: Date.now() + (p ? 10 * 60_000 : 5000) };
  dossiers.set(identifiant, d);
  return d;
}

/** Profil applicatif exposé au client et transmis aux services (en-têtes X-*). */
async function profil(identifiant, roles, nomJeton) {
  const compte = COMPTES.get(identifiant) ?? COMPTES_LOCAUX.get(identifiant);
  const role = ROLES.find((r) => roles.includes(r));
  if (!role) throw new ErreurAuth(403, 'AUCUN_ROLE', 'Ce compte n\'a aucun rôle SahaLink');
  // Patient inscrit en ligne : son dossier (IPP) est retrouvé auprès du portail patient
  const dossier = role === 'PATIENT' && !compte?.patientId ? await dossierDuCompte(identifiant) : null;
  if (dossier && !dossier.patientId) throw new ErreurAuth(403, 'DOSSIER_INTROUVABLE', 'Aucun dossier patient n\'est rattaché à ce compte');
  return {
    identifiant,
    nom: compte?.nom ?? dossier?.nom ?? nomJeton ?? identifiant,
    fonction: compte?.fonction ?? (role === 'PATIENT' ? 'Patient' : null),
    role,
    patientId: compte?.patientId ?? dossier?.patientId ?? null,
    medecinId: compte?.medecinId ?? null,
    ambulanceId: compte?.ambulanceId ?? null,
  };
}

async function postFormulaire(url, champs) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(champs),
    signal: AbortSignal.timeout(5000),
  }).catch(() => { throw new ErreurAuth(503, 'IDP_INDISPONIBLE', 'Service d\'authentification (Keycloak) indisponible'); });
  const corps = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, corps };
}

async function sessionKeycloak({ access_token: jeton, refresh_token: rafraichissement, expires_in: expireDans }) {
  const utilisateur = await verifierJeton(jeton);
  return { jeton, jetonRafraichissement: rafraichissement, expireDans, utilisateur, fournisseur: 'keycloak' };
}

async function jetonLocal(u) {
  const jeton = await new SignJWT({ nom: u.nom, realm_access: { roles: [u.role] }, preferred_username: u.identifiant })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(u.identifiant).setIssuer('sahalink-gateway').setIssuedAt().setExpirationTime(`${DUREE_LOCALE_S}s`)
    .sign(SECRET_LOCAL);
  const rafraichissement = await new SignJWT({ typ: 'refresh' })
    .setProtectedHeader({ alg: 'HS256' }).setSubject(u.identifiant).setIssuer('sahalink-gateway').setExpirationTime('8h').sign(SECRET_LOCAL);
  return { jeton, jetonRafraichissement: rafraichissement, expireDans: DUREE_LOCALE_S, utilisateur: u, fournisseur: 'local' };
}

export async function connecter(identifiant, motDePasse) {
  const id = String(identifiant ?? '').trim().toLowerCase();
  if (!id || !motDePasse) throw new ErreurAuth(400, 'CHAMPS_MANQUANTS', 'Identifiant et mot de passe obligatoires');
  if (MODE === 'keycloak') {
    const r = await postFormulaire(`${OIDC}/token`, { grant_type: 'password', client_id: CLIENT_ID, username: id, password: String(motDePasse), scope: 'openid' });
    if (!r.ok) throw new ErreurAuth(401, 'IDENTIFIANTS_INVALIDES', 'Identifiant ou mot de passe incorrect');
    return sessionKeycloak(r.corps);
  }
  // Mode local : temps constant pour ne pas révéler l'existence d'un compte
  const local = COMPTES_LOCAUX.get(id);
  const empreinte = crypto.scryptSync(String(motDePasse), local?.sel ?? sel, 32);
  if ((!COMPTES.has(id) && !local) || !crypto.timingSafeEqual(empreinte, local?.empreinte ?? empreinteDemo)) throw new ErreurAuth(401, 'IDENTIFIANTS_INVALIDES', 'Identifiant ou mot de passe incorrect');
  const c = COMPTES.get(id) ?? local;
  return jetonLocal(await profil(id, [c.role]));
}

export async function rafraichir(jetonRafraichissement) {
  if (!jetonRafraichissement) throw new ErreurAuth(400, 'CHAMPS_MANQUANTS', 'Jeton de rafraîchissement obligatoire');
  if (MODE === 'keycloak') {
    const r = await postFormulaire(`${OIDC}/token`, { grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: jetonRafraichissement });
    if (!r.ok) throw new ErreurAuth(401, 'SESSION_EXPIREE', 'Session expirée, reconnectez-vous');
    return sessionKeycloak(r.corps);
  }
  try {
    const { payload } = await jwtVerify(jetonRafraichissement, SECRET_LOCAL, { issuer: 'sahalink-gateway' });
    if (payload.typ !== 'refresh') throw new Error();
    const c = COMPTES.get(payload.sub) ?? COMPTES_LOCAUX.get(payload.sub);
    return jetonLocal(await profil(payload.sub, [c.role]));
  } catch {
    throw new ErreurAuth(401, 'SESSION_EXPIREE', 'Session expirée, reconnectez-vous');
  }
}

export async function deconnecter(jetonRafraichissement) {
  if (MODE === 'keycloak' && jetonRafraichissement) {
    await postFormulaire(`${OIDC}/logout`, { client_id: CLIENT_ID, refresh_token: jetonRafraichissement }).catch(() => {});
  }
}

/** Vérifie un jeton d'accès ; renvoie le profil applicatif. */
export async function verifierJeton(jeton) {
  if (!jeton) throw new ErreurAuth(401, 'NON_AUTHENTIFIE', 'Jeton absent : connectez-vous');
  try {
    const { payload } = MODE === 'keycloak'
      ? await jwtVerify(jeton, jwks, { issuer: EMETTEUR })
      : await jwtVerify(jeton, SECRET_LOCAL, { issuer: 'sahalink-gateway' });
    if (payload.typ === 'refresh') throw new Error('jeton de rafraîchissement');
    return await profil(payload.preferred_username ?? payload.sub, payload.realm_access?.roles ?? [], payload.name ?? payload.nom);
  } catch (e) {
    if (e instanceof ErreurAuth) throw e;
    if (e.code === 'ERR_JWKS_TIMEOUT' || e instanceof TypeError || /fetch failed|ECONNREFUSED/i.test(e.message)) {
      throw new ErreurAuth(503, 'IDP_INDISPONIBLE', 'Service d\'authentification (Keycloak) indisponible');
    }
    throw new ErreurAuth(401, 'JETON_INVALIDE', 'Jeton invalide ou expiré, reconnectez-vous');
  }
}

export const comptesDemo = () => seed.comptes.map(({ identifiant, role, nom }) => ({ identifiant, role, nom }));
export const configKeycloak = { url: KC_URL, realm: REALM, oidc: OIDC };
export const urlKeycloak = () => (MODE === 'keycloak' ? `${KC_URL}/realms/${REALM}` : null);
