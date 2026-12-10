/**
 * Resolvers GraphQL : consolidation MongoDB (profil, soins, fiches) + gRPC (constantes, alertes).
 * Les champs coûteux (constantes, risque) ne sont calculés que s'ils sont demandés, et mémoïsés par requête.
 */
import { GraphQLError } from 'graphql';
import { ConstanteSaisie, Fiche, Medecin, Patient, Service, Soin, prochainNumero } from './modeles.js';
import { PubSub } from './pubsub.js';
import { age, fusionnerConstantes, news2, niveauRisque, ORDRE_NIVEAU_ALERTE, ORDRE_RISQUE, versConstante } from './risque.js';
import { acquitterAlerte, alertesRecentes, dernieresMesures, listerCapteurs } from './telemetrie.js';

export const pubsub = new PubSub();
export const ALERTE_RECUE = 'ALERTE_RECUE';
export const FICHE_MISE_A_JOUR = 'FICHE_MISE_A_JOUR';

const introuvable = (quoi, id) => new GraphQLError(`${quoi} introuvable : ${id}`, { extensions: { code: 'NOT_FOUND' } });
const interdit = (message) => new GraphQLError(message, { extensions: { code: 'FORBIDDEN' } });
const maintenant = () => new Date().toISOString();

/** Contexte par requête : identité transmise par la Gateway + caches des appels gRPC. */
export function creerContexte(entetes = {}) {
  const memo = new Map();
  const ctx = {
    role: entetes['x-user-role'] || 'SERVICE',
    utilisateur: entetes['x-user-id'] || 'service',
    sourcesIndisponibles: new Set(),
    async source(cle, fn, defaut) {
      if (!memo.has(cle)) memo.set(cle, fn().catch(() => { ctx.sourcesIndisponibles.add('telemetrie-grpc'); return defaut; }));
      return memo.get(cle);
    },
    mesures: (patientId) => ctx.source(`m:${patientId}`, async () => (await dernieresMesures(patientId, 120)).map(versConstante), []),
    capteurs: () => ctx.source('capteurs', async () => new Set((await listerCapteurs()).map((c) => c.patientId)), new Set()),
    async saisies(patientId) {
      const cle = `s:${patientId}`;
      if (!memo.has(cle)) memo.set(cle, ConstanteSaisie.find({ patientId }).sort({ horodatage: -1 }).limit(60).lean().exec());
      return (await memo.get(cle)).map(({ _id, patientId: _p, saisiePar: _s, ...c }) => c).reverse();
    },
    async derniere(patientId) {
      const toutes = fusionnerConstantes(await ctx.mesures(patientId), await ctx.saisies(patientId), 1);
      return toutes[0] ?? null;
    },
    async risque(patientId) {
      return niveauRisque(await ctx.derniere(patientId));
    },
  };
  return ctx;
}

const exigerSoignant = (ctx) => {
  if (!['MEDECIN', 'ADMIN', 'SERVICE'].includes(ctx.role)) throw interdit('Action réservée au personnel soignant');
};

