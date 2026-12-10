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
  ton?: "neutre" | "critique" | "alerte" | "stable" | "info" | "violet"
  lien?: string
}

/** Chaque indicateur porte sa couleur : pastille pleine, liseré et halo assortis. */
const TON = {
  neutre: { pastille: "bg-linear-to-br from-[#22c3d6] to-[#0e7490]", lisere: "before:bg-[#0e7490]", halo: "bg-[#0891b2]/8" },
  info: { pastille: "bg-linear-to-br from-[#38bdf8] to-[#0369a1]", lisere: "before:bg-info", halo: "bg-info/8" },
  stable: { pastille: "bg-linear-to-br from-[#4ade80] to-[#15803d]", lisere: "before:bg-stable", halo: "bg-stable/8" },
  alerte: { pastille: "bg-linear-to-br from-[#fbbf24] to-[#b45309]", lisere: "before:bg-[#f59e0b]", halo: "bg-[#f59e0b]/10" },
  critique: { pastille: "bg-linear-to-br from-[#fb7185] to-[#c8202e]", lisere: "before:bg-critique", halo: "bg-critique/8" },
  violet: { pastille: "bg-linear-to-br from-[#a78bfa] to-[#6d4fd8]", lisere: "before:bg-violet", halo: "bg-violet/8" },
}

/** Indicateurs clés sous forme de cartes colorées. */
export function BandeauIndicateurs({ indicateurs, chargement = false }: { indicateurs: Indicateur[]; chargement?: boolean }) {
  return (
    <section aria-label="Indicateurs clés" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {indicateurs.map((x) => {
        const t = TON[x.ton ?? "neutre"]
        const contenu = (
          <>
            <span className={cn("pointer-events-none absolute -top-8 -right-8 size-28 rounded-full", t.halo)} aria-hidden />
            <div className="relative flex items-start justify-between gap-3">
              <span className="text-sm font-medium text-muted-foreground">{x.libelle}</span>
              <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm", t.pastille)}>
                <x.icone className="size-5" aria-hidden />
              </span>
            </div>
            {chargement ? <Skeleton className="h-8 w-20" /> : <span className="chiffres relative text-[1.9rem] leading-none font-bold tracking-tight">{x.valeur}</span>}
            {x.detail && <span className="relative text-xs text-muted-foreground">{x.detail}</span>}
          </>
        )
        const classes = cn(
          "relative flex flex-col gap-2.5 overflow-hidden rounded-xl border bg-card p-5 shadow-[0_1px_2px_rgb(15_47_54/0.04)]",
          "before:absolute before:inset-y-0 before:left-0 before:w-1", t.lisere,
        )
        return x.lien ? (
          <Link key={x.libelle} to={x.lien} className={cn(classes, "outline-none transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:hover:translate-y-0")}>{contenu}</Link>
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
