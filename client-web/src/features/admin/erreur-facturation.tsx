import { CircleAlertIcon } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { lireErreur } from "@/lib/erreurs"

/** Refus de la caisse ou indisponibilité, présentés en termes métier. */
export function ErreurFacturation({ erreur }: { erreur: unknown }) {
  const l = lireErreur(erreur, "Facturation CNAM")
  return (
    <Alert variant="destructive" aria-live="polite">
      <CircleAlertIcon />
      <AlertTitle>{l.titre}</AlertTitle>
      <AlertDescription>
        <p>{l.message}</p>
        {l.reference && <p className="text-xs opacity-80">Référence à communiquer au support : {l.reference}</p>}
      </AlertDescription>
    </Alert>
  )
}
