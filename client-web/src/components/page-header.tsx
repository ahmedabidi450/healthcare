import type { ReactNode } from "react"

/** En-tête de page : titre, phrase de contexte et actions principales. */
export function PageHeader({ titre, description, actions, children }: { titre: string; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4 border-b pb-5 md:flex-row md:items-end md:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-2xl font-semibold text-foreground md:text-[1.75rem]">{titre}</h1>
        {description && <p className="max-w-[70ch] text-muted-foreground">{description}</p>}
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
        <h2 className="text-lg font-semibold">{titre}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  )
}
