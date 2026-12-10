import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { FileHeartIcon, PillIcon } from "lucide-react"
import { EtatChargement, EtatErreur } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { TableauDonnees } from "@/components/tableau-donnees"
import { Badge } from "@/components/ui/badge"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useUtilisateur } from "@/features/auth/auth"
import { requete } from "@/lib/api"
import { date } from "@/lib/format"
import type { Ordonnance, Page } from "@/lib/types"

export function PageOrdonnances() {
  const u = useUtilisateur()
  const [statut, setStatut] = useState("TOUTES")
  const q = useQuery({
    queryKey: ["ordonnances", u.patientId, "toutes"],
    queryFn: () => requete<Page<Ordonnance>>(`/api/patients/${u.patientId}/ordonnances?taille=100`).then((p) => p.contenu),
    enabled: !!u.patientId,
  })
  const lignes = (q.data ?? []).filter((o) => statut === "TOUTES" || o.statut === statut)
  const etat = (o: Ordonnance) => (
    <div className="flex flex-wrap gap-1.5">
      <Badge variant={o.statut === "ACTIVE" ? "stable" : "outline"}>{o.statut === "ACTIVE" ? "En cours" : "Terminée"}</Badge>
      {o.renouvelable && <Badge variant="secondary">Renouvelable</Badge>}
    </div>
  )

  return (
    <>
      <PageHeader titre="Ordonnances" description="L'historique de vos prescriptions, traitements en cours en premier." />
      {q.isPending ? <EtatChargement lignes={6} /> : q.isError ? <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} /> : (
        <TableauDonnees
          libelle="Ordonnances"
          lignes={lignes}
          cle={(o) => o.id}
          recherche={(o) => `${o.medicament} ${o.prescripteur} ${o.posologie}`}
          placeholderRecherche="Rechercher un médicament, un prescripteur…"
          filtres={
            <ToggleGroup type="single" variant="outline" size="sm" value={statut} onValueChange={(v) => setStatut(v || "TOUTES")} aria-label="Filtrer par état">
              <ToggleGroupItem value="TOUTES">Toutes</ToggleGroupItem>
              <ToggleGroupItem value="ACTIVE">En cours</ToggleGroupItem>
              <ToggleGroupItem value="TERMINEE">Terminées</ToggleGroupItem>
            </ToggleGroup>
          }
          vide={{ icone: FileHeartIcon, titre: "Aucune ordonnance", description: "Les prescriptions de vos médecins apparaîtront ici." }}
          colonnes={[
            { entete: "Médicament", cellule: (o) => <span className="flex items-center gap-3"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"><PillIcon className="size-4" aria-hidden /></span><span><span className="font-semibold">{o.medicament}</span> <span className="text-muted-foreground">{o.dosage}</span></span></span> },
            { entete: "Posologie", cellule: (o) => o.posologie, className: "whitespace-normal" },
            { entete: "Prescrite le", cellule: (o) => <span className="chiffres">{date(o.date)}</span>, masquer: "lg" },
            { entete: "Prescripteur", cellule: (o) => o.prescripteur, masquer: "lg" },
            { entete: "État", cellule: etat },
          ]}
          carte={(o) => (
            <div className="flex flex-col gap-1.5">
              <span className="font-semibold">{o.medicament} <span className="font-normal text-muted-foreground">{o.dosage}</span></span>
              <span className="text-sm">{o.posologie}</span>
              <span className="text-xs text-muted-foreground">{o.prescripteur} · {date(o.date)}</span>
              {etat(o)}
            </div>
          )}
        />
      )}
    </>
  )
}
