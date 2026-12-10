import { Link } from "react-router"
import { SirenIcon, XIcon } from "lucide-react"
import { LIBELLE_DECISION, libelleAlerte } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { useLive } from "@/features/live/live"
import { heure } from "@/lib/format"

/**
 * Bandeau rouge d'urgence (cahier § 4, étape 6) : affiché sur tous les tableaux de bord
 * quand l'orchestrateur pousse un événement « urgence ». Annoncé aux lecteurs d'écran.
 */
export function BanniereUrgence() {
  const { urgences, fermerUrgence } = useLive()
  if (!urgences.length) return null
  return (
    <div role="alert" aria-live="assertive" className="flex flex-col">
      {urgences.map((w) => (
        <div key={w.id} className="pouls-critique flex flex-wrap items-center gap-x-4 gap-y-2 bg-critique px-4 py-3 text-white md:px-6">
          <SirenIcon className="size-5 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">
            <strong className="font-semibold">Urgence {heure(w.debut)} — {w.patient}</strong>
            {" : "}
            {libelleAlerte(w.alerte?.type ?? "")} ({w.alerte?.valeur}), score de risque {w.triage?.score ?? "—"}.{" "}
            {w.triage && LIBELLE_DECISION[w.triage.decision]}
            {w.mission && ` — ${w.mission.ambulance}, arrivée estimée ${w.mission.etaMinutes} min`}
            {w.couverture?.statut === "A_REGULARISER" && " — couverture à régulariser"}
          </p>
          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="secondary" className="bg-white text-critique hover:bg-white/90">
              <Link to={`/interventions/${w.id}`} onClick={() => fermerUrgence(w.id)}>Ouvrir l'intervention</Link>
            </Button>
            <Button size="icon-sm" variant="ghost" className="text-white hover:bg-white/15 hover:text-white" onClick={() => fermerUrgence(w.id)} aria-label={`Masquer l'urgence de ${w.patient}`}>
              <XIcon />
            </Button>
          </div>
        </div>
      ))}
    </div>
  )
}
