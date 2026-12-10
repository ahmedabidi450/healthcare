import crypto from 'node:crypto';
import { Router } from 'express';
import { requete } from '../db.js';
import { pageDe, pagination } from '../domaine.js';
import { ErreurApi, exigerRole, identite, introuvable, valider, verifierProprietaire } from '../http.js';
import { coordonnees, filtreCreneaux, nouveauPatient } from '../schemas.js';

export const routeur = Router();

const SELECT_PATIENT = `
  SELECT p.*, m.id AS m_id, m.matricule AS m_matricule, m.nom AS m_nom, m.specialite AS m_specialite, m.service AS m_service
    FROM patient p LEFT JOIN medecin m ON m.id = p.medecin_traitant_id`;

export const versPatient = (r) => ({
  id: r.id,
  nom: r.nom,
  dateNaissance: r.date_naissance,
  sexe: r.sexe,
  service: r.service,
  medecinTraitant: r.m_id ? { id: r.m_id, matricule: r.m_matricule, nom: r.m_nom, specialite: r.m_specialite, service: r.m_service } : null,
  telephone: r.telephone,
  email: r.email,
  adresse: r.adresse,
  gps: { lat: r.lat, lng: r.lng },
  contactUrgence: { nom: r.contact_nom, telephone: r.contact_telephone },
  misAJourLe: r.mis_a_jour_le,
  _links: { self: { href: `/api/patients/${r.id}` }, ordonnances: { href: `/api/patients/${r.id}/ordonnances` }, rendezVous: { href: `/api/rendez-vous?patientId=${r.id}` } },
});

const versMedecin = (m) => ({ id: m.id, matricule: m.matricule, nom: m.nom, specialite: m.specialite, service: m.service });

async function patientOu404(id) {
  const { rows } = await requete(`${SELECT_PATIENT} WHERE p.id = $1`, [id]);
  if (!rows.length) throw introuvable('Patient', id);
  return rows[0];
}

// ---------------------------------------------------------------- patients
routeur.get('/patients', exigerRole('MEDECIN', 'ADMIN'), async (req, res) => {
  // Résolution compte de connexion -> dossier (utilisée par la Gateway pour les comptes créés en ligne)
  if (req.query.compte) {
    const { rows } = await requete(`${SELECT_PATIENT} WHERE p.compte = $1`, [String(req.query.compte).toLowerCase()]);
    return res.json(pageDe(rows.map(versPatient), rows.length, pagination({})));
  }
  const pg = pagination(req.query);
  const q = req.query.recherche ? `%${String(req.query.recherche).trim()}%` : null;
  const filtre = q ? 'WHERE p.nom ILIKE $1 OR p.id ILIKE $1' : '';
  const params = q ? [q] : [];
  const [{ rows }, { rows: [{ n }] }] = await Promise.all([
    requete(`${SELECT_PATIENT} ${filtre} ORDER BY p.id LIMIT ${pg.taille} OFFSET ${pg.offset}`, params),
    requete(`SELECT count(*)::int AS n FROM patient p ${filtre}`, params),
  ]);
  res.json(pageDe(rows.map(versPatient), n, pg));
});

/** IPP : année d'ouverture du dossier (2 chiffres) + 7 chiffres aléatoires. */
const nouvelIpp = () => `${String(new Date().getFullYear()).slice(2)}${crypto.randomInt(1_000_000, 10_000_000)}`;
const COORD_HOPITAL = { lat: 36.8065, lng: 10.1815 };