export const resolvers = {
  Query: {
    patient: (_, { id }) => Patient.findById(id).lean().exec(),

    async patients(_, { filtre = {} }, ctx) {
      const q = {};
      if (filtre.service) q.service = filtre.service;
      if (filtre.pathologie) q.pathologies = { $regex: escape(filtre.pathologie), $options: 'i' };
      if (filtre.recherche) {
        const r = { $regex: escape(filtre.recherche), $options: 'i' };
        q.$or = [{ nom: r }, { _id: r }, { codesCIM10: r }, { pathologies: r }];
      }
      const liste = await Patient.find(q).sort({ _id: 1 }).lean().exec();
      const risques = await Promise.all(liste.map((p) => ctx.risque(p._id)));
      return liste
        .map((p, i) => ({ p, r: risques[i] }))
        .filter(({ r }) => !filtre.niveauRisque || r === filtre.niveauRisque)
        .sort((a, b) => ORDRE_RISQUE[a.r] - ORDRE_RISQUE[b.r] || a.p.nom.localeCompare(b.p.nom))
        .map(({ p }) => p);
    },

    historiqueSoins: (_, { patientId, depuis, limite }) => {
      const q = { patientId };
      if (depuis) q.date = { $gte: depuis.slice(0, 10) };
      return Soin.find(q).sort({ date: -1 }).limit(Math.min(Math.max(limite, 1), 100)).lean().exec();
    },

    fichesIntervention: (_, { statut, limite }) => Fiche.find(statut ? { statut } : {}).sort({ creeLe: -1 }).limit(Math.min(limite, 200)).lean().exec(),
    ficheIntervention: (_, { id }) => Fiche.findById(id).lean().exec(),
    services: () => Service.find().sort({ _id: 1 }).lean().exec(),
    medecins: () => Medecin.find().sort({ _id: 1 }).lean().exec(),

    alertes(_, { niveauMinimum, nonAcquittees, limite }) {
      const min = ORDRE_NIVEAU_ALERTE[niveauMinimum] ?? 0;
      return alertesRecentes
        .filter((a) => ORDRE_NIVEAU_ALERTE[a.niveau] >= min && (!nonAcquittees || !a.acquittee))
        .slice(0, Math.min(limite, 200));
    },

    async statistiques(_, __, ctx) {
      const [patients, capteurs, fichesOuvertes, services] = await Promise.all([
        Patient.find({}, { service: 1 }).lean().exec(), ctx.capteurs(), Fiche.countDocuments({ statut: { $ne: 'CLOTUREE' } }), Service.find().lean().exec(),
      ]);
      const risques = await Promise.all(patients.map((p) => ctx.risque(p._id)));
      return {
        totalPatients: patients.length,
        capteursConnectes: capteurs.size,
        alertesNonAcquittees: alertesRecentes.filter((a) => !a.acquittee && a.niveau !== 'INFO').length,
        fichesOuvertes,
        parNiveau: ['ELEVE', 'MOYEN', 'FAIBLE', 'INCONNU'].map((niveau) => ({ niveau, total: risques.filter((r) => r === niveau).length })),
        parService: services.map((s) => ({
          service: s._id,
          total: patients.filter((p) => p.service === s._id).length,
          aRisqueEleve: patients.filter((p, i) => p.service === s._id && risques[i] === 'ELEVE').length,
        })),
      };
    },
  },

  Mutation: {
    async creerFicheIntervention(_, { input }, ctx) {
      exigerSoignant(ctx);
      if (!(await Patient.exists({ _id: input.patientId }))) throw introuvable('Patient', input.patientId);
      const n = await prochainNumero('fiche');
      const t = maintenant();
      const fiche = await Fiche.create({
        _id: `FI-${String(n).padStart(4, '0')}`,
        ...input,
        constantes: input.constantes ? { ...input.constantes, horodatage: input.constantes.horodatage || t, source: 'CAPTEUR' } : null,
        conduiteATenir: input.conduiteATenir ?? [],
        timeline: input.timeline ?? [],
        statut: 'OUVERTE',
        creeLe: t,
        misAJourLe: t,
      });
      const f = fiche.toObject();
      pubsub.publier(FICHE_MISE_A_JOUR, f);
      return f;
    },

    async mettreAJourStatutFiche(_, { id, statut, details = {} }, ctx) {
      exigerSoignant(ctx);
      const f = await Fiche.findById(id);
      if (!f) throw introuvable('Fiche', id);
      if (f.statut === 'CLOTUREE') throw new GraphQLError('Une fiche clôturée ne peut plus être modifiée', { extensions: { code: 'BAD_USER_INPUT' } });
      f.statut = statut;
      f.misAJourLe = maintenant();
      if (details?.valideePar) f.valideePar = details.valideePar;
      if (details?.numeroFeuilleSoins) f.numeroFeuilleSoins = details.numeroFeuilleSoins;
      if (details?.commentaire) f.commentaire = details.commentaire;
      if (details?.etapes?.length) f.timeline.push(...details.etapes);
      await f.save();
      if (statut === 'CLOTUREE') {
        // L'intervention rejoint l'historique de soins du patient
        const p = await Patient.findById(f.patientId).lean().exec();
        await Soin.updateOne({ _id: `SOIN-${f._id}` }, {
          $set: {
            patientId: f.patientId, date: f.misAJourLe.slice(0, 10), type: 'INTERVENTION_URGENCE', service: p?.service,
            libelle: `Intervention d'urgence (${f.typeAlerte}, NEWS2 ${f.scoreNews2})`, medecin: f.valideePar,
            notes: [f.decision === 'AMBULANCE' ? `Mission ${f.mission?.id ?? ''}` : `Rendez-vous ${f.rendezVous?.id ?? ''}`, f.commentaire].filter(Boolean).join(' — '),
          },
        }, { upsert: true });
      }
      const o = f.toObject();
      pubsub.publier(FICHE_MISE_A_JOUR, o);
      return o;
    },

    async enregistrerConstantes(_, { input }, ctx) {
      exigerSoignant(ctx);
      if (!(await Patient.exists({ _id: input.patientId }))) throw introuvable('Patient', input.patientId);
      const score = news2(input);
      const c = await ConstanteSaisie.create({
        ...input, horodatage: input.horodatage || maintenant(), scoreNews2: score,
        niveau: score >= 7 ? 'CRITIQUE' : score >= 5 ? 'ALERTE' : score >= 3 ? 'INFO' : null, saisiePar: ctx.utilisateur,
      });
      const { _id, patientId, saisiePar, ...constante } = c.toObject();
      return constante;
    },

    async acquitterAlerte(_, { id }, ctx) {
      exigerSoignant(ctx);
      const locale = alertesRecentes.find((a) => a.id === id);
      try {
        await acquitterAlerte(id, ctx.utilisateur);
      } catch (e) {
        if (e.code === 5 && !locale) throw introuvable('Alerte', id); // NOT_FOUND
        if (e.code !== 5) throw new GraphQLError('Service de télémétrie indisponible', { extensions: { code: 'SERVICE_UNAVAILABLE' } });
      }
      if (!locale) throw introuvable('Alerte', id);
      locale.acquittee = true;
      return locale;
    },
  },

  Subscription: {
    alerteRecue: {
      subscribe: (_, { niveauMinimum }) => {
        const min = ORDRE_NIVEAU_ALERTE[niveauMinimum] ?? 0;
        return pubsub.iterateur(ALERTE_RECUE, (a) => ORDRE_NIVEAU_ALERTE[a.niveau] >= min);
      },
      resolve: (a) => a,
    },
    ficheMiseAJour: {
      subscribe: () => pubsub.iterateur(FICHE_MISE_A_JOUR),
      resolve: (f) => f,
    },
  },

  Patient: {
    id: (p) => p._id,
    age: (p) => age(p.dateNaissance),
    service: (p) => Service.findById(p.service).lean().exec(),
    medecinTraitant: (p) => Medecin.findById(p.medecinTraitantId).lean().exec(),
    capteurConnecte: async (p, _, ctx) => (await ctx.capteurs()).has(p._id),
    derniereConstante: (p, _, ctx) => ctx.derniere(p._id),
    dernieresConstantes: async (p, { limite }, ctx) => fusionnerConstantes(await ctx.mesures(p._id), await ctx.saisies(p._id), Math.min(Math.max(limite, 1), 300)),
    scoreNews2: async (p, _, ctx) => (await ctx.derniere(p._id))?.scoreNews2 ?? null,
    niveauRisque: (p, _, ctx) => ctx.risque(p._id),
    alertesRecentes: (p, { limite }) => alertesRecentes.filter((a) => a.patientId === p._id).slice(0, limite),
    historiqueSoins: (p, { limite }) => Soin.find({ patientId: p._id }).sort({ date: -1 }).limit(Math.min(limite, 100)).lean().exec(),
    fichesIntervention: (p) => Fiche.find({ patientId: p._id }).sort({ creeLe: -1 }).lean().exec(),
  },
  Service: {
    code: (s) => s._id,
    nbPatients: (s) => Patient.countDocuments({ service: s._id }),
    patients: (s) => Patient.find({ service: s._id }).sort({ nom: 1 }).lean().exec(),
  },
  Medecin: { id: (m) => m._id },
  Soin: { id: (s) => s._id },
  Alerte: { patient: (a) => Patient.findById(a.patientId).lean().exec() },
  FicheIntervention: {
    id: (f) => f._id,
    patient: (f) => Patient.findById(f.patientId).lean().exec(),
  },
};

function escape(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
