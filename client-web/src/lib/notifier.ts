import { toast } from "sonner"
import { lireErreur } from "@/lib/erreurs"

/** Notification d'échec : message compréhensible, détails techniques en console uniquement. */
export function notifierErreur(e: unknown, contexte: string) {
  const l = lireErreur(e, contexte)
  toast.error(l.titre, { description: l.message })
}

export const notifierSucces = (titre: string, description?: string) => toast.success(titre, { description })
