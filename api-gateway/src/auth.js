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

const SECRET_LOCAL = new TextEncoder().encode(process.env.JWT_SECRET || 'change-me-local-jwt-secret-2026');
const DUREE_LOCALE_S = 3600;
const MDP_DEMO = process.env.DEMO_PASSWORD || 'Demo2026!';
const sel = crypto.randomBytes(16);
const empreinteDemo = crypto.scryptSync(MDP_DEMO, sel, 32);

export class ErreurAuth extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}

/** Profil applicatif exposé au client et transmis aux services (en-têtes X-*). */
function profil(identifiant, roles, nomJeton) {
  const compte = COMPTES.get(identifiant);
  const role = ROLES.find((r) => roles.includes(r));
  if (!role) throw new ErreurAuth(403, 'AUCUN_ROLE', 'Ce compte n\'a aucun rôle SahaLink');
  return {
    identifiant,
    nom: compte?.nom ?? nomJeton ?? identifiant,
    fonction: compte?.fonction ?? null,
    role,
    patientId: compte?.patientId ?? null,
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
  const empreinte = crypto.scryptSync(String(motDePasse), sel, 32);
  if (!COMPTES.has(id) || !crypto.timingSafeEqual(empreinte, empreinteDemo)) throw new ErreurAuth(401, 'IDENTIFIANTS_INVALIDES', 'Identifiant ou mot de passe incorrect');
  const c = COMPTES.get(id);
  return jetonLocal(profil(id, [c.role]));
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
    const c = COMPTES.get(payload.sub);
    return jetonLocal(profil(payload.sub, [c.role]));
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
    return profil(payload.preferred_username ?? payload.sub, payload.realm_access?.roles ?? [], payload.name ?? payload.nom);
  } catch (e) {
    if (e instanceof ErreurAuth) throw e;
    if (e.code === 'ERR_JWKS_TIMEOUT' || e instanceof TypeError || /fetch failed|ECONNREFUSED/i.test(e.message)) {
      throw new ErreurAuth(503, 'IDP_INDISPONIBLE', 'Service d\'authentification (Keycloak) indisponible');
    }
    throw new ErreurAuth(401, 'JETON_INVALIDE', 'Jeton invalide ou expiré, reconnectez-vous');
  }
}

export const comptesDemo = () => seed.comptes.map(({ identifiant, role, nom }) => ({ identifiant, role, nom }));
export const urlKeycloak = () => (MODE === 'keycloak' ? `${KC_URL}/realms/${REALM}` : null);
