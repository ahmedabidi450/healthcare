/**
 * Inscription d'un patient depuis l'espace patient (POST /api/auth/inscription, route publique).
 *
 * Transaction répartie en trois étapes, avec compensation (saga) :
 *   1. le portail patient (REST) ouvre le dossier et attribue l'IPP ;
 *   2. Keycloak crée le compte de connexion (rôle PATIENT) via le compte de service « sahalink-gateway » ;
 *      en cas d'échec, le dossier créé à l'étape 1 est supprimé ;
 *   3. la Gateway ouvre directement la session du nouveau patient.
 * En mode AUTH_MODE=local, le compte est conservé en mémoire par la Gateway.
 */
import crypto from 'node:crypto';
import { COMPTES, COMPTES_LOCAUX, configKeycloak, connecter, ErreurAuth, MODE } from './auth.js';

const REST_URL = process.env.REST_URL || 'http://localhost:8082';
const SECRET_SERVICE = process.env.KEYCLOAK_GATEWAY_SECRET;
const TEL = /^\+216 ?\d{2} ?\d{3} ?\d{3}$/;

/** Contrôles de premier niveau (le portail patient revalide le dossier avec son propre schéma). */
function controler(d) {
  const erreurs = [];
  const exiger = (ok, champ, message) => { if (!ok) erreurs.push({ champ, message }); };
  const texte = (v) => (typeof v === 'string' ? v.trim() : '');
  exiger(texte(d.prenom).length >= 2, 'prenom', 'Prénom obligatoire');
  exiger(texte(d.nomFamille).length >= 2, 'nomFamille', 'Nom obligatoire');
  exiger(/^\d{4}-\d{2}-\d{2}$/.test(texte(d.dateNaissance)), 'dateNaissance', 'Date de naissance obligatoire');
  exiger(['F', 'M'].includes(d.sexe), 'sexe', 'Sexe obligatoire');
  exiger(['CARDIOLOGIE', 'PNEUMOLOGIE', 'GERIATRIE'].includes(d.service), 'service', 'Service de suivi obligatoire');
  exiger(TEL.test(texte(d.telephone)), 'telephone', 'Format attendu : +216 XX XXX XXX');
  exiger(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texte(d.email)), 'email', 'Adresse e-mail invalide');
  exiger(texte(d.adresse).length >= 5, 'adresse', 'Adresse obligatoire');
  exiger(texte(d.contactUrgence?.nom).length >= 2, 'contactUrgence.nom', 'Personne à prévenir obligatoire');
  exiger(TEL.test(texte(d.contactUrgence?.telephone)), 'contactUrgence.telephone', 'Format attendu : +216 XX XXX XXX');
  const mdp = typeof d.motDePasse === 'string' ? d.motDePasse : '';
  exiger(mdp.length >= 8 && /[A-Za-z]/.test(mdp) && /\d/.test(mdp), 'motDePasse', '8 caractères minimum, dont une lettre et un chiffre');
  exiger(d.consentement === true, 'consentement', 'Votre accord est nécessaire pour créer le compte');
  if (erreurs.length) throw new ErreurAuth(400, 'VALIDATION', 'Certaines informations sont à corriger', erreurs);
}

