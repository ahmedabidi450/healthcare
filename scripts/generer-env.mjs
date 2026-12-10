#!/usr/bin/env node
/**
 * Crée ou complète le fichier .env à partir de .env.example, avec des secrets aléatoires.
 *
 *   node scripts/generer-env.mjs              complète les secrets manquants (les valeurs existantes sont conservées)
 *   node scripts/generer-env.mjs --renouveler régénère tous les secrets (à faire si un secret a fuité)
 *
 * Les lignes marquées « # secret » dans .env.example sont générées. .env n'est jamais versionné.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modele = fs.readFileSync(path.join(racine, '.env.example'), 'utf8');
const cheminEnv = path.join(racine, '.env');
const renouveler = process.argv.includes('--renouveler');

const existant = new Map();
if (fs.existsSync(cheminEnv)) {
  for (const ligne of fs.readFileSync(cheminEnv, 'utf8').split(/\r?\n/)) {
    const m = ligne.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) existant.set(m[1], m[2].replace(/\s+#.*$/, '').trim());
  }
}

const aleatoire = (octets = 24) => crypto.randomBytes(octets).toString('base64url');
// Mot de passe des comptes du jeu de données : lisible et saisissable au clavier
const motDePasseLisible = () => {
  const lettres = 'abcdefghjkmnpqrstuvwxyz';
  const choisir = (n, alphabet) => Array.from({ length: n }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
  return `Nour-${choisir(1, lettres.toUpperCase())}${choisir(5, lettres)}-${crypto.randomInt(1000, 10000)}`;
};

const generes = [];
const sortie = modele.split(/\r?\n/).map((ligne) => {
  const m = ligne.match(/^([A-Z0-9_]+)=(.*)$/);
  if (!m) return ligne;
  const [, cle, brut] = m;
  const secret = /#\s*secret\b/.test(brut);
  const actuel = existant.get(cle);
  if (secret) {
    if (actuel && !renouveler) return `${cle}=${actuel}`;
    const valeur = cle === 'DEMO_PASSWORD' ? motDePasseLisible() : aleatoire(cle.includes('KEY') || cle.includes('SECRET') ? 32 : 24);
    generes.push(cle);
    return `${cle}=${valeur}`;
  }
  return actuel !== undefined ? `${cle}=${actuel}` : ligne;
});
// Variables personnalisées absentes du modèle : conservées
for (const [cle, valeur] of existant) if (!sortie.some((l) => l.startsWith(`${cle}=`))) sortie.push(`${cle}=${valeur}`);

fs.writeFileSync(cheminEnv, `${sortie.join('\n').trimEnd()}\n`, { mode: 0o600 });
console.log(generes.length ? `.env : ${generes.length} secret(s) généré(s) — ${generes.join(', ')}` : '.env : tous les secrets étaient déjà définis');
const demo = sortie.find((l) => l.startsWith('DEMO_PASSWORD='))?.split('=')[1];
if (demo) console.log(`Mot de passe des comptes du jeu de données (dr.chaabane, admin.facturation, ...) : ${demo}`);
if (renouveler) console.log('Secrets renouvelés : recréez les conteneurs (voir README, « Renouveler les secrets »).');
