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
  await peuplerInterventions(seed);
  console.log(JSON.stringify({ niveau: 'info', service: 'dashboard-medical-graphql', message: 'base MongoDB peuplée depuis le seed', patients: seed.patients.length, interventions: seed.interventions.length }));
}

const LIBELLE_DECISION = { AMBULANCE: 'Ambulance engagée', RDV_URGENCE: 'Consultation d\'urgence réservée' };
const LIBELLE_ALERTE = { DESATURATION: 'Désaturation', DETRESSE_RESPIRATOIRE: 'Détresse respiratoire', TACHYCARDIE: 'Tachycardie', CHUTE: 'Chute', HYPOTENSION: 'Hypotension' };

/** Fiches d'intervention clôturées des 30 derniers jours, avec leur timeline (mêmes étapes que l'orchestrateur). */
async function peuplerInterventions(seed) {
  const patients = Object.fromEntries(seed.patients.map((p) => [p.id, p]));
  const iso = (t) => new Date(t).toISOString();
  const fiches = [];
  const soins = [];
  for (const [i, it] of seed.interventions.entries()) {
    const p = patients[it.patientId];
    const [h, mn] = it.heure.split(':').map(Number);
    const jour = new Date(Date.now() + 3600e3 + it.decalageJours * 86400e3).toISOString().slice(0, 10);
    const t0 = Date.parse(`${jour}T${String(h).padStart(2, '0')}:${String(mn).padStart(2, '0')}:00+01:00`);
    const tFin = t0 + it.dureeClotureMinutes * 60e3;
    const couvertureOk = it.couverture.statut === 'OUVERTE';
    const debutRdv = new Date(Math.ceil((t0 + 2 * 3600e3) / 1800e3) * 1800e3);
    const timeline = [
      { etape: 'Alerte reçue', protocole: 'gRPC', statut: 'SUCCES', horodatage: iso(t0), dureeMs: 4 + (i % 7), detail: `${LIBELLE_ALERTE[it.typeAlerte]} — ${it.valeur}` },
      { etape: 'Évaluation du risque', protocole: 'Interne', statut: 'SUCCES', horodatage: iso(t0 + 9), dureeMs: 1, detail: `Score NEWS2 ${it.scoreNews2} : ${it.decision === 'AMBULANCE' ? 'envoi d\'une ambulance' : 'consultation d\'urgence'}.` },
      couvertureOk
        ? { etape: 'Couverture vérifiée', protocole: 'SOAP', statut: 'SUCCES', horodatage: iso(t0 + 12), dureeMs: 60 + (i * 13) % 90, detail: `Prise en charge à ${Math.round(it.couverture.tauxRemboursement * 100)} %.` }
        : { etape: 'Couverture vérifiée', protocole: 'SOAP', statut: 'AVERTISSEMENT', horodatage: iso(t0 + 12), dureeMs: 70, detail: 'Droits CNAM expirés : couverture à régulariser, la prise en charge continue.' },
      it.decision === 'AMBULANCE'
        ? { etape: 'Ambulance engagée', protocole: 'REST', statut: 'SUCCES', horodatage: iso(t0 + 150), dureeMs: 40 + (i * 7) % 60, detail: `${it.ambulance} en route (${String(it.distanceKm).replace('.', ',')} km), arrivée estimée dans ${it.etaMinutes} min.` }
        : { etape: 'Consultation d\'urgence réservée', protocole: 'REST', statut: 'SUCCES', horodatage: iso(t0 + 150), dureeMs: 45, detail: `Consultation réservée à ${debutRdv.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' })}.` },
      { etape: 'Fiche d\'intervention créée', protocole: 'GraphQL', statut: 'SUCCES', horodatage: iso(t0 + 210), dureeMs: 18 + (i % 9), detail: 'Fiche disponible sur le tableau de bord des médecins.' },
      { etape: 'Équipes notifiées', protocole: 'SSE', statut: 'SUCCES', horodatage: iso(t0 + 240), dureeMs: 30 + (i % 40), detail: 'Alerte affichée sur les postes de l\'équipe médicale, médecin traitant et proche prévenus par e-mail.' },
      couvertureOk
        ? { etape: 'Validation médicale', protocole: 'SOAP', statut: 'SUCCES', horodatage: iso(tFin), dureeMs: 45, detail: `Feuille de soins ${it.numeroFeuille} certifiée.` }
        : { etape: 'Validation médicale', protocole: 'SOAP', statut: 'AVERTISSEMENT', horodatage: iso(tFin), dureeMs: 1, detail: 'Feuille de soins non émise : dossier transmis au service de facturation pour régularisation.' },
      { etape: 'Intervention clôturée', protocole: 'GraphQL', statut: 'SUCCES', horodatage: iso(tFin + 80), dureeMs: 0, detail: `Validée par ${it.valideePar}.` },
    ];
    const missionNum = seed.interventions.slice(0, i + 1).filter((x) => x.decision === 'AMBULANCE').length;
    fiches.push({
      _id: `FI-${String(i + 1).padStart(4, '0')}`,
      correlationId: it.correlationId,
      patientId: p.id,
      statut: 'CLOTUREE',
      creeLe: iso(t0 + 210),
      misAJourLe: iso(tFin + 80),
      niveauAlerte: it.niveauAlerte,
      typeAlerte: it.typeAlerte,
      scoreNews2: it.scoreNews2,
      decision: it.decision,
      couverture: couvertureOk ? { statut: 'OUVERTE', filiere: it.couverture.filiere, tauxRemboursement: it.couverture.tauxRemboursement, motif: null } : { statut: 'A_REGULARISER', motif: it.couverture.motif },
      mission: it.decision === 'AMBULANCE' ? { id: `MIS-${String(missionNum).padStart(4, '0')}`, ambulance: it.ambulance, etaMinutes: it.etaMinutes, statut: 'CLOTUREE' } : null,
      rendezVous: it.decision === 'RDV_URGENCE' ? { id: `URG-${it.reference}`, debut: debutRdv.toISOString(), medecin: it.valideePar } : null,
      conduiteATenir: it.conduiteATenir,
      timeline,
      valideePar: it.valideePar,
      numeroFeuilleSoins: it.numeroFeuille,
      commentaire: it.commentaire,
    });
    soins.push({
      _id: `SOIN-FI-${String(i + 1).padStart(4, '0')}`, patientId: p.id, date: jour, type: 'INTERVENTION_URGENCE', service: p.service,
      libelle: `Intervention d'urgence — ${LIBELLE_ALERTE[it.typeAlerte].toLowerCase()}`, medecin: it.valideePar,
      notes: [LIBELLE_DECISION[it.decision], it.commentaire].join(' — '),
    });
  }
  await Fiche.insertMany(fiches);
  await Soin.insertMany(soins);
  await Compteur.updateOne({ _id: 'fiche' }, { $set: { valeur: fiches.length } }, { upsert: true });
}
