import { Link } from "react-router"
import { ArrowRightIcon, BellRingIcon, CalendarDaysIcon, ClipboardCheckIcon, HeartPulseIcon, ShieldAlertIcon, SirenIcon, StethoscopeIcon, UsersRoundIcon } from "lucide-react"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { BandeauIndicateurs } from "@/components/indicateurs"
import { ProgressionIntervention } from "@/components/journal-intervention"
import { BanniereAccueil } from "@/components/banniere-accueil"
import { IMAGES } from "@/lib/images"
import { BadgeNiveau, LIBELLE_DECISION, libelleAlerte } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useUtilisateur } from "@/features/auth/auth"
import { useLive } from "@/features/live/live"
import { GraphiqueInterventions, GraphiqueRisqueParService } from "@/features/medecin/graphiques"
import { TableauPatients } from "@/features/medecin/liste-patients"
import { usePatients, useStatistiques, useToutesFiches } from "@/features/medecin/requetes"
import { useRendezVousFiltres } from "@/features/patient/requetes"
import { heure, ilYA, jour, jourISO } from "@/lib/format"

const fDateLongue = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", weekday: "long", day: "numeric", month: "long" })

export function PageVueEnsemble() {
  const u = useUtilisateur()
  const patients = usePatients()
  const stats = useStatistiques()
  const fiches = useToutesFiches()
  const agenda = useRendezVousFiltres({ medecinId: u.medecinId, aVenir: true })
  const { workflows, alertes } = useLive()
  const aValider = workflows.filter((w) => w.statut === "EN_ATTENTE_VALIDATION" || w.statut === "EN_ATTENTE_CNAM")
  const enAttente = alertes.filter((a) => a.niveau !== "INFO" && !a.acquittee)
  const aujourdhui = (agenda.data ?? []).filter((r) => r.statut === "CONFIRME" && jourISO(r.debut) === jourISO(new Date()))
  const prochain = (agenda.data ?? []).find((r) => r.statut === "CONFIRME")
  const eleves = stats.data?.parNiveau.find((n) => n.niveau === "ELEVE")?.total ?? 0

  return (
    <>
      <BanniereAccueil
        titre={`Bonjour ${u.nom.replace(/^Dr\.\s*/, "Dr ")}`}
        sousTitre={<><span className="capitalize">{fDateLongue.format(new Date())}</span>{aujourdhui.length ? ` · ${aujourdhui.length} consultation${aujourdhui.length > 1 ? "s" : ""} aujourd'hui` : " · aucune consultation aujourd'hui"}{enAttente.length ? ` · ${enAttente.length} alerte${enAttente.length > 1 ? "s" : ""} à traiter` : ""}</>}
        image={IMAGES.banniereMedecin}
        icone={StethoscopeIcon}
        actions={<>
          <Button asChild className="bg-white text-[#0b5566] shadow-sm hover:bg-white/90"><Link to="/surveillance"><HeartPulseIcon data-icon="inline-start" />Surveillance en direct</Link></Button>
          <Button asChild variant="outline" className="border-white/40 bg-white/10 text-white hover:bg-white/20 hover:text-white"><Link to="/medecin/agenda"><CalendarDaysIcon data-icon="inline-start" />Mon agenda</Link></Button>
        </>}
      />

      <BandeauIndicateurs
        chargement={stats.isPending}
        indicateurs={[
          { libelle: "Patients télésurveillés", valeur: stats.data?.totalPatients ?? "—", detail: `${stats.data?.capteursConnectes ?? 0} dispositifs connectés`, icone: UsersRoundIcon, ton: "info", lien: "/medecin/patients" },
          { libelle: "À risque élevé", valeur: eleves, detail: eleves ? "à revoir en priorité" : "aucun patient en ce moment", icone: ShieldAlertIcon, ton: eleves ? "critique" : "stable", lien: "/medecin/patients?risque=ELEVE" },
          { libelle: "Interventions à valider", valeur: aValider.length, detail: aValider.length ? "en attente de votre validation" : "tout est à jour", icone: ClipboardCheckIcon, ton: aValider.length ? "alerte" : "stable", lien: "/interventions" },
          { libelle: "Alertes en attente", valeur: enAttente.length, detail: enAttente.length ? "non acquittées" : "aucune alerte en attente", icone: BellRingIcon, ton: enAttente.length ? "alerte" : "stable", lien: "/surveillance" },
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-2">
        {fiches.isPending ? <EtatChargement lignes={1} hauteur="h-80" /> : fiches.isError ? <EtatErreur erreur={fiches.error} reessayer={() => void fiches.refetch()} compact /> : <GraphiqueInterventions fiches={fiches.data} />}
        {patients.isPending ? <EtatChargement lignes={1} hauteur="h-80" /> : patients.isError ? <EtatErreur erreur={patients.error} reessayer={() => void patients.refetch()} compact /> : <GraphiqueRisqueParService patients={patients.data} />}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Interventions à valider</CardTitle>
            <CardDescription>Votre validation émet la feuille de soins et clôture la prise en charge.</CardDescription>
            <CardAction><Button variant="ghost" size="sm" asChild><Link to="/interventions">Toutes<ArrowRightIcon data-icon="inline-end" /></Link></Button></CardAction>
          </CardHeader>
          <CardContent>
            {!aValider.length ? (
              <EtatVide compact icone={ClipboardCheckIcon} titre="Rien à valider" description="Les prises en charge déclenchées par les alertes apparaîtront ici dès leur arrivée." />
            ) : (
              <ul className="flex flex-col divide-y">
                {aValider.map((w) => (
                  <li key={w.id}>
                    <Link to={`/interventions/${w.id}`} className="flex flex-col gap-2 rounded-md py-3 outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 flex-col">
                        <span className="font-semibold">{w.patient}</span>
                        <span className="text-sm text-muted-foreground">{libelleAlerte(w.alerte?.type ?? "")} · {w.triage && LIBELLE_DECISION[w.triage.decision]} · {heure(w.debut)}</span>
                      </div>
                      <div className="w-full sm:w-40"><ProgressionIntervention etapes={w.etapes} /></div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Mon agenda</CardTitle>
            <CardDescription>{agenda.isPending ? "Chargement…" : aujourdhui.length ? `${aujourdhui.length} consultation${aujourdhui.length > 1 ? "s" : ""} aujourd'hui` : "Aucune consultation aujourd'hui"}</CardDescription>
            <CardAction><Button variant="ghost" size="sm" asChild><Link to="/medecin/agenda">Agenda<ArrowRightIcon data-icon="inline-end" /></Link></Button></CardAction>
          </CardHeader>
          <CardContent>
            {agenda.isError ? <EtatErreur erreur={agenda.error} reessayer={() => void agenda.refetch()} compact /> : prochain ? (
              <div className="flex items-start gap-3 rounded-lg border p-3">
                <CalendarDaysIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <div className="flex min-w-0 flex-col">
                  <span className="text-xs text-muted-foreground">Prochaine consultation</span>
                  <span className="font-semibold capitalize">{jour(prochain.debut)} · {heure(prochain.debut)}</span>
                  <Link to={`/medecin/patients/${prochain.patientId}`} className="truncate text-sm text-primary hover:underline">{prochain.patient}</Link>
                  <span className="truncate text-sm text-muted-foreground">{prochain.motif}</span>
                </div>
              </div>
            ) : !agenda.isPending && <EtatVide compact icone={CalendarDaysIcon} titre="Agenda libre" description="Aucune consultation programmée." />}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <section className="flex flex-col gap-3 xl:col-span-2">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold">Patients à surveiller</h2>
              <p className="text-sm text-muted-foreground">Classés par niveau de risque, mis à jour en continu.</p>
            </div>
            <Button variant="ghost" size="sm" asChild><Link to="/medecin/patients">Tous les patients<ArrowRightIcon data-icon="inline-end" /></Link></Button>
          </div>
          <TableauPatients q={patients} limite={6} />
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Dernières alertes</CardTitle>
            <CardAction><Button variant="ghost" size="sm" asChild><Link to="/surveillance">Tout voir<ArrowRightIcon data-icon="inline-end" /></Link></Button></CardAction>
          </CardHeader>
          <CardContent>
            {!enAttente.length ? (
              <EtatVide compact icone={SirenIcon} titre="Aucune alerte en attente" description="Les constantes de vos patients sont dans les normes." />
            ) : (
              <ul className="flex flex-col divide-y">
                {enAttente.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    <Link to={`/medecin/patients/${a.patientId}`} className="flex items-center justify-between gap-3 rounded-md py-2.5 outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50">
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate font-medium">{a.patient}</span>
                        <span className="text-sm text-muted-foreground">{libelleAlerte(a.type)} · {ilYA(a.horodatage)}</span>
                      </div>
                      <BadgeNiveau niveau={a.niveau} />
                    </Link>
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
