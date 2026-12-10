import { useState } from "react"
import { Link } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ActivityIcon, HeartCrackIcon, PersonStandingIcon, PlayIcon, WindIcon, ZapIcon, type LucideIcon } from "lucide-react"
import { EtatChargement, EtatErreur } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { ProgressionIntervention } from "@/components/journal-intervention"
import { BadgeWorkflow, LIBELLE_DECISION } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { useLive } from "@/features/live/live"
import { requete } from "@/lib/api"
import { notifierErreur, notifierSucces } from "@/lib/notifier"
import { heure } from "@/lib/format"
import type { Page, PatientRest } from "@/lib/types"
import { cn } from "@/lib/utils"

const SCENARIOS: { code: string; titre: string; effet: string; attendu: string; icone: LucideIcon }[] = [
  { code: "STABLE", titre: "Patient stable", effet: "Ramène les constantes à l'état de base du patient.", attendu: "Aucune alerte.", icone: ActivityIcon },
  { code: "TACHYCARDIE", titre: "Tachycardie", effet: "FC jusqu'à 158 bpm, respiration accélérée.", attendu: "Alerte critique, puis consultation d'urgence ou ambulance selon le score de risque.", icone: ZapIcon },
  { code: "DETRESSE_RESPIRATOIRE", titre: "Détresse respiratoire", effet: "SpO₂ à 84 %, FR à 33/min.", attendu: "Risque élevé : ambulance en priorité 1.", icone: WindIcon },
  { code: "CHUTE", titre: "Chute", effet: "Impact détecté puis absence de réponse.", attendu: "Événement majeur : ambulance.", icone: PersonStandingIcon },
  { code: "ARRET_CARDIAQUE", titre: "Arrêt cardiaque", effet: "FC à 0, effondrement des constantes.", attendu: "Ambulance P1, réanimation guidée.", icone: HeartCrackIcon },
]

interface Capteur { capteurId: string; patientId: string; scenarioEnCours: string }