// Création d'un dossier patient lors de l'inscription en ligne (appel de la Gateway) ou par l'administration
routeur.post('/patients', exigerRole('ADMIN'), async (req, res) => {
  const p = valider(nouveauPatient, req.body);
  const { rows: doublons } = await requete('SELECT compte, lower(email) AS email FROM patient WHERE compte = $1 OR lower(email) = lower($2)', [p.compte, p.email]);
  if (doublons.some((d) => d.email === p.email.toLowerCase())) throw new ErreurApi(409, 'EMAIL_DEJA_UTILISE', 'Un dossier existe déjà avec cette adresse e-mail');
  if (doublons.length) throw new ErreurApi(409, 'COMPTE_DEJA_UTILISE', 'Cet identifiant de connexion est déjà attribué');
  for (let essai = 0; essai < 5; essai++) {
    const id = nouvelIpp();
    const r = await requete(
      `INSERT INTO patient (id, nom, date_naissance, sexe, service, medecin_traitant_id, telephone, email, adresse, lat, lng, contact_nom, contact_telephone, compte)
       VALUES ($1,$2,$3,$4,$5,NULL,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
      [id, `${p.prenom} ${p.nomFamille}`, p.dateNaissance, p.sexe, p.service, p.telephone, p.email, p.adresse,
        COORD_HOPITAL.lat, COORD_HOPITAL.lng, p.contactUrgence.nom, p.contactUrgence.telephone, p.compte],
    );
    if (r.rowCount) {
      res.status(201).location(`/api/patients/${id}`).json(versPatient(await patientOu404(id)));
      return;
    }
  }
  throw new ErreurApi(503, 'IPP_INDISPONIBLE', 'Attribution du numéro de dossier impossible, réessayez');
});

// Annulation d'une inscription inachevée (compensation par la Gateway si le compte n'a pas pu être créé)
routeur.delete('/patients/:id', async (req, res) => {
  if (identite(req).role !== 'SERVICE') throw new ErreurApi(403, 'ACCES_REFUSE', 'Suppression réservée aux services internes');
  const { rowCount } = await requete(
    `DELETE FROM patient p WHERE p.id = $1 AND p.compte IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM rendez_vous r WHERE r.patient_id = p.id)
       AND NOT EXISTS (SELECT 1 FROM ordonnance o WHERE o.patient_id = p.id)
       AND NOT EXISTS (SELECT 1 FROM mission m WHERE m.patient_id = p.id)`, [req.params.id]);
  if (!rowCount) throw introuvable('Patient', req.params.id);
  res.status(204).end();
});

routeur.get('/patients/:id', async (req, res) => {
  verifierProprietaire(req, req.params.id);
  res.json(versPatient(await patientOu404(req.params.id)));
});

routeur.put('/patients/:id', async (req, res) => {
  verifierProprietaire(req, req.params.id);
  const c = valider(coordonnees, req.body);
  await patientOu404(req.params.id);
  await requete(
    `UPDATE patient SET telephone = $2, email = $3, adresse = $4, contact_nom = $5, contact_telephone = $6, mis_a_jour_le = now() WHERE id = $1`,
    [req.params.id, c.telephone, c.email, c.adresse, c.contactUrgence.nom, c.contactUrgence.telephone],
  );
  res.json(versPatient(await patientOu404(req.params.id)));
});

routeur.get('/patients/:id/ordonnances', async (req, res) => {
  verifierProprietaire(req, req.params.id);
  await patientOu404(req.params.id);
  const pg = pagination(req.query);
  const [{ rows }, { rows: [{ n }] }] = await Promise.all([
    requete(
      `SELECT * FROM ordonnance WHERE patient_id = $1 ORDER BY (statut = 'ACTIVE') DESC, date DESC LIMIT ${pg.taille} OFFSET ${pg.offset}`,
      [req.params.id],
    ),
    requete('SELECT count(*)::int AS n FROM ordonnance WHERE patient_id = $1', [req.params.id]),
  ]);
  res.json(pageDe(rows.map((o) => ({
    id: o.id, patientId: o.patient_id, date: o.date, prescripteur: o.prescripteur,
    medicament: o.medicament, dosage: o.dosage, posologie: o.posologie, renouvelable: o.renouvelable, statut: o.statut,
  })), n, pg));
});

// ---------------------------------------------------------------- médecins & créneaux
routeur.get('/medecins', async (req, res) => {
  const { rows } = req.query.service
    ? await requete('SELECT * FROM medecin WHERE service = $1 ORDER BY id', [req.query.service])
    : await requete('SELECT * FROM medecin ORDER BY id');
  res.json(rows.map(versMedecin));
});

routeur.get('/creneaux', async (req, res) => {
  const f = valider(filtreCreneaux, req.query);
  const pg = pagination(req.query);
  const conditions = ["c.debut > now() + interval '15 minutes'", "c.type = 'STANDARD'",
    "NOT EXISTS (SELECT 1 FROM rendez_vous r WHERE r.medecin_id = c.medecin_id AND r.debut = c.debut AND r.statut <> 'ANNULE')"];
  const params = [];
  if (f.medecinId) { params.push(f.medecinId); conditions.push(`c.medecin_id = $${params.length}`); }
  if (f.service) { params.push(f.service); conditions.push(`m.service = $${params.length}`); }
  if (f.date) { params.push(f.date); conditions.push(`(c.debut AT TIME ZONE 'Africa/Tunis')::date = $${params.length}::date`); }
  const where = `FROM creneau c JOIN medecin m ON m.id = c.medecin_id WHERE ${conditions.join(' AND ')}`;
  const [{ rows }, { rows: [{ n }] }] = await Promise.all([
    requete(`SELECT c.*, m.nom, m.service ${where} ORDER BY c.debut, c.medecin_id LIMIT ${pg.taille} OFFSET ${pg.offset}`, params),
    requete(`SELECT count(*)::int AS n ${where}`, params),
  ]);
  res.json(pageDe(rows.map((c) => ({ medecinId: c.medecin_id, medecin: c.nom, service: c.service, debut: c.debut, fin: c.fin })), n, pg));
});
