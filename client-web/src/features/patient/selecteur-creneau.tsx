import { useMemo } from "react"
import { CalendarXIcon } from "lucide-react"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCreneaux } from "@/features/patient/requetes"
import { heure, jourISO } from "@/lib/format"

const fJourCourt = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", weekday: "short", day: "numeric", month: "short" })

/** Choix d'un créneau libre : d'abord le jour, puis l'heure. */
export function SelecteurCreneau({ medecinId, jourChoisi, surJour, creneauChoisi, surCreneau }: {
  medecinId: string
  jourChoisi: string | null
  surJour: (j: string) => void
  creneauChoisi: string | null
  surCreneau: (debut: string | null) => void
}) {
  const creneaux = useCreneaux(medecinId)
  const parJour = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const c of creneaux.data?.contenu ?? []) {
      const j = jourISO(c.debut)
      m.set(j, [...(m.get(j) ?? []), c.debut])
    }
    return m
  }, [creneaux.data])

  if (creneaux.isPending) return <EtatChargement lignes={2} hauteur="h-10" />
  if (creneaux.isError) return <EtatErreur erreur={creneaux.error} reessayer={() => void creneaux.refetch()} />
  if (!parJour.size) return <EtatVide icone={CalendarXIcon} titre="Aucun créneau libre sur deux semaines" description="Essayez un autre médecin du même service." />

  const jour = jourChoisi && parJour.has(jourChoisi) ? jourChoisi : [...parJour.keys()][0]
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium" id="libelle-jour">Jour</p>
        <ToggleGroup type="single" variant="outline" spacing={2} aria-labelledby="libelle-jour" value={jour} onValueChange={(v) => { if (v) { surJour(v); surCreneau(null) } }} className="flex-wrap justify-start">
          {[...parJour.entries()].map(([j, liste]) => (
            <ToggleGroupItem key={j} value={j} className="h-auto flex-col gap-0 px-3 py-1.5 capitalize data-[state=on]:border-primary data-[state=on]:bg-secondary data-[state=on]:text-secondary-foreground">
              <span>{fJourCourt.format(new Date(`${j}T12:00:00Z`))}</span>
              <span className="text-[0.7rem] font-normal text-muted-foreground normal-case">{liste.length} libre{liste.length > 1 ? "s" : ""}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium" id="libelle-heure">Heure</p>
        <ToggleGroup type="single" variant="outline" spacing={2} aria-labelledby="libelle-heure" value={creneauChoisi ?? ""} onValueChange={(v) => surCreneau(v || null)} className="grid w-full grid-cols-3 sm:grid-cols-6">
          {(parJour.get(jour) ?? []).map((debut) => (
            <ToggleGroupItem key={debut} value={debut} className="chiffres w-full data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
              {heure(debut)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  )
}
