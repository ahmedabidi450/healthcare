import type { ComponentType, ReactNode } from "react"
import { ImageMedicale } from "@/components/image-medicale"

/**
 * Bannière d'accueil des tableaux de bord : dégradé médical, message du jour, actions principales
 * et une illustration (photo déposée dans public/images, ou visuel de repli).
 */
export function BanniereAccueil({ titre, sousTitre, image, icone, actions, children }: {
  titre: string
  sousTitre?: ReactNode
  image: string
  icone?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="banniere-medicale relative isolate overflow-hidden rounded-2xl text-white shadow-[0_12px_32px_-18px_rgb(8_75_90/0.7)]">
      <div className="grid items-stretch md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex flex-col justify-center gap-4 p-6 md:p-8">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-balance md:text-[2rem]">{titre}</h1>
            {sousTitre && <p className="max-w-[60ch] text-white/85">{sousTitre}</p>}
          </div>
          {children}
          {actions && <div className="flex flex-wrap gap-2 pt-1">{actions}</div>}
        </div>
        <div className="relative hidden min-h-48 p-4 pl-0 md:block">
          <ImageMedicale src={image} alt="" icone={icone} className="size-full rounded-xl bg-white/10 ring-1 ring-white/20" />
        </div>
      </div>
    </header>
  )
}
