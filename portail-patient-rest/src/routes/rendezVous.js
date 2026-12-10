import { Router } from 'express';
import { requete, transaction } from '../db.js';
import { debutUrgence, pageDe, pagination } from '../domaine.js';
import { ErreurApi, exigerRole, identite, introuvable, valider } from '../http.js';
import { journal } from '../journal.js';
import { modificationRendezVous, nouveauRendezVous, rendezVousUrgence } from '../schemas.js';

export const routeur = Router();

const SELECT_RDV = `
  SELECT r.*, p.nom AS patient, m.nom AS medecin, m.service
    FROM rendez_vous r JOIN patient p ON p.id = r.patient_id JOIN medecin m ON m.id = r.medecin_id`;

const versRdv = (r) => ({
  id: r.id,
  patientId: r.patient_id,
  patient: r.patient,
  medecinId: r.medecin_id,
  medecin: r.medecin,
  service: r.service,
  debut: r.debut,
  fin: r.fin,
  motif: r.motif,
  statut: r.statut,
  urgence: r.urgence,
  correlationId: r.correlation_id,
  creeLe: r.cree_le,
  _links: {
    self: { href: `/api/rendez-vous/${r.id}` },
    patient: { href: `/api/patients/${r.patient_id}` },
    ...(r.statut === 'CONFIRME' ? { modifier: { href: `/api/rendez-vous/${r.id}`, method: 'PUT' }, annuler: { href: `/api/rendez-vous/${r.id}`, method: 'DELETE' } } : {}),
  },
});

async function rdvOu404(req, id) {
  const { rows } = await requete(`${SELECT_RDV} WHERE r.id = $1`, [id]);
  // Pour un patient, le rendez-vous d'un autre est « introuvable » (on ne révèle pas son existence)
  const moi = identite(req);
  if (!rows.length || (moi.role === 'PATIENT' && rows[0].patient_id !== moi.patientId)) throw introuvable('Rendez-vous', id);
  if (moi.role === 'AMBULANCIER') throw new ErreurApi(403, 'ACCES_REFUSE', 'Accès réservé au patient et au personnel soignant');
  return rows[0];
}

/** Vérifie que (medecin, debut) est une plage de consultation future ; renvoie la plage. */
async function creneauValide(medecinId, debut) {
  const { rows: m } = await requete('SELECT id FROM medecin WHERE id = $1', [medecinId]);
  if (!m.length) throw introuvable('Médecin', medecinId);
  const { rows } = await requete(
    "SELECT * FROM creneau WHERE medecin_id = $1 AND debut = $2::timestamptz AND type = 'STANDARD'",
    [medecinId, new Date(debut).toISOString()],
  );
  if (!rows.length) throw new ErreurApi(400, 'CRENEAU_INVALIDE', 'Ce créneau ne fait pas partie des plages de consultation du médecin');
  if (rows[0].debut <= new Date()) throw new ErreurApi(400, 'CRENEAU_PASSE', 'Ce créneau est déjà passé');
  return rows[0];
}

const creneauPris = (e) => {
  if (e.code === '23505') return new ErreurApi(409, 'CRENEAU_PRIS', 'Ce créneau vient d\'être réservé, choisissez-en un autre');
  return e;
};

routeur.get('/rendez-vous', async (req, res) => {
  const moi = identite(req);
  if (moi.role === 'AMBULANCIER') throw new ErreurApi(403, 'ACCES_REFUSE', 'Accès réservé au patient et au personnel soignant');
  const pg = pagination(req.query);
  const cond = [];
  const params = [];
  const patientId = moi.role === 'PATIENT' ? moi.patientId : req.query.patientId;
  if (patientId) { params.push(patientId); cond.push(`r.patient_id = $${params.length}`); }
  if (req.query.medecinId) { params.push(req.query.medecinId); cond.push(`r.medecin_id = $${params.length}`); }
  if (req.query.statut) { params.push(req.query.statut); cond.push(`r.statut = $${params.length}`); }
  if (req.query.aVenir === 'true') cond.push('r.debut >= now()');
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const ordre = req.query.aVenir === 'true' ? 'r.debut ASC' : 'r.debut DESC';
  const [{ rows }, { rows: [{ n }] }] = await Promise.all([
    requete(`${SELECT_RDV} ${where} ORDER BY ${ordre} LIMIT ${pg.taille} OFFSET ${pg.offset}`, params),
    requete(`SELECT count(*)::int AS n FROM rendez_vous r ${where}`, params),
  ]);
  res.json(pageDe(rows.map(versRdv), n, pg));
});

