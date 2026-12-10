import { useMemo, useState } from "react"
import { useForm } from "react-hook-form"
import { Link, useNavigate, useParams } from "react-router"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ActivityIcon, ArrowLeftIcon, BellOffIcon, CalendarXIcon, CheckIcon, ChevronRightIcon, ClipboardPlusIcon, HistoryIcon, PillIcon, RadioIcon, SirenIcon, UserRoundXIcon } from "lucide-react"
import { toast } from "sonner"
import { z } from "zod"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { TableauDonnees } from "@/components/tableau-donnees"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useRendezVousFiltres } from "@/features/patient/requetes"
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
import { requete } from "@/lib/api"
import { notifierErreur } from "@/lib/notifier"
import { useFlux } from "@/lib/flux"
import { date, dateHeure, heureSec, ilYA, initiales } from "@/lib/format"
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
  if (dossier.isError) return <EtatErreur erreur={dossier.error} reessayer={() => void dossier.refetch()} contexte="Dossier patient" />
  if (!dossier.data) return <EtatVide icone={UserRoundXIcon} titre="Dossier introuvable" description="Ce dossier n'existe pas ou n'est plus accessible." action={<Button asChild><Link to="/medecin/patients">Revenir à la liste des patients</Link></Button>} />
  const p = dossier.data

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="-mb-2 self-start text-muted-foreground"><Link to="/medecin/patients"><ArrowLeftIcon data-icon="inline-start" />Patients suivis</Link></Button>
      <header className="flex flex-col gap-5 rounded-xl border bg-card p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-4">
          <Avatar className="size-14">
            <AvatarFallback className="bg-secondary text-lg font-semibold text-secondary-foreground">{initiales(p.nom)}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">{p.nom}</h1>
            <p className="text-sm text-muted-foreground">
              {p.age} ans · {p.sexe === "F" ? "Femme" : "Homme"} · Groupe {p.groupeSanguin} · {p.service.nom} · Dossier <span className="chiffres">{p.id}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <BadgeRisque niveau={p.niveauRisque} score={p.scoreNews2} />
              {p.capteurConnecte ? <Badge variant="stable"><RadioIcon />Dispositif connecté</Badge> : <Badge variant="outline">Dispositif hors ligne</Badge>}
              {p.medecinTraitant && <Badge variant="secondary">Suivi par {p.medecinTraitant.nom}</Badge>}
            </div>
          </div>
        </div>
        {(u.role === "MEDECIN" || u.role === "ADMIN") && (
          <div className="flex flex-wrap gap-2">
            <DialogueSaisie patientId={p.id} />
            <BoutonPriseEnCharge patient={p} />
          </div>
        )}
      </header>

      <Tabs defaultValue="synthese" className="gap-5">
        <TabsList className="flex-wrap">
          <TabsTrigger value="synthese">Synthèse</TabsTrigger>
          <TabsTrigger value="soins">Historique de soins</TabsTrigger>
          <TabsTrigger value="rendez-vous">Rendez-vous</TabsTrigger>
          <TabsTrigger value="interventions">Interventions{p.fichesIntervention.length ? ` (${p.fichesIntervention.length})` : ""}</TabsTrigger>
        </TabsList>

        <TabsContent value="synthese" className="flex flex-col gap-6">
          <ConstantesEnDirect patientId={p.id} initiales={p.dernieresConstantes} />
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <AlertesPatient dossier={p} />
            <div className="flex flex-col gap-6">
              <Card>
                <CardHeader><CardTitle>Profil clinique</CardTitle></CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
                    <dt className="text-muted-foreground">Pathologies</dt>
                    <dd className="flex flex-col gap-1">{p.pathologies.map((x, i) => <span key={x}>{x} <span className="chiffres text-muted-foreground">· {p.codesCIM10[i]}</span></span>)}</dd>
                    <dt className="text-muted-foreground">Antécédents</dt><dd>{p.antecedents}</dd>
                    <dt className="text-muted-foreground">Médecin traitant</dt><dd>{p.medecinTraitant?.nom ?? "—"}</dd>
                  </dl>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>Traitement en cours</CardTitle></CardHeader>
                <CardContent>
                  {!p.traitements.length ? <EtatVide compact icone={PillIcon} titre="Aucun traitement" description="Aucune prescription active." /> : (
                    <ul className="flex flex-col divide-y">
                      {p.traitements.map((t) => (
                        <li key={t.medicament} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"><PillIcon className="size-4" aria-hidden /></span>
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
            </div>
          </div>
        </TabsContent>

        <TabsContent value="soins">
          <TableauDonnees
            libelle="Historique de soins"
            lignes={p.historiqueSoins}
            cle={(s) => s.id}
            recherche={(s) => `${s.libelle} ${s.medecin ?? ""} ${TYPE_SOIN[s.type] ?? ""} ${s.notes ?? ""}`}
            placeholderRecherche="Rechercher un acte, un médecin…"
            vide={{ icone: HistoryIcon, titre: "Pas d'historique", description: "Aucun soin enregistré pour ce patient." }}
            colonnes={[
              { entete: "Date", cellule: (s) => <span className="chiffres">{date(s.date)}</span> },
              { entete: "Type", cellule: (s) => <Badge variant={s.type === "INTERVENTION_URGENCE" ? "alerte" : "secondary"}>{TYPE_SOIN[s.type] ?? s.type}</Badge> },
              { entete: "Acte", cellule: (s) => <span className="font-medium">{s.libelle}</span>, className: "whitespace-normal" },
              { entete: "Praticien", cellule: (s) => s.medecin ?? "—", masquer: "lg" },
              { entete: "Observations", cellule: (s) => <span className="line-clamp-2 text-muted-foreground">{(s.notes ?? "").replace(/^Diagnostic : /, "")}</span>, className: "whitespace-normal", masquer: "xl" },
            ]}
            carte={(s) => (
              <div className="flex flex-col gap-1">
                <span className="chiffres text-xs text-muted-foreground">{date(s.date)} · {TYPE_SOIN[s.type] ?? s.type}</span>
                <span className="font-medium">{s.libelle}</span>
                <span className="text-sm text-muted-foreground">{s.medecin}</span>
              </div>
            )}
          />
        </TabsContent>

        <TabsContent value="rendez-vous"><RendezVousPatient patientId={p.id} /></TabsContent>

        <TabsContent value="interventions">
          <TableauDonnees
            libelle="Interventions d'urgence"
            lignes={p.fichesIntervention}
            cle={(f) => f.id}
            vide={{ icone: SirenIcon, titre: "Aucune intervention", description: "Les prises en charge d'urgence de ce patient apparaîtront ici." }}
            colonnes={[
              { entete: "Date", cellule: (f) => <span className="chiffres">{dateHeure(f.creeLe)}</span> },
              { entete: "Alerte", cellule: (f) => <span className="flex items-center gap-2"><BadgeNiveau niveau={f.niveauAlerte} />{libelleAlerte(f.typeAlerte)}</span> },
              { entete: "Réponse", cellule: (f) => LIBELLE_DECISION[f.decision], masquer: "md" },
              { entete: "Statut", cellule: (f) => <BadgeFiche statut={f.statut} /> },
            ]}
            actions={(f) => <Button variant="ghost" size="icon-sm" asChild><Link to={`/interventions/${f.correlationId}`} aria-label="Ouvrir l'intervention"><ChevronRightIcon /></Link></Button>}
            carte={(f) => (
              <div className="flex flex-col gap-1">
                <span className="chiffres text-xs text-muted-foreground">{dateHeure(f.creeLe)}</span>
                <span className="font-medium">{libelleAlerte(f.typeAlerte)} — {LIBELLE_DECISION[f.decision]}</span>
                <BadgeFiche statut={f.statut} />
              </div>
            )}
          />
        </TabsContent>
      </Tabs>
    </>
  )
}

function RendezVousPatient({ patientId }: { patientId: string }) {
  const q = useRendezVousFiltres({ patientId })
  if (q.isPending) return <EtatChargement lignes={4} />
  if (q.isError) return <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} />
  const STATUT = { CONFIRME: ["À venir", "info"], HONORE: ["Honoré", "secondary"], ANNULE: ["Annulé", "outline"] } as const
  return (
    <TableauDonnees
      libelle="Rendez-vous du patient"
      lignes={q.data}
      cle={(r) => r.id}
      vide={{ icone: CalendarXIcon, titre: "Aucun rendez-vous", description: "Ce patient n'a pas encore de rendez-vous." }}
      colonnes={[
        { entete: "Date", cellule: (r) => <span className="chiffres">{dateHeure(r.debut)}</span> },
        { entete: "Médecin", cellule: (r) => r.medecin },
        { entete: "Motif", cellule: (r) => (r.urgence ? "Consultation d'urgence" : r.motif), className: "whitespace-normal", masquer: "md" },
        { entete: "Statut", cellule: (r) => <Badge variant={STATUT[r.statut][1]}>{STATUT[r.statut][0]}</Badge> },
      ]}
      carte={(r) => (
        <div className="flex flex-col gap-1">
          <span className="chiffres font-medium">{dateHeure(r.debut)}</span>
          <span className="text-sm">{r.medecin} · {r.urgence ? "Consultation d'urgence" : r.motif}</span>
          <Badge variant={STATUT[r.statut][1]}>{STATUT[r.statut][0]}</Badge>
        </div>
      )}
    />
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
          {derniere ? `Dernière mesure à ${heureSec(derniere.horodatage)}${derniere.source === "SAISIE" ? " (saisie manuelle)" : ""} · ` : ""}
          {etat === "connecte" ? "actualisation en direct" : "reconnexion en cours…"}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {derniere ? (
          <>
            <GrilleVitals c={derniere} />
            <GraphiqueConstantes donnees={serie} />
          </>
        ) : (
          <EtatVide icone={RadioIcon} titre="Aucune mesure récente" description="Le dispositif de ce patient n'a rien transmis récemment. Vérifiez qu'il est connecté, ou saisissez des constantes." />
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
    onError: (e) => notifierErreur(e, "Acquittement impossible"),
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
    onError: (e) => notifierErreur(e, "Prise en charge impossible"),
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
            Le niveau de risque est évalué sur ses dernières constantes. Selon le résultat, une consultation d'urgence est réservée ou une ambulance est envoyée à son domicile ; sa couverture CNAM est vérifiée automatiquement.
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
    onError: (err) => notifierErreur(err, "Enregistrement impossible"),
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
