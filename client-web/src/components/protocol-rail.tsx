/**
 * « Rail des protocoles » : timeline d'une intervention d'urgence, étape par étape.
 * Chaque nœud indique le protocole utilisé, l'état et la durée ; les messages réellement échangés
 * (enveloppes SOAP, requêtes REST/GraphQL, flux gRPC) se déplient à la demande.
 */
import { useState } from "react"
import { ChevronDownIcon } from "lucide-react"
import { CodeBlock } from "@/components/code-block"
import { LIBELLE_ETAPE } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { duree, heureSec } from "@/lib/format"
import type { Etape, StatutEtape } from "@/lib/types"
import { cn } from "@/lib/utils"

const NOEUD: Record<StatutEtape, string> = {
  SUCCES: "bg-stable border-stable",
  DEGRADE: "bg-alerte border-alerte",
  AVERTISSEMENT: "bg-card border-alerte border-2",
  IGNORE: "bg-card border-muted-foreground/40 border-dashed",
  ECHEC: "bg-critique border-critique",
  EN_COURS: "bg-primary border-primary animate-pulse",
}

const TEXTE: Record<StatutEtape, string> = {
  SUCCES: "text-stable",
  DEGRADE: "text-alerte",
  AVERTISSEMENT: "text-alerte",
  IGNORE: "text-muted-foreground",
  ECHEC: "text-critique",
  EN_COURS: "text-primary",
}

/** Couleur de la pastille de protocole : la même partout dans l'application. */
export const STYLE_PROTOCOLE: Record<string, string> = {
  gRPC: "bg-[#e9f6f4] text-[#0a6a5f] border-[#bfe3dd]",
  SOAP: "bg-[#f3eefc] text-[#5b3aa8] border-[#ddd0f5]",
  REST: "bg-[#ebf1fc] text-[#1d4fb5] border-[#cddcf6]",
  GraphQL: "bg-[#fdeef6] text-[#a3245f] border-[#f4cfe1]",
  SSE: "bg-[#fff3dc] text-[#8a5300] border-[#f3dcae]",
  Interne: "bg-muted text-muted-foreground border-border",
}

export function PastilleProtocole({ protocole, className }: { protocole: string; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 min-w-14 items-center justify-center rounded border px-1.5 text-[0.7rem] font-semibold", STYLE_PROTOCOLE[protocole] ?? STYLE_PROTOCOLE.Interne, className)}>
      {protocole}
    </span>
  )
}

export function ProtocolRail({ etapes, dense = false }: { etapes: Etape[]; dense?: boolean }) {
  return (
    <ol className="relative flex flex-col" aria-label="Déroulé de l'intervention">
      {etapes.map((e, i) => (
        <EtapeRail key={`${e.etape}-${i}`} etape={e} derniere={i === etapes.length - 1} dense={dense} />
      ))}
    </ol>
  )
}

function EtapeRail({ etape: e, derniere, dense }: { etape: Etape; derniere: boolean; dense: boolean }) {
  const [ouvert, setOuvert] = useState(false)
  const echanges = e.echanges ?? []
  return (
    <li className="grid grid-cols-[4.5rem_1.25rem_1fr] gap-x-3 sm:grid-cols-[5.5rem_1.25rem_1fr]">
      <div className="flex flex-col items-end pt-0.5 text-right">
        <span className="chiffres text-xs text-muted-foreground">{heureSec(e.horodatage)}</span>
        <span className="chiffres text-sm font-semibold">{e.statut === "EN_COURS" ? "…" : duree(e.dureeMs)}</span>
      </div>
      <div className="relative flex justify-center">
        {!derniere && <span aria-hidden className="absolute top-4 bottom-0 w-px bg-border" />}
        <span aria-hidden className={cn("relative mt-1.5 size-3 rounded-full border", NOEUD[e.statut])} />
      </div>
      <div className={cn("flex min-w-0 flex-col gap-1", dense ? "pb-4" : "pb-6")}>
        <div className="flex flex-wrap items-center gap-2">
          <PastilleProtocole protocole={e.protocole} />
          <span className="font-semibold">{e.etape}</span>
          <span className={cn("text-xs font-medium", TEXTE[e.statut])}>{LIBELLE_ETAPE[e.statut]}</span>
        </div>
        {e.detail && <p className="max-w-[75ch] text-sm text-muted-foreground">{e.detail}</p>}
        {echanges.length > 0 && !dense && (
          <div className="flex flex-col gap-2">
            <Button variant="link" size="sm" className="h-auto self-start p-0" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>
              <ChevronDownIcon data-icon="inline-start" className={cn("transition-transform", ouvert && "rotate-180")} />
              {ouvert ? "Masquer" : "Voir"} {echanges.length > 1 ? `les ${echanges.length} messages échangés` : "le message échangé"}
            </Button>
            {ouvert && (
              <div className="flex flex-col gap-3">
                {echanges.map((x, j) => (
                  <div key={j} className="flex flex-col gap-2">
                    <p className="text-xs font-semibold">{x.operation}{x.status ? ` — HTTP ${x.status}` : ""}</p>
                    <div className="grid gap-2 lg:grid-cols-2">
                      {x.requete !== undefined && <CodeBlock titre="Requête" contenu={x.requete} />}
                      {x.reponse !== undefined && <CodeBlock titre="Réponse" contenu={x.reponse} />}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

/** Version compacte (listes) : une pastille par étape, dans l'ordre. */
export function RailCompact({ etapes }: { etapes: Etape[] }) {
  return (
    <div className="flex items-center gap-1" aria-label={etapes.map((e) => `${e.protocole} : ${LIBELLE_ETAPE[e.statut]}`).join(", ")}>
      {etapes.map((e, i) => (
        <span key={i} title={`${e.etape} — ${LIBELLE_ETAPE[e.statut]}`} className={cn("h-1.5 w-5 rounded-full", NOEUD[e.statut].split(" ")[0], e.statut === "IGNORE" && "bg-border")} />
      ))}
    </div>
  )
}
