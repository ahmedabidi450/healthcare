import { useState } from "react"
import { useNavigate, useSearchParams } from "react-router"
import { ChevronRightIcon, ClockIcon, SirenIcon, TimerIcon, TriangleAlertIcon, AmbulanceIcon } from "lucide-react"
import { Link } from "react-router"
import { EtatChargement, EtatErreur } from "@/components/etats"
import { BandeauIndicateurs } from "@/components/indicateurs"
import { delaiReponse } from "@/components/journal-intervention"
import { PageHeader } from "@/components/page-header"
import { BadgeFiche, BadgeNiveau, LIBELLE_DECISION, libelleAlerte } from "@/components/statut"
import { TableauDonnees } from "@/components/tableau-donnees"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useToutesFiches, type FicheResume } from "@/features/medecin/requetes"
import { dateHeure, duree } from "@/lib/format"
import type { Etape } from "@/lib/types"

const etapes = (f: FicheResume) => f.timeline.map((e) => ({ ...e, dureeMs: e.dureeMs ?? 0 }) as Etape)

export function PageInterventions() {
  const [params, setParams] = useSearchParams()
  const filtre = params.get("statut") ?? "TOUTES"
  const naviguer = useNavigate()
  const q = useToutesFiches()
  const [maintenant] = useState(() => Date.now())

  if (q.isPending) return <EtatChargement lignes={8} />
  if (q.isError) return <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} contexte="Interventions" />

  const fiches = q.data
  const trenteJours = fiches.filter((f) => Date.parse(f.creeLe) > maintenant - 30 * 86400e3)
  const delais = trenteJours.map((f) => delaiReponse(etapes(f))).filter((d) => d > 0)
  const delaiMoyen = delais.length ? Math.round(delais.reduce((a, b) => a + b, 0) / delais.length) : null
  const aRegulariser = fiches.filter((f) => f.couverture.statut === "A_REGULARISER").length
  const lignes = fiches.filter((f) => filtre === "TOUTES" || (filtre === "A_REGULARISER" ? f.couverture.statut === "A_REGULARISER" : f.statut === filtre))

  return (
    <>
      <PageHeader titre="Interventions d'urgence" description="Chaque prise en charge, de l'alerte reçue au domicile jusqu'à la feuille de soins." />
      <BandeauIndicateurs indicateurs={[
        { libelle: "Interventions sur 30 jours", valeur: trenteJours.length, detail: `${fiches.filter((f) => f.statut !== "CLOTUREE").length} en cours`, icone: SirenIcon, ton: "info" },
        { libelle: "Délai de réponse moyen", valeur: delaiMoyen != null ? duree(delaiMoyen) : "—", detail: "de l'alerte à l'équipe soignante", icone: TimerIcon, ton: "stable" },
        { libelle: "Ambulances engagées", valeur: trenteJours.filter((f) => f.decision === "AMBULANCE").length, detail: "sur 30 jours", icone: AmbulanceIcon, ton: "neutre" },
        { libelle: "Couvertures à régulariser", valeur: aRegulariser, detail: aRegulariser ? "transmises à la facturation" : "aucune en attente", icone: TriangleAlertIcon, ton: aRegulariser ? "alerte" : "stable", lien: "/interventions?statut=A_REGULARISER" },
      ]} />
      <TableauDonnees
        libelle="Interventions"
        lignes={lignes}
        cle={(f) => f.id}
        recherche={(f) => `${f.patient?.nom ?? ""} ${libelleAlerte(f.typeAlerte)} ${LIBELLE_DECISION[f.decision]} ${f.mission?.ambulance ?? ""} ${f.valideePar ?? ""}`}
        placeholderRecherche="Rechercher un patient, une alerte, une ambulance…"
        filtres={
          <ToggleGroup type="single" variant="outline" size="sm" value={filtre} onValueChange={(v) => setParams(!v || v === "TOUTES" ? {} : { statut: v }, { replace: true })} aria-label="Filtrer par statut">
            <ToggleGroupItem value="TOUTES">Toutes</ToggleGroupItem>
            <ToggleGroupItem value="OUVERTE">À valider</ToggleGroupItem>
            <ToggleGroupItem value="CLOTUREE">Clôturées</ToggleGroupItem>
            <ToggleGroupItem value="A_REGULARISER">À régulariser</ToggleGroupItem>
          </ToggleGroup>
        }
        surLigne={(f) => naviguer(`/interventions/${f.correlationId}`)}
        vide={{ icone: SirenIcon, titre: "Aucune intervention", description: "Les prises en charge déclenchées par les alertes apparaîtront ici." }}
        colonnes={[
          { entete: "Date", cellule: (f) => <span className="chiffres">{dateHeure(f.creeLe)}</span> },
          { entete: "Patient", cellule: (f) => <span className="font-semibold">{f.patient?.nom ?? "—"}</span> },
          { entete: "Alerte", cellule: (f) => <span className="flex items-center gap-2"><BadgeNiveau niveau={f.niveauAlerte} /><span className="hidden lg:inline">{libelleAlerte(f.typeAlerte)}</span></span> },
          { entete: "Réponse", cellule: (f) => <span>{LIBELLE_DECISION[f.decision]}{f.mission ? <span className="text-muted-foreground"> · {f.mission.ambulance}</span> : null}</span>, masquer: "md" },
          { entete: "Couverture", masquer: "xl", cellule: (f) => (f.couverture.statut === "OUVERTE" ? <span className="text-sm">{Math.round((f.couverture.tauxRemboursement ?? 0) * 100)} % CNAM</span> : <Badge variant="alerte">À régulariser</Badge>) },
          { entete: "Délai", className: "text-right", masquer: "lg", cellule: (f) => <span className="chiffres inline-flex items-center gap-1 text-muted-foreground"><ClockIcon className="size-3.5" aria-hidden />{duree(delaiReponse(etapes(f)))}</span> },
          { entete: "Statut", cellule: (f) => <BadgeFiche statut={f.statut} /> },
        ]}
        actions={(f) => <Button variant="ghost" size="icon-sm" asChild><Link to={`/interventions/${f.correlationId}`} aria-label={`Ouvrir l'intervention de ${f.patient?.nom ?? "ce patient"}`}><ChevronRightIcon /></Link></Button>}
        carte={(f) => (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2"><span className="font-semibold">{f.patient?.nom}</span><BadgeFiche statut={f.statut} /></div>
            <span className="text-sm">{libelleAlerte(f.typeAlerte)} — {LIBELLE_DECISION[f.decision]}</span>
            <span className="chiffres text-xs text-muted-foreground">{dateHeure(f.creeLe)}</span>
          </div>
        )}
      />
    </>
  )
}
