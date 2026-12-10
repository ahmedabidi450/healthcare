import { useState } from "react"
import { Link, useParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AmbulanceIcon, ArrowLeftIcon, CalendarClockIcon, CircleAlertIcon, FileSearchIcon, GaugeIcon, HomeIcon, ReceiptTextIcon, ShieldCheckIcon, StethoscopeIcon, TimerIcon,
} from "lucide-react"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { BandeauIndicateurs } from "@/components/indicateurs"
import { delaiReponse, JournalIntervention } from "@/components/journal-intervention"
import { BadgeNiveau, BadgeWorkflow, LIBELLE_DECISION, libelleAlerte } from "@/components/statut"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useUtilisateur } from "@/features/auth/auth"
import { useLive } from "@/features/live/live"
import { useToutesFiches, type FicheResume } from "@/features/medecin/requetes"
import { ApiError, requete } from "@/lib/api"
import { dateHeure, dinars, duree, heure, jour, pourcent } from "@/lib/format"
import { notifierErreur, notifierSucces } from "@/lib/notifier"
import type { Decision, Etape, StatutWorkflow, Workflow } from "@/lib/types"
import { toast } from "sonner"

/** Vue commune à une intervention en cours (orchestrateur) et à une fiche archivée (tableau de bord). */
interface Vue {
  ref: string
  patientId: string
  patient: string
  debut: string
  declencheur?: string
  statut: StatutWorkflow
  niveau?: "INFO" | "ALERTE" | "CRITIQUE"
  typeAlerte?: string
  valeur?: string
  score?: number
  decision?: Decision
  priorite?: string
  justification?: string
  conduite: string[]
  etapes: Etape[]
  couverture: Workflow["couverture"]
  mission: Workflow["mission"]
  rendezVous: Workflow["rendezVous"]
  feuille: Workflow["feuille"] | { numero: string } | null
  valideePar?: string | null
  commentaire?: string | null
  modeDegrade: boolean
  enDirect: boolean
}

const depuisWorkflow = (w: Workflow): Vue => ({
  ref: w.id, patientId: w.patientId, patient: w.patient, debut: w.debut, declencheur: w.declencheur, statut: w.statut,
  niveau: w.alerte?.niveau, typeAlerte: w.alerte?.type, valeur: w.alerte?.valeur, score: w.triage?.score, decision: w.triage?.decision,
  priorite: w.triage?.priorite, justification: w.triage?.justification, conduite: w.triage?.conduiteATenir ?? [], etapes: w.etapes,
  couverture: w.couverture, mission: w.mission, rendezVous: w.rendezVous, feuille: w.feuille, valideePar: w.valideePar, modeDegrade: w.modeDegrade, enDirect: true,
})

const depuisFiche = (f: FicheResume): Vue => ({
  ref: f.correlationId, patientId: f.patientId, patient: f.patient?.nom ?? "Patient", debut: f.timeline[0]?.horodatage ?? f.creeLe,
  statut: f.statut === "CLOTUREE" ? "CLOTURE" : f.statut === "A_VALIDER" ? "EN_ATTENTE_CNAM" : "EN_ATTENTE_VALIDATION",
  niveau: f.niveauAlerte, typeAlerte: f.typeAlerte, score: f.scoreNews2, decision: f.decision, conduite: [],
  etapes: f.timeline.map((e) => ({ ...e, statut: e.statut as Etape["statut"], dureeMs: e.dureeMs ?? 0, detail: e.detail ?? "" })),
  couverture: { statut: f.couverture.statut, tauxRemboursement: f.couverture.tauxRemboursement ?? undefined, motif: f.couverture.motif ?? undefined },
  mission: f.mission ? { id: f.mission.id, ambulance: f.mission.ambulance, etaMinutes: f.mission.etaMinutes ?? 0, statut: "CLOTUREE" } : null,
  rendezVous: f.rendezVous, feuille: f.numeroFeuilleSoins ? { numero: f.numeroFeuilleSoins } : null, valideePar: f.valideePar, commentaire: null,
  modeDegrade: false, enDirect: false,
})

export function PageIntervention() {
  const { ref = "" } = useParams()
  const { workflows } = useLive()
  const q = useQuery({
    queryKey: ["workflows", ref],
    queryFn: () => requete<Workflow>(`/api/orchestration/workflows/${encodeURIComponent(ref)}`),
    retry: false,
  })
  const archive = q.error instanceof ApiError && q.error.status === 404
  const fiches = useToutesFiches()
  // Les étapes arrivent en direct : la version la plus avancée l'emporte
  const live = workflows.find((w) => w.id === ref || w.correlationId === ref || w.id === q.data?.id)
  const wf = q.data && live && live.etapes.length > q.data.etapes.length ? { ...q.data, ...live } : q.data ?? live

  if (wf) return <DetailIntervention v={depuisWorkflow(wf)} />
  if (q.isPending) return <EtatChargement lignes={8} hauteur="h-14" />
  if (!archive) return <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} contexte="Intervention" />
  if (fiches.isPending) return <EtatChargement lignes={8} hauteur="h-14" />
  const fiche = fiches.data?.find((f) => f.correlationId === ref || f.id === ref)
  if (!fiche) {
    return <EtatVide icone={FileSearchIcon} titre="Intervention introuvable" description="Cette intervention n'existe pas ou n'est plus accessible." action={<Button asChild><Link to="/interventions">Revenir aux interventions</Link></Button>} />
  }
  return <DetailIntervention v={depuisFiche(fiche)} />
}

