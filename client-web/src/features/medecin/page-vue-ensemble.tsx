import { Link } from "react-router"
import { BellRingIcon, ClipboardCheckIcon, HeartPulseIcon } from "lucide-react"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { RailCompact } from "@/components/protocol-rail"
import { BadgeNiveau, BadgeWorkflow, LIBELLE_DECISION, libelleAlerte } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useUtilisateur } from "@/features/auth/auth"
import { useLive } from "@/features/live/live"
import { TableauPatients } from "@/features/medecin/liste-patients"
import { usePatients, useStatistiques } from "@/features/medecin/requetes"
import { heure, ilYA } from "@/lib/format"

export function PageVueEnsemble() {
  const u = useUtilisateur()
  const patients = usePatients()
  const stats = useStatistiques()
  const { workflows, alertes } = useLive()
  const aValider = workflows.filter((w) => w.statut === "EN_ATTENTE_VALIDATION" || w.statut === "EN_ATTENTE_CNAM")
  const critiques = alertes.filter((a) => a.niveau !== "INFO" && !a.acquittee).slice(0, 5)

  return (
    <>
      <PageHeader
        titre={`Bonjour ${u.nom.replace(/^Dr\.\s*/, "Dr ")}`}
        description={stats.data
          ? `${stats.data.totalPatients} patients suivis à domicile, ${stats.data.capteursConnectes} capteurs en ligne, ${stats.data.parNiveau.find((n) => n.niveau === "ELEVE")?.total ?? 0} à risque élevé en ce moment.`
          : "Patients suivis à domicile, alertes et interventions en cours."}
        actions={<Button asChild><Link to="/surveillance"><HeartPulseIcon data-icon="inline-start" />Surveillance en direct</Link></Button>}
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Interventions à valider</CardTitle>
            <CardDescription>Votre validation déclenche la feuille de soins CNAM et clôture la fiche.</CardDescription>
            <CardAction><Button variant="outline" size="sm" asChild><Link to="/interventions">Toutes les interventions</Link></Button></CardAction>
          </CardHeader>
          <CardContent>
            {!aValider.length ? (
              <EtatVide icone={ClipboardCheckIcon} titre="Rien à valider" description="Les interventions déclenchées par les alertes apparaîtront ici dès leur prise en charge." />
            ) : (
              <ul className="flex flex-col divide-y">
                {aValider.map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 flex-col gap-1">
                      <Link to={`/interventions/${w.id}`} className="font-semibold hover:text-primary hover:underline">{w.patient}</Link>
                      <span className="text-sm text-muted-foreground">
                        {libelleAlerte(w.alerte?.type ?? "")} · NEWS2 {w.triage?.score} · {w.triage && LIBELLE_DECISION[w.triage.decision]} · {heure(w.debut)}
                      </span>
                      <RailCompact etapes={w.etapes} />
                    </div>
                    <BadgeWorkflow statut={w.statut} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Dernières alertes</CardTitle>
            <CardDescription>Alertes non acquittées, reçues en direct de la télémétrie.</CardDescription>
            <CardAction><Button variant="outline" size="sm" asChild><Link to="/surveillance">Ouvrir le mur d'alertes</Link></Button></CardAction>
          </CardHeader>
          <CardContent>
            {!critiques.length ? (
              <EtatVide icone={BellRingIcon} titre="Aucune alerte en attente" description="Les constantes de vos patients sont dans les normes." />
            ) : (
              <ul className="flex flex-col divide-y">
                {critiques.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 flex-col">
                      <Link to={`/medecin/patients/${a.patientId}`} className="font-semibold hover:text-primary hover:underline">{a.patient ?? a.patientId}</Link>
                      <span className="text-sm text-muted-foreground">{libelleAlerte(a.type)} · {a.valeur} · {ilYA(a.horodatage)}</span>
                    </div>
                    <BadgeNiveau niveau={a.niveau} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Patients les plus à risque</h2>
            <p className="text-sm text-muted-foreground">Classés par score de risque inspiré du NEWS2, actualisé toutes les 10 secondes.</p>
          </div>
          <Button variant="outline" size="sm" asChild><Link to="/medecin/patients">Tous les patients</Link></Button>
        </div>
        {stats.isError && <EtatErreur erreur={stats.error} />}
        {patients.isPending ? <EtatChargement lignes={8} /> : <TableauPatients q={patients} limite={8} />}
      </section>
    </>
  )
}
