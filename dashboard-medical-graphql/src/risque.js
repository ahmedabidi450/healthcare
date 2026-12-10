/**
 * Fonctions pures du tableau de bord : niveau de risque, conversion des mesures gRPC, âge.
 * Testées dans tests/risque.test.js.
 */

/** NEWS2 simplifié : 0–4 FAIBLE, 5–6 MOYEN, ≥ 7 ÉLEVÉ ; une mesure CRITIQUE classe le patient en ÉLEVÉ. */
export function niveauRisque(derniere) {
  if (!derniere || derniere.scoreNews2 == null) return 'INCONNU';
  if (derniere.niveau === 'CRITIQUE' || derniere.scoreNews2 >= 7) return 'ELEVE';
  if (derniere.scoreNews2 >= 5) return 'MOYEN';
  return 'FAIBLE';
}

/**
 * NEWS2 simplifié (même barème que le service gRPC) pour les constantes saisies à la main.
 * Valeurs de démonstration, non validées médicalement.
 */
export function news2({ frequenceCardiaque: fc, spo2, frequenceRespiratoire: fr, tensionSystolique: sys, temperature: t, conscience = 'A' }) {
  const p = [
    fr <= 8 ? 3 : fr <= 11 ? 1 : fr <= 20 ? 0 : fr <= 24 ? 2 : 3,
    spo2 <= 91 ? 3 : spo2 <= 93 ? 2 : spo2 <= 95 ? 1 : 0,
    sys <= 90 ? 3 : sys <= 100 ? 2 : sys <= 110 ? 1 : sys <= 219 ? 0 : 3,
    fc <= 40 ? 3 : fc <= 50 ? 1 : fc <= 90 ? 0 : fc <= 110 ? 1 : fc <= 130 ? 2 : 3,
    conscience === 'A' ? 0 : 3,
    t <= 35 ? 3 : t <= 36 ? 1 : t <= 38 ? 0 : t <= 39 ? 1 : 2,
  ];
  return p.reduce((a, b) => a + b, 0);
}

export const ORDRE_RISQUE ={ ELEVE: 0, MOYEN: 1, FAIBLE: 2, INCONNU: 3 };
export const ORDRE_NIVEAU_ALERTE = { INFO: 1, ALERTE: 2, CRITIQUE: 3 };

/** Mesure gRPC (proto-loader, champs en camelCase) -> ConstanteVitale GraphQL. */
export function versConstante(m) {
  if (!m) return null;
  return {
    horodatage: m.horodatage,
    frequenceCardiaque: m.frequenceCardiaque,
    spo2: m.spo2,
    frequenceRespiratoire: m.frequenceRespiratoire,
    tensionSystolique: m.tensionSystolique,
    tensionDiastolique: m.tensionDiastolique,
    temperature: Math.round(m.temperature * 10) / 10,
    conscience: m.conscience || 'A',
    chute: !!m.chute,
    scoreNews2: m.scoreNews2 ?? null,
    niveau: ['INFO', 'ALERTE', 'CRITIQUE'].includes(m.niveau) ? m.niveau : null,
    source: 'CAPTEUR',
  };
}

/** Alerte gRPC -> Alerte GraphQL. */
export function versAlerte(a) {
  return {
    id: a.id,
    patientId: a.patientId,
    niveau: a.niveau,
    type: a.type,
    valeur: a.valeur,
    description: a.description,
    horodatage: a.horodatage,
    scoreNews2: a.scoreNews2 ?? null,
    acquittee: !!a.acquittee,
  };
}

export function age(dateNaissance, ref = new Date()) {
  const d = new Date(`${dateNaissance}T00:00:00Z`);
  let a = ref.getUTCFullYear() - d.getUTCFullYear();
  const anniversaire = Date.UTC(ref.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (ref.getTime() < anniversaire) a--;
  return a;
}

/** Fusionne les mesures capteur et les saisies soignantes, triées par date croissante, limitées aux `limite` plus récentes. */
export function fusionnerConstantes(capteur, saisies, limite) {
  return [...capteur, ...saisies]
    .sort((x, y) => Date.parse(x.horodatage) - Date.parse(y.horodatage))
    .slice(-limite);
}
