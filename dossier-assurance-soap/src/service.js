/**
 * Implémentation des opérations SOAP du WSDL DossierAssurance.
 * Les fautes métier (PatientInconnuFault, DroitsExpiresFault, RequeteInvalideFault) sont déclarées dans le WSDL
 * et renvoyées dans <detail> d'une soap:Fault (HTTP 500, conformément à SOAP 1.1).
 */
import { calculerFeuille, comparer, droitsExpires, plafondRestant, signatureValide, signer, tauxRemboursement } from './cnam.js';
import { CLE_SIGNATURE, pool, transaction } from './db.js';

const NS = 'http://sahalink.tn/dossier-assurance/v1';
const LIBELLES_FILIERE = { PUBLIQUE: 'filière publique', PRIVEE: 'filière privée', REMBOURSEMENT: 'système de remboursement' };
const ETABLISSEMENT = process.env.ETABLISSEMENT || 'Hôpital Universitaire Nour (fictif) — HUN-TUN';

export const journal = (message, donnees = {}) => {
  if (process.env.NODE_ENV !== 'test') console.log(JSON.stringify({ ts: new Date().toISOString(), niveau: 'info', service: 'dossier-assurance-soap', message, ...donnees }));
};

/** Faute SOAP 1.1 avec un élément de détail typé (déclaré dans le XSD). */
function faute(nom, detail, message, faultcode = 'soap:Client') {
  // elementFormDefault="qualified" : les éléments enfants portent aussi l'espace de noms
  const enfants = Object.fromEntries(Object.entries(detail).map(([k, v]) => [`tns:${k}`, v]));
  return { Fault: { faultcode, faultstring: message, detail: { [`tns:${nom}`]: { attributes: { 'xmlns:tns': NS }, ...enfants } }, statusCode: 500 } };
}
const patientInconnu = (id) => faute('PatientInconnuFault', { identifiantPatient: id, message: `Aucun assuré pour l'identifiant ${id}` }, `Patient inconnu : ${id}`);
const requeteInvalide = (champ, message) => faute('RequeteInvalideFault', { champ, message }, message);
const droitsExpiresFault = (a) => faute('DroitsExpiresFault', {
  identifiantPatient: a.patient_id, dateFinValidite: a.date_fin_validite, message: `Droits CNAM expirés depuis le ${a.date_fin_validite}`,
}, `Droits CNAM expirés pour ${a.patient_id}`);

// Normalisation des entrées (le module soap peut convertir xsd:date en Date et un élément unique en objet)
const texte = (v) => (v == null ? '' : typeof v === 'object' && '$value' in v ? String(v.$value) : String(v)).trim();
const date = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : texte(v));
const liste = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

async function assureOuFaute(id, client = pool) {
  const ident = texte(id);
  if (!/^P-\d{4}$/.test(ident)) throw requeteInvalide('identifiantPatient', 'Identifiant patient au format P-0001 attendu');
  const { rows } = await client.query('SELECT * FROM assure WHERE patient_id = $1', [ident]);
  if (!rows.length) throw patientInconnu(ident);
  return rows[0];
}

const versGarantie = (a) => ({ filiere: a.filiere, ald: a.ald, plafondAnnuel: a.plafond_annuel, plafondConsomme: a.plafond_consomme });

