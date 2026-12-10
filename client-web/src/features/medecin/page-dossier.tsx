import { useMemo, useState } from "react"
import { useForm } from "react-hook-form"
import { Link, useNavigate, useParams } from "react-router"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ActivityIcon, BellOffIcon, CheckIcon, ClipboardPlusIcon, HistoryIcon, PillIcon, RadioIcon, SirenIcon, UserRoundXIcon } from "lucide-react"
import { toast } from "sonner"
import { z } from "zod"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { BadgeFiche, BadgeNiveau, BadgeRisque, LIBELLE_DECISION, libelleAlerte } from "@/components/statut"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { GraphiqueConstantes, GrilleVitals } from "@/components/vitals"
import { useUtilisateur } from "@/features/auth/auth"
import { useLive } from "@/features/live/live"
import { useDossier, type DossierPatient } from "@/features/medecin/requetes"
import { messageErreur, requete } from "@/lib/api"
import { useFlux } from "@/lib/flux"
import { date, dateHeure, heureSec, ilYA } from "@/lib/format"
import { gql } from "@/lib/graphql"
import type { Constante, MesureLive, Workflow } from "@/lib/types"

const TYPE_SOIN: Record<string, string> = {
  CONSULTATION: "Consultation", HOSPITALISATION: "Hospitalisation", ACTE_TECHNIQUE: "Acte technique", BIOLOGIE: "Biologie",
  IMAGERIE: "Imagerie", SOIN_INFIRMIER: "Soins infirmiers", INTERVENTION_URGENCE: "Intervention d'urgence",
}

