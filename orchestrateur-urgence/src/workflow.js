/**
 * Workflow « Prise en charge automatisée d'une alerte à domicile » (cahier des charges, section 4).
 *
 *   1. gRPC    : alerte CRITIQUE reçue (SAbonnerAlertes) + dernières constantes (DernieresMesures)
 *   2. Triage  : score inspiré du NEWS2 -> RDV d'urgence (risque moyen) ou ambulance (risque élevé)
 *   3. SOAP    : consulterDossier, consulterHistorique, verifierDroitsCNAM
 *                (droits expirés ou SOAP en panne -> l'urgence continue, « couverture à régulariser »)
 *   4. REST    : POST /api/rendez-vous/urgence ou POST /api/ambulances/missions
 *   5. GraphQL : creerFicheIntervention (fiche sur le tableau de bord du médecin)
 *   6. Temps réel : événement poussé au navigateur (SSE via la Gateway) + e-mail simulé (MailHog)
 *   7. Clôture : après validation du médecin, SOAP emettreFeuilleDeSoins puis GraphQL mettreAJourStatutFiche
 *
 * Chaque exécution porte un correlationId propagé dans tous les appels et journaux ; chaque étape est
 * horodatée et chronométrée (timeline de l'intervention).
 */
import crypto from 'node:crypto';
import { appelGraphql, appelGrpc, appelRest, appelSoap } from './clients.js';
import { journal } from './journal.js';
import { notifierParEmail } from './notification.js';
import { CircuitOuvertErreur, Disjoncteur } from './resilience.js';
import { actesFactures, libelleAlerte, trier } from './triage.js';

const MUTATION_FICHE = `mutation CreerFiche($input: FicheInput!) {
  creerFicheIntervention(input: $input) { id statut creeLe }
}`;
const MUTATION_STATUT = `mutation Statut($id: ID!, $statut: StatutFiche!, $details: DetailsStatutInput) {
  mettreAJourStatutFiche(id: $id, statut: $statut, details: $details) { id statut misAJourLe }
}`;

export class Orchestrateur {
  constructor({ seed, diffuser = () => {}, config = {} }) {
    this.patients = new Map(seed.patients.map((p) => [p.id, p]));
    this.medecins = new Map(seed.medecins.map((m) => [m.id, m]));
    this.diffuser = diffuser;
    this.workflows = [];                 // plus récents en premier
    this.fileRejeu = [];
    this.modeAuto = true;
    this.antiRebondMs = config.antiRebondMs ?? 120000;
    this.dernierAuto = new Map();
    this.sequence = 0;
    const opts = {
      seuil: Number(config.seuil ?? 3),
      delaiMs: Number(config.delaiMs ?? 15000),
      tentatives: Number(config.tentatives ?? 2),
      surFermeture: (s) => {
        journal('info', `circuit ${s} refermé : rejeu de la file`);
        this.diffuser('resilience', this.etatResilience());
        this.rejouer().catch(() => {});
      },
    };
    this.disjoncteurs = { soap: new Disjoncteur('soap', opts), rest: new Disjoncteur('rest', opts), graphql: new Disjoncteur('graphql', opts) };
  }

  // ------------------------------------------------------------------ déclenchement
  /** Alerte reçue du flux gRPC : lance un workflow automatique si elle est CRITIQUE et pas déjà prise en charge. */
  surAlerte(alerte) {
    if (!this.modeAuto || alerte.niveau !== 'CRITIQUE') return null;
    const ouvert = this.workflows.find((w) => w.patientId === alerte.patientId && !['CLOTURE', 'ECHEC'].includes(w.statut));
    if (ouvert) return null;
    if (Date.now() - (this.dernierAuto.get(alerte.patientId) ?? 0) < this.antiRebondMs) return null;
    this.dernierAuto.set(alerte.patientId, Date.now());
    const wf = this.creer(alerte.patientId, 'AUTOMATIQUE');
    this.executer(wf, alerte).catch((e) => journal('error', 'workflow en échec', { correlationId: wf.correlationId, erreur: e.message }));
    return wf;
  }

