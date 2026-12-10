import { useState } from "react"
import { Link } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { AmbulanceIcon, ArrowRightIcon, Building2Icon, CalendarCheckIcon, CheckCircle2Icon, CircleAlertIcon, ReceiptTextIcon, SirenIcon } from "lucide-react"
import { EtatChargement, EtatErreur } from "@/components/etats"
import { BandeauIndicateurs, CadreGraphique } from "@/components/indicateurs"
import { BanniereAccueil } from "@/components/banniere-accueil"
import { IMAGES } from "@/lib/images"
import { BadgeFiche, LIBELLE_DECISION, libelleAlerte } from "@/components/statut"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GraphiqueInterventions } from "@/features/medecin/graphiques"
import { useToutesFiches } from "@/features/medecin/requetes"
import { requete } from "@/lib/api"
import { dateHeure, jourISO } from "@/lib/format"
import type { Ambulance, Mission, Page, RendezVous } from "@/lib/types"
import { cn } from "@/lib/utils"

interface Sante { statut: "OPERATIONNEL" | "DEGRADE"; services: { cle: string; statut: "UP" | "DOWN" }[] }

/** Noms des briques de la plateforme tels qu'un établissement les comprend. */
const SERVICES: Record<string, string> = {
  grpc: "Télésurveillance à domicile",
  orchestrateur: "Coordination des urgences",
  graphql: "Tableau de bord médical",
  rest: "Rendez-vous et ambulances",
  soap: "Dossiers et assurance CNAM",
  keycloak: "Authentification",
}

const fDateLongue = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", weekday: "long", day: "numeric", month: "long" })

