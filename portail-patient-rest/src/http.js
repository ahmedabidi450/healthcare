/**
 * Utilitaires HTTP : erreurs métier, contrôle d'accès par rôle, validation Zod.
 */
import { contexte } from './journal.js';

export class ErreurApi extends Error {
  constructor(status, code, message, details) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

export const introuvable = (quoi, id) => new ErreurApi(404, `${quoi.toUpperCase()}_INTROUVABLE`, `${quoi} ${id} introuvable`);

/**
 * Identité transmise par l'API Gateway après vérification du jeton.
 * Sans en-tête de rôle : appel interne d'un autre service (orchestrateur) sur le réseau Docker privé.
 */
export function identite(req) {
  return {
    role: req.get('x-user-role') || 'SERVICE',
    patientId: req.get('x-patient-id') || null,
    ambulanceId: req.get('x-ambulance-id') || null,
    utilisateur: req.get('x-user-id') || 'service',
  };
}

export const estPersonnel = (id) => ['MEDECIN', 'ADMIN', 'SERVICE'].includes(id.role);

/** Middleware : réserve la route aux rôles donnés. */
export const exigerRole = (...roles) => (req, res, next) => {
  const id = identite(req);
  if (id.role === 'SERVICE' || roles.includes(id.role)) return next();
  next(new ErreurApi(403, 'ACCES_REFUSE', 'Votre rôle ne permet pas cette action'));
};

/** Un patient ne peut accéder qu'à ses propres données. */
export function verifierProprietaire(req, patientId) {
  const id = identite(req);
  if (id.role === 'PATIENT' && id.patientId !== patientId) {
    throw new ErreurApi(403, 'ACCES_REFUSE', 'Vous ne pouvez accéder qu\'à votre propre dossier');
  }
  if (id.role === 'AMBULANCIER') throw new ErreurApi(403, 'ACCES_REFUSE', 'Accès réservé au patient et au personnel soignant');
}

/** Valide `donnees` avec un schéma Zod ; lève une 400 détaillée champ par champ. */
export function valider(schema, donnees) {
  const r = schema.safeParse(donnees ?? {});
  if (r.success) return r.data;
  throw new ErreurApi(400, 'VALIDATION', 'Requête invalide', r.error.issues.map((i) => ({ champ: i.path.join('.') || '(corps)', message: i.message })));
}

/** Gestionnaire d'erreurs final : format { erreur: { code, message, details, correlationId } }. */
export function gestionnaireErreurs(err, req, res, _next) {
  const correlationId = contexte.getStore()?.correlationId;
  if (err instanceof ErreurApi) {
    return res.status(err.status).json({ erreur: { code: err.code, message: err.message, details: err.details, correlationId } });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ erreur: { code: 'JSON_INVALIDE', message: 'Corps JSON invalide', correlationId } });
  }
  if (err.code === '23505') { // violation d'unicité PostgreSQL
    return res.status(409).json({ erreur: { code: 'CONFLIT', message: 'Ressource déjà prise ou déjà active', correlationId } });
  }
  console.error(JSON.stringify({ niveau: 'error', service: 'portail-patient-rest', correlationId, message: err.message, stack: err.stack }));
  res.status(500).json({ erreur: { code: 'ERREUR_INTERNE', message: 'Erreur interne du service', correlationId } });
}
