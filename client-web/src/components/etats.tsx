import type { ComponentType, ReactNode } from "react"
import { CloudOffIcon, LogInIcon, RotateCwIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { lireErreur } from "@/lib/erreurs"
import { cn } from "@/lib/utils"

/** Squelettes de chargement en lignes (tableaux, listes). */
export function EtatChargement({ lignes = 4, hauteur = "h-12" }: { lignes?: number; hauteur?: string }) {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Chargement">
      {Array.from({ length: lignes }, (_, i) => (
        <Skeleton key={i} className={hauteur} style={{ opacity: 1 - i * 0.12 }} />
      ))}
    </div>
  )
}

export function EtatVide({ icone: Icone, titre, description, action, compact = false }: { icone: ComponentType; titre: string; description: string; action?: ReactNode; compact?: boolean }) {
  return (
    <Empty className={cn("rounded-md border border-dashed bg-[#f8fafc] p-6 md:p-8", compact && "gap-3 p-4 md:p-5")}>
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

/** Erreur présentée en langage clair, avec l'action utile (réessayer, se reconnecter, actualiser). */
export function EtatErreur({ erreur, reessayer, contexte = "Chargement", compact = false }: { erreur: unknown; reessayer?: () => void; contexte?: string; compact?: boolean }) {
  const l = lireErreur(erreur, contexte)
  let action: ReactNode = null
  if (l.action === "reconnecter") action = <Button size="sm" asChild><a href="/connexion"><LogInIcon data-icon="inline-start" />Se reconnecter</a></Button>
  else if (reessayer) action = <Button size="sm" variant="outline" onClick={reessayer}><RotateCwIcon data-icon="inline-start" />Réessayer</Button>
  else if (l.action === "actualiser") action = <Button size="sm" variant="outline" onClick={() => window.location.reload()}><RotateCwIcon data-icon="inline-start" />Actualiser</Button>
  return (
    <div role="alert" className={cn("flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card/60 px-6 text-center", compact ? "py-6" : "py-10")}>
      <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"><CloudOffIcon className="size-5" aria-hidden /></span>
      <div className="flex max-w-md flex-col gap-1">
        <p className="font-semibold">{l.titre}</p>
        <p className="text-sm text-muted-foreground">{l.message}</p>
      </div>
      {action}
      {l.reference && <p className="text-xs text-muted-foreground">Référence à communiquer au support : {l.reference}</p>}
    </div>
  )
}