export function PageTableauAdmin() {
  const fiches = useToutesFiches()
  const [maintenant] = useState(() => Date.now())
  const missions = useQuery({ queryKey: ["missions", "admin"], queryFn: () => requete<Page<Mission>>("/api/ambulances/missions?taille=100").then((p) => p.contenu), refetchInterval: 15_000 })
  const flotte = useQuery({ queryKey: ["missions", "flotte"], queryFn: () => requete<Ambulance[]>("/api/ambulances"), refetchInterval: 10_000 })
  const rdv = useQuery({ queryKey: ["rendez-vous", "admin"], queryFn: () => requete<Page<RendezVous>>("/api/rendez-vous?aVenir=true&taille=100").then((p) => p.contenu) })
  const sante = useQuery({ queryKey: ["sante"], queryFn: () => requete<Sante>("/api/gateway/sante"), refetchInterval: 15_000 })

  const trente = (fiches.data ?? []).filter((f) => Date.parse(f.creeLe) > maintenant - 30 * 86400e3)
  const aRegulariser = (fiches.data ?? []).filter((f) => f.couverture.statut === "A_REGULARISER")
  const disponibles = (flotte.data ?? []).filter((a) => a.statut === "DISPONIBLE").length
  const missionsActives = (missions.data ?? []).filter((m) => m.statut !== "CLOTUREE")
  const consultationsJour = (rdv.data ?? []).filter((r) => r.statut === "CONFIRME" && jourISO(r.debut) === jourISO(new Date())).length

  return (
    <>
      <BanniereAccueil
        titre="Tableau de bord de l'établissement"
        sousTitre={<><span className="capitalize">{fDateLongue.format(new Date())}</span> · Hôpital Universitaire Nour</>}
        image={IMAGES.banniereAdmin}
        icone={Building2Icon}
        actions={<>
          <Button asChild className="bg-white text-[#0b5566] shadow-sm hover:bg-white/90"><Link to="/interventions"><SirenIcon data-icon="inline-start" />Interventions</Link></Button>
          <Button asChild variant="outline" className="border-white/40 bg-white/10 text-white hover:bg-white/20 hover:text-white"><Link to="/admin/facturation"><ReceiptTextIcon data-icon="inline-start" />Assurance CNAM</Link></Button>
        </>}
      />
      <BandeauIndicateurs
        chargement={fiches.isPending}
        indicateurs={[
          { libelle: "Interventions sur 30 jours", valeur: trente.length, detail: `${trente.filter((f) => f.decision === "AMBULANCE").length} avec ambulance`, icone: SirenIcon, ton: "info", lien: "/interventions" },
          { libelle: "Ambulances disponibles", valeur: flotte.data ? `${disponibles}/${flotte.data.length}` : "—", detail: missionsActives.length ? `${missionsActives.length} mission${missionsActives.length > 1 ? "s" : ""} en cours` : "aucune mission en cours", icone: AmbulanceIcon, ton: disponibles ? "stable" : "critique" },
          { libelle: "Consultations aujourd'hui", valeur: rdv.data ? consultationsJour : "—", detail: `${rdv.data?.length ?? 0} à venir sur 2 semaines`, icone: CalendarCheckIcon, ton: "neutre" },
          { libelle: "Dossiers à régulariser", valeur: aRegulariser.length, detail: aRegulariser.length ? "couverture CNAM à reprendre" : "aucun dossier en attente", icone: ReceiptTextIcon, ton: aRegulariser.length ? "alerte" : "stable", lien: "/interventions?statut=A_REGULARISER" },
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {fiches.isPending ? <EtatChargement lignes={1} hauteur="h-80" /> : fiches.isError ? <EtatErreur erreur={fiches.error} reessayer={() => void fiches.refetch()} compact /> : <GraphiqueInterventions fiches={fiches.data} />}
        <CadreGraphique titre="Flotte d'ambulances" description="Disponibilité en temps réel.">
          {flotte.isPending ? <EtatChargement lignes={4} hauteur="h-12" /> : flotte.isError ? <EtatErreur erreur={flotte.error} reessayer={() => void flotte.refetch()} compact /> : (
            <ul className="flex flex-col divide-y">
              {flotte.data.map((a) => {
                const m = missionsActives.find((x) => x.ambulanceId === a.id)
                return (
                  <li key={a.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", a.statut === "DISPONIBLE" ? "bg-stable-soft text-stable" : "bg-info-soft text-info")}><AmbulanceIcon className="size-4" aria-hidden /></span>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold">{a.indicatif}</span>
                      <span className="truncate text-xs text-muted-foreground">{m ? `En mission auprès de ${m.patient}` : `Base ${a.base}`}</span>
                    </div>
                    <Badge variant={a.statut === "DISPONIBLE" ? "stable" : "info"}>{a.statut === "DISPONIBLE" ? "Disponible" : "En mission"}</Badge>
                  </li>
                )
              })}
            </ul>
          )}
        </CadreGraphique>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Dernières interventions</CardTitle>
            <CardAction><Button variant="ghost" size="sm" asChild><Link to="/interventions">Toutes<ArrowRightIcon data-icon="inline-end" /></Link></Button></CardAction>
          </CardHeader>
          <CardContent>
            {fiches.isPending ? <EtatChargement lignes={5} hauteur="h-10" /> : (
              <ul className="flex flex-col divide-y">
                {(fiches.data ?? []).slice(0, 6).map((f) => (
                  <li key={f.id}>
                    <Link to={`/interventions/${f.correlationId}`} className="flex items-center justify-between gap-3 rounded-md py-2.5 outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50">
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate font-medium">{f.patient?.nom}</span>
                        <span className="truncate text-sm text-muted-foreground">{libelleAlerte(f.typeAlerte)} · {LIBELLE_DECISION[f.decision]} · {dateHeure(f.creeLe)}</span>
                      </div>
                      <BadgeFiche statut={f.statut} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>État des services</CardTitle>
            <CardDescription>{sante.data ? (sante.data.statut === "OPERATIONNEL" ? "Tous les services fonctionnent normalement." : "Un service est perturbé : la prise en charge des urgences continue.") : "Vérification…"}</CardDescription>
            <CardAction><Button variant="ghost" size="sm" asChild><Link to="/admin/continuite">Détails<ArrowRightIcon data-icon="inline-end" /></Link></Button></CardAction>
          </CardHeader>
          <CardContent>
            {sante.isPending ? <EtatChargement lignes={6} hauteur="h-6" /> : sante.isError ? <EtatErreur erreur={sante.error} reessayer={() => void sante.refetch()} compact /> : (
              <ul className="flex flex-col gap-2.5">
                {sante.data.services.filter((s) => SERVICES[s.cle]).map((s) => (
                  <li key={s.cle} className="flex items-center justify-between gap-3 text-sm">
                    <span>{SERVICES[s.cle]}</span>
                    {s.statut === "UP"
                      ? <span className="flex items-center gap-1.5 font-medium text-stable"><CheckCircle2Icon className="size-4" aria-hidden />Opérationnel</span>
                      : <span className="flex items-center gap-1.5 font-medium text-alerte"><CircleAlertIcon className="size-4" aria-hidden />Perturbé</span>}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}