  /** Déclenchement manuel par un médecin (ou par l'interface de démonstration). */
  async lancerManuellement(patientId, utilisateur) {
    if (!this.patients.has(patientId)) throw Object.assign(new Error(`Patient inconnu : ${patientId}`), { status: 404 });
    const wf = this.creer(patientId, 'MANUEL', utilisateur);
    await this.executer(wf, null);
    return wf;
  }

  creer(patientId, declencheur, utilisateur = 'système') {
    const p = this.patients.get(patientId);
    // Identifiant lisible et unique même après un redémarrage : WF-AAMMJJ-HHMMSS-n
    const iso = new Date().toISOString();
    const wf = {
      id: `WF-${iso.slice(2, 10).replace(/-/g, '')}-${iso.slice(11, 19).replace(/:/g, '')}-${++this.sequence}`,
      correlationId: crypto.randomUUID(),
      patientId,
      patient: p.nom,
      service: p.service,
      declencheur,
      declenchePar: utilisateur,
      statut: 'EN_COURS',
      modeDegrade: false,
      debut: new Date().toISOString(),
      etapes: [],
      alerte: null,
      triage: null,
      couverture: null,
      rendezVous: null,
      mission: null,
      ficheId: null,
      feuille: null,
    };
    this.workflows.unshift(wf);
    if (this.workflows.length > 100) this.workflows.pop();
    return wf;
  }

  // ------------------------------------------------------------------ étapes
  async etape(wf, { etape, protocole }, fn) {
    const e = { etape, protocole, statut: 'EN_COURS', horodatage: new Date().toISOString(), dureeMs: 0, detail: '', echanges: [] };
    wf.etapes.push(e);
    this.diffuser('workflow', this.resume(wf));
    const t0 = performance.now();
    try {
      Object.assign(e, { statut: 'SUCCES' }, await fn(e));
    } catch (err) {
      e.statut = 'ECHEC';
      e.detail = 'Étape interrompue : l\'équipe technique a été informée.';
      e.technique = err.message;
    }
    e.dureeMs = Math.round(performance.now() - t0);
    if (e.statut === 'DEGRADE') wf.modeDegrade = true;
    journal(e.statut === 'ECHEC' ? 'error' : 'info', `étape ${etape} : ${e.statut}`, { correlationId: wf.correlationId, workflowId: wf.id, protocole, dureeMs: e.dureeMs, technique: e.technique });
    this.diffuser('workflow', this.resume(wf));
    return e;
  }

