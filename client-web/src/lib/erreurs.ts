/**
 * Traduction des erreurs en messages compréhensibles par l'utilisateur.
 * Les détails techniques (statut HTTP, code, message du serveur, référence de corrélation) ne sont jamais affichés :
 * ils sont écrits dans la console du navigateur pour le diagnostic.
 */
import { ApiError } from "@/lib/api"
import { FauteSoap } from "@/lib/soap"

export type ActionErreur = "reessayer" | "reconnecter" | "actualiser" | null

export interface ErreurLisible {
  titre: string
  message: string
  action: ActionErreur
  /** Référence courte à communiquer au support (8 caractères). */
  reference?: string
}

/** Messages métier rédigés côté serveur, sûrs à afficher tels quels. */
const MESSAGES_METIER: Record<string, string> = {
  CRENEAU_PRIS: "Ce créneau vient d'être réservé par un autre patient. Choisissez un autre horaire.",
  CRENEAU_INVALIDE: "Ce créneau n'est plus proposé. Choisissez un autre horaire.",
  CRENEAU_PASSE: "Ce créneau est déjà passé. Choisissez un autre horaire.",
  AUCUNE_AMBULANCE: "Aucune ambulance n'est disponible pour le moment. Contactez la régulation (SAMU 190).",
  TRANSITION_INVALIDE: "Le statut de cette mission a déjà évolué. Actualisez la page pour voir son état actuel.",
  CAPTEUR_DECONNECTE: "Le dispositif de ce patient ne transmet pas en ce moment. Vérifiez qu'il est allumé et connecté.",
}

function journaliser(contexte: string, e: unknown) {
  const details = e instanceof ApiError
    ? { statut: e.status, code: e.code, message: e.message, correlationId: e.correlationId, details: e.details }
    : e instanceof FauteSoap ? { faute: e.faute, message: e.message, detail: e.detail } : e
  console.error(`[SahaLink] ${contexte}`, details)
}

export function lireErreur(e: unknown, contexte = "Opération"): ErreurLisible {
  journaliser(contexte, e)

  if (e instanceof FauteSoap) {
    if (e.faute === "DroitsExpiresFault") {
      const fin = e.detail.dateFinValidite
      return {
        titre: "Droits CNAM expirés",
        message: `Les droits de cet assuré ont expiré${fin ? ` le ${new Date(`${fin}T12:00:00Z`).toLocaleDateString("fr-FR")}` : ""}. Invitez-le à renouveler sa vignette ; les soins restent à régulariser.`,
        action: null,
      }
    }
    if (e.faute === "PatientInconnuFault") return { titre: "Assuré introuvable", message: "Aucun assuré ne correspond à cet identifiant auprès de la caisse.", action: null }
    return { titre: "Demande refusée par la caisse", message: e.detail.message ?? "Vérifiez les informations saisies puis recommencez.", action: null }
  }

  if (e instanceof ApiError) {
    const reference = e.correlationId?.slice(0, 8)
    if (MESSAGES_METIER[e.code]) return { titre: "Action impossible", message: MESSAGES_METIER[e.code], action: e.code === "TRANSITION_INVALIDE" ? "actualiser" : null }
    if (e.code === "RDV_NON_MODIFIABLE" || e.code === "RDV_NON_ANNULABLE") return { titre: "Rendez-vous non modifiable", message: "Ce rendez-vous a déjà été honoré ou annulé.", action: "actualiser" }
    switch (e.status) {
      case 0:
        return { titre: "Connexion impossible", message: "SahaLink ne répond pas. Vérifiez votre connexion internet puis réessayez.", action: "reessayer" }
      case 400:
      case 422:
        return {
          titre: "Informations à corriger",
          message: e.details?.length ? "Certains champs ne sont pas valides. Corrigez-les puis enregistrez de nouveau." : "La demande n'a pas pu être traitée. Vérifiez les informations saisies.",
          action: null,
          reference,
        }
      case 401:
        return { titre: "Session expirée", message: "Pour votre sécurité, reconnectez-vous pour continuer.", action: "reconnecter" }
      case 403:
        return { titre: "Accès non autorisé", message: "Votre profil ne permet pas d'effectuer cette action. Rapprochez-vous de l'administrateur si nécessaire.", action: null }
      case 404:
        return { titre: "Élément introuvable", message: "L'élément demandé n'existe plus ou a été déplacé.", action: "actualiser" }
      case 409:
        return { titre: "Modification impossible", message: "Cet élément a été modifié entre-temps. Actualisez la page puis recommencez.", action: "actualiser", reference }
      case 429:
        return { titre: "Trop de tentatives", message: "Patientez une minute avant de réessayer.", action: null }
      default:
        return {
          titre: "Service momentanément indisponible",
          message: "Une partie de SahaLink ne répond pas pour le moment. Réessayez dans quelques instants ; si le problème persiste, contactez l'administrateur.",
          action: "reessayer",
          reference,
        }
    }
  }

  return { titre: "Une erreur est survenue", message: "L'opération n'a pas abouti. Réessayez ; si le problème persiste, contactez l'administrateur.", action: "reessayer" }
}

/** Détails de validation champ par champ (quand le serveur en fournit). */
export const detailsValidation = (e: unknown) => (e instanceof ApiError ? e.details ?? [] : [])
