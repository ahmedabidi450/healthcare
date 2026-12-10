import { useState } from "react"
import { ChevronLeftIcon, ChevronRightIcon, FileHeartIcon } from "lucide-react"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useUtilisateur } from "@/features/auth/auth"
import { useOrdonnances } from "@/features/patient/requetes"
import { date } from "@/lib/format"

export function PageOrdonnances() {
  const u = useUtilisateur()
  const [page, setPage] = useState(0)
  const q = useOrdonnances(u.patientId, page)
  return (
    <>
      <PageHeader titre="Ordonnances" description="Historique de vos prescriptions, traitements en cours en premier." />
      {q.isPending ? <EtatChargement lignes={5} /> : q.isError ? <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} />
        : !q.data.contenu.length ? <EtatVide icone={FileHeartIcon} titre="Aucune ordonnance" description="Les prescriptions de vos médecins apparaîtront ici." />
        : (
          <div className="flex flex-col gap-3">
            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Médicament</TableHead>
                    <TableHead>Posologie</TableHead>
                    <TableHead>Prescrit le</TableHead>
                    <TableHead>Prescripteur</TableHead>
                    <TableHead>État</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {q.data.contenu.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell>
                        <span className="font-semibold">{o.medicament}</span> <span className="text-muted-foreground">{o.dosage}</span>
                      </TableCell>
                      <TableCell className="whitespace-normal">{o.posologie}</TableCell>
                      <TableCell className="chiffres">{date(o.date)}</TableCell>
                      <TableCell>{o.prescripteur}</TableCell>
                      <TableCell>
                        <div className="flex gap-1.5">
                          <Badge variant={o.statut === "ACTIVE" ? "stable" : "outline"}>{o.statut === "ACTIVE" ? "En cours" : "Terminée"}</Badge>
                          {o.renouvelable && <Badge variant="secondary">Renouvelable</Badge>}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {q.data.totalPages > 1 && (
              <nav className="flex items-center justify-end gap-2" aria-label="Pagination">
                <span className="text-sm text-muted-foreground">Page {page + 1} sur {q.data.totalPages}</span>
                <Button variant="outline" size="icon-sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)} aria-label="Page précédente"><ChevronLeftIcon /></Button>
                <Button variant="outline" size="icon-sm" disabled={page + 1 >= q.data.totalPages} onClick={() => setPage((p) => p + 1)} aria-label="Page suivante"><ChevronRightIcon /></Button>
              </nav>
            )}
          </div>
        )}
    </>
  )
}
