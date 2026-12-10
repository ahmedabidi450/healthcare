import { useEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router"
import { useMutation } from "@tanstack/react-query"
import { ActivityIcon, BellOffIcon, CheckIcon, RadioIcon, SirenIcon } from "lucide-react"
import { notifierErreur, notifierSucces } from "@/lib/notifier"
import { EtatVide } from "@/components/etats"
import { BanniereAccueil } from "@/components/banniere-accueil"
import { IMAGES } from "@/lib/images"
import { ProgressionIntervention } from "@/components/journal-intervention"
import { BadgeNiveau, BadgeWorkflow, LIBELLE_DECISION, libelleAlerte } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { etatFc, etatSpo2 } from "@/components/vitals"
import { useUtilisateur } from "@/features/auth/auth"
import { useLive } from "@/features/live/live"
import { useFlux } from "@/lib/flux"
import { heure, ilYA } from "@/lib/format"
import { gql } from "@/lib/graphql"
import type { MesureLive } from "@/lib/types"
import { cn } from "@/lib/utils"

const GRAVITE = { CRITIQUE: 3, ALERTE: 2, INFO: 1, NIVEAU_INCONNU: 0 } as const
type Mesure = MesureLive & { patient?: string }

/**
 * Mur de surveillance (« notre touche » 7.2) : constantes de tous les patients équipés, en direct,
 * alertes triées par gravité et interventions en cours.
 */
export function PageSurveillance() {
  const mesures = useMesuresEnDirect()
  const { alertes, workflows } = useLive()
  const [niveauMin, setNiveauMin] = useState("ALERTE")
  const enCours = workflows.filter((w) => w.statut !== "CLOTURE" && w.statut !== "ECHEC")
  const alertesTriees = useMemo(() => alertes
    .filter((a) => GRAVITE[a.niveau] >= GRAVITE[niveauMin as keyof typeof GRAVITE])
    .sort((a, b) => Number(!!a.acquittee) - Number(!!b.acquittee) || GRAVITE[b.niveau] - GRAVITE[a.niveau] || b.horodatage.localeCompare(a.horodatage))
    .slice(0, 30), [alertes, niveauMin])

  return (
    <>
      <BanniereAccueil
        titre="Surveillance en direct"
        image={IMAGES.banniereSurveillance}
        icone={ActivityIcon}
        sousTitre="Constantes vitales des patients à domicile, actualisées chaque seconde. Les situations critiques remontent en tête."
      />

      <section className="flex flex-col gap-3" aria-labelledby="titre-mur">
        <div className="flex items-end justify-between gap-3">
          <h2 id="titre-mur" className="text-lg font-semibold">Patients connectés</h2>
          <span className="text-sm text-muted-foreground" role="status">{mesures.length} dispositif{mesures.length > 1 ? "s" : ""} connecté{mesures.length > 1 ? "s" : ""}</span>
        </div>
        {!mesures.length ? (
          <EtatVide icone={RadioIcon} titre="En attente des premières mesures" description="Les constantes s'afficheront dès qu'un dispositif de télésurveillance transmet." />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {mesures.map((m) => <TuilePatient key={m.patientId} m={m} />)}
          </ul>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Alertes</CardTitle>
            <CardDescription>Non acquittées d'abord, puis par gravité et par heure.</CardDescription>
            <ToggleGroup type="single" variant="outline" size="sm" value={niveauMin} onValueChange={(v) => setNiveauMin(v || "ALERTE")} aria-label="Gravité minimale" className="pt-2">
              <ToggleGroupItem value="CRITIQUE">Critiques</ToggleGroupItem>
              <ToggleGroupItem value="ALERTE">Alertes et critiques</ToggleGroupItem>
              <ToggleGroupItem value="INFO">Toutes</ToggleGroupItem>
            </ToggleGroup>
          </CardHeader>
          <CardContent>
            {!alertesTriees.length ? <EtatVide icone={BellOffIcon} titre="Aucune alerte" description="Aucun dépassement de seuil à ce niveau de gravité." /> : (
              <ul className="flex flex-col divide-y" aria-live="polite">
                {alertesTriees.map((a) => <LigneAlerte key={a.id} a={a} />)}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Interventions en cours</CardTitle>
            <CardDescription>Mises à jour à chaque étape de la prise en charge.</CardDescription>
          </CardHeader>
          <CardContent>
            {!enCours.length ? <EtatVide icone={SirenIcon} titre="Aucune intervention en cours" description="Toute alerte critique déclenche automatiquement une prise en charge." /> : (
              <ul className="flex flex-col divide-y">
                {enCours.map((w) => (
                  <li key={w.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/interventions/${w.id}`} className="font-semibold hover:text-primary hover:underline">{w.patient}</Link>
                      <BadgeWorkflow statut={w.statut} />
                    </div>
                    <span className="text-sm text-muted-foreground">
                      {heure(w.debut)} · {libelleAlerte(w.alerte?.type ?? "")}{w.triage ? ` · ${LIBELLE_DECISION[w.triage.decision]}` : ""}
                      {w.mission ? ` · ${w.mission.ambulance}, ${w.mission.etaMinutes} min` : ""}
                    </span>
                    <ProgressionIntervention etapes={w.etapes} />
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

/** Mesures de tous les patients ; l'affichage est rafraîchi une fois par seconde pour rester fluide. */
function useMesuresEnDirect() {
  const tampon = useRef(new Map<string, Mesure>())
  const [liste, setListe] = useState<Mesure[]>([])
  useFlux("/flux/constantes", { mesure: (d) => { const m = d as Mesure; tampon.current.set(m.patientId, m) } })
  useEffect(() => {
    const t = setInterval(() => {
      const maintenant = Date.now()
      setListe([...tampon.current.values()]
        .filter((m) => maintenant - Date.parse(m.horodatage) < 15_000)
        .sort((a, b) => GRAVITE[b.niveau] - GRAVITE[a.niveau] || b.scoreNews2 - a.scoreNews2 || a.patientId.localeCompare(b.patientId)))
    }, 1000)
    return () => clearInterval(t)
  }, [])
  return liste
}

function TuilePatient({ m }: { m: Mesure }) {
  const u = useUtilisateur()
  const critique = m.niveau === "CRITIQUE"
  const contenu = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold">{m.patient ?? m.patientId}</span>
          <span className="text-xs text-muted-foreground">Télésurveillance à domicile</span>
        </span>
        {m.niveau !== "NIVEAU_INCONNU" && <BadgeNiveau niveau={m.niveau} />}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col">
          <span className="text-[0.7rem] text-muted-foreground">FC</span>
          <span className={cn("chiffres text-2xl font-semibold leading-none", etatFc(m.frequenceCardiaque) === "critique" ? "text-critique" : etatFc(m.frequenceCardiaque) === "alerte" && "text-alerte")}>{m.frequenceCardiaque}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-[0.7rem] text-muted-foreground">SpO₂</span>
          <span className={cn("chiffres text-2xl font-semibold leading-none", etatSpo2(m.spo2) === "critique" ? "text-critique" : etatSpo2(m.spo2) === "alerte" && "text-alerte")}>{m.spo2}<span className="text-sm font-normal">%</span></span>
        </div>
      </div>
      <span className="chiffres text-xs text-muted-foreground">FR {m.frequenceRespiratoire} · TA {m.tensionSystolique}/{m.tensionDiastolique} · NEWS2 {m.scoreNews2}{m.chute ? " · chute" : ""}</span>
    </>
  )
  const classes = cn(
    "flex h-full flex-col gap-3 rounded-lg border bg-card p-3 outline-none transition-colors",
    critique && "border-critique bg-critique-soft",
    m.niveau === "ALERTE" && "border-alerte/60 bg-alerte-soft",
  )
  return (
    <li>
      {u.role === "AMBULANCIER" ? <div className={classes}>{contenu}</div> : (
        <Link to={`/medecin/patients/${m.patientId}`} className={cn(classes, "hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50")} aria-label={`Dossier de ${m.patient ?? m.patientId}`}>
          {contenu}
        </Link>
      )}
    </li>
  )
}

function LigneAlerte({ a }: { a: ReturnType<typeof useLive>["alertes"][number] }) {
  const u = useUtilisateur()
  const { marquerAcquittee } = useLive()
  const acquitter = useMutation({
    mutationFn: () => gql(`mutation ($id: ID!) { acquitterAlerte(id: $id) { id } }`, { id: a.id }),
    onSuccess: () => { marquerAcquittee(a.id); notifierSucces(`Alerte de ${a.patient ?? "ce patient"} acquittée`) },
    onError: (e) => notifierErreur(e, "Acquittement d'alerte"),
  })
  return (
    <li className={cn("flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0", a.acquittee && "opacity-60")}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <BadgeNiveau niveau={a.niveau} />
        <div className="flex min-w-0 flex-col">
          <span className="font-medium">{a.patient ?? a.patientId} — {libelleAlerte(a.type)}</span>
          <span className="text-sm text-muted-foreground">{a.valeur} · NEWS2 {a.scoreNews2} · {ilYA(a.horodatage)}</span>
        </div>
      </div>
      {a.acquittee ? <span className="flex items-center gap-1 text-sm text-muted-foreground"><CheckIcon className="size-4" aria-hidden />Acquittée</span>
        : u.role !== "AMBULANCIER" && (
          <Button variant="outline" size="sm" disabled={acquitter.isPending} onClick={() => acquitter.mutate()}>
            {acquitter.isPending && <Spinner data-icon="inline-start" />}
            Acquitter
          </Button>
        )}
    </li>
  )
}