function DetailIntervention({ v }: { v: Vue }) {
  const u = useUtilisateur()
  const delai = delaiReponse(v.etapes)
  const aValider = v.enDirect && (v.statut === "EN_ATTENTE_VALIDATION" || v.statut === "EN_ATTENTE_CNAM")
  const IconeReponse = v.decision === "AMBULANCE" ? AmbulanceIcon : v.decision === "RDV_URGENCE" ? CalendarClockIcon : HomeIcon

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="-mb-2 self-start text-muted-foreground"><Link to="/interventions"><ArrowLeftIcon data-icon="inline-start" />Interventions</Link></Button>
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <BadgeWorkflow statut={v.statut} />
            {v.niveau && <BadgeNiveau niveau={v.niveau} />}
            {v.modeDegrade && <Badge variant="alerte">Traitement différé</Badge>}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-[1.75rem]">{libelleAlerte(v.typeAlerte ?? "")} — {v.patient}</h1>
          <p className="text-muted-foreground">
            {v.declencheur === "MANUEL" ? "Prise en charge lancée par un médecin" : "Alerte reçue du dispositif de télésurveillance"} le {dateHeure(v.debut)}{v.valeur ? ` · ${v.valeur}` : ""}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><Link to={`/medecin/patients/${v.patientId}`}><FileSearchIcon data-icon="inline-start" />Dossier du patient</Link></Button>
          {u.role === "MEDECIN" && aValider && <DialogueCloture refIntervention={v.ref} />}
        </div>
      </header>

      {aValider && u.role !== "MEDECIN" && (
        <Alert><StethoscopeIcon /><AlertTitle>En attente de validation médicale</AlertTitle><AlertDescription>Un médecin doit valider l'intervention pour émettre la feuille de soins et la clôturer.</AlertDescription></Alert>
      )}

      <BandeauIndicateurs indicateurs={[
        { libelle: "Délai de réponse", valeur: delai ? duree(delai) : "—", detail: "de l'alerte à l'équipe soignante", icone: TimerIcon, ton: "stable" },
        { libelle: "Score de risque", valeur: v.score ?? "—", detail: v.score == null ? "" : v.score >= 7 ? "risque élevé" : v.score >= 5 ? "risque moyen" : "risque faible", icone: GaugeIcon, ton: v.score != null && v.score >= 7 ? "critique" : v.score != null && v.score >= 5 ? "alerte" : "neutre" },
        { libelle: "Réponse", valeur: <span className="text-lg">{v.decision ? LIBELLE_DECISION[v.decision] : "—"}</span>, detail: v.mission ? `${v.mission.ambulance}` : v.rendezVous ? `${jour(v.rendezVous.debut)} à ${heure(v.rendezVous.debut)}` : undefined, icone: IconeReponse, ton: "info" },
        {
          libelle: "Couverture", valeur: <span className="text-lg">{v.couverture?.statut === "OUVERTE" ? `${pourcent(v.couverture.tauxRemboursement ?? 0)} CNAM` : v.couverture ? "À régulariser" : "—"}</span>,
          detail: v.couverture?.statut === "A_REGULARISER" ? "dossier transmis à la facturation" : v.couverture ? "droits vérifiés" : "vérification en cours", icone: ShieldCheckIcon, ton: v.couverture?.statut === "A_REGULARISER" ? "alerte" : "stable",
        },
      ]} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Déroulé de la prise en charge</CardTitle>
            <CardDescription>{v.enDirect && v.statut === "EN_COURS" ? "Mise à jour en temps réel." : "Chaque étape est horodatée."}</CardDescription>
          </CardHeader>
          <CardContent><JournalIntervention etapes={v.etapes} /></CardContent>
        </Card>

        <div className="flex flex-col gap-6">
          {(v.justification || v.conduite.length > 0) && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><StethoscopeIcon className="size-5 text-primary" aria-hidden />Évaluation clinique</CardTitle>
                <CardDescription>Score d'alerte précoce NEWS2 : aide à la décision, ne remplace pas le jugement clinique.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 text-sm">
                {v.justification && <p>{v.justification}</p>}
                {v.conduite.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <p className="font-semibold">Conduite à tenir</p>
                    <ul className="flex list-disc flex-col gap-1 pl-5">{v.conduite.map((c) => <li key={c}>{c}</li>)}</ul>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {v.mission && (
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2"><AmbulanceIcon className="size-5 text-primary" aria-hidden />Ambulance</CardTitle></CardHeader>
              <CardContent>
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
                  <dt className="text-muted-foreground">Équipage</dt><dd className="font-semibold">{v.mission.ambulance}</dd>
                  <dt className="text-muted-foreground">Arrivée estimée</dt><dd className="chiffres">{v.mission.etaMinutes} min{v.mission.distanceKm != null ? ` · ${String(v.mission.distanceKm).replace(".", ",")} km` : ""}</dd>
                  <dt className="text-muted-foreground">Mission</dt><dd>{v.mission.statut === "CLOTUREE" ? "Terminée" : "En cours"}</dd>
                </dl>
              </CardContent>
            </Card>
          )}
          {v.rendezVous && (
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2"><CalendarClockIcon className="size-5 text-primary" aria-hidden />Consultation d'urgence</CardTitle></CardHeader>
              <CardContent>
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
                  <dt className="text-muted-foreground">Créneau</dt><dd className="font-semibold capitalize">{jour(v.rendezVous.debut)} à {heure(v.rendezVous.debut)}</dd>
                  <dt className="text-muted-foreground">Médecin</dt><dd>{v.rendezVous.medecin}</dd>
                </dl>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><ReceiptTextIcon className="size-5 text-primary" aria-hidden />Facturation</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              {v.couverture?.statut === "A_REGULARISER" && (
                <Alert><CircleAlertIcon /><AlertTitle>Couverture à régulariser</AlertTitle><AlertDescription>{v.couverture.motif ? `${v.couverture.motif}. ` : ""}Le patient a été pris en charge ; le service de facturation régularisera le dossier.</AlertDescription></Alert>
              )}
              {v.feuille ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
                  <dt className="text-muted-foreground">Feuille de soins</dt><dd className="chiffres font-semibold">{v.feuille.numero}</dd>
                  {"montantTotal" in v.feuille && (
                    <>
                      <dt className="text-muted-foreground">Montant</dt><dd className="chiffres">{dinars(v.feuille.montantTotal)}</dd>
                      <dt className="text-muted-foreground">Part CNAM</dt><dd className="chiffres">{dinars(v.feuille.partCNAM)}</dd>
                      <dt className="text-muted-foreground">Part patient</dt><dd className="chiffres">{dinars(v.feuille.partPatient)}</dd>
                    </>
                  )}
                </dl>
              ) : v.statut !== "CLOTURE" && v.couverture?.statut !== "A_REGULARISER" ? (
                <p className="text-muted-foreground">La feuille de soins sera émise à la validation médicale.</p>
              ) : !v.couverture || v.couverture.statut === "OUVERTE" ? <p className="text-muted-foreground">Aucune feuille de soins.</p> : null}
              {v.valideePar && <p className="text-muted-foreground">Validée par {v.valideePar}.</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}

function DialogueCloture({ refIntervention }: { refIntervention: string }) {
  const [ouvert, setOuvert] = useState(false)
  const [commentaire, setCommentaire] = useState("")
  const client = useQueryClient()
  const cloture = useMutation({
    mutationFn: () => requete<Workflow>(`/api/orchestration/workflows/${encodeURIComponent(refIntervention)}/cloture`, { methode: "POST", corps: { commentaire } }),
    onSuccess: (w) => {
      client.setQueryData(["workflows", refIntervention], w)
      void client.invalidateQueries({ queryKey: ["fiches"] })
      if (w.statut === "CLOTURE") notifierSucces("Intervention clôturée", w.feuille ? `Feuille de soins ${w.feuille.numero} certifiée.` : "Le dossier est transmis à la facturation pour régularisation.")
      else toast.warning("Validation enregistrée", { description: "La feuille de soins sera émise automatiquement dès que la caisse d'assurance répondra." })
      setOuvert(false)
    },
    onError: (e) => notifierErreur(e, "Clôture d'intervention"),
  })
  return (
    <Dialog open={ouvert} onOpenChange={setOuvert}>
      <DialogTrigger asChild><Button>Valider et clôturer</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Valider l'intervention</DialogTitle>
          <DialogDescription>La feuille de soins est émise à votre nom auprès de la CNAM, puis la prise en charge est clôturée.</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="commentaire">Compte rendu (facultatif)</FieldLabel>
          <Textarea id="commentaire" maxLength={500} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} placeholder="Par exemple : patient stabilisé, hospitalisé en pneumologie…" />
          <FieldDescription>Ajouté à l'historique de soins du patient.</FieldDescription>
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOuvert(false)}>Annuler</Button>
          <Button disabled={cloture.isPending} onClick={() => cloture.mutate()}>
            {cloture.isPending && <Spinner data-icon="inline-start" />}
            Valider et clôturer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