  async executer(wf, alerte) {
    const c = wf.correlationId;
    const p = this.patients.get(wf.patientId);
    const t0 = Date.now();
    journal('info', 'workflow démarré', { correlationId: c, workflowId: wf.id, patientId: wf.patientId, declencheur: wf.declencheur });

    // 1. gRPC — alerte + dernières constantes
    let mesures = [];
    await this.etape(wf, { etape: 'Alerte reçue', protocole: 'gRPC' }, async (e) => {
      let indisponible = null;
      try {
        mesures = (await appelGrpc('DernieresMesures', { patientId: wf.patientId, limite: 20 }, c)).mesures;
      } catch (err) {
        indisponible = err.message; // le triage se fera sur la seule alerte
      }
      const derniere = mesures.at(-1) ?? alerte?.mesure ?? null;
      wf.alerte = alerte ?? {
        id: null, niveau: derniere?.niveau && derniere.niveau !== 'NIVEAU_INCONNU' ? derniere.niveau : 'INFO', type: 'DECLENCHEMENT_MANUEL',
        valeur: derniere ? `FC ${derniere.frequenceCardiaque} · SpO2 ${derniere.spo2} %` : 'aucune mesure', description: 'Prise en charge déclenchée par un soignant',
        scoreNews2: derniere?.scoreNews2 ?? 0, horodatage: new Date().toISOString(), mesure: derniere ?? null,
      };
      e.echanges.push(
        alerte ? { operation: 'SAbonnerAlertes (flux serveur)', reponse: { id: alerte.id, niveau: alerte.niveau, type: alerte.type, valeur: alerte.valeur, scoreNews2: alerte.scoreNews2 } }
          : { operation: 'Déclenchement manuel', reponse: { par: wf.declenchePar } },
        { operation: 'DernieresMesures (unaire)', requete: { patientId: wf.patientId, limite: 20 }, reponse: indisponible ? { erreur: indisponible } : { mesures: mesures.length, derniere } },
      );
      if (indisponible) return { statut: 'DEGRADE', detail: `${libelleAlerte(wf.alerte.type)} — ${wf.alerte.valeur}. Historique des constantes momentanément indisponible : évaluation fondée sur l'alerte seule.`, technique: indisponible };
      return { detail: `${libelleAlerte(wf.alerte.type)} — ${wf.alerte.valeur}` };
    });

    // 2. Triage NEWS2
    await this.etape(wf, { etape: 'Évaluation du risque', protocole: 'Interne' }, async () => {
      const echelle2 = p.pathologies.some((x) => /BPCO/i.test(x));
      wf.triage = trier(wf.alerte, mesures, { echelle2 });
      const libelle = { AMBULANCE: 'envoi d\'une ambulance', RDV_URGENCE: 'consultation d\'urgence', SURVEILLANCE: 'surveillance rapprochée' }[wf.triage.decision];
      return { detail: `Score NEWS2 ${wf.triage.score}, risque ${wf.triage.niveauRisque === 'ELEVE' ? 'élevé' : wf.triage.niveauRisque === 'MOYEN' ? 'moyen' : 'faible'} : ${libelle}${wf.triage.decision === 'AMBULANCE' ? ` (priorité ${wf.triage.priorite.slice(1)})` : ''}.` };
    });

    // 3. SOAP — dossier, historique, droits CNAM
    await this.etape(wf, { etape: 'Couverture vérifiée', protocole: 'SOAP' }, async (e) => {
      const codeActe = wf.triage.decision === 'AMBULANCE' ? 'FU' : 'CS';
      const soapProtege = (op, args) => this.disjoncteurs.soap.executer(() => appelSoap(op, args, c));
      try {
        const dossier = await soapProtege('consulterDossier', { identifiantPatient: wf.patientId });
        e.echanges.push(echangeSoap(dossier));
        const unAn = new Date(Date.now() - 365 * 86400e3).toISOString().slice(0, 10);
        const histo = await soapProtege('consulterHistorique', { identifiantPatient: wf.patientId, dateDebut: unAn });
        e.echanges.push(echangeSoap(histo));
        wf.antecedents = dossier.resultat.antecedents;
        const droits = await soapProtege('verifierDroitsCNAM', { identifiantPatient: wf.patientId, codeVignetteCNAM: dossier.resultat.codeVignetteCNAM, codeActe });
        e.echanges.push(echangeSoap(droits));
        const r = droits.resultat;
        wf.couverture = r.droitsOuverts
          ? { statut: 'OUVERTE', filiere: r.filiere, tauxRemboursement: Number(r.tauxRemboursement), motif: r.motif }
          : { statut: 'A_REGULARISER', filiere: r.filiere, tauxRemboursement: 0, motif: r.motif };
        const nbActes = [].concat(histo.resultat.actes?.acte ?? []).length;
        return { detail: r.droitsOuverts ? `${r.motif}. ${nbActes} acte${nbActes > 1 ? 's' : ''} pris en charge sur les 12 derniers mois.` : `${r.motif} : couverture à régulariser, la prise en charge continue.` };
      } catch (err) {
        if (err.metier) {
          // Faute métier (ex. DroitsExpiresFault) : l'urgence passe avant la facturation
          e.echanges.push({ operation: err.faute, requete: err.xmlRequete, reponse: err.xmlReponse });
          wf.couverture = { statut: 'A_REGULARISER', motif: err.message };
          return { statut: 'AVERTISSEMENT', detail: err.faute === 'DroitsExpiresFault' ? 'Droits CNAM expirés : couverture à régulariser, la prise en charge continue.' : 'Couverture non confirmée par la caisse : à régulariser, la prise en charge continue.', technique: `${err.faute} : ${err.message}` };
        }
        wf.couverture = { statut: 'A_REGULARISER', motif: 'Service CNAM indisponible' };
        return {
          statut: 'DEGRADE',
          detail: 'Caisse d\'assurance momentanément injoignable : couverture à régulariser, la prise en charge continue.',
          technique: err instanceof CircuitOuvertErreur ? 'circuit SOAP ouvert' : err.message,
        };
      }
    });

    // 4. REST — rendez-vous d'urgence ou ambulance
    await this.etape(wf, { etape: wf.triage.decision === 'AMBULANCE' ? 'Ambulance engagée' : wf.triage.decision === 'RDV_URGENCE' ? 'Consultation d\'urgence réservée' : 'Orientation', protocole: 'REST' }, async (e) => {
      if (wf.triage.decision === 'SURVEILLANCE') return { statut: 'IGNORE', detail: 'Risque faible : surveillance à domicile, sans déplacement.' };
      const motif = `${wf.alerte.type} — NEWS2 ${wf.triage.score}`; // code brut : le client web le traduit
      try {
        if (wf.triage.decision === 'AMBULANCE') {
          const corps = { patientId: wf.patientId, motif, priorite: wf.triage.priorite, correlationId: c };
          const r = await this.disjoncteurs.rest.executer(() => appelRest('POST', '/api/ambulances/missions', corps, c));
          e.echanges.push({ operation: 'POST /api/ambulances/missions', requete: corps, status: r.status, reponse: r.reponse });
          const m = r.reponse;
          wf.mission = { id: m.id, ambulance: m.ambulance, etaMinutes: m.etaMinutes, statut: m.statut, distanceKm: m.distanceKm, equipage: m.equipage };
          return { detail: `${m.ambulance} en route (${String(m.distanceKm).replace('.', ',')} km), arrivée estimée dans ${m.etaMinutes} min.` };
        }
        const corps = { patientId: wf.patientId, motif, scoreNews2: wf.triage.score, correlationId: c };
        const r = await this.disjoncteurs.rest.executer(() => appelRest('POST', '/api/rendez-vous/urgence', corps, c));
        e.echanges.push({ operation: 'POST /api/rendez-vous/urgence', requete: corps, status: r.status, reponse: r.reponse });
        const rdv = r.reponse;
        wf.rendezVous = { id: rdv.id, debut: rdv.debut, medecin: rdv.medecin };
        return { detail: `Consultation le ${formatTunis(rdv.debut)} avec ${rdv.medecin}.` };
      } catch (err) {
        if (err.code === 'AUCUNE_AMBULANCE') {
          return { statut: 'AVERTISSEMENT', detail: 'Aucune ambulance de l\'hôpital disponible : appel transféré au SAMU (190).' };
        }
        if (err.metier) return { statut: 'AVERTISSEMENT', detail: 'Réservation automatique impossible : orientation à confirmer par la régulation.', technique: err.message };
        return { statut: 'DEGRADE', detail: 'Réservation automatique indisponible : régulation manuelle, appeler le SAMU (190).', technique: err.message };
      }
    });

    // 5. GraphQL — fiche d'intervention
    await this.etape(wf, { etape: 'Fiche d\'intervention créée', protocole: 'GraphQL' }, async (e) => {
      const input = this.entreeFiche(wf);
      e.echanges.push({ operation: 'mutation creerFicheIntervention', requete: MUTATION_FICHE });
      try {
        const d = await this.disjoncteurs.graphql.executer(() => appelGraphql(MUTATION_FICHE, { input }, c));
        wf.ficheId = d.creerFicheIntervention.id;
        e.echanges.push({ operation: 'réponse', reponse: d });
        return { detail: 'Fiche disponible sur le tableau de bord des médecins.' };
      } catch (err) {
        this.ajouterRejeu(wf, 'fiche', 'Publication de la fiche d\'intervention');
        return { statut: 'DEGRADE', detail: 'Publication différée : la fiche sera transmise automatiquement dès que possible.', technique: err.message };
      }
    });

    // 6. Notification temps réel (SSE) + e-mail simulé
    await this.etape(wf, { etape: 'Équipes notifiées', protocole: 'SSE' }, async () => {
      this.diffuser('urgence', this.resume(wf));
      const mail = await notifierParEmail(wf, p, this.medecins.get(p.medecinTraitantId)).catch((err) => ({ envoye: false, raison: err.message }));
      return { detail: `Alerte affichée sur les postes de l'équipe médicale${mail.envoye ? `, ${mail.destinataires} prévenus par e-mail` : ''}.`, technique: mail.raison };
    });

    wf.statut = wf.etapes.some((x) => x.statut === 'ECHEC') ? 'ECHEC' : 'EN_ATTENTE_VALIDATION';
    wf.dureeMs = Date.now() - t0;
    journal('info', `workflow ${wf.statut}`, { correlationId: c, workflowId: wf.id, dureeMs: wf.dureeMs, modeDegrade: wf.modeDegrade, decision: wf.triage?.decision });
    this.diffuser('workflow', this.resume(wf));
    return wf;
  }

