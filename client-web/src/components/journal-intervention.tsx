/**
 * Journal d'une intervention d'urgence : chaque étape de la prise en charge, horodatée, avec son issue.
 * Vocabulaire de soins uniquement : aucun détail d'architecture n'est affiché.
 */
import {
  AmbulanceIcon, BellRingIcon, CalendarClockIcon, CheckCircle2Icon, ClipboardListIcon, FileCheck2Icon, GaugeIcon, HomeIcon,
  MegaphoneIcon, ShieldCheckIcon, type LucideIcon,
} from "lucide-react"
import { heureSec } from "@/lib/format"
import type { Etape, StatutEtape } from "@/lib/types"
import { cn } from "@/lib/utils"

const ICONE_ETAPE: Record<string, LucideIcon> = {
  "Alerte reçue": BellRingIcon,
  "Évaluation du risque": GaugeIcon,
  "Couverture vérifiée": ShieldCheckIcon,
  "Ambulance engagée": AmbulanceIcon,
  "Consultation d'urgence réservée": CalendarClockIcon,
  Orientation: HomeIcon,
  "Fiche d'intervention créée": ClipboardListIcon,
  "Équipes notifiées": MegaphoneIcon,
  "Validation médicale": FileCheck2Icon,
  "Feuille de soins émise": FileCheck2Icon,
  "Intervention clôturée": CheckCircle2Icon,
}

const ISSUE: Record<StatutEtape, { libelle: string; texte: string; pastille: string }> = {
  SUCCES: { libelle: "", texte: "", pastille: "bg-stable-soft text-stable ring-stable/20" },
  AVERTISSEMENT: { libelle: "À régulariser", texte: "text-alerte", pastille: "bg-alerte-soft text-alerte ring-alerte/25" },
  DEGRADE: { libelle: "Différé", texte: "text-alerte", pastille: "bg-alerte-soft text-alerte ring-alerte/25" },
  IGNORE: { libelle: "Sans objet", texte: "text-muted-foreground", pastille: "bg-muted text-muted-foreground ring-border" },
  ECHEC: { libelle: "Interrompu", texte: "text-critique", pastille: "bg-critique-soft text-critique ring-critique/25" },
  EN_COURS: { libelle: "En cours", texte: "text-primary", pastille: "bg-secondary text-primary ring-primary/25" },
}

export function JournalIntervention({ etapes }: { etapes: Etape[] }) {
  return (
    <ol className="relative flex flex-col" aria-label="Déroulé de la prise en charge">
      {etapes.map((e, i) => {
        const Icone = ICONE_ETAPE[e.etape] ?? CheckCircle2Icon
        const issue = ISSUE[e.statut]
        const derniere = i === etapes.length - 1
        return (
          <li key={`${e.etape}-${i}`} className="grid grid-cols-[2.25rem_1fr] gap-x-4">
            <div className="relative flex justify-center">
              {!derniere && <span aria-hidden className="absolute top-9 bottom-0 w-px bg-border" />}
              <span className={cn("relative flex size-9 items-center justify-center rounded-full ring-1", issue.pastille, e.statut === "EN_COURS" && "animate-pulse")}>
                <Icone className="size-4" aria-hidden />
              </span>
            </div>
            <div className={cn("flex min-w-0 flex-col gap-0.5 pt-1.5", derniere ? "pb-1" : "pb-6")}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="font-semibold">
                  {e.etape}
                  {issue.libelle && <span className={cn("ml-2 text-xs font-semibold", issue.texte)}>{issue.libelle}</span>}
                </p>
                <time className="chiffres text-xs text-muted-foreground" dateTime={e.horodatage}>{heureSec(e.horodatage)}</time>
              </div>
              {e.detail && <p className="max-w-[70ch] text-sm text-muted-foreground">{e.detail}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Progression compacte d'une intervention (listes). */
export function ProgressionIntervention({ etapes, total = 8 }: { etapes: Etape[]; total?: number }) {
  const couleur = (s: StatutEtape) => (s === "SUCCES" ? "bg-stable" : s === "EN_COURS" ? "bg-primary" : s === "ECHEC" ? "bg-critique" : s === "IGNORE" ? "bg-muted-foreground/30" : "bg-alerte")
  return (
    <div className="flex items-center gap-1" role="img" aria-label={`${etapes.length} étapes sur ${total} : ${etapes.map((e) => e.etape).join(", ")}`}>
      {Array.from({ length: Math.max(total, etapes.length) }, (_, i) => (
        <span key={i} title={etapes[i]?.etape} className={cn("h-1.5 flex-1 rounded-full", etapes[i] ? couleur(etapes[i].statut) : "bg-border")} />
      ))}
    </div>
  )
}

/** Délai entre l'alerte et la notification des équipes (étapes automatiques). */
export function delaiReponse(etapes: Etape[]) {
  const notification = etapes.findIndex((e) => e.etape === "Équipes notifiées")
  const automatiques = notification >= 0 ? etapes.slice(0, notification + 1) : etapes.slice(0, 6)
  return automatiques.reduce((s, e) => s + (e.dureeMs ?? 0), 0)
}
