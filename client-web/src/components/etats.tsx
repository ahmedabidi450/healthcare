import type { ComponentType, ReactNode } from "react"
import { CircleAlertIcon, RotateCwIcon } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError, messageErreur } from "@/lib/api"

/** Squelettes de chargement en lignes (tableaux, listes). */
export function EtatChargement({ lignes = 4, hauteur = "h-12" }: { lignes?: number; hauteur?: string }) {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Chargement">
      {Array.from({ length: lignes }, (_, i) => (
        <Skeleton key={i} className={hauteur} />
      ))}
    </div>
  )
}

export function EtatVide({ icone: Icone, titre, description, action }: { icone: ComponentType; titre: string; description: string; action?: ReactNode }) {
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icone />
        </EmptyMedia>
        <EmptyTitle>{titre}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}

/** Erreur explicite : ce qui s'est passé, et comment réessayer. */
export function EtatErreur({ erreur, reessayer, titre = "Chargement impossible" }: { erreur: unknown; reessayer?: () => void; titre?: string }) {
  const correlation = erreur instanceof ApiError ? erreur.correlationId : undefined
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertTitle>{titre}</AlertTitle>
      <AlertDescription>
        <p>{messageErreur(erreur)}</p>
        {correlation && <p className="text-xs opacity-80">Référence : {correlation}</p>}
        {reessayer && (
          <Button variant="outline" size="sm" className="mt-2" onClick={reessayer}>
            <RotateCwIcon data-icon="inline-start" />
            Réessayer
          </Button>
        )}
      </AlertDescription>
    </Alert>
  )
}
