import type { ReactNode } from "react"

/** En-tête de page : titre, contexte court et actions principales. Sobre : pas de bannière. */
export function PageHeader({ titre, description, actions, children }: { titre: string; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-[1.5rem] leading-tight font-semibold text-foreground">{titre}</h1>
        {description && <p className="max-w-[75ch] text-muted-foreground">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/** Titre de section à l'intérieur d'une page. */
export function TitreSection({ titre, description, actions }: { titre: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-base font-semibold">{titre}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  )
}
