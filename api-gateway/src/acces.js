/**
 * Règles d'accès par rôle appliquées par la Gateway (défense en profondeur : les services vérifient aussi).
 * Renvoie null si l'accès est autorisé, sinon le motif du refus.
 */
const PUBLIC = [
  /^\/health$/, /^\/api\/gateway\/(sante|routes)$/, /^\/api\/auth\/(login|inscription|rafraichir|deconnexion|comptes-demo|config)$/,
  /^\/docs(\/|$)/, /^\/openapi\.(json|yaml)$/, /^\/schema\.graphql$/, /^\/contrats(\/|$)/, /^\/soap\/dossier-assurance\.xsd$/,
];

export function estPublic(methode, chemin, query = {}) {
  if (PUBLIC.some((r) => r.test(chemin))) return true;
  if (methode === 'GET' && chemin === '/soap/dossier' && 'wsdl' in query) return true;      // WSDL public
  if (methode === 'GET' && chemin === '/api/demo/scenarios') return true;
  return false;
}

export function controlerAcces(u, methode, chemin) {
  const ecriture = methode !== 'GET';
  switch (u.role) {
    case 'PATIENT': {
      if (new RegExp(`^/api/patients/${u.patientId}(/|$)`).test(chemin)) return null;
      if (/^\/api\/(rendez-vous|creneaux|medecins)(\/|$)/.test(chemin)) return null;
      if (/^\/api\/auth\//.test(chemin)) return null;
      return 'Espace réservé au personnel soignant';
    }
    case 'AMBULANCIER': {
      if (/^\/api\/ambulances(\/|$)/.test(chemin)) return null;
      if (/^\/api\/orchestration\/(workflows|alertes)(\/|$)/.test(chemin) && !ecriture) return null;
      if (/^\/flux\/(alertes|constantes)$/.test(chemin)) return null; // l'équipage suit les constantes en route
      if (/^\/api\/(medecins)(\/|$)/.test(chemin) && !ecriture) return null;
      if (/^\/api\/auth\//.test(chemin)) return null;
      return 'Accès réservé aux équipes médicales et administratives';
    }
    case 'MEDECIN': {
      if (ecriture && /^\/api\/orchestration\/(config|resilience\/pannes)/.test(chemin)) return 'Action réservée à l\'administrateur';
      if (ecriture && /^\/api\/demo\//.test(chemin)) return 'Action réservée à l\'administrateur';
      return null;
    }
    case 'ADMIN': {
      if (/^\/api\/orchestration\/workflows\/[^/]+\/cloture$/.test(chemin)) return 'La validation médicale est réservée aux médecins';
      return null;
    }
    default:
      return 'Rôle inconnu';
  }
}
