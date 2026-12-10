/**
 * Modèles MongoDB (Mongoose) du tableau de bord médical + peuplement initial.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

const ici = path.dirname(fileURLToPath(import.meta.url));
const SEED_PATH = process.env.SEED_PATH || path.resolve(ici, '../../seed/donnees-demo.json');
const { Schema, model } = mongoose;
const opts = { versionKey: false };

export const Service = model('Service', new Schema({
  _id: String, nom: String, etage: String, lits: Number, telephone: String,
}, opts));

export const Medecin = model('Medecin', new Schema({
  _id: String, matricule: String, nom: String, specialite: String, service: String,
}, opts));

export const Patient = model('Patient', new Schema({
  _id: String,
  nom: { type: String, index: true },
  dateNaissance: String,
  sexe: String,
  groupeSanguin: String,
  service: { type: String, index: true },
  pathologies: [String],
  codesCIM10: [String],
  antecedents: String,
  medecinTraitantId: String,
  traitements: [{ _id: false, medicament: String, dosage: String, frequence: String, debut: String }],
  capteur: String,
}, opts));

export const Soin = model('Soin', new Schema({
  _id: String,
  patientId: { type: String, index: true },
  date: { type: String, index: true },
  type: String,
  libelle: String,
  service: String,
  medecin: String,
  notes: String,
}, opts));

/** Constantes saisies par un soignant (les mesures capteur restent dans le service gRPC). */
export const ConstanteSaisie = model('ConstanteSaisie', new Schema({
  patientId: { type: String, index: true },
  horodatage: String,
  frequenceCardiaque: Number,
  spo2: Number,
  frequenceRespiratoire: Number,
  tensionSystolique: Number,
  tensionDiastolique: Number,
  temperature: Number,
  conscience: String,
  chute: Boolean,
  scoreNews2: Number,
  niveau: String,
  source: { type: String, default: 'SAISIE' },
  saisiePar: String,
}, opts));

const etape = new Schema({ _id: false, etape: String, protocole: String, statut: String, horodatage: String, dureeMs: Number, detail: String });

export const Fiche = model('FicheIntervention', new Schema({
  _id: String,
  correlationId: { type: String, index: true },
  patientId: { type: String, index: true },
  statut: { type: String, index: true },
  creeLe: String,
  misAJourLe: String,
  niveauAlerte: String,
  typeAlerte: String,
  scoreNews2: Number,
  decision: String,
  constantes: Schema.Types.Mixed,
  couverture: { _id: false, statut: String, filiere: String, tauxRemboursement: Number, motif: String },
  rendezVous: { _id: false, id: String, debut: String, medecin: String },
  mission: { _id: false, id: String, ambulance: String, etaMinutes: Number, statut: String },
  conduiteATenir: [String],
  timeline: [etape],
  valideePar: String,
  numeroFeuilleSoins: String,
  commentaire: String,
}, opts));

const Compteur = model('Compteur', new Schema({ _id: String, valeur: Number }, opts));

export async function prochainNumero(nom) {
  const c = await Compteur.findByIdAndUpdate(nom, { $inc: { valeur: 1 } }, { upsert: true, new: true });
  return c.valeur;
}

const TYPE_PAR_LETTRE = { C: 'CONSULTATION', CS: 'CONSULTATION', K: 'ACTE_TECHNIQUE', B: 'BIOLOGIE', Z: 'IMAGERIE', AMI: 'SOIN_INFIRMIER', FU: 'INTERVENTION_URGENCE' };

export async function connecter() {
  const url = process.env.MONGO_URL || 'mongodb://localhost:27018/dashboard_medical';
  for (let i = 1; ; i++) {
    try {
      await mongoose.connect(url, { serverSelectionTimeoutMS: 2000 });
      break;
    } catch (e) {
      if (i >= 30) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  if ((await Patient.estimatedDocumentCount()) === 0) await peupler();
}

async function peupler() {
  const seed = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
  const medecinParMatricule = Object.fromEntries(seed.medecins.map((m) => [m.matricule, m]));
  const servicePatient = Object.fromEntries(seed.patients.map((p) => [p.id, p.service]));
  await Service.insertMany(seed.services.map((s) => ({ _id: s.code, nom: s.nom, etage: s.etage, lits: s.lits, telephone: s.telephone })));
  await Medecin.insertMany(seed.medecins.map((m) => ({ _id: m.id, matricule: m.matricule, nom: m.nom, specialite: m.specialite, service: m.service })));
  await Patient.insertMany(seed.patients.map((p) => ({
    _id: p.id, nom: p.nom, dateNaissance: p.dateNaissance, sexe: p.sexe, groupeSanguin: p.groupeSanguin, service: p.service,
    pathologies: p.pathologies, codesCIM10: p.codesCIM10, antecedents: p.antecedents, medecinTraitantId: p.medecinTraitantId,
    traitements: p.traitements, capteur: p.capteur,
  })));
  await Soin.insertMany([
    ...seed.actesCertifies.map((a) => ({
      _id: `SOIN-${a.numeroFeuille}`, patientId: a.patientId, date: a.date, type: TYPE_PAR_LETTRE[a.lettreCle] || 'CONSULTATION',
      libelle: a.libelle, service: servicePatient[a.patientId], medecin: medecinParMatricule[a.matriculeMedecin]?.nom, notes: `Diagnostic : ${a.diagnostic}`,
    })),
    ...seed.sejours.map((s, i) => ({
      _id: `SOIN-SEJ-${i + 1}`, patientId: s.patientId, date: s.entree, type: 'HOSPITALISATION',
      libelle: `Hospitalisation du ${s.entree} au ${s.sortie}`, service: s.service, notes: s.motif,
    })),
  ]);
  console.log(JSON.stringify({ niveau: 'info', service: 'dashboard-medical-graphql', message: 'base MongoDB peuplée depuis le seed', patients: seed.patients.length }));
}
