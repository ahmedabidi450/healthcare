import type { ReactNode } from "react"
import { Link } from "react-router"
import type { LucideIcon } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export interface Indicateur {
  libelle: string
  valeur: ReactNode
  detail?: ReactNode
  icone: LucideIcon
  ton?: "neutre" | "critique" | "alerte" | "stable" | "info"
  lien?: string
}

const TON = {
  neutre: "bg-muted text-muted-foreground",
  critique: "bg-critique-soft text-critique",
  alerte: "bg-alerte-soft text-alerte",
  stable: "bg-stable-soft text-stable",
  info: "bg-info-soft text-info",
}

/** Bandeau d'indicateurs clés, d'un seul tenant (séparateurs plutôt que cartes isolées). */
export function BandeauIndicateurs({ indicateurs, chargement = false }: { indicateurs: Indicateur[]; chargement?: boolean }) {
  return (
    <section aria-label="Indicateurs clés" className="grid overflow-hidden rounded-xl border bg-card sm:grid-cols-2 xl:grid-cols-4">
      {indicateurs.map((x, i) => {
        const contenu = (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">{x.libelle}</span>
              <span className={cn("flex size-8 items-center justify-center rounded-lg", TON[x.ton ?? "neutre"])}>
                <x.icone className="size-4" aria-hidden />
              </span>
            </div>
            {chargement ? <Skeleton className="h-8 w-20" /> : <span className="chiffres text-[1.75rem] leading-none font-semibold tracking-tight">{x.valeur}</span>}
            {x.detail && <span className="text-xs text-muted-foreground">{x.detail}</span>}
          </>
        )
        const classes = cn(
          "flex flex-col gap-2.5 p-5",
          i > 0 && "border-t sm:border-t-0",
          i % 2 === 1 && "sm:border-l",
          i >= 2 && "sm:border-t xl:border-t-0",
          i > 0 && "xl:border-l",
        )
        return x.lien ? (
          <Link key={x.libelle} to={x.lien} className={cn(classes, "outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/60")}>{contenu}</Link>
        ) : (
          <div key={x.libelle} className={classes}>{contenu}</div>
        )
      })}
    </section>
  )
}

/** Cadre d'un graphique : titre, sous-titre, légende éventuelle. */
export function CadreGraphique({ titre, description, legende, children, actions, className }: { titre: string; description?: string; legende?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-xl border bg-card p-5", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-semibold">{titre}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      {legende && <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{legende}</div>}
      {children}
    </section>
  )
}

export function PastilleLegende({ couleur, libelle }: { couleur: string; libelle: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="size-2.5 rounded-sm" style={{ background: couleur }} aria-hidden />
      {libelle}
    </span>
  )
}
