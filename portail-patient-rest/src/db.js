/**
 * Accès PostgreSQL : pool de connexions, création du schéma et peuplement initial depuis seed/donnees-demo.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { plages } from './domaine.js';
import { journal } from './journal.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const SEED_PATH = process.env.SEED_PATH || path.resolve(ici, '../../seed/donnees-demo.json');

// Les colonnes DATE restent des chaînes AAAA-MM-JJ (sinon conversion à minuit local et décalage d'un jour)
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://rest:rest-demo-2026@localhost:55432/portail_patient',
  max: 10,
});

export const requete = (sql, params) => pool.query(sql, params);

/** Exécute `fn(client)` dans une transaction. */
export async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await fn(client);
    await client.query('COMMIT');
    return r;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export function chargerSeed() {
  return JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
}

/** Attend la base (utile au démarrage dans Docker), crée le schéma puis peuple si vide. */
export async function initialiser({ tentatives = 30 } = {}) {
  for (let i = 1; ; i++) {
    try {
      await pool.query('SELECT 1');
      break;
    } catch (e) {
      if (i >= tentatives) throw e;
      journal.warn('base indisponible, nouvelle tentative', { tentative: i, erreur: e.message });
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  await pool.query(fs.readFileSync(path.resolve(ici, '../db/schema.sql'), 'utf8'));
  const seed = chargerSeed();
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM patient');
  if (rows[0].n === 0) await peupler(seed);
  await completerCreneaux(seed);
}

/** Peuplement initial, entièrement dans une transaction (tout ou rien). */
async function peupler(seed) {
  await transaction(async (c) => {
    for (const m of seed.medecins) {
      await c.query('INSERT INTO medecin VALUES ($1,$2,$3,$4,$5)', [m.id, m.matricule, m.nom, m.specialite, m.service]);
    }
    const medecins = Object.fromEntries(seed.medecins.map((m) => [m.id, m]));
    for (const p of seed.patients) {
      await c.query(
        `INSERT INTO patient (id, nom, date_naissance, sexe, service, medecin_traitant_id, telephone, email, adresse, lat, lng, contact_nom, contact_telephone)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [p.id, p.nom, p.dateNaissance, p.sexe, p.service, p.medecinTraitantId, p.telephone, p.email, p.adresse,
          p.gps.lat, p.gps.lng, p.contactUrgence.nom, p.contactUrgence.telephone],
      );
      // Ordonnances : traitements en cours + une ancienne prescription terminée
      let n = 0;
      for (const t of p.traitements) {
        await c.query('INSERT INTO ordonnance VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
          `ORD-${p.id.slice(2)}-${++n}`, p.id, t.debut, medecins[p.medecinTraitantId].nom, t.medicament, t.dosage, t.frequence, n === 1, 'ACTIVE',
        ]);
      }
      await c.query('INSERT INTO ordonnance VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
        `ORD-${p.id.slice(2)}-${++n}`, p.id, '2025-10-02', medecins[p.medecinTraitantId].nom, 'Paracétamol', '1 g', "jusqu'à 3 fois par jour pendant 5 jours", false, 'TERMINEE',
      ]);
    }
    for (const a of seed.ambulances) {
      await c.query('INSERT INTO ambulance (id, indicatif, type, equipage, base, lat, lng) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [a.id, a.indicatif, a.type, a.equipage, a.base, a.position.lat, a.position.lng]);
    }
    await completerCreneaux(seed, c);

    // Quelques rendez-vous à venir pour les patients de démonstration
    const { rows: libres } = await c.query(
      `SELECT cr.medecin_id, cr.debut, cr.fin, p.id AS patient_id FROM patient p
         JOIN LATERAL (SELECT * FROM creneau cr WHERE cr.medecin_id = p.medecin_traitant_id AND cr.debut > now() + interval '1 day'
                       ORDER BY cr.debut OFFSET (substring(p.id, 3)::int * 3) LIMIT 1) cr ON TRUE
        WHERE p.id IN ('P-0001','P-0002','P-0003','P-0004','P-0005','P-0008','P-0015')`,
    );
    const motifs = ['Consultation de suivi', 'Contrôle du traitement', 'Bilan trimestriel', "Renouvellement d'ordonnance"];
    for (const [i, r] of libres.entries()) {
      await c.query('INSERT INTO rendez_vous (patient_id, medecin_id, debut, fin, motif) VALUES ($1,$2,$3,$4,$5)',
        [r.patient_id, r.medecin_id, r.debut, r.fin, motifs[i % motifs.length]]);
    }
    // Un rendez-vous passé, honoré, pour l'historique (heure ronde : pas de perte de précision)
    const passe = new Date(Date.now() - 20 * 86400e3);
    passe.setUTCHours(8, 0, 0, 0);
    const fin = new Date(passe.getTime() + 30 * 60e3);
    await c.query('INSERT INTO creneau (medecin_id, debut, fin) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', ['M-01', passe, fin]);
    await c.query("INSERT INTO rendez_vous (patient_id, medecin_id, debut, fin, motif, statut) VALUES ('P-0001', 'M-01', $1, $2, 'Échographie cardiaque', 'HONORE')", [passe, fin]);
    journal.info('base peuplée depuis le seed', { patients: seed.patients.length, medecins: seed.medecins.length, rendezVous: libres.length + 1 });
  });
}

/** Garantit des plages de consultation sur les 2 prochaines semaines (idempotent). */
export async function completerCreneaux(seed, executeur = pool) {
  const liste = plages({ heures: seed.creneaux.heures, dureeMinutes: seed.creneaux.dureeMinutes, horizon: seed.creneaux.jours });
  const debuts = liste.map((p) => p.debut.toISOString());
  const fins = liste.map((p) => p.fin.toISOString());
  const { rowCount } = await executeur.query(
    `INSERT INTO creneau (medecin_id, debut, fin)
     SELECT m.id, d.debut, d.fin FROM medecin m CROSS JOIN unnest($1::timestamptz[], $2::timestamptz[]) AS d(debut, fin)
     ON CONFLICT DO NOTHING`,
    [debuts, fins],
  );
  if (rowCount) journal.info('créneaux ajoutés', { nombre: rowCount });
}
