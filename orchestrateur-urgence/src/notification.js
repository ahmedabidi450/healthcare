/**
 * Notification aux proches et au médecin traitant (« notre touche » 7.7, priorité 2) :
 * e-mail simulé envoyé à MailHog (SMTP sans authentification, boîte de réception sur http://localhost:8025).
 * Inactif si MAIL_HOST n'est pas défini.
 */
import nodemailer from 'nodemailer';

const HOTE = process.env.MAIL_HOST;
const transport = HOTE ? nodemailer.createTransport({ host: HOTE, port: Number(process.env.MAIL_PORT || 1025), secure: false, ignoreTLS: true }) : null;

export async function notifierParEmail(wf, patient, medecin) {
  if (!transport) return { envoye: false };
  if (wf.alerte?.niveau !== 'CRITIQUE' && wf.triage?.decision !== 'AMBULANCE') return { envoye: false, raison: 'alerte non critique' };
  const contact = patient.contactUrgence;
  const destinataires = [
    `${medecin?.nom ?? 'Médecin traitant'} <${(medecin?.id ?? 'medecin').toLowerCase()}@hopital-nour.exemple.tn>`,
    `${contact.nom} <proche.${patient.id.toLowerCase()}@exemple.tn>`,
  ];
  const action = wf.mission ? `Une ambulance (${wf.mission.ambulance}) a été envoyée, arrivée estimée dans ${wf.mission.etaMinutes} minutes.`
    : wf.rendezVous ? `Une consultation d'urgence est réservée le ${new Date(wf.rendezVous.debut).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis' })}.`
      : 'Le patient est placé sous surveillance rapprochée.';
  await transport.sendMail({
    from: 'SahaLink — Hôpital Universitaire Nour <alertes@hopital-nour.exemple.tn>',
    to: destinataires.join(', '),
    subject: `[SahaLink] Alerte ${wf.alerte.niveau} — ${patient.nom}`,
    text: [
      `Bonjour,`,
      ``,
      `Le dispositif de télésurveillance de ${patient.nom} a déclenché une alerte ${wf.alerte.niveau.toLowerCase()} (${wf.alerte.type}, ${wf.alerte.valeur}).`,
      `Score de risque : NEWS2 ${wf.triage.score}.`,
      action,
      ``,
      `Référence de suivi : ${wf.correlationId}`,
      ``,
      `Message automatique — démonstration, données fictives.`,
    ].join('\n'),
  });
  return { envoye: true, destinataires: destinataires.length === 2 ? 'médecin traitant et proche' : destinataires.join(', ') };
}