routeur.post('/rendez-vous', async (req, res) => {
  const moi = identite(req);
  if (moi.role === 'AMBULANCIER') throw new ErreurApi(403, 'ACCES_REFUSE', 'Accès réservé au patient et au personnel soignant');
  const e = valider(nouveauRendezVous, req.body);
  const patientId = moi.role === 'PATIENT' ? moi.patientId : e.patientId;
  if (!patientId) throw new ErreurApi(400, 'VALIDATION', 'Requête invalide', [{ champ: 'patientId', message: 'Obligatoire' }]);
  const { rows: p } = await requete('SELECT id FROM patient WHERE id = $1', [patientId]);
  if (!p.length) throw introuvable('Patient', patientId);
  const c = await creneauValide(e.medecinId, e.debut);
  const { rows } = await requete(
    'INSERT INTO rendez_vous (patient_id, medecin_id, debut, fin, motif) VALUES ($1,$2,$3,$4,$5) RETURNING id',
    [patientId, c.medecin_id, c.debut, c.fin, e.motif || 'Consultation de suivi'],
  ).catch((err) => { throw creneauPris(err); });
  const rdv = versRdv((await requete(`${SELECT_RDV} WHERE r.id = $1`, [rows[0].id])).rows[0]);
  journal.info('rendez-vous créé', { id: rdv.id, patientId, medecinId: rdv.medecinId });
  res.status(201).location(`/api/rendez-vous/${rdv.id}`).json(rdv);
});

// Doit précéder /rendez-vous/:id
routeur.post('/rendez-vous/urgence', exigerRole('MEDECIN', 'ADMIN'), async (req, res) => {
  const e = valider(rendezVousUrgence, req.body);
  const { rows: [p] } = await requete('SELECT * FROM patient WHERE id = $1', [e.patientId]);
  if (!p) throw introuvable('Patient', e.patientId);

  const id = await transaction(async (c) => {
    // 1. Premier créneau libre dans les 48 h chez un médecin du service (médecin traitant à heure égale)
    const { rows: libres } = await c.query(
      `SELECT cr.* FROM creneau cr JOIN medecin m ON m.id = cr.medecin_id
        WHERE m.service = $1 AND cr.debut BETWEEN now() + interval '15 minutes' AND now() + interval '48 hours'
          AND NOT EXISTS (SELECT 1 FROM rendez_vous r WHERE r.medecin_id = cr.medecin_id AND r.debut = cr.debut AND r.statut <> 'ANNULE')
        ORDER BY cr.debut, (cr.medecin_id <> $2) LIMIT 1 FOR UPDATE OF cr SKIP LOCKED`,
      [p.service, p.medecin_traitant_id],
    );
    let creneau = libres[0];
    // 2. Sinon : ouverture d'un créneau d'urgence supplémentaire chez le médecin traitant
    for (let k = 0; !creneau && k < 12; k++) {
      const debut = new Date(debutUrgence().getTime() + k * 15 * 60e3);
      const { rows } = await c.query(
        `INSERT INTO creneau (medecin_id, debut, fin, type) VALUES ($1, $2, $3, 'URGENCE') ON CONFLICT DO NOTHING RETURNING *`,
        [p.medecin_traitant_id, debut, new Date(debut.getTime() + 30 * 60e3)],
      );
      creneau = rows[0];
    }
    const { rows } = await c.query(
      `INSERT INTO rendez_vous (patient_id, medecin_id, debut, fin, motif, urgence, correlation_id)
       VALUES ($1,$2,$3,$4,$5,TRUE,$6) RETURNING id`,
      [p.id, creneau.medecin_id, creneau.debut, creneau.fin,
        `URGENCE — ${e.motif}${e.scoreNews2 != null ? ` (NEWS2 ${e.scoreNews2})` : ''}`, e.correlationId || null],
    );
    return rows[0].id;
  });
  const rdv = versRdv((await requete(`${SELECT_RDV} WHERE r.id = $1`, [id])).rows[0]);
  journal.info('rendez-vous d\'urgence réservé', { id: rdv.id, patientId: p.id, debut: rdv.debut });
  res.status(201).location(`/api/rendez-vous/${rdv.id}`).json(rdv);
});

routeur.get('/rendez-vous/:id', async (req, res) => {
  res.json(versRdv(await rdvOu404(req, req.params.id)));
});

routeur.put('/rendez-vous/:id', async (req, res) => {
  const r = await rdvOu404(req, req.params.id);
  const e = valider(modificationRendezVous, req.body);
  if (r.statut !== 'CONFIRME') throw new ErreurApi(409, 'RDV_NON_MODIFIABLE', `Un rendez-vous ${r.statut.toLowerCase()} ne peut plus être modifié`);
  const c = await creneauValide(e.medecinId || r.medecin_id, e.debut);
  await requete('UPDATE rendez_vous SET medecin_id = $2, debut = $3, fin = $4, motif = $5 WHERE id = $1',
    [r.id, c.medecin_id, c.debut, c.fin, e.motif ?? r.motif]).catch((err) => { throw creneauPris(err); });
  journal.info('rendez-vous modifié', { id: r.id });
  res.json(versRdv((await requete(`${SELECT_RDV} WHERE r.id = $1`, [r.id])).rows[0]));
});

routeur.delete('/rendez-vous/:id', async (req, res) => {
  const r = await rdvOu404(req, req.params.id);
  if (r.statut !== 'CONFIRME') throw new ErreurApi(409, 'RDV_NON_ANNULABLE', `Ce rendez-vous est déjà ${r.statut === 'ANNULE' ? 'annulé' : 'honoré'}`);
  await requete("UPDATE rendez_vous SET statut = 'ANNULE' WHERE id = $1", [r.id]); // annulation logique : historique conservé
  journal.info('rendez-vous annulé', { id: r.id });
  res.status(204).end();
});