  /** 7. Clôture après validation du médecin : feuille de soins (SOAP) puis fiche clôturée (GraphQL). */
  async cloturer(id, { medecinId, utilisateur, commentaire }) {
    const wf = this.workflows.find((w) => w.id === id);
    if (!wf) throw Object.assign(new Error(`Workflow inconnu : ${id}`), { status: 404 });
    if (!['EN_ATTENTE_VALIDATION', 'EN_ATTENTE_CNAM'].includes(wf.statut)) {
      throw Object.assign(new Error(`Le workflow est ${wf.statut.toLowerCase().replace(/_/g, ' ')} : clôture impossible`), { status: 409 });
    }
    const p = this.patients.get(wf.patientId);
    const medecin = this.medecins.get(medecinId) ?? this.medecins.get(p.medecinTraitantId);
    wf.valideePar = medecin.nom;
    wf.commentaire = commentaire || null;
    wf.matriculeMedecin = medecin.matricule;
    const c = wf.correlationId;

    const feuille = await this.etape(wf, { etape: 'Validation médicale', protocole: 'SOAP' }, async (e) => {
      if (wf.couverture?.statut === 'A_REGULARISER' && wf.couverture.motif !== 'Service CNAM indisponible') {
        return { statut: 'AVERTISSEMENT', detail: 'Feuille de soins non émise : dossier transmis au service de facturation pour régularisation.', technique: wf.couverture.motif };
      }
      try {
        const f = await this.emettreFeuille(wf);
        e.echanges.push(echangeSoap(f));
        return { detail: `Feuille de soins ${wf.feuille.numero} certifiée.` };
      } catch (err) {
        if (err.metier) {
          e.echanges.push({ operation: err.faute, requete: err.xmlRequete, reponse: err.xmlReponse });
          return { statut: 'AVERTISSEMENT', detail: 'La caisse n\'a pas certifié la feuille de soins : dossier transmis au service de facturation.', technique: `${err.faute} : ${err.message}` };
        }
        this.ajouterRejeu(wf, 'feuille', 'Émission de la feuille de soins');
        return { statut: 'DEGRADE', detail: 'Caisse d\'assurance momentanément injoignable : la feuille de soins sera émise automatiquement.', technique: err.message };
      }
    });

    if (feuille.statut === 'DEGRADE') {
      wf.statut = 'EN_ATTENTE_CNAM';
      await this.majFiche(wf, 'A_VALIDER', "Feuille de soins en attente de la caisse d'assurance").catch(() => {});
    } else {
      await this.etape(wf, { etape: 'Intervention clôturée', protocole: 'GraphQL' }, async () => {
        try {
          await this.majFiche(wf, 'CLOTUREE', wf.commentaire);
          return { detail: `Validée par ${wf.valideePar.replace(/ \(.*\)$/, '')}.` };
        } catch (err) {
          this.ajouterRejeu(wf, 'cloture', 'Clôture de la fiche');
          return { statut: 'DEGRADE', detail: 'Clôture enregistrée : la fiche sera mise à jour automatiquement.', technique: err.message };
        }
      });
      wf.statut = 'CLOTURE';
      wf.fin = new Date().toISOString();
    }
    journal('info', `workflow ${wf.statut}`, { correlationId: c, workflowId: wf.id, feuille: wf.feuille?.numero });
    this.diffuser('workflow', this.resume(wf));
    return wf;
  }

