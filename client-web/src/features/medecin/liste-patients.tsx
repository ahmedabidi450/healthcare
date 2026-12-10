import { Link } from "react-router"
import { RadioIcon, UsersRoundIcon } from "lucide-react"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { BadgeRisque } from "@/components/statut"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { etatFc, etatSpo2 } from "@/components/vitals"
import type { PatientResume } from "@/features/medecin/requetes"
import { ilYA } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { UseQueryResult } from "@tanstack/react-query"

const COULEUR = { normal: "", alerte: "text-alerte font-semibold", critique: "text-critique font-semibold" }

/** Tableau des patients trié par risque (le service GraphQL renvoie déjà l'ordre clinique). */
export function TableauPatients({ q, limite }: { q: UseQueryResult<PatientResume[]>; limite?: number }) {
  if (q.isPending) return <EtatChargement lignes={6} />
  if (q.isError) return <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} />
  const liste = limite ? q.data.slice(0, limite) : q.data
  if (!liste.length) return <EtatVide icone={UsersRoundIcon} titre="Aucun patient ne correspond" description="Élargissez les filtres : service, pathologie ou niveau de risque." />
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Patient</TableHead>
            <TableHead>Service</TableHead>
            <TableHead className="hidden lg:table-cell">Pathologies</TableHead>
            <TableHead className="text-right">FC</TableHead>
            <TableHead className="text-right">SpO₂</TableHead>
            <TableHead>Risque (NEWS2)</TableHead>
            <TableHead className="hidden md:table-cell">Capteur</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {liste.map((p) => {
            const c = p.derniereConstante
            return (
              <TableRow key={p.id} className={cn(p.niveauRisque === "ELEVE" && "bg-critique-soft/60 hover:bg-critique-soft")}>
                <TableCell>
                  <Link to={`/medecin/patients/${p.id}`} className="flex flex-col rounded-sm font-semibold text-foreground outline-none hover:text-primary hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                    {p.nom}
                    <span className="chiffres text-xs font-normal text-muted-foreground">{p.id} · {p.age} ans</span>
                  </Link>
                </TableCell>
                <TableCell>{p.service.nom}</TableCell>
                <TableCell className="hidden max-w-xs truncate lg:table-cell" title={p.pathologies.join(", ")}>{p.pathologies.join(", ")}</TableCell>
                <TableCell className={cn("chiffres text-right", c && COULEUR[etatFc(c.frequenceCardiaque)])}>{c ? c.frequenceCardiaque : "—"}</TableCell>
                <TableCell className={cn("chiffres text-right", c && COULEUR[etatSpo2(c.spo2)])}>{c ? `${c.spo2} %` : "—"}</TableCell>
                <TableCell><BadgeRisque niveau={p.niveauRisque} score={p.scoreNews2} /></TableCell>
                <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                  {p.capteurConnecte ? (
                    <span className="flex items-center gap-1.5 text-stable"><RadioIcon className="size-3.5" aria-hidden />En ligne{c ? ` · ${ilYA(c.horodatage)}` : ""}</span>
                  ) : "Hors ligne"}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
