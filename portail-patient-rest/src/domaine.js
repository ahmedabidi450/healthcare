/**
 * Règles métier pures du portail (sans base de données) : créneaux, géographie, missions, pagination.
 * Testées dans tests/domaine.test.js.
 */

// La Tunisie est à UTC+1 toute l'année (pas d'heure d'été).
export const DECALAGE_TUNIS = '+01:00';
const DECALAGE_MS = 3600e3;

/** Date du jour à Tunis (AAAA-MM-JJ), décalée de `jours`. */
export function jourTunis(jours = 0, maintenant = Date.now()) {
  return new Date(maintenant + DECALAGE_MS + jours * 86400e3).toISOString().slice(0, 10);
}

/** Jours ouvrés (lundi-vendredi) à partir d'aujourd'hui inclus, sur `horizon` jours calendaires. */
export function joursOuvres(horizon = 14, maintenant = Date.now()) {
  const jours = [];
  for (let i = 0; i < horizon; i++) {
    const j = jourTunis(i, maintenant);
    const dow = new Date(`${j}T12:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6) jours.push(j);
  }
  return jours;
}

/** Plages de consultation d'un médecin : [{ debut, fin }] en ISO avec fuseau de Tunis. */
export function plages({ heures, dureeMinutes, horizon = 14 }, maintenant = Date.now()) {
  const out = [];
  for (const j of joursOuvres(horizon, maintenant)) {
    for (const h of heures) {
      const debut = new Date(`${j}T${h}:00${DECALAGE_TUNIS}`);
      out.push({ debut, fin: new Date(debut.getTime() + dureeMinutes * 60e3) });
    }
  }
  return out;
}

/** Prochain début de créneau d'urgence : quart d'heure suivant, au moins 15 minutes après maintenant. */
export function debutUrgence(maintenant = Date.now()) {
  const quart = 15 * 60e3;
  return new Date(Math.ceil((maintenant + quart) / quart) * quart);
}

/** Distance orthodromique (formule de haversine), en km. */
export function distanceKm(a, b) {
  const R = 6371;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Temps d'arrivée estimé : 2 min de départ + trajet à 45 km/h en ville. */
export function etaMinutes(km) {
  return Math.max(3, Math.round(2 + (km / 45) * 60));
}

/** Ambulance disponible la plus proche de `destination`, ou null. */
export function ambulanceLaPlusProche(ambulances, destination) {
  return ambulances
    .filter((a) => a.statut === 'DISPONIBLE')
    .map((a) => ({ ambulance: a, km: distanceKm({ lat: a.lat, lng: a.lng }, destination) }))
    .sort((x, y) => x.km - y.km)[0] ?? null;
}

export const STATUTS_MISSION = ['ENGAGEE', 'SUR_PLACE', 'TRANSPORT', 'ARRIVEE_HOPITAL', 'CLOTUREE'];

/** Une mission n'avance que vers l'avant ; la clôture est possible à tout moment (annulation sur place). */
export function transitionMissionValide(actuel, suivant) {
  const i = STATUTS_MISSION.indexOf(actuel);
  const j = STATUTS_MISSION.indexOf(suivant);
  if (i < 0 || j < 0 || actuel === 'CLOTUREE') return false;
  return j === i + 1 || suivant === 'CLOTUREE';
}

/** Lit page/taille dans la query string (page ≥ 0, 1 ≤ taille ≤ 100). */
export function pagination(query) {
  const page = Math.max(0, Number.parseInt(query.page ?? '0', 10) || 0);
  const taille = Math.min(100, Math.max(1, Number.parseInt(query.taille ?? '20', 10) || 20));
  return { page, taille, offset: page * taille };
}

export function pageDe(contenu, total, { page, taille }) {
  return { contenu, page, taille, totalElements: total, totalPages: Math.ceil(total / taille) };
}