  async emettreFeuille(wf) {
    const r = await this.disjoncteurs.soap.executer(() => appelSoap('emettreFeuilleDeSoins', {
      identifiantPatient: wf.patientId,
      matriculeMedecin: wf.matriculeMedecin,
      actes: { acte: actesFactures(wf.triage.decision) },
      dateSoins: new Date().toISOString().slice(0, 10),
      referenceExterne: wf.correlationId,
    }, wf.correlationId));
    const f = r.resultat;
    wf.feuille = { numero: f.numeroFeuille, montantTotal: Number(f.montantTotal), partCNAM: Number(f.partCNAM), partPatient: Number(f.partPatient), statut: f.statut };
    return r;
  }

  async majFiche(wf, statut, commentaire) {
    if (!wf.ficheId) {
      const d = await this.disjoncteurs.graphql.executer(() => appelGraphql(MUTATION_FICHE, { input: this.entreeFiche(wf) }, wf.correlationId));
      wf.ficheId = d.creerFicheIntervention.id;
    }
    // Étapes terminées depuis la dernière publication, plus l'étape de clôture elle-même
    const terminees = wf.etapes.slice(wf.etapesPubliees ?? 0).filter((e) => e.statut !== 'EN_COURS');
    const etapes = terminees.map(versEtapeFiche);
    if (statut === 'CLOTUREE') {
      etapes.push({ etape: 'Intervention clôturée', protocole: 'GraphQL', statut: 'SUCCES', horodatage: new Date().toISOString(), dureeMs: 0, detail: `Validée par ${wf.valideePar.replace(/ \(.*\)$/, '')}.` });
    }
    await this.disjoncteurs.graphql.executer(() => appelGraphql(MUTATION_STATUT, {
      id: wf.ficheId,
      statut,
      details: { valideePar: wf.valideePar, numeroFeuilleSoins: wf.feuille?.numero, commentaire: commentaire || undefined, etapes },
    }, wf.correlationId));
    wf.etapesPubliees = (wf.etapesPubliees ?? 0) + terminees.length;
  }

