import { Router } from 'express';
import { chargerSeed, requete, transaction } from '../db.js';
import { ambulanceLaPlusProche, etaMinutes, pageDe, pagination, transitionMissionValide } from '../domaine.js';
import { ErreurApi, exigerRole, identite, introuvable, valider } from '../http.js';
import { journal } from '../journal.js';
import { nouvelleMission, statutMission } from '../schemas.js';

export const routeur = Router();
const HOPITAL = chargerSeed().hopital;

const SELECT_MISSION = `
  SELECT mi.*, p.nom AS patient, a.indicatif, a.equipage,
         COALESCE((SELECT json_agg(json_build_object('statut', j.statut, 'le', j.le, 'commentaire', j.commentaire) ORDER BY j.id)
                     FROM mission_journal j WHERE j.mission_id = mi.id), '[]') AS journal
    FROM mission mi JOIN patient p ON p.id = mi.patient_id JOIN ambulance a ON a.id = mi.ambulance_id`;

const versMission = (m) => ({
  id: m.id,
  patientId: m.patient_id,
  patient: m.patient,
  adresse: m.adresse,
  destination: { lat: m.dest_lat, lng: m.dest_lng },
  motif: m.motif,
  priorite: m.priorite,
  ambulanceId: m.ambulance_id,
  ambulance: m.indicatif,
  equipage: m.equipage,
  distanceKm: Number(m.distance_km),
  etaMinutes: m.eta_minutes,
  statut: m.statut,
  correlationId: m.correlation_id,
  journal: m.journal,
  creeLe: m.cree_le,
  _links: { self: { href: `/api/ambulances/missions/${m.id}` }, statut: { href: `/api/ambulances/missions/${m.id}/statut`, method: 'PATCH' } },
});

const versAmbulance = (a) => ({
  id: a.id, indicatif: a.indicatif, type: a.type, equipage: a.equipage, base: a.base, statut: a.statut, position: { lat: a.lat, lng: a.lng },
});

async function missionOu404(id, client = { query: requete }) {
  const { rows } = await client.query(`${SELECT_MISSION} WHERE mi.id = $1`, [id]);
  if (!rows.length) throw introuvable('Mission', id);
  return rows[0];
}

const personnelEtAmbulanciers = exigerRole('MEDECIN', 'ADMIN', 'AMBULANCIER');

routeur.get('/ambulances', personnelEtAmbulanciers, async (req, res) => {
  const { rows } = await requete('SELECT * FROM ambulance ORDER BY id');
  res.json(rows.map(versAmbulance));
});

routeur.get('/ambulances/missions', personnelEtAmbulanciers, async (req, res) => {
  const pg = pagination(req.query);
  const cond = [];
  const params = [];
  if (req.query.statut) { params.push(req.query.statut); cond.push(`mi.statut = $${params.length}`); }
  if (req.query.ambulanceId) { params.push(req.query.ambulanceId); cond.push(`mi.ambulance_id = $${params.length}`); }
  if (req.query.actives === 'true') cond.push("mi.statut <> 'CLOTUREE'");
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const [{ rows }, { rows: [{ n }] }] = await Promise.all([
    requete(`${SELECT_MISSION} ${where} ORDER BY mi.cree_le DESC LIMIT ${pg.taille} OFFSET ${pg.offset}`, params),
    requete(`SELECT count(*)::int AS n FROM mission mi ${where}`, params),
  ]);
  res.json(pageDe(rows.map(versMission), n, pg));
});