/** « Notre touche » 7.5 : la soutenance se pilote depuis le navigateur, sans terminal. */
export function PageExercices() {
  const client = useQueryClient()
  const { workflows } = useLive()
  const [patientId, setPatientId] = useState("134751389")
  const [scenario, setScenario] = useState("DETRESSE_RESPIRATOIRE")
  const [dureeS, setDureeS] = useState("40")
  const patients = useQuery({ queryKey: ["patients-rest"], queryFn: () => requete<Page<PatientRest>>("/api/patients?taille=100").then((p) => p.contenu), staleTime: 60_000 })
  const capteurs = useQuery({ queryKey: ["capteurs"], queryFn: () => requete<Capteur[]>("/api/orchestration/capteurs"), refetchInterval: 5000 })
  const config = useQuery({ queryKey: ["config-orchestrateur"], queryFn: () => requete<{ modeAuto: boolean }>("/api/orchestration/config") })

  const lancer = useMutation({
    mutationFn: () => requete<{ message: string }>("/api/demo/scenarios", { methode: "POST", corps: { patientId, scenario, dureeSecondes: Number(dureeS) } }),
    onSuccess: () => { notifierSucces("Exercice lancé", "Le dispositif du patient simule l'épisode : suivez la prise en charge dans « Interventions récentes »."); void client.invalidateQueries({ queryKey: ["capteurs"] }) },
    onError: (e) => notifierErreur(e, "Lancement d'exercice"),
  })
  const modeAuto = useMutation({
    mutationFn: (v: boolean) => requete<{ modeAuto: boolean }>("/api/orchestration/config", { methode: "PUT", corps: { modeAuto: v } }),
    onSuccess: (r) => { client.setQueryData(["config-orchestrateur"], r); notifierSucces(r.modeAuto ? "Prise en charge automatique activée" : "Prise en charge automatique désactivée") },
    onError: (e) => notifierErreur(e, "Réglage de la prise en charge automatique"),
  })

  const connectes = new Map((capteurs.data ?? []).map((c) => [c.patientId, c]))
  const choisi = SCENARIOS.find((s) => s.code === scenario)!

  return (
    <>
      <PageHeader
        titre="Exercices d'urgence"
        description="Vérifiez la chaîne d'alerte de bout en bout : le dispositif d'un patient simule un épisode clinique, et la prise en charge se déroule comme en situation réelle."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Lancer un exercice</CardTitle>
            <CardDescription>{capteurs.data ? `${capteurs.data.length} dispositifs de télésurveillance connectés.` : "Recherche des dispositifs connectés…"}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_10rem]">
              <Field>
                <FieldLabel htmlFor="scenario-patient">Patient</FieldLabel>
                {patients.isPending ? <EtatChargement lignes={1} hauteur="h-8" /> : patients.isError ? <EtatErreur erreur={patients.error} /> : (
                  <Select value={patientId} onValueChange={setPatientId}>
                    <SelectTrigger id="scenario-patient" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {patients.data.map((p) => (
                          <SelectItem key={p.id} value={p.id}>{p.nom}{connectes.has(p.id) ? "" : " (dispositif hors ligne)"}</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
                <FieldDescription>{connectes.has(patientId) ? "Dispositif connecté." : "Le dispositif de ce patient est hors ligne : choisissez un autre patient."}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="duree">Durée</FieldLabel>
                <Select value={dureeS} onValueChange={setDureeS}>
                  <SelectTrigger id="duree" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectGroup>{["20", "40", "60", "120"].map((d) => <SelectItem key={d} value={d}>{d} secondes</SelectItem>)}</SelectGroup></SelectContent>
                </Select>
              </Field>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium" id="libelle-scenario">Épisode clinique</span>
              <div role="radiogroup" aria-labelledby="libelle-scenario" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {SCENARIOS.map((s) => (
                  <button key={s.code} type="button" role="radio" aria-checked={scenario === s.code} onClick={() => setScenario(s.code)}
                    className={cn("flex flex-col items-start gap-1 rounded-lg border bg-card p-3 text-left outline-none transition-colors hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50", scenario === s.code && "border-primary bg-secondary")}>
                    <span className="flex items-center gap-2 font-semibold"><s.icone className="size-4 text-primary" aria-hidden />{s.titre}</span>
                    <span className="text-xs text-muted-foreground">{s.effet}</span>
                  </button>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">Résultat attendu : {choisi.attendu}</p>
            </div>
          </CardContent>
          <CardFooter className="justify-end">
            <Button size="lg" disabled={lancer.isPending || !connectes.has(patientId)} onClick={() => lancer.mutate()}>
              {lancer.isPending ? <Spinner data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}
              Lancer l'exercice « {choisi.titre} »
            </Button>
          </CardFooter>
        </Card>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Prise en charge automatique</CardTitle>
              <CardDescription>Quand elle est active, chaque alerte critique déclenche la prise en charge sans attendre une intervention humaine.</CardDescription>
            </CardHeader>
            <CardContent>
              <Field orientation="horizontal" className="justify-between">
                <FieldLabel htmlFor="mode-auto">Déclencher sur alerte critique</FieldLabel>
                <Switch id="mode-auto" checked={config.data?.modeAuto ?? false} disabled={!config.data || modeAuto.isPending} onCheckedChange={(v) => modeAuto.mutate(v)} />
              </Field>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Interventions récentes</CardTitle>
              <CardDescription>Suivez l'exercice étape par étape.</CardDescription>
            </CardHeader>
            <CardContent>
              {!workflows.length ? <p className="text-sm text-muted-foreground">Aucune intervention récente.</p> : (
                <ul className="flex flex-col divide-y">
                  {workflows.slice(0, 6).map((w) => (
                    <li key={w.id} className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <Link to={`/interventions/${w.id}`} className="font-medium hover:text-primary hover:underline">{w.patient}</Link>
                        <BadgeWorkflow statut={w.statut} />
                      </div>
                      <span className="text-xs text-muted-foreground">{heure(w.debut)}{w.triage ? ` · ${LIBELLE_DECISION[w.triage.decision]}` : ""}</span>
                      <ProgressionIntervention etapes={w.etapes} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}