  entreeFiche(wf) {
    const m = wf.alerte?.mesure;
    return {
      correlationId: wf.correlationId,
      patientId: wf.patientId,
      niveauAlerte: ['INFO', 'ALERTE', 'CRITIQUE'].includes(wf.alerte?.niveau) ? wf.alerte.niveau : 'INFO',
      typeAlerte: wf.alerte?.type ?? 'INCONNU',
      scoreNews2: wf.triage?.score ?? 0,
      decision: wf.triage?.decision ?? 'SURVEILLANCE',
      constantes: m ? {
        patientId: wf.patientId, frequenceCardiaque: m.frequenceCardiaque, spo2: m.spo2, frequenceRespiratoire: m.frequenceRespiratoire,
        tensionSystolique: m.tensionSystolique, tensionDiastolique: m.tensionDiastolique, temperature: Math.round(m.temperature * 10) / 10,
        conscience: m.conscience || 'A', chute: !!m.chute, horodatage: m.horodatage,
      } : null,
      couverture: wf.couverture ?? { statut: 'A_REGULARISER', motif: 'Non vérifiée' },
      rendezVous: wf.rendezVous ? { id: wf.rendezVous.id, debut: wf.rendezVous.debut, medecin: wf.rendezVous.medecin } : null,
      mission: wf.mission ? { id: wf.mission.id, ambulance: wf.mission.ambulance, etaMinutes: wf.mission.etaMinutes, statut: wf.mission.statut } : null,
      conduiteATenir: wf.triage?.conduiteATenir ?? [],
      timeline: this.etapesPourCreation(wf),
    };
  }

