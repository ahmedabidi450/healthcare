/**
 * Règles de prise en charge CNAM (simulées) — logique pure, testée dans tests/cnam.test.js.
 *
 * - Affection de longue durée (ALD / APCI) : prise en charge intégrale (100 %).
 * - Filières publique et privée : 80 % (ticket modérateur de 20 %).
 * - Système de remboursement : 50 %.
 * - Hors ALD, la part CNAM est limitée par le plafond annuel restant de l'assuré.
 * Les valeurs des lettres-clés sont FICTIVES (démonstration).
 */
import crypto from 'node:crypto';

export const NOMENCLATURE = {
  C: { libelle: 'Consultation de médecine générale', valeur: 45 },
  CS: { libelle: 'Consultation de spécialiste', valeur: 60 },
  K: { libelle: 'Acte technique', valeur: 3 },
  B: { libelle: 'Acte de biologie', valeur: 0.35 },
  Z: { libelle: 'Acte de radiologie', valeur: 2.5 },
  AMI: { libelle: 'Soins infirmiers', valeur: 5 },
  FU: { libelle: 'Forfait d\'urgence (intervention à domicile)', valeur: 150 },
};

/** Arrondi au millime (le dinar compte 1000 millimes). */
export const millimes = (x) => Math.round(x * 1000) / 1000;

export function tauxRemboursement({ filiere, ald }) {
  if (ald) return 1;
  return filiere === 'REMBOURSEMENT' ? 0.5 : 0.8;
}

export function droitsExpires(dateFinValidite, aujourdhui = new Date()) {
  return new Date(`${dateFinValidite}T23:59:59Z`) < aujourdhui;
}

/**
 * Calcule une feuille de soins.
 * @param assure { filiere, ald, plafondAnnuel, plafondConsomme }
 * @param actes  [{ lettreCle, coefficient }]
 */
export function calculerFeuille(assure, actes) {
  if (!Array.isArray(actes) || actes.length === 0) throw new Error('Au moins un acte est obligatoire');
  const lignes = actes.map((a) => {
    const n = NOMENCLATURE[a.lettreCle];
    const coef = Number(a.coefficient);
    if (!n) throw new Error(`Lettre-clé inconnue : ${a.lettreCle}`);
    if (!(coef > 0) || coef > 1000) throw new Error(`Coefficient invalide pour ${a.lettreCle} : ${a.coefficient}`);
    return { lettreCle: a.lettreCle, coefficient: coef, cotation: `${a.lettreCle} ${coef}`, libelle: n.libelle, montant: millimes(n.valeur * coef) };
  });
  const montantTotal = millimes(lignes.reduce((s, l) => s + l.montant, 0));
  const taux = tauxRemboursement(assure);
  let partCNAM = millimes(montantTotal * taux);
  if (!assure.ald) {
    const restant = Math.max(0, millimes(assure.plafondAnnuel - assure.plafondConsomme));
    partCNAM = Math.min(partCNAM, restant);
  }
  return { lignes, montantTotal, tauxRemboursement: taux, partCNAM, partPatient: millimes(montantTotal - partCNAM) };
}

/** Plafond restant (-1 = sans objet pour une ALD). */
export function plafondRestant({ ald, plafondAnnuel, plafondConsomme }) {
  return ald ? -1 : Math.max(0, millimes(plafondAnnuel - plafondConsomme));
}

/** Compare deux prises en charge : la plus avantageuse pour le patient est celle où il paie le moins. */
export function comparer(a, b) {
  const plusAvantageuse = a.partPatient === b.partPatient ? 'EQUIVALENTES' : a.partPatient < b.partPatient ? a.numeroFeuille : b.numeroFeuille;
  return {
    ecartPartCNAM: millimes(Math.abs(a.partCNAM - b.partCNAM)),
    ecartPartPatient: millimes(Math.abs(a.partPatient - b.partPatient)),
    plusAvantageuse,
  };
}

/** Signature HMAC-SHA256 d'une feuille (intégrité de la feuille certifiée). */
export function signer(cle, f) {
  return crypto.createHmac('sha256', cle)
    .update([f.numero, f.patientId, f.matriculeMedecin, f.dateSoins, f.montantTotal.toFixed(3), f.partCNAM.toFixed(3)].join('|'))
    .digest('hex');
}

export function signatureValide(cle, f, signature) {
  const attendu = Buffer.from(signer(cle, f), 'hex');
  const recu = Buffer.from(String(signature || ''), 'hex');
  return recu.length === attendu.length && crypto.timingSafeEqual(recu, attendu);
}
