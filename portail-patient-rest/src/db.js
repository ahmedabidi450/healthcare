/**
 * Accès PostgreSQL : pool de connexions, création du schéma et peuplement initial depuis seed/donnees-demo.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { jourTunis, plages } from './domaine.js';
import { journal } from './journal.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const SEED_PATH = process.env.SEED_PATH || path.resolve(ici, '../../seed/donnees-demo.json');

// Les colonnes DATE restent des chaînes AAAA-MM-JJ (sinon conversion à minuit local et décalage d'un jour)
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://rest@localhost:55432/portail_patient' /* mot de passe : PGPASSWORD */,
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
        `INSERT INTO patient (id, nom, date_naissance, sexe, service, medecin_traitant_id, telephone, email, adresse, lat, lng, contact_nom, contact_telephone, compte)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [p.id, p.nom, p.dateNaissance, p.sexe, p.service, p.medecinTraitantId, p.telephone, p.email, p.adresse,
          p.gps.lat, p.gps.lng, p.contactUrgence.nom, p.contactUrgence.telephone,
          seed.comptes.find((x) => x.patientId === p.id)?.identifiant ?? null],
      );
      // Ordonnances : traitements en cours + une ancienne prescription terminée
      let n = 0;
      for (const t of p.traitements) {
        await c.query('INSERT INTO ordonnance VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
          `ORD-${p.id.slice(2)}-${++n}`, p.id, t.debut, medecins[p.medecinTraitantId].nom, t.medicament, t.dosage, t.frequence, n === 1, 'ACTIVE',
        ]);
      }
      // Anciennes prescriptions terminées
      for (const o of seed.ordonnancesHistorique.filter((x) => x.patientId === p.id)) {
        await c.query('INSERT INTO ordonnance VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
          `ORD-${p.id.slice(2)}-${++n}`, p.id, jourTunis(o.decalageJours), medecins[p.medecinTraitantId].nom, o.medicament, o.dosage, o.posologie, false, 'TERMINEE',
        ]);
      }
    }
    for (const a of seed.ambulances) {
      await c.query('INSERT INTO ambulance (id, indicatif, type, equipage, base, lat, lng) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [a.id, a.indicatif, a.type, a.equipage, a.base, a.position.lat, a.position.lng]);
    }
    await completerCreneaux(seed, c);

    // Rendez-vous : passés (honorés ou annulés) sur des plages d'archive, à venir sur les créneaux libres
    let aVenir = 0;
    for (const r of seed.rendezVous) {
      if (r.decalageJours < 0) {
        const debut = dateRelative(r.decalageJours, r.heure);
        const fin = new Date(debut.getTime() + 30 * 60e3);
        await c.query('INSERT INTO creneau (medecin_id, debut, fin) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [r.medecinId, debut, fin]);
        await c.query('INSERT INTO rendez_vous (patient_id, medecin_id, debut, fin, motif, statut, cree_le) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING',
          [r.patientId, r.medecinId, debut, fin, r.motif, r.statut, new Date(debut.getTime() - 9 * 86400e3)]);
      } else {
        const { rows: [cr] } = await c.query(
          `SELECT cr.* FROM creneau cr WHERE cr.medecin_id = $1 AND cr.type = 'STANDARD' AND cr.debut >= now() + ($2 || ' days')::interval
              AND NOT EXISTS (SELECT 1 FROM rendez_vous x WHERE x.medecin_id = cr.medecin_id AND x.debut = cr.debut AND x.statut <> 'ANNULE')
            ORDER BY cr.debut OFFSET $3 LIMIT 1`,
          [r.medecinId, String(r.decalageJours), aVenir % 4],
        );
        if (!cr) continue;
        await c.query(`INSERT INTO rendez_vous (patient_id, medecin_id, debut, fin, motif, cree_le) VALUES ($1,$2,$3,$4,$5, now() - interval '3 days')`,
          [r.patientId, cr.medecin_id, cr.debut, cr.fin, r.motif]);
        aVenir++;
      }
    }

    // Interventions passées : missions clôturées (avec leur journal) ou consultations d'urgence honorées
    const patients = Object.fromEntries(seed.patients.map((p) => [p.id, p]));
    let nMissions = 0;
    for (const it of seed.interventions) {
      const p = patients[it.patientId];
      const t0 = dateRelative(it.decalageJours, it.heure, false);
      if (it.decision === 'AMBULANCE') {
        const id = `MIS-${String(++nMissions).padStart(4, '0')}`;
        await c.query(
          `INSERT INTO mission (id, patient_id, adresse, dest_lat, dest_lng, motif, priorite, ambulance_id, distance_km, eta_minutes, statut, correlation_id, cree_le)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'CLOTUREE',$11,$12)`,
          [id, p.id, p.adresse, p.gps.lat, p.gps.lng, `${it.typeAlerte} — NEWS2 ${it.scoreNews2}`, it.priorite, it.ambulanceId, it.distanceKm, it.etaMinutes, it.correlationId, t0],
        );
        const etapes = [['ENGAGEE', 0, `${it.ambulance} engagée`], ['SUR_PLACE', it.etaMinutes, null], ['TRANSPORT', it.etaMinutes + 14, null],
          ['ARRIVEE_HOPITAL', it.etaMinutes + 30, null], ['CLOTUREE', it.etaMinutes + 42, null]];
        for (const [statut, minutes, commentaire] of etapes) {
          await c.query('INSERT INTO mission_journal (mission_id, statut, le, commentaire) VALUES ($1,$2,$3,$4)', [id, statut, new Date(t0.getTime() + minutes * 60e3), commentaire]);
        }
      } else {
        const debut = new Date(Math.ceil((t0.getTime() + 2 * 3600e3) / 1800e3) * 1800e3);
        const fin = new Date(debut.getTime() + 30 * 60e3);
        await c.query("INSERT INTO creneau (medecin_id, debut, fin, type) VALUES ($1,$2,$3,'URGENCE') ON CONFLICT DO NOTHING", [it.medecinId, debut, fin]);
        await c.query(
          `INSERT INTO rendez_vous (patient_id, medecin_id, debut, fin, motif, statut, urgence, correlation_id, cree_le)
           VALUES ($1,$2,$3,$4,$5,'HONORE',TRUE,$6,$7) ON CONFLICT DO NOTHING`,
          [p.id, it.medecinId, debut, fin, `URGENCE — ${it.typeAlerte} (NEWS2 ${it.scoreNews2})`, it.correlationId, t0],
        );
      }
    }
    await c.query("SELECT setval('mission_seq', $1)", [Math.max(nMissions, 1)]);
    journal.info('base peuplée depuis le seed', { patients: seed.patients.length, medecins: seed.medecins.length, rendezVous: seed.rendezVous.length, interventions: seed.interventions.length });
  });
}

/**
 * Date d'un événement passé ou futur : jour de Tunis décalé, à l'heure donnée (UTC+1).
 * Les rendez-vous ordinaires tombent un jour ouvré (reculés au vendredi si besoin) ; les urgences peuvent arriver le week-end.
 */
export function dateRelative(decalageJours, heure, joursOuvres = true) {
  let d = decalageJours;
  if (joursOuvres) {
    for (let k = 0; k < 3; k++) {
      const dow = new Date(`${jourTunis(d)}T12:00:00Z`).getUTCDay();
      if (dow !== 0 && dow !== 6) break;
      d += decalageJours < 0 ? -1 : 1;
    }
  }
  return new Date(`${jourTunis(d)}T${heure}:00+01:00`);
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