  /** Étapes terminées publiées à la création de la fiche (les suivantes seront ajoutées à la mise à jour). */
  etapesPourCreation(wf) {
    const terminees = wf.etapes.filter((e) => e.statut !== 'EN_COURS');
    wf.etapesPubliees = terminees.length;
    return terminees.map(versEtapeFiche);
  }

  // ------------------------------------------------------------------ file de rejeu (dead-letter queue)
  ajouterRejeu(wf, type, libelle) {
    if (this.fileRejeu.some((x) => x.workflowId === wf.id && x.type === type)) return;
    this.fileRejeu.push({ id: `DLQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, workflowId: wf.id, correlationId: wf.correlationId, type, libelle, tentatives: 0, ajouteLe: new Date().toISOString(), derniereErreur: null });
    this.diffuser('resilience', this.etatResilience());
  }

  #rejeuEnCours = false;
  async rejouer() {
    if (this.#rejeuEnCours) return { rejoues: 0, restants: this.fileRejeu.length };
    this.#rejeuEnCours = true;
    let rejoues = 0;
    try {
      for (const item of [...this.fileRejeu]) {
        const wf = this.workflows.find((w) => w.id === item.workflowId);
        if (!wf) { this.fileRejeu.splice(this.fileRejeu.indexOf(item), 1); continue; }
        item.tentatives++;
        try {
          if (item.type === 'fiche' && !wf.ficheId) {
            const d = await this.disjoncteurs.graphql.executer(() => appelGraphql(MUTATION_FICHE, { input: this.entreeFiche(wf) }, wf.correlationId));
            wf.ficheId = d.creerFicheIntervention.id;
          } else if (item.type === 'feuille') {
            await this.emettreFeuille(wf);
            wf.etapes.push({ etape: 'Feuille de soins émise', protocole: 'SOAP', statut: 'SUCCES', horodatage: new Date().toISOString(), dureeMs: 0, detail: `Feuille de soins ${wf.feuille.numero} certifiée après le rétablissement de la caisse.`, echanges: [] });
            await this.majFiche(wf, 'CLOTUREE', wf.commentaire);
            wf.statut = 'CLOTURE';
            wf.fin = new Date().toISOString();
          } else if (item.type === 'cloture') {
            await this.majFiche(wf, 'CLOTUREE', wf.commentaire);
          }
          this.fileRejeu.splice(this.fileRejeu.indexOf(item), 1);
          rejoues++;
          journal('info', `rejeu réussi : ${item.libelle}`, { correlationId: wf.correlationId, workflowId: wf.id });
          this.diffuser('workflow', this.resume(wf));
        } catch (e) {
          item.derniereErreur = e.message;
        }
      }
    } finally {
      this.#rejeuEnCours = false;
    }
    if (rejoues || this.fileRejeu.length) this.diffuser('resilience', this.etatResilience());
    return { rejoues, restants: this.fileRejeu.length };
  }

  // ------------------------------------------------------------------ vues
  resume(wf) {
    return { ...wf, etapes: wf.etapes.map(({ echanges, ...e }) => ({ ...e, nbEchanges: echanges?.length ?? 0 })) };
  }

  etatResilience() {
    return { disjoncteurs: Object.values(this.disjoncteurs).map((d) => d.etatPublic()), fileRejeu: this.fileRejeu };
  }
}

const echangeSoap = (r) => ({ operation: r.operation, requete: r.xmlRequete, reponse: r.xmlReponse });

const versEtapeFiche = (e) => ({ etape: e.etape, protocole: e.protocole, statut: e.statut, horodatage: e.horodatage, dureeMs: e.dureeMs, detail: e.detail?.slice(0, 300) });

function formatTunis(iso) {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}
