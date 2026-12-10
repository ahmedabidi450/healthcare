/**
 * Accès PostgreSQL du service SOAP : schéma + peuplement initial depuis seed/donnees-demo.json.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { calculerFeuille, NOMENCLATURE, signer } from './cnam.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const SEED_PATH = process.env.SEED_PATH || path.resolve(ici, '../../seed/donnees-demo.json');
/** Clé HMAC des feuilles de soins : fournie par l'environnement (.env). À défaut, clé éphémère (les feuilles émises
 *  avant un redémarrage ne pourraient plus être vérifiées). */
export const CLE_SIGNATURE = process.env.SOAP_SIGNING_KEY || crypto.randomBytes(32).toString('hex');

pg.types.setTypeParser(1082, (v) => v);           // DATE -> 'AAAA-MM-JJ'
pg.types.setTypeParser(1700, (v) => Number(v));   // NUMERIC -> number

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://soap@localhost:55433/dossier_assurance' /* mot de passe : PGPASSWORD */,
  max: 10,
});

export async function transaction(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

export const chargerSeed = () => JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));

export async function initialiser({ tentatives = 30 } = {}) {
  for (let i = 1; ; i++) {
    try { await pool.query('SELECT 1'); break; } catch (e) {
      if (i >= tentatives) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  await pool.query(fs.readFileSync(path.resolve(ici, '../db/schema.sql'), 'utf8'));
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM assure');
  if (rows[0].n === 0) await peupler(chargerSeed());
}

async function peupler(seed) {
  await transaction(async (c) => {
    for (const [lettre, n] of Object.entries(NOMENCLATURE)) {
      await c.query('INSERT INTO nomenclature VALUES ($1,$2,$3)', [lettre, n.libelle, n.valeur]);
    }
    const assures = {};
    for (const p of seed.patients) {
      await c.query(
        `INSERT INTO assure (patient_id, nom, date_naissance, sexe, groupe_sanguin, identifiant_unique, code_vignette, filiere, ald, code_ald,
                             date_fin_validite, plafond_annuel, antecedents) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [p.id, p.nom, p.dateNaissance, p.sexe, p.groupeSanguin, p.cnam.identifiantUnique, p.cnam.codeVignette, p.cnam.filiere,
          p.cnam.ald, p.cnam.codeALD, p.cnam.dateFinValidite, p.cnam.plafondAnnuel, p.antecedents],
      );
      assures[p.id] = { filiere: p.cnam.filiere, ald: p.cnam.ald, plafondAnnuel: p.cnam.plafondAnnuel, plafondConsomme: 0 };
    }
    // Historique certifié : chaque acte du seed devient une feuille de soins signée
    for (const a of [...seed.actesCertifies].reverse()) {
      const assure = assures[a.patientId];
      const calc = calculerFeuille(assure, [{ lettreCle: a.lettreCle, coefficient: a.coefficient }]);
      const f = { numero: a.numeroFeuille, patientId: a.patientId, matriculeMedecin: a.matriculeMedecin, dateSoins: a.date, ...calc };
      await c.query(
        `INSERT INTO feuille_soins (numero, patient_id, matricule_medecin, date_soins, diagnostic, montant_total, taux, part_cnam, part_patient, statut, date_emission, signature)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'CERTIFIEE',$10,$11)`,
        [f.numero, f.patientId, f.matriculeMedecin, f.dateSoins, a.diagnostic, f.montantTotal, f.tauxRemboursement, f.partCNAM, f.partPatient,
          `${a.date}T10:00:00Z`, signer(CLE_SIGNATURE, f)],
      );
      await c.query('INSERT INTO ligne_feuille (numero, lettre_cle, coefficient, libelle, montant) VALUES ($1,$2,$3,$4,$5)',
        [f.numero, a.lettreCle, a.coefficient, a.libelle, calc.lignes[0].montant]);
      if (!assure.ald) assure.plafondConsomme += calc.partCNAM;
    }
    // Feuilles de soins des interventions d'urgence passées (même numéro et même correlationId que les autres services)
    for (const it of seed.interventions.filter((x) => x.numeroFeuille)) {
      const assure = assures[it.patientId];
      const calc = calculerFeuille(assure, it.actes);
      const t0 = new Date(Date.now() + it.decalageJours * 86400e3);
      const dateSoins = new Date(t0.getTime() + 3600e3).toISOString().slice(0, 10);
      const f = { numero: it.numeroFeuille, patientId: it.patientId, matriculeMedecin: it.matriculeMedecin, dateSoins, ...calc };
      await c.query(
        `INSERT INTO feuille_soins (numero, patient_id, matricule_medecin, date_soins, diagnostic, montant_total, taux, part_cnam, part_patient, statut, date_emission, signature, reference_externe)
         VALUES ($1,$2,$3,$4,'Prise en charge d''urgence',$5,$6,$7,$8,'CERTIFIEE',$9,$10,$11)`,
        [f.numero, f.patientId, f.matriculeMedecin, dateSoins, calc.montantTotal, calc.tauxRemboursement, calc.partCNAM, calc.partPatient,
          new Date(t0.getTime() + it.dureeClotureMinutes * 60e3), signer(CLE_SIGNATURE, f), it.correlationId],
      );
      for (const l of calc.lignes) {
        await c.query('INSERT INTO ligne_feuille (numero, lettre_cle, coefficient, libelle, montant) VALUES ($1,$2,$3,$4,$5)', [f.numero, l.lettreCle, l.coefficient, l.libelle, l.montant]);
      }
      if (!assure.ald) assure.plafondConsomme += calc.partCNAM;
    }
    for (const [id, a] of Object.entries(assures)) {
      if (a.plafondConsomme) await c.query('UPDATE assure SET plafond_consomme = $2 WHERE patient_id = $1', [id, a.plafondConsomme]);
    }
    for (const s of seed.sejours) {
      await c.query('INSERT INTO sejour (patient_id, service, date_entree, date_sortie, motif) VALUES ($1,$2,$3,$4,$5)',
        [s.patientId, s.service, s.entree, s.sortie, s.motif]);
    }
  });
  console.log(JSON.stringify({ niveau: 'info', service: 'dossier-assurance-soap', message: 'base peuplée depuis le seed', assures: seed.patients.length, feuilles: seed.actesCertifies.length }));
}
