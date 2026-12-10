import { useRouteError } from "react-router"
import { RefreshCwIcon, TriangleAlertIcon } from "lucide-react"
import { Button } from "@/components/ui/button"

const CLE = "sahalink:rechargement-version"

/** Erreur de chargement d'un fichier de l'application : survient quand une nouvelle version a été déployée. */
export const estNouvelleVersion = (e: unknown) =>
  e instanceof Error && /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(e.message)

/** Recharge une seule fois pour récupérer la nouvelle version (évite une boucle si le serveur est vraiment indisponible). */
export function rechargerNouvelleVersion() {
  try {
    const derniere = Number(sessionStorage.getItem(CLE) ?? 0)
    if (Date.now() - derniere < 10_000) return false
    sessionStorage.setItem(CLE, String(Date.now()))
  } catch { /* stockage indisponible : on recharge quand même */ }
  window.location.reload()
  return true
}

/** Page d'erreur de l'application : message clair et action utile, jamais de détail technique. */
export function ErreurApplication() {
  const erreur = useRouteError()
  const version = estNouvelleVersion(erreur)
  if (version && rechargerNouvelleVersion()) return null
  console.error("[SahaLink] Erreur d'affichage", erreur)
  return (
    <div className="flex min-h-svh items-center justify-center bg-background p-6">
      <div className="flex max-w-md flex-col items-center gap-4 rounded-lg border bg-card p-8 text-center shadow-[0_1px_2px_rgb(16_24_40/0.04)]">
        <span className="flex size-11 items-center justify-center rounded-md bg-alerte-soft text-alerte"><TriangleAlertIcon className="size-5" aria-hidden /></span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-lg font-semibold">{version ? "Une nouvelle version de SahaLink est disponible" : "Cette page n'a pas pu s'afficher"}</h1>
          <p className="text-muted-foreground">
            {version ? "Rechargez la page pour utiliser la dernière version. Vos données ne sont pas perdues." : "Rechargez la page. Si le problème persiste, contactez l'assistance au +216 71 100 200."}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => window.location.reload()}><RefreshCwIcon data-icon="inline-start" />Recharger la page</Button>
          <Button variant="outline" asChild><a href="/">Revenir à l'accueil</a></Button>
        </div>
      </div>
    </div>
  )
}
