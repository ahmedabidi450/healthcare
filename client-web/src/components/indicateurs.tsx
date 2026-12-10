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
  /** La couleur ne sert qu'à signaler un état clinique ou fonctionnel ; « neutre » sinon. */
  ton?: "neutre" | "critique" | "alerte" | "stable" | "info"
  lien?: string
}

const VALEUR = {
  neutre: "text-foreground",
  info: "text-foreground",
  stable: "text-foreground",
  alerte: "text-alerte",
  critique: "text-critique",
}
const ICONE = {
  neutre: "text-muted-foreground",
  info: "text-primary",
  stable: "text-stable",
  alerte: "text-alerte",
  critique: "text-critique",
}

/** Indicateurs clés : une bande unique, découpée en cellules (pas de cartes répétées). */
export function BandeauIndicateurs({ indicateurs, chargement = false }: { indicateurs: Indicateur[]; chargement?: boolean }) {
  return (
    <section aria-label="Indicateurs clés" className="grid overflow-hidden rounded-lg border bg-card shadow-[0_1px_2px_rgb(16_24_40/0.04)] sm:grid-cols-2 xl:grid-cols-4">
      {indicateurs.map((x, i) => {
        const ton = x.ton ?? "neutre"
        const contenu = (
          <>
            <span className="flex items-center gap-2 text-[0.8125rem] font-semibold text-muted-foreground">
              <x.icone className={cn("size-4", ICONE[ton])} aria-hidden />
              {x.libelle}
            </span>
            {chargement ? <Skeleton className="h-7 w-16" /> : <span className={cn("chiffres text-2xl leading-tight font-semibold", VALEUR[ton])}>{x.valeur}</span>}
            {x.detail && <span className="text-[0.8125rem] text-muted-foreground">{x.detail}</span>}
          </>
        )
        const classes = cn(
          "flex flex-col gap-1 px-5 py-4",
          i > 0 && "border-t sm:border-t-0",
          i % 2 === 1 && "sm:border-l",
          i >= 2 && "sm:border-t xl:border-t-0",
          i > 0 && "xl:border-l",
        )
        return x.lien ? (
          <Link key={x.libelle} to={x.lien} className={cn(classes, "outline-none transition-colors hover:bg-[#f8fafc] focus-visible:bg-secondary")}>{contenu}</Link>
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
    <section className={cn("flex flex-col gap-4 rounded-lg border bg-card p-5 shadow-[0_1px_2px_rgb(16_24_40/0.04)]", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-[0.95rem] font-semibold">{titre}</h2>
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