routeur.post('/ambulances/missions', exigerRole('MEDECIN', 'ADMIN'), async (req, res) => {
  const e = valider(nouvelleMission, req.body);
  const resultat = await transaction(async (c) => {
    const { rows: [p] } = await c.query('SELECT * FROM patient WHERE id = $1', [e.patientId]);
    if (!p) throw introuvable('Patient', e.patientId);
    const { rows: active } = await c.query("SELECT id FROM mission WHERE patient_id = $1 AND statut <> 'CLOTUREE'", [p.id]);
    if (active.length) return { existante: true, id: active[0].id };

    const { rows: flotte } = await c.query('SELECT * FROM ambulance ORDER BY id FOR UPDATE');
    const choix = ambulanceLaPlusProche(flotte, { lat: p.lat, lng: p.lng });
    if (!choix) throw new ErreurApi(503, 'AUCUNE_AMBULANCE', 'Toutes les ambulances sont engagées : contacter la régulation (190)');
    const { ambulance, km } = choix;
    const { rows: [m] } = await c.query(
      `INSERT INTO mission (patient_id, adresse, dest_lat, dest_lng, motif, priorite, ambulance_id, distance_km, eta_minutes, correlation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [p.id, p.adresse, p.lat, p.lng, e.motif, e.priorite, ambulance.id, km.toFixed(2), etaMinutes(km), e.correlationId || null],
    );
    await c.query("UPDATE ambulance SET statut = 'EN_MISSION' WHERE id = $1", [ambulance.id]);
    await c.query("INSERT INTO mission_journal (mission_id, statut, commentaire) VALUES ($1, 'ENGAGEE', $2)",
      [m.id, `${ambulance.indicatif} engagée à ${km.toFixed(1)} km`]);
    return { existante: false, id: m.id };
  });
  const mission = versMission(await missionOu404(resultat.id));
  if (resultat.existante) return res.status(200).json(mission);
  journal.info('mission ambulance engagée', { id: mission.id, patientId: mission.patientId, ambulance: mission.ambulance, etaMinutes: mission.etaMinutes });
  res.status(201).location(`/api/ambulances/missions/${mission.id}`).json(mission);
});

routeur.get('/ambulances/missions/:id', personnelEtAmbulanciers, async (req, res) => {
  res.json(versMission(await missionOu404(req.params.id)));
});

routeur.patch('/ambulances/missions/:id/statut', personnelEtAmbulanciers, async (req, res) => {
  const e = valider(statutMission, req.body);
  const moi = identite(req);
  await transaction(async (c) => {
    const { rows: [m] } = await c.query('SELECT * FROM mission WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!m) throw introuvable('Mission', req.params.id);
    if (moi.role === 'AMBULANCIER' && moi.ambulanceId && m.ambulance_id !== moi.ambulanceId) {
      throw new ErreurApi(403, 'ACCES_REFUSE', 'Cette mission est affectée à un autre équipage');
    }
    if (!transitionMissionValide(m.statut, e.statut)) {
      throw new ErreurApi(409, 'TRANSITION_INVALIDE', `Passage de ${m.statut} à ${e.statut} impossible`);
    }
    await changerStatutMission(c, m, e.statut, e.commentaire);
  });
  journal.info('mission mise à jour', { id: req.params.id, statut: e.statut });
  res.json(versMission(await missionOu404(req.params.id)));
});

/** Applique un changement de statut (journal, position de l'ambulance, libération à la clôture). */
export async function changerStatutMission(c, m, statut, commentaire) {
  await c.query('UPDATE mission SET statut = $2 WHERE id = $1', [m.id, statut]);
  await c.query('INSERT INTO mission_journal (mission_id, statut, commentaire) VALUES ($1,$2,$3)', [m.id, statut, commentaire || null]);
  // Position de l'ambulance : domicile du patient, puis hôpital ; libérée à la clôture
  if (statut === 'SUR_PLACE') await c.query('UPDATE ambulance SET lat = $2, lng = $3 WHERE id = $1', [m.ambulance_id, m.dest_lat, m.dest_lng]);
  if (statut === 'ARRIVEE_HOPITAL') await c.query('UPDATE ambulance SET lat = $2, lng = $3 WHERE id = $1', [m.ambulance_id, HOPITAL.gps.lat, HOPITAL.gps.lng]);
  if (statut === 'CLOTUREE') await c.query("UPDATE ambulance SET statut = 'DISPONIBLE' WHERE id = $1", [m.ambulance_id]);
}
