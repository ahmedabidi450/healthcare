import { useMemo, useState } from "react"
import { Link } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CalendarDaysIcon, CalendarXIcon, MoreHorizontalIcon } from "lucide-react"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { BandeauIndicateurs } from "@/components/indicateurs"
import { PageHeader } from "@/components/page-header"
import { TableauDonnees } from "@/components/tableau-donnees"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useUtilisateur } from "@/features/auth/auth"
import { useRendezVousFiltres } from "@/features/patient/requetes"
import { requete } from "@/lib/api"
import { dateHeure, heure, jourISO } from "@/lib/format"
import { notifierErreur, notifierSucces } from "@/lib/notifier"
import type { RendezVous } from "@/lib/types"
import { cn } from "@/lib/utils"

const fJour = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", weekday: "long", day: "numeric", month: "long" })
const motif = (r: RendezVous) => (r.urgence ? "Consultation d'urgence" : r.motif)

export function PageAgenda() {
  const u = useUtilisateur()
  const q = useRendezVousFiltres({ medecinId: u.medecinId })
  const [aAnnuler, setAAnnuler] = useState<RendezVous | null>(null)
  const client = useQueryClient()
  const annulation = useMutation({
    mutationFn: (r: RendezVous) => requete(`/api/rendez-vous/${r.id}`, { methode: "DELETE" }),
    onSuccess: (_, r) => {
      notifierSucces("Consultation annulée", `${r.patient}, ${dateHeure(r.debut)}. Le créneau est de nouveau disponible.`)
      void client.invalidateQueries({ queryKey: ["rendez-vous"] })
      setAAnnuler(null)
    },
    onError: (e) => notifierErreur(e, "Annulation de consultation"),
  })

  const [maintenant] = useState(() => Date.now())
  const { aVenir, passes, parJour } = useMemo(() => {
    const tous = q.data ?? []
    const aVenir = tous.filter((r) => r.statut === "CONFIRME" && Date.parse(r.debut) >= maintenant).sort((a, b) => a.debut.localeCompare(b.debut))
    const passes = tous.filter((r) => !aVenir.includes(r)).sort((a, b) => b.debut.localeCompare(a.debut))
    const parJour = new Map<string, RendezVous[]>()
    for (const r of aVenir) parJour.set(jourISO(r.debut), [...(parJour.get(jourISO(r.debut)) ?? []), r])
    return { aVenir, passes, parJour }
  }, [q.data, maintenant])
  const aujourdhui = parJour.get(jourISO(new Date()))?.length ?? 0
  const semaine = aVenir.filter((r) => Date.parse(r.debut) < maintenant + 7 * 86400e3).length

  if (q.isPending) return <EtatChargement lignes={6} />
  if (q.isError) return <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} contexte="Agenda" />

  return (
    <>
      <PageHeader titre="Mon agenda" description="Vos consultations programmées et l'historique de vos rendez-vous." />
      <BandeauIndicateurs indicateurs={[
        { libelle: "Aujourd'hui", valeur: aujourdhui, detail: aujourdhui ? `première à ${heure(parJour.get(jourISO(new Date()))![0].debut)}` : "aucune consultation", icone: CalendarDaysIcon, ton: "info" },
        { libelle: "7 prochains jours", valeur: semaine, detail: "consultations confirmées", icone: CalendarDaysIcon, ton: "neutre" },
        { libelle: "Urgences à venir", valeur: aVenir.filter((r) => r.urgence).length, detail: "créneaux réservés automatiquement", icone: CalendarDaysIcon, ton: aVenir.some((r) => r.urgence) ? "alerte" : "stable" },
        { libelle: "Consultations honorées", valeur: passes.filter((r) => r.statut === "HONORE").length, detail: "dans l'historique", icone: CalendarDaysIcon, ton: "stable" },
      ]} />

      <Tabs defaultValue="a-venir" className="gap-5">
        <TabsList>
          <TabsTrigger value="a-venir">À venir ({aVenir.length})</TabsTrigger>
          <TabsTrigger value="historique">Historique</TabsTrigger>
        </TabsList>
        <TabsContent value="a-venir">
          {!aVenir.length ? (
            <EtatVide icone={CalendarXIcon} titre="Aucune consultation programmée" description="Les rendez-vous pris par vos patients apparaîtront ici." />
          ) : (
            <div className="flex flex-col gap-6">
              {[...parJour.entries()].map(([j, liste]) => (
                <section key={j} className="flex flex-col gap-2" aria-label={fJour.format(new Date(`${j}T12:00:00Z`))}>
                  <h2 className="flex items-center gap-2 text-sm font-semibold capitalize">
                    {fJour.format(new Date(`${j}T12:00:00Z`))}
                    {j === jourISO(new Date()) && <Badge variant="info">Aujourd'hui</Badge>}
                    <span className="font-normal text-muted-foreground">· {liste.length} consultation{liste.length > 1 ? "s" : ""}</span>
                  </h2>
                  <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card">
                    {liste.map((r) => (
                      <li key={r.id} className={cn("flex items-center gap-4 px-4 py-3", r.urgence && "bg-alerte-soft/50")}>
                        <span className="chiffres w-14 shrink-0 text-lg font-semibold">{heure(r.debut)}</span>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <Link to={`/medecin/patients/${r.patientId}`} className="truncate font-semibold hover:text-primary hover:underline">{r.patient}</Link>
                          <span className="truncate text-sm text-muted-foreground">{motif(r)}</span>
                        </div>
                        {r.urgence && <Badge variant="alerte">Urgence</Badge>}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`Actions pour la consultation de ${r.patient}`}><MoreHorizontalIcon /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuGroup>
                              <DropdownMenuItem asChild><Link to={`/medecin/patients/${r.patientId}`}>Ouvrir le dossier</Link></DropdownMenuItem>
                              <DropdownMenuItem variant="destructive" onSelect={() => setAAnnuler(r)}>Annuler la consultation</DropdownMenuItem>
                            </DropdownMenuGroup>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="historique">
          <TableauDonnees
            libelle="Historique des consultations"
            lignes={passes}
            cle={(r) => r.id}
            recherche={(r) => `${r.patient} ${motif(r)}`}
            placeholderRecherche="Rechercher un patient, un motif…"
            vide={{ icone: CalendarXIcon, titre: "Pas d'historique", description: "Vos consultations passées apparaîtront ici." }}
            colonnes={[
              { entete: "Date", cellule: (r) => <span className="chiffres">{dateHeure(r.debut)}</span> },
              { entete: "Patient", cellule: (r) => <Link to={`/medecin/patients/${r.patientId}`} className="font-medium hover:text-primary hover:underline">{r.patient}</Link> },
              { entete: "Motif", cellule: motif, className: "whitespace-normal", masquer: "md" },
              { entete: "Statut", cellule: (r) => <Badge variant={r.statut === "HONORE" ? "secondary" : "outline"}>{r.statut === "HONORE" ? "Honoré" : r.statut === "ANNULE" ? "Annulé" : "Non honoré"}</Badge> },
            ]}
            carte={(r) => (
              <div className="flex flex-col gap-1">
                <span className="chiffres text-xs text-muted-foreground">{dateHeure(r.debut)}</span>
                <span className="font-medium">{r.patient}</span>
                <span className="text-sm text-muted-foreground">{motif(r)}</span>
              </div>
            )}
          />
        </TabsContent>
      </Tabs>

      <AlertDialog open={!!aAnnuler} onOpenChange={(o) => !o && setAAnnuler(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annuler cette consultation ?</AlertDialogTitle>
            <AlertDialogDescription>
              {aAnnuler && `${aAnnuler.patient}, ${dateHeure(aAnnuler.debut)}. Le patient verra l'annulation dans son espace et pourra reprendre rendez-vous.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Conserver</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={annulation.isPending} onClick={(e) => { e.preventDefault(); if (aAnnuler) annulation.mutate(aAnnuler) }}>
              {annulation.isPending && <Spinner data-icon="inline-start" />}
              Annuler la consultation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