const normaliser = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// ------------------------------------------------------------------ Keycloak (API d'administration)
async function jetonService() {
  if (!SECRET_SERVICE) throw new ErreurAuth(503, 'INSCRIPTION_INDISPONIBLE', "L'inscription en ligne n'est pas configurée (KEYCLOAK_GATEWAY_SECRET)");
  const r = await fetch(`${configKeycloak.oidc}/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: 'sahalink-gateway', client_secret: SECRET_SERVICE }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!r?.ok) throw new ErreurAuth(503, 'IDP_INDISPONIBLE', 'Service d\'authentification indisponible');
  return (await r.json()).access_token;
}

async function admin(jeton, chemin, options = {}) {
  return fetch(`${configKeycloak.url}/admin/realms/${configKeycloak.realm}${chemin}`, {
    ...options,
    headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json', ...options.headers },
    signal: AbortSignal.timeout(5000),
  });
}

async function identifiantLibre(base, jeton) {
  for (let n = 1; n < 50; n++) {
    const candidat = n === 1 ? base : `${base}${n}`;
    if (COMPTES.has(candidat) || COMPTES_LOCAUX.has(candidat)) continue;
    if (jeton) {
      const r = await admin(jeton, `/users?exact=true&username=${encodeURIComponent(candidat)}`);
      if (r.ok && (await r.json()).length) continue;
    }
    return candidat;
  }
  throw new ErreurAuth(409, 'IDENTIFIANT_INDISPONIBLE', 'Impossible d\'attribuer un identifiant de connexion');
}

async function creerCompteKeycloak(jeton, identifiant, d) {
  const r = await admin(jeton, '/users', {
    method: 'POST',
    body: JSON.stringify({
      username: identifiant,
      email: d.email.trim().toLowerCase(),
      firstName: d.prenom.trim(),
      lastName: d.nomFamille.trim(),
      enabled: true,
      emailVerified: true,
      credentials: [{ type: 'password', value: d.motDePasse, temporary: false }],
    }),
  });
  if (r.status === 409) throw new ErreurAuth(409, 'EMAIL_DEJA_UTILISE', 'Un compte existe déjà avec cette adresse e-mail');
  if (!r.ok) throw new ErreurAuth(502, 'CREATION_COMPTE_IMPOSSIBLE', `Keycloak a refusé la création du compte (${r.status})`);
  const id = r.headers.get('location')?.split('/').pop();
  const role = await admin(jeton, '/roles/PATIENT');
  const affectation = role.ok && await admin(jeton, `/users/${id}/role-mappings/realm`, { method: 'POST', body: JSON.stringify([await role.json()]) });
  if (!affectation?.ok) {
    await admin(jeton, `/users/${id}`, { method: 'DELETE' }).catch(() => {});
    throw new ErreurAuth(502, 'CREATION_COMPTE_IMPOSSIBLE', 'Attribution du rôle patient impossible');
  }
}

// ------------------------------------------------------------------ portail patient (REST)
async function ouvrirDossier(identifiant, d, correlationId) {
  const corps = {
    prenom: d.prenom, nomFamille: d.nomFamille, dateNaissance: d.dateNaissance, sexe: d.sexe, service: d.service,
    telephone: d.telephone, email: d.email, adresse: d.adresse, contactUrgence: d.contactUrgence, compte: identifiant,
  };
  const r = await fetch(`${REST_URL}/api/patients`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-correlation-id': correlationId },
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(5000),
  }).catch(() => { throw new ErreurAuth(503, 'SERVICE_INDISPONIBLE', 'Le portail patient est momentanément indisponible'); });
  const reponse = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = reponse.erreur ?? {};
    throw new ErreurAuth(r.status >= 500 ? 502 : r.status, e.code ?? 'DOSSIER_REFUSE', e.message ?? 'Ouverture du dossier impossible', e.details);
  }
  return reponse;
}

const annulerDossier = (patientId, correlationId) => fetch(`${REST_URL}/api/patients/${patientId}`, {
  method: 'DELETE', headers: { 'x-correlation-id': correlationId }, signal: AbortSignal.timeout(5000),
}).catch(() => {});

/** Crée le dossier et le compte, puis renvoie la session ouverte (même format que /login) et l'identifiant attribué. */
export async function inscrire(d, correlationId, journal) {
  controler(d ?? {});
  const base = `${normaliser(d.prenom)}.${normaliser(d.nomFamille)}`;
  const jeton = MODE === 'keycloak' ? await jetonService() : null;
  const identifiant = await identifiantLibre(base, jeton);

  const dossier = await ouvrirDossier(identifiant, d, correlationId);
  try {
    if (MODE === 'keycloak') await creerCompteKeycloak(jeton, identifiant, d);
    else {
      const sel = crypto.randomBytes(16);
      COMPTES_LOCAUX.set(identifiant, { role: 'PATIENT', nom: dossier.nom, patientId: dossier.id, sel, empreinte: crypto.scryptSync(d.motDePasse, sel, 32) });
    }
  } catch (e) {
    await annulerDossier(dossier.id, correlationId); // compensation : pas de dossier orphelin
    journal('warn', 'inscription annulée', { correlationId, etape: 'compte', erreur: e.message });
    throw e;
  }
  journal('info', 'patient inscrit', { correlationId, identifiant, patientId: dossier.id });
  return { ...(await connecter(identifiant, d.motDePasse)), identifiant };
}
