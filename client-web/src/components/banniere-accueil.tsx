import type { ComponentType, ReactNode } from "react"
import { ImageMedicale } from "@/components/image-medicale"

/**
 * En-tête d'accueil d'un espace : titre, contexte du jour et actions principales.
 * Avec `image`, une photographie d'accompagnement s'affiche à droite (espace patient).
 */
export function BanniereAccueil({ titre, sousTitre, image, icone, actions, children }: {
  titre: string
  sousTitre?: ReactNode
  image?: string
  icone?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>
  actions?: ReactNode
  children?: ReactNode
}) {
  if (!image) {
    return (
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-[1.5rem] leading-tight font-semibold">{titre}</h1>
          {sousTitre && <p className="max-w-[75ch] text-muted-foreground">{sousTitre}</p>}
          {children}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </header>
    )
  }
  return (
    <header className="grid overflow-hidden rounded-lg border bg-card shadow-[0_1px_2px_rgb(16_24_40/0.04)] md:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="flex flex-col justify-center gap-3 border-l-4 border-l-primary p-5 md:p-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-[1.5rem] leading-tight font-semibold">{titre}</h1>
          {sousTitre && <p className="max-w-[65ch] text-muted-foreground">{sousTitre}</p>}
        </div>
        {children}
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <ImageMedicale src={image} alt="" icone={icone} className="hidden min-h-40 md:block" />
    </header>
  )
}