export const operations = {
  async verifierDroitsCNAM(args) {
    const a = await assureOuFaute(args.identifiantPatient);
    const codeActe = texte(args.codeActe);
    if (droitsExpires(a.date_fin_validite)) throw droitsExpiresFault(a);
    const vignetteOk = texte(args.codeVignetteCNAM) === a.code_vignette;
    const taux = vignetteOk ? tauxRemboursement(versGarantie(a)) : 0;
    journal('verifierDroitsCNAM', { patientId: a.patient_id, codeActe, droitsOuverts: vignetteOk, taux });
    return {
      droitsOuverts: vignetteOk,
      filiere: a.filiere,
      affectionLongueDuree: a.ald,
      tauxRemboursement: taux,
      dateFinValidite: a.date_fin_validite,
      plafondAnnuelRestant: plafondRestant(versGarantie(a)),
      motif: !vignetteOk ? 'Code de vignette CNAM non reconnu'
        : a.ald ? `Prise en charge intégrale (${a.code_ald}) pour l'acte ${codeActe}`
          : `Prise en charge à ${Math.round(taux * 100)} % (${LIBELLES_FILIERE[a.filiere]}) pour l'acte ${codeActe}`,
    };
  },

  async emettreFeuilleDeSoins(args) {
    const matricule = texte(args.matriculeMedecin);
    if (!/^MED-\d{5}$/.test(matricule)) throw requeteInvalide('matriculeMedecin', 'Matricule médecin au format MED-00000 attendu');
    const actes = liste(args.actes?.acte).map((x) => ({ lettreCle: texte(x.lettreCle), coefficient: Number(texte(x.coefficient)) }));
    const dateSoins = date(args.dateSoins) || new Date().toISOString().slice(0, 10);
    const reference = texte(args.referenceExterne) || null;

    const f = await transaction(async (c) => {
      const a = await assureOuFaute(args.identifiantPatient, c);
      await c.query('SELECT 1 FROM assure WHERE patient_id = $1 FOR UPDATE', [a.patient_id]); // plafond cohérent en concurrence
      if (droitsExpires(a.date_fin_validite)) throw droitsExpiresFault(a);
      let calc;
      try { calc = calculerFeuille(versGarantie(a), actes); } catch (e) { throw requeteInvalide('actes', e.message); }
      const { rows: [{ n }] } = await c.query("SELECT nextval('feuille_seq') AS n");
      const feuille = {
        numero: `FS-${new Date().getFullYear()}-${String(n).padStart(6, '0')}`, patientId: a.patient_id, matriculeMedecin: matricule, dateSoins, ...calc,
      };
      feuille.signature = signer(CLE_SIGNATURE, feuille);
      const { rows: [{ date_emission: emise }] } = await c.query(
        `INSERT INTO feuille_soins (numero, patient_id, matricule_medecin, date_soins, diagnostic, montant_total, taux, part_cnam, part_patient, statut, signature, reference_externe)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'CERTIFIEE',$10,$11) RETURNING date_emission`,
        [feuille.numero, a.patient_id, matricule, dateSoins, reference ? 'Prise en charge d\'urgence' : 'Consultation',
          calc.montantTotal, calc.tauxRemboursement, calc.partCNAM, calc.partPatient, feuille.signature, reference],
      );
      for (const l of calc.lignes) {
        await c.query('INSERT INTO ligne_feuille (numero, lettre_cle, coefficient, libelle, montant) VALUES ($1,$2,$3,$4,$5)', [feuille.numero, l.lettreCle, l.coefficient, l.libelle, l.montant]);
      }
      if (!a.ald) await c.query('UPDATE assure SET plafond_consomme = plafond_consomme + $2 WHERE patient_id = $1', [a.patient_id, calc.partCNAM]);
      return { ...feuille, dateEmission: emise };
    });
    journal('emettreFeuilleDeSoins', { numero: f.numero, patientId: f.patientId, montant: f.montantTotal, partCNAM: f.partCNAM, referenceExterne: reference });
    return {
      numeroFeuille: f.numero,
      lignes: { ligne: f.lignes.map((l) => ({ cotation: l.cotation, libelle: l.libelle, montant: l.montant })) },
      montantTotal: f.montantTotal,
      tauxRemboursement: f.tauxRemboursement,
      partCNAM: f.partCNAM,
      partPatient: f.partPatient,
      statut: 'CERTIFIEE',
      dateEmission: new Date(f.dateEmission).toISOString(),
      signature: f.signature,
    };
  },

  async consulterHistorique(args) {
    const a = await assureOuFaute(args.identifiantPatient);
    const debut = date(args.dateDebut) || '1900-01-01';
    const fin = date(args.dateFin) || '2999-12-31';
    const { rows } = await pool.query(
      `SELECT f.*, string_agg(l.lettre_cle || ' ' || trim(to_char(l.coefficient, 'FM9999990.##')), ' + ' ORDER BY l.id) AS cotation,
              string_agg(l.libelle, ' ; ' ORDER BY l.id) AS libelle
         FROM feuille_soins f JOIN ligne_feuille l ON l.numero = f.numero
        WHERE f.patient_id = $1 AND f.date_soins BETWEEN $2 AND $3
        GROUP BY f.numero ORDER BY f.date_soins DESC, f.numero DESC`,
      [a.patient_id, debut, fin],
    );
    const { rows: sejours } = await pool.query(
      'SELECT * FROM sejour WHERE patient_id = $1 AND date_entree <= $3 AND date_sortie >= $2 ORDER BY date_entree DESC', [a.patient_id, debut, fin],
    );
    return {
      identifiantPatient: a.patient_id,
      nomPatient: a.nom,
      actes: { acte: rows.map((f) => ({
        numeroFeuille: f.numero, date: f.date_soins, cotation: f.cotation, libelle: f.libelle, diagnostic: f.diagnostic,
        matriculeMedecin: f.matricule_medecin, montant: f.montant_total, partCNAM: f.part_cnam, statut: f.statut,
      })) },
      diagnostics: { diagnostic: [...new Set(rows.map((f) => f.diagnostic))] },
      sejours: { sejour: sejours.map((s) => ({ service: s.service, dateEntree: s.date_entree, dateSortie: s.date_sortie, motif: s.motif })) },
      totalPartCNAM: Math.round(rows.reduce((s, f) => s + f.part_cnam, 0) * 1000) / 1000,
    };
  },

  async comparerPrisesEnCharge(args) {
    const a = await assureOuFaute(args.identifiantPatient);
    const ids = [texte(args.idPriseEnCharge1), texte(args.idPriseEnCharge2)];
    if (ids[0] === ids[1]) throw requeteInvalide('idPriseEnCharge2', 'Les deux prises en charge doivent être différentes');
    const { rows } = await pool.query(
      `SELECT f.*, string_agg(l.lettre_cle || ' ' || trim(to_char(l.coefficient, 'FM9999990.##')), ' + ' ORDER BY l.id) AS cotation
         FROM feuille_soins f JOIN ligne_feuille l ON l.numero = f.numero
        WHERE f.patient_id = $1 AND f.numero = ANY($2) GROUP BY f.numero`,
      [a.patient_id, ids],
    );
    const pec = ids.map((id) => rows.find((r) => r.numero === id));
    const manquante = ids.find((id, i) => !pec[i]);
    if (manquante) throw requeteInvalide(manquante === ids[0] ? 'idPriseEnCharge1' : 'idPriseEnCharge2', `Prise en charge ${manquante} introuvable pour ${a.patient_id}`);
    const vue = (f) => ({
      numeroFeuille: f.numero, date: f.date_soins, cotation: f.cotation, montant: f.montant_total,
      tauxRemboursement: f.taux, partCNAM: f.part_cnam, partPatient: f.part_patient,
    });
    const [p1, p2] = pec.map(vue);
    return { priseEnCharge1: p1, priseEnCharge2: p2, ...comparer(p1, p2) };
  },

  async consulterDossier(args) {
    const a = await assureOuFaute(args.identifiantPatient);
    return {
      identifiantPatient: a.patient_id,
      nom: a.nom,
      dateNaissance: a.date_naissance,
      sexe: a.sexe,
      groupeSanguin: a.groupe_sanguin,
      identifiantUniqueCNAM: a.identifiant_unique,
      codeVignetteCNAM: a.code_vignette,
      filiere: a.filiere,
      affectionLongueDuree: a.ald,
      ...(a.code_ald ? { codeALD: a.code_ald } : {}),
      dateFinValidite: a.date_fin_validite,
      antecedents: a.antecedents,
      etablissement: ETABLISSEMENT,
    };
  },

  async verifierFeuilleDeSoins(args) {
    const numero = texte(args.numeroFeuille);
    const { rows: [f] } = await pool.query('SELECT * FROM feuille_soins WHERE numero = $1', [numero]);
    if (!f) throw requeteInvalide('numeroFeuille', `Feuille de soins inconnue : ${numero}`);
    const valide = signatureValide(CLE_SIGNATURE, {
      numero: f.numero, patientId: f.patient_id, matriculeMedecin: f.matricule_medecin, dateSoins: f.date_soins, montantTotal: f.montant_total, partCNAM: f.part_cnam,
    }, texte(args.signature));
    return { numeroFeuille: numero, signatureValide: valide, algorithme: 'HMAC-SHA256' };
  },
};

/** Structure attendue par le module soap : service > port > opérations. */
export const serviceSoap = { DossierAssuranceService: { DossierAssurancePort: operations } };
