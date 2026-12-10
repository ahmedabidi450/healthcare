import { useState } from "react"
import { Link, useParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AmbulanceIcon, CalendarClockIcon, CircleAlertIcon, FileSearchIcon, ReceiptTextIcon, StethoscopeIcon } from "lucide-react"
import { toast } from "sonner"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { ProtocolRail } from "@/components/protocol-rail"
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
import { useFiches } from "@/features/medecin/requetes"
import { ApiError, messageErreur, requete } from "@/lib/api"
import { dateHeure, dinars, duree, heure, jour, pourcent } from "@/lib/format"
import type { Etape, Workflow } from "@/lib/types"

export function PageIntervention() {
  const { ref = "" } = useParams()
  const { workflows } = useLive()
  const q = useQuery({
    queryKey: ["workflows", ref],
    queryFn: () => requete<Workflow>(`/api/orchestration/workflows/${encodeURIComponent(ref)}`),
    retry: false,
  })
  // Les étapes arrivent en direct par SSE : on fusionne la version live (sans messages) avec le détail chargé
  const live = workflows.find((w) => w.id === ref || w.correlationId === ref || w.id === q.data?.id)
  const wf: Workflow | undefined = q.data && live && live.etapes.length > q.data.etapes.length
    ? { ...q.data, ...live, etapes: live.etapes.map((e, i) => ({ ...e, echanges: q.data.etapes[i]?.echanges })) }
    : q.data ?? live

  if (q.isPending && !live) return <EtatChargement lignes={8} hauteur="h-14" />
  if (!wf) {
    if (q.error instanceof ApiError && q.error.status === 404) return <FicheArchivee correlationId={ref} />
    return <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} />
  }
  return <DetailIntervention wf={wf} />
}

