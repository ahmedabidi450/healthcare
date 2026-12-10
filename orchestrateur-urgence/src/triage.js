/**
 * Triage intelligent (« notre touche » 7.1) : score inspiré du NEWS2 calculé sur les dernières constantes,
 * puis décision : surveillance, rendez-vous d'urgence (risque moyen) ou ambulance (risque élevé).
 *
 * !!! Score simplifié, NON validé médicalement : outil de démonstration. !!!
 */

/** NEWS2 simplifié d'une mesure (champs du contrat gRPC, en camelCase). */
export function news2(m, { echelle2 = false } = {}) {
  const { frequenceCardiaque: fc, spo2, frequenceRespiratoire: fr, tensionSystolique: sys, temperature: t } = m;
  const pointsSpo2 = echelle2
    ? (spo2 <= 83 ? 3 : spo2 <= 85 ? 2 : spo2 <= 87 ? 1 : 0)
    : (spo2 <= 91 ? 3 : spo2 <= 93 ? 2 : spo2 <= 95 ? 1 : 0);
  const detail = {
    frequenceRespiratoire: fr <= 8 ? 3 : fr <= 11 ? 1 : fr <= 20 ? 0 : fr <= 24 ? 2 : 3,
    spo2: pointsSpo2,
    tensionSystolique: sys <= 90 ? 3 : sys <= 100 ? 2 : sys <= 110 ? 1 : sys <= 219 ? 0 : 3,
    frequenceCardiaque: fc <= 40 ? 3 : fc <= 50 ? 1 : fc <= 90 ? 0 : fc <= 110 ? 1 : fc <= 130 ? 2 : 3,
    conscience: !m.conscience || m.conscience === 'A' ? 0 : 3,
    temperature: t <= 35 ? 3 : t <= 36 ? 1 : t <= 38 ? 0 : t <= 39 ? 1 : 2,
  };
  return { score: Object.values(detail).reduce((a, b) => a + b, 0), detail };
}

/** Événements qui justifient l'envoi d'une ambulance quel que soit le score. */
export const EVENEMENTS_MAJEURS = ['ARRET_CARDIAQUE', 'CHUTE', 'TROUBLE_CONSCIENCE', 'BRADYCARDIE', 'HYPOTENSION'];

const CONDUITES = {
  ARRET_CARDIAQUE: 'Réanimation cardio-pulmonaire guidée par téléphone, défibrillateur à bord',
  TACHYCARDIE: 'ECG 12 dérivations, scope continu',
  BRADYCARDIE: 'ECG 12 dérivations, atropine à disposition',
  DESATURATION: 'Oxygénothérapie, objectif SpO2 adapté au terrain',
  DETRESSE_RESPIRATOIRE: 'Position demi-assise, oxygénothérapie, aérosols si bronchospasme',
  CHUTE: 'Immobilisation, recherche de traumatisme crânien et de fracture',
  TROUBLE_CONSCIENCE: 'Position latérale de sécurité, glycémie capillaire',
  HYPOTENSION: 'Deux voies veineuses, remplissage prudent',
  HYPERTENSION_SEVERE: 'Contrôle tensionnel, recherche de signes neurologiques',
  HYPERTHERMIE: 'Bilan infectieux, antipyrétique',
};

/**
 * @param alerte  { niveau, type, scoreNews2 }
 * @param mesures dernières mesures du patient (de la plus ancienne à la plus récente)
 * @returns { score, niveauRisque, decision, priorite, conduiteATenir, justification }
 */
export function trier(alerte, mesures = [], { echelle2 = false } = {}) {
  // On retient le pire score des 10 dernières mesures : une mesure isolée rassurante ne masque pas l'épisode
  const recentes = mesures.slice(-10);
  const scores = recentes.map((m) => news2(m, { echelle2 }).score);
  const score = Math.max(alerte?.scoreNews2 ?? 0, ...scores, 0);
  const majeur = EVENEMENTS_MAJEURS.includes(alerte?.type);
  const niveauRisque = score >= 7 || majeur ? 'ELEVE' : score >= 5 || alerte?.niveau === 'CRITIQUE' ? 'MOYEN' : 'FAIBLE';

  let decision = 'SURVEILLANCE';
  if (niveauRisque === 'ELEVE') decision = 'AMBULANCE';
  else if (niveauRisque === 'MOYEN') decision = 'RDV_URGENCE';

  const priorite = decision === 'AMBULANCE' && (score >= 7 || alerte?.type === 'ARRET_CARDIAQUE') ? 'P1' : 'P2';
  const types = new Set([alerte?.type, ...(alerte?.typesAssocies ?? [])].filter(Boolean));
  const conduiteATenir = [...types].map((t) => CONDUITES[t]).filter(Boolean);
  if (!conduiteATenir.length) conduiteATenir.push('Surveillance rapprochée, réévaluation des constantes à 15 minutes');

  const justification = majeur && score < 7
    ? `Événement majeur (${libelleAlerte(alerte.type).toLowerCase()}) : ambulance malgré un NEWS2 de ${score}`
    : `NEWS2 ${score} (pire des ${recentes.length || 1} dernières mesures) : risque ${LIBELLE_RISQUE[niveauRisque]}`;
  return { score, niveauRisque, decision, priorite, conduiteATenir, justification };
}

const LIBELLE_RISQUE = { ELEVE: 'élevé', MOYEN: 'moyen', FAIBLE: 'faible' };

const LIBELLE_ALERTE = {
  ARRET_CARDIAQUE: 'Arrêt cardiaque', TACHYCARDIE: 'Tachycardie', BRADYCARDIE: 'Bradycardie', DESATURATION: 'Désaturation',
  DETRESSE_RESPIRATOIRE: 'Détresse respiratoire', TACHYPNEE: 'Respiration rapide', CHUTE: 'Chute', HYPOTENSION: 'Hypotension',
  HYPERTENSION_SEVERE: 'Poussée hypertensive', HYPERTHERMIE: 'Fièvre élevée', HYPOTHERMIE: 'Hypothermie', TROUBLE_CONSCIENCE: 'Trouble de conscience',
  CONFUSION: 'Confusion', DETERIORATION_NEWS2: 'Dégradation du score', DECLENCHEMENT_MANUEL: 'Prise en charge manuelle',
};
export const libelleAlerte = (type) => LIBELLE_ALERTE[type] ?? type;

/** Actes facturés à la clôture selon la décision (lettres-clés). */
export function actesFactures(decision) {
  if (decision === 'AMBULANCE') return [{ lettreCle: 'FU', coefficient: 1 }, { lettreCle: 'K', coefficient: 20 }];
  if (decision === 'RDV_URGENCE') return [{ lettreCle: 'CS', coefficient: 1 }];
  return [{ lettreCle: 'C', coefficient: 1 }];
}
