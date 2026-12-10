import { Link, useSearchParams } from "react-router"
import { SirenIcon } from "lucide-react"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { BadgeFiche, BadgeNiveau, LIBELLE_DECISION, libelleAlerte } from "@/components/statut"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useFiches } from "@/features/medecin/requetes"
import { dateHeure, duree } from "@/lib/format"
import type { StatutFiche } from "@/lib/types"

export function PageInterventions() {
  const [params, setParams] = useSearchParams()
  const filtre = params.get("statut") ?? "TOUTES"
  const setFiltre = (v: string) => setParams(v === "TOUTES" ? {} : { statut: v }, { replace: true })
  const q = useFiches(filtre === "TOUTES" ? undefined : (filtre as StatutFiche))
  return (
    <>
      <PageHeader titre="Interventions d'urgence" description="Chaque fiche retrace une alerte, de sa réception par la télémétrie jusqu'à la feuille de soins CNAM." />
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium" id="libelle-statut">Statut</span>
        <ToggleGroup type="single" variant="outline" size="sm" value={filtre} onValueChange={(v) => setFiltre(v || "TOUTES")} aria-labelledby="libelle-statut">
          <ToggleGroupItem value="TOUTES">Toutes</ToggleGroupItem>
          <ToggleGroupItem value="OUVERTE">À valider</ToggleGroupItem>
          <ToggleGroupItem value="A_VALIDER">En attente CNAM</ToggleGroupItem>
          <ToggleGroupItem value="CLOTUREE">Clôturées</ToggleGroupItem>
        </ToggleGroup>
      </div>
      {q.isPending ? <EtatChargement lignes={6} /> : q.isError ? <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} />
        : !q.data.length ? <EtatVide icone={SirenIcon} titre="Aucune intervention" description="Lancez un scénario de démonstration ou une prise en charge depuis le dossier d'un patient." />
        : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reçue le</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Alerte</TableHead>
                  <TableHead>Décision</TableHead>
                  <TableHead className="hidden lg:table-cell">Couverture</TableHead>
                  <TableHead className="hidden md:table-cell text-right">Durée</TableHead>
                  <TableHead>Statut</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {q.data.map((f) => {
                  const total = f.timeline.slice(0, 6).reduce((s, e) => s + (e.dureeMs ?? 0), 0)
                  return (
                    <TableRow key={f.id}>
                      <TableCell className="chiffres">{dateHeure(f.creeLe)}</TableCell>
                      <TableCell>
                        <Link to={`/interventions/${f.correlationId}`} className="font-semibold hover:text-primary hover:underline">{f.patient?.nom ?? f.patientId}</Link>
                        <span className="block text-xs text-muted-foreground">{f.id}</span>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <BadgeNiveau niveau={f.niveauAlerte} />
                          <span>{libelleAlerte(f.typeAlerte)} · NEWS2 {f.scoreNews2}</span>
                        </div>
                      </TableCell>
                      <TableCell>{LIBELLE_DECISION[f.decision]}{f.mission ? ` (${f.mission.ambulance})` : ""}</TableCell>
                      <TableCell className="hidden lg:table-cell">
                        {f.couverture.statut === "OUVERTE" ? `Prise en charge ${Math.round((f.couverture.tauxRemboursement ?? 0) * 100)} %` : <Badge variant="alerte">À régulariser</Badge>}
                      </TableCell>
                      <TableCell className="chiffres hidden text-right md:table-cell">{duree(total)}</TableCell>
                      <TableCell><BadgeFiche statut={f.statut} /></TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
    </>
  )
}
