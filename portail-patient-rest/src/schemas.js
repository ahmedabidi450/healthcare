/** Schémas de validation des entrées (Zod), alignés sur openapi.yaml. */
import { z } from 'zod';

const TEL = /^\+216 ?\d{2} ?\d{3} ?\d{3}$/;
const telephone = z.string().trim().regex(TEL, 'Format attendu : +216 XX XXX XXX');
const idPatient = z.string().regex(/^P-\d{4}$/, 'Identifiant patient au format P-0001');
const idMedecin = z.string().regex(/^M-\d{2}$/, 'Identifiant médecin au format M-01');
const dateHeure = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Date-heure ISO 8601 attendue');

export const coordonnees = z.object({
  telephone,
  email: z.string().trim().email('Adresse e-mail invalide'),
  adresse: z.string().trim().min(5, '5 caractères minimum').max(200),
  contactUrgence: z.object({
    nom: z.string().trim().min(2, '2 caractères minimum').max(80),
    telephone,
  }),
});

export const nouveauRendezVous = z.object({
  patientId: idPatient.optional(),
  medecinId: idMedecin,
  debut: dateHeure,
  motif: z.string().trim().max(200).optional(),
});

export const modificationRendezVous = z.object({
  medecinId: idMedecin.optional(),
  debut: dateHeure,
  motif: z.string().trim().max(200).optional(),
});

export const rendezVousUrgence = z.object({
  patientId: idPatient,
  motif: z.string().trim().min(3).max(200),
  scoreNews2: z.number().int().min(0).max(20).optional(),
  correlationId: z.string().max(80).optional(),
});

export const nouvelleMission = z.object({
  patientId: idPatient,
  motif: z.string().trim().min(3).max(200),
  priorite: z.enum(['P1', 'P2']).default('P1'),
  correlationId: z.string().max(80).optional(),
});

export const statutMission = z.object({
  statut: z.enum(['ENGAGEE', 'SUR_PLACE', 'TRANSPORT', 'ARRIVEE_HOPITAL', 'CLOTUREE']),
  commentaire: z.string().trim().max(300).optional(),
});

export const filtreCreneaux = z.object({
  medecinId: idMedecin.optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date au format AAAA-MM-JJ').optional(),
  service: z.enum(['CARDIOLOGIE', 'PNEUMOLOGIE', 'GERIATRIE']).optional(),
});
