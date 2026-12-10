import type { Utilisateur } from "@/lib/types"

/**
 * Emplacements d'images de l'application. Déposez les fichiers dans client-web/public/images/
 * avec ces noms exacts (voir public/images/LISEZMOI.md) : ils remplacent automatiquement le visuel par défaut.
 */
export const IMAGES = {
  connexion: "/images/connexion.jpg",
  banniereMedecin: "/images/banniere-medecin.jpg",
  bannierePatient: "/images/banniere-patient.jpg",
  banniereAdmin: "/images/banniere-admin.jpg",
  banniereAmbulancier: "/images/banniere-ambulancier.jpg",
  banniereSurveillance: "/images/banniere-surveillance.jpg",
} as const

/** Photo d'un membre du personnel : /images/equipe/<identifiant de connexion>.jpg (ex. dr.chaabane.jpg). */
export const photoUtilisateur = (u: Pick<Utilisateur, "identifiant" | "role">) => (u.role === "PATIENT" ? undefined : `/images/equipe/${u.identifiant}.jpg`)

/** Photo d'un médecin à partir de son matricule : /images/medecins/<M-01>.jpg. */
export const photoMedecin = (medecinId?: string | null) => (medecinId ? `/images/medecins/${medecinId}.jpg` : undefined)