function DetailIntervention({ wf }: { wf: Workflow }) {
  const u = useUtilisateur()
  const total = wf.etapes.slice(0, 6).reduce((s, e) => s + e.dureeMs, 0)
  return (
    <>
      <PageHeader
        titre={`Intervention — ${wf.patient}`}
        description={<>Déclenchée {wf.declencheur === "AUTOMATIQUE" ? "automatiquement par une alerte" : "manuellement"} le {dateHeure(wf.debut)}. Référence de suivi : <span className="chiffres">{wf.correlationId}</span></>}
        actions={
          <>
            <Button variant="outline" asChild><Link to={`/medecin/patients/${wf.patientId}`}><FileSearchIcon data-icon="inline-start" />Dossier du patient</Link></Button>
            {u.role === "MEDECIN" && (wf.statut === "EN_ATTENTE_VALIDATION" || wf.statut === "EN_ATTENTE_CNAM") && <DialogueCloture wf={wf} />}
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <BadgeWorkflow statut={wf.statut} />
          {wf.alerte && <BadgeNiveau niveau={wf.alerte.niveau} />}
          {wf.modeDegrade && <Badge variant="alerte">Mode dégradé</Badge>}
        </div>
      </PageHeader>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Déroulé de la prise en charge</CardTitle>
            <CardDescription>
              Chaque étape appelle un service par un protocole différent.
              {total > 0 && ` De l'alerte à la notification : ${duree(total)}.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProtocolRail etapes={wf.etapes} />
          </CardContent>
        </Card>

        <div className="flex flex-col gap-6">
          {wf.triage && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><StethoscopeIcon className="size-5 text-primary" aria-hidden />Triage</CardTitle>
                <CardDescription>Score inspiré du NEWS2, simplifié, non validé médicalement.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                  <span className="chiffres text-4xl font-bold">{wf.triage.score}</span>
                  <span className="text-muted-foreground">NEWS2 · priorité {wf.triage.priorite}</span>
                </div>
                <p className="font-semibold">{LIBELLE_DECISION[wf.triage.decision]}</p>
                <p className="text-sm text-muted-foreground">{wf.triage.justification}</p>
                {wf.alerte && <p className="text-sm">Alerte : {libelleAlerte(wf.alerte.type)} — {wf.alerte.valeur}</p>}
                <div className="flex flex-col gap-1.5">
                  <p className="text-sm font-semibold">Conduite à tenir</p>
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
                    {wf.triage.conduiteATenir.map((c) => <li key={c}>{c}</li>)}
                  </ul>
                </div>
              </CardContent>
            </Card>
          )}

          {(wf.mission || wf.rendezVous) && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {wf.mission ? <AmbulanceIcon className="size-5 text-primary" aria-hidden /> : <CalendarClockIcon className="size-5 text-primary" aria-hidden />}
                  {wf.mission ? "Ambulance" : "Consultation d'urgence"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {wf.mission && (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                    <dt className="text-muted-foreground">Équipage</dt><dd className="font-semibold">{wf.mission.ambulance}</dd>
                    <dt className="text-muted-foreground">Arrivée estimée</dt><dd className="chiffres">{wf.mission.etaMinutes} min{wf.mission.distanceKm != null ? ` (${wf.mission.distanceKm} km)` : ""}</dd>
                    <dt className="text-muted-foreground">Mission</dt><dd className="chiffres">{wf.mission.id}</dd>
                  </dl>
                )}
                {wf.rendezVous && (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                    <dt className="text-muted-foreground">Créneau</dt><dd className="font-semibold capitalize">{jour(wf.rendezVous.debut)} à {heure(wf.rendezVous.debut)}</dd>
                    <dt className="text-muted-foreground">Médecin</dt><dd>{wf.rendezVous.medecin}</dd>
                    <dt className="text-muted-foreground">Rendez-vous</dt><dd className="chiffres">{wf.rendezVous.id}</dd>
                  </dl>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><ReceiptTextIcon className="size-5 text-primary" aria-hidden />Couverture CNAM</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              {wf.couverture?.statut === "A_REGULARISER" ? (
                <Alert>
                  <CircleAlertIcon />
                  <AlertTitle>Couverture à régulariser</AlertTitle>
                  <AlertDescription>{wf.couverture.motif}. L'urgence a été prise en charge ; la facturation sera régularisée par le service administratif.</AlertDescription>
                </Alert>
              ) : wf.couverture ? (
                <p>{wf.couverture.motif} — taux de remboursement <strong>{pourcent(wf.couverture.tauxRemboursement ?? 0)}</strong>.</p>
              ) : <p className="text-muted-foreground">Vérification en cours…</p>}
              {wf.feuille && (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t pt-3">
                  <dt className="text-muted-foreground">Feuille de soins</dt><dd className="chiffres font-semibold">{wf.feuille.numero}</dd>
                  <dt className="text-muted-foreground">Montant</dt><dd className="chiffres">{dinars(wf.feuille.montantTotal)}</dd>
                  <dt className="text-muted-foreground">Part CNAM</dt><dd className="chiffres">{dinars(wf.feuille.partCNAM)}</dd>
                  <dt className="text-muted-foreground">Part patient</dt><dd className="chiffres">{dinars(wf.feuille.partPatient)}</dd>
                </dl>
              )}
              {wf.valideePar && <p className="text-muted-foreground">Validée par {wf.valideePar}.</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}

function DialogueCloture({ wf }: { wf: Workflow }) {
  const [ouvert, setOuvert] = useState(false)
  const [commentaire, setCommentaire] = useState("")
  const client = useQueryClient()
  const cloture = useMutation({
    mutationFn: () => requete<Workflow>(`/api/orchestration/workflows/${wf.id}/cloture`, { methode: "POST", corps: { commentaire } }),
    onSuccess: (w) => {
      client.setQueryData(["workflows", wf.id], w)
      client.setQueryData(["workflows", wf.correlationId], w)
      void client.invalidateQueries({ queryKey: ["fiches"] })
      if (w.statut === "CLOTURE") toast.success("Intervention clôturée", { description: w.feuille ? `Feuille de soins ${w.feuille.numero} certifiée.` : "Feuille de soins à régulariser par l'administration." })
      else toast.warning("Validation enregistrée, CNAM indisponible", { description: "La feuille de soins sera émise automatiquement dès le retour du service." })
      setOuvert(false)
    },
    onError: (e) => toast.error("Clôture impossible", { description: messageErreur(e) }),
  })
  return (
    <Dialog open={ouvert} onOpenChange={setOuvert}>
      <DialogTrigger asChild><Button>Valider et clôturer</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Valider l'intervention</DialogTitle>
          <DialogDescription>La feuille de soins est émise auprès de la CNAM à votre nom, puis la fiche est clôturée.</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="commentaire">Compte rendu (facultatif)</FieldLabel>
          <Textarea id="commentaire" maxLength={500} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} placeholder="Par exemple : patient stabilisé, hospitalisé en pneumologie…" />
          <FieldDescription>Ajouté à la fiche et à l'historique de soins du patient.</FieldDescription>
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

/** Après un redémarrage de l'orchestrateur, la fiche reste consultable depuis le tableau de bord (GraphQL). */
function FicheArchivee({ correlationId }: { correlationId: string }) {
  const fiches = useFiches()
  if (fiches.isPending) return <EtatChargement lignes={6} />
  const f = fiches.data?.find((x) => x.correlationId === correlationId || x.id === correlationId)
  if (!f) return <EtatVide icone={FileSearchIcon} titre="Intervention introuvable" description="Cette référence ne correspond à aucune intervention." action={<Button asChild><Link to="/interventions">Revenir aux interventions</Link></Button>} />
  const etapes: Etape[] = f.timeline.map((e) => ({ ...e, statut: e.statut as Etape["statut"], dureeMs: e.dureeMs ?? 0, detail: e.detail ?? "" }))
  return (
    <>
      <PageHeader titre={`Intervention — ${f.patient?.nom ?? f.patientId}`} description={`Fiche ${f.id} archivée le ${dateHeure(f.creeLe)}. Les messages échangés ne sont plus disponibles après un redémarrage de l'orchestrateur.`} />
      <Card>
        <CardHeader><CardTitle>Déroulé de la prise en charge</CardTitle></CardHeader>
        <CardContent><ProtocolRail etapes={etapes} /></CardContent>
      </Card>
    </>
  )
}