export function PageDossier() {
  const { id = "" } = useParams()
  const dossier = useDossier(id)
  const u = useUtilisateur()

  if (dossier.isPending) return <EtatChargement lignes={8} hauteur="h-16" />
  if (dossier.isError) return <EtatErreur erreur={dossier.error} reessayer={() => void dossier.refetch()} />
  if (!dossier.data) return <EtatVide icone={UserRoundXIcon} titre="Patient introuvable" description={`Aucun patient ne porte l'identifiant ${id}.`} action={<Button asChild><Link to="/medecin/patients">Revenir à la liste</Link></Button>} />
  const p = dossier.data

  return (
    <>
      <PageHeader
        titre={p.nom}
        description={`${p.id} · ${p.age} ans · ${p.sexe === "F" ? "Femme" : "Homme"} · ${p.service.nom} · groupe ${p.groupeSanguin}`}
        actions={u.role === "MEDECIN" || u.role === "ADMIN" ? (
          <>
            <DialogueSaisie patientId={p.id} />
            <BoutonPriseEnCharge patient={p} />
          </>
        ) : null}
      >
        <div className="flex flex-wrap gap-2 pt-1">
          <BadgeRisque niveau={p.niveauRisque} score={p.scoreNews2} />
          {p.capteurConnecte ? <Badge variant="stable"><RadioIcon />Capteur en ligne</Badge> : <Badge variant="outline">Capteur hors ligne</Badge>}
        </div>
      </PageHeader>

      <ConstantesEnDirect patientId={p.id} initiales={p.dernieresConstantes} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <AlertesPatient dossier={p} />
          <Card>
            <CardHeader>
              <CardTitle>Historique de soins</CardTitle>
              <CardDescription>Consultations, examens, séjours et interventions, du plus récent au plus ancien.</CardDescription>
            </CardHeader>
            <CardContent>
              {!p.historiqueSoins.length ? <EtatVide icone={HistoryIcon} titre="Pas d'historique" description="Aucun soin enregistré pour ce patient." /> : (
                <ol className="flex flex-col divide-y">
                  {p.historiqueSoins.map((s) => (
                    <li key={s.id} className="grid grid-cols-[6.5rem_1fr] gap-3 py-2.5 first:pt-0 last:pb-0">
                      <span className="chiffres text-sm text-muted-foreground">{date(s.date)}</span>
                      <div className="flex flex-col">
                        <span className="font-medium">{s.libelle}</span>
                        <span className="text-sm text-muted-foreground">{[TYPE_SOIN[s.type] ?? s.type, s.medecin, s.notes].filter(Boolean).join(" · ")}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Profil clinique</CardTitle>
              <CardDescription>Médecin traitant : {p.medecinTraitant?.nom ?? "non renseigné"}</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Pathologies</dt>
                <dd>{p.pathologies.map((x, i) => <span key={x}>{x} <span className="chiffres text-muted-foreground">({p.codesCIM10[i]})</span>{i < p.pathologies.length - 1 ? ", " : ""}</span>)}</dd>
                <dt className="text-muted-foreground">Antécédents</dt><dd>{p.antecedents}</dd>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Traitement en cours</CardTitle>
            </CardHeader>
            <CardContent>
              {!p.traitements.length ? <EtatVide icone={PillIcon} titre="Aucun traitement" description="Aucune prescription active." /> : (
                <ul className="flex flex-col gap-3">
                  {p.traitements.map((t) => (
                    <li key={t.medicament} className="flex items-start gap-3">
                      <PillIcon className="mt-0.5 size-4 shrink-0 text-accent-foreground" aria-hidden />
                      <div className="flex flex-col">
                        <span className="font-medium">{t.medicament} <span className="font-normal text-muted-foreground">{t.dosage}</span></span>
                        <span className="text-sm text-muted-foreground">{t.frequence} · depuis le {date(t.debut)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Interventions d'urgence</CardTitle>
            </CardHeader>
            <CardContent>
              {!p.fichesIntervention.length ? <EtatVide icone={SirenIcon} titre="Aucune intervention" description="Les prises en charge d'urgence de ce patient apparaîtront ici." /> : (
                <ul className="flex flex-col divide-y">
                  {p.fichesIntervention.map((f) => (
                    <li key={f.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <div className="flex flex-col">
                        <Link to={`/interventions/${f.correlationId}`} className="font-medium hover:text-primary hover:underline">{libelleAlerte(f.typeAlerte)} — {LIBELLE_DECISION[f.decision]}</Link>
                        <span className="text-sm text-muted-foreground">{dateHeure(f.creeLe)} · NEWS2 {f.scoreNews2}</span>
                      </div>
                      <BadgeFiche statut={f.statut} />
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

/** Constantes en direct : historique GraphQL + flux SSE relayé depuis gRPC SurveillerConstantes. */
function ConstantesEnDirect({ patientId, initiales }: { patientId: string; initiales: Constante[] }) {
  const [directes, setDirectes] = useState<Constante[]>([])
  const etat = useFlux(`/flux/constantes?patientId=${patientId}`, {
    mesure: (d) => {
      const m = d as MesureLive
      setDirectes((l) => [...l, { ...m, niveau: m.niveau === "NIVEAU_INCONNU" ? null : m.niveau, source: "CAPTEUR" as const }].slice(-300))
    },
  })
  const serie = useMemo(() => {
    const depuis = initiales.at(-1)?.horodatage ?? ""
    return [...initiales, ...directes.filter((m) => m.horodatage > depuis)].slice(-180)
  }, [initiales, directes])
  const derniere = serie.at(-1)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ActivityIcon className="size-5 text-accent-foreground" aria-hidden />Constantes vitales</CardTitle>
        <CardDescription>
          {derniere ? `Dernière mesure à ${heureSec(derniere.horodatage)} (${derniere.source === "SAISIE" ? "saisie soignante" : "capteur"}) · ` : ""}
          {etat === "connecte" ? "mise à jour en direct chaque seconde" : "flux en reconnexion"}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {derniere ? (
          <>
            <GrilleVitals c={derniere} />
            <GraphiqueConstantes donnees={serie} />
          </>
        ) : (
          <EtatVide icone={RadioIcon} titre="Aucune mesure reçue" description="Le capteur de ce patient n'a encore rien transmis. Vérifiez qu'il est connecté, ou saisissez des constantes." />
        )}
      </CardContent>
    </Card>
  )
}

function AlertesPatient({ dossier }: { dossier: DossierPatient }) {
  const client = useQueryClient()
  const { alertes: live, marquerAcquittee } = useLive()
  const recentes = [...live.filter((a) => a.patientId === dossier.id), ...dossier.alertesRecentes]
    .filter((a, i, l) => l.findIndex((x) => x.id === a.id) === i)
    .sort((a, b) => b.horodatage.localeCompare(a.horodatage))
    .slice(0, 8)
  const acquitter = useMutation({
    mutationFn: (id: string) => gql(`mutation ($id: ID!) { acquitterAlerte(id: $id) { id acquittee } }`, { id }),
    onSuccess: (_, id) => {
      marquerAcquittee(id)
      void client.invalidateQueries({ queryKey: ["dossier", dossier.id] })
      toast.success("Alerte acquittée")
    },
    onError: (e) => toast.error("Acquittement impossible", { description: messageErreur(e) }),
  })
  return (
    <Card>
      <CardHeader>
        <CardTitle>Alertes récentes</CardTitle>
        <CardDescription>Acquittez une alerte une fois la situation prise en compte.</CardDescription>
      </CardHeader>
      <CardContent>
        {!recentes.length ? <EtatVide icone={BellOffIcon} titre="Aucune alerte" description="Aucun dépassement de seuil récent pour ce patient." /> : (
          <ul className="flex flex-col divide-y">
            {recentes.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <BadgeNiveau niveau={a.niveau} />
                  <div className="flex flex-col">
                    <span className="font-medium">{libelleAlerte(a.type)} — {a.valeur}</span>
                    <span className="text-sm text-muted-foreground">{a.description} · {ilYA(a.horodatage)}</span>
                  </div>
                </div>
                {a.acquittee ? <span className="flex items-center gap-1 text-sm text-muted-foreground"><CheckIcon className="size-4" aria-hidden />Acquittée</span> : (
                  <Button variant="outline" size="sm" disabled={acquitter.isPending && acquitter.variables === a.id} onClick={() => acquitter.mutate(a.id)}>
                    {acquitter.isPending && acquitter.variables === a.id && <Spinner data-icon="inline-start" />}
                    Acquitter
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function BoutonPriseEnCharge({ patient }: { patient: DossierPatient }) {
  const naviguer = useNavigate()
  const lancement = useMutation({
    mutationFn: () => requete<Workflow>("/api/orchestration/workflows", { methode: "POST", corps: { patientId: patient.id } }),
    onSuccess: (w) => {
      toast.success("Prise en charge lancée", { description: w.triage ? LIBELLE_DECISION[w.triage.decision] : undefined })
      naviguer(`/interventions/${w.id}`)
    },
    onError: (e) => toast.error("Prise en charge impossible", { description: messageErreur(e) }),
  })
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button><SirenIcon data-icon="inline-start" />Lancer une prise en charge</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Lancer une prise en charge pour {patient.nom} ?</AlertDialogTitle>
          <AlertDialogDescription>
            Le triage s'appuie sur ses dernières constantes. Selon le risque, un rendez-vous d'urgence est réservé ou une ambulance est envoyée à son domicile, et la couverture CNAM est vérifiée.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <AlertDialogAction disabled={lancement.isPending} onClick={(e) => { e.preventDefault(); lancement.mutate() }}>
            {lancement.isPending && <Spinner data-icon="inline-start" />}
            Lancer la prise en charge
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const entier = (min: number, max: number, libelle: string) => z.coerce.number({ message: `${libelle} : nombre attendu` }).int(`${libelle} : nombre entier attendu`).min(min, `${libelle} : minimum ${min}`).max(max, `${libelle} : maximum ${max}`)
const schemaSaisie = z.object({
  frequenceCardiaque: entier(20, 250, "FC"),
  spo2: entier(50, 100, "SpO2"),
  frequenceRespiratoire: entier(4, 60, "FR"),
  tensionSystolique: entier(50, 260, "TA systolique"),
  tensionDiastolique: entier(30, 160, "TA diastolique"),
  temperature: z.coerce.number({ message: "Température : nombre attendu" }).min(33, "Température : minimum 33").max(43, "Température : maximum 43"),
})
type Saisie = z.output<typeof schemaSaisie>

function DialogueSaisie({ patientId }: { patientId: string }) {
  const [ouvert, setOuvert] = useState(false)
  const client = useQueryClient()
  const form = useForm<z.input<typeof schemaSaisie>, unknown, Saisie>({ resolver: zodResolver(schemaSaisie) })
  const e = form.formState.errors
  const enregistrement = useMutation({
    mutationFn: (v: Saisie) => gql<{ enregistrerConstantes: { scoreNews2: number } }>(
      `mutation ($input: ConstantesInput!) { enregistrerConstantes(input: $input) { scoreNews2 niveau } }`, { input: { patientId, ...v } }),
    onSuccess: (d) => {
      toast.success("Constantes enregistrées", { description: `Score de risque calculé : NEWS2 ${d.enregistrerConstantes.scoreNews2}.` })
      void client.invalidateQueries({ queryKey: ["dossier", patientId] })
      form.reset()
      setOuvert(false)
    },
    onError: (err) => toast.error("Enregistrement impossible", { description: messageErreur(err) }),
  })
  const champ = (nom: keyof Saisie, libelle: string, unite: string, pas?: string) => (
    <Field data-invalid={!!e[nom]}>
      <FieldLabel htmlFor={`saisie-${nom}`}>{libelle} <span className="font-normal text-muted-foreground">({unite})</span></FieldLabel>
      <Input id={`saisie-${nom}`} inputMode="decimal" autoComplete="off" step={pas} aria-invalid={!!e[nom]} {...form.register(nom)} />
      <FieldError errors={[e[nom]]} />
    </Field>
  )
  return (
    <Dialog open={ouvert} onOpenChange={setOuvert}>
      <DialogTrigger asChild>
        <Button variant="outline"><ClipboardPlusIcon data-icon="inline-start" />Saisir des constantes</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={form.handleSubmit((v) => enregistrement.mutate(v))} noValidate className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>Saisir des constantes</DialogTitle>
            <DialogDescription>Relevé effectué au chevet ou en téléconsultation. Le score de risque est recalculé à l'enregistrement.</DialogDescription>
          </DialogHeader>
          <FieldGroup className="grid grid-cols-2 gap-4">
            {champ("frequenceCardiaque", "Fréquence cardiaque", "bpm")}
            {champ("spo2", "SpO₂", "%")}
            {champ("frequenceRespiratoire", "Fréquence respiratoire", "/min")}
            {champ("temperature", "Température", "°C", "0.1")}
            {champ("tensionSystolique", "TA systolique", "mmHg")}
            {champ("tensionDiastolique", "TA diastolique", "mmHg")}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOuvert(false)}>Annuler</Button>
            <Button type="submit" disabled={enregistrement.isPending}>
              {enregistrement.isPending && <Spinner data-icon="inline-start" />}
              Enregistrer les constantes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
