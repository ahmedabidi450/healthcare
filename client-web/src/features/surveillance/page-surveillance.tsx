import { useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate } from "react-router"
import { useMutation } from "@tanstack/react-query"
import { BellOffIcon, CheckIcon, RadioIcon } from "lucide-react"
import { notifierErreur, notifierSucces } from "@/lib/notifier"
import { EtatVide } from "@/components/etats"
import { BanniereAccueil } from "@/components/banniere-accueil"
import { ProgressionIntervention } from "@/components/journal-intervention"
import { BadgeNiveau, BadgeWorkflow, LIBELLE_DECISION, libelleAlerte } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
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
        sousTitre="Constantes vitales des patients à domicile, actualisées chaque seconde. Les situations critiques remontent en tête."
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(21rem,1fr)]">
        <Card className="gap-0 py-0">
          <CardHeader className="py-3">
            <CardTitle id="titre-mur">Patients connectés</CardTitle>
            <CardDescription role="status">{mesures.length} dispositif{mesures.length > 1 ? "s" : ""} connecté{mesures.length > 1 ? "s" : ""} · tri par gravité</CardDescription>
          </CardHeader>
          {!mesures.length ? (
            <CardContent className="py-4"><EtatVide compact icone={RadioIcon} titre="En attente des premières mesures" description="Les constantes s'afficheront dès qu'un dispositif de télésurveillance transmet." /></CardContent>
          ) : (
            <Table aria-labelledby="titre-mur">
              <TableHeader>
                <TableRow>
                  <TableHead>Patient</TableHead>
                  <TableHead className="text-right">FC <span className="font-normal">bpm</span></TableHead>
                  <TableHead className="text-right">SpO₂ <span className="font-normal">%</span></TableHead>
                  <TableHead className="text-right">FR <span className="font-normal">/min</span></TableHead>
                  <TableHead className="text-right">TA <span className="font-normal">mmHg</span></TableHead>
                  <TableHead className="text-right">T° <span className="font-normal">°C</span></TableHead>
                  <TableHead className="text-right">NEWS2</TableHead>
                  <TableHead>État</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mesures.map((m) => <LignePatient key={m.patientId} m={m} />)}
              </TableBody>
            </Table>
          )}
        </Card>

        <div className="flex flex-col gap-5">
          <Card className="gap-0 py-0">
            <CardHeader className="py-3">
              <CardTitle>Alertes</CardTitle>
              <CardDescription>Non acquittées d'abord, puis par gravité et par heure.</CardDescription>
              <ToggleGroup type="single" variant="outline" size="sm" value={niveauMin} onValueChange={(v) => setNiveauMin(v || "ALERTE")} aria-label="Gravité minimale" className="pt-2">
                <ToggleGroupItem value="CRITIQUE">Critiques</ToggleGroupItem>
                <ToggleGroupItem value="ALERTE">Alertes et critiques</ToggleGroupItem>
                <ToggleGroupItem value="INFO">Toutes</ToggleGroupItem>
              </ToggleGroup>
            </CardHeader>
            <CardContent className="px-0">
              {!alertesTriees.length ? <div className="p-4"><EtatVide compact icone={BellOffIcon} titre="Aucune alerte" description="Aucun dépassement de seuil à ce niveau de gravité." /></div> : (
                <ul className="flex max-h-[28rem] flex-col divide-y overflow-y-auto px-4" aria-live="polite">
                  {alertesTriees.map((a) => <LigneAlerte key={a.id} a={a} />)}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card className="gap-0 py-0">
            <CardHeader className="py-3">
              <CardTitle>Interventions en cours</CardTitle>
              <CardDescription>Mises à jour à chaque étape de la prise en charge.</CardDescription>
            </CardHeader>
            <CardContent className="py-3">
              {!enCours.length ? <p className="text-sm text-muted-foreground">Aucune intervention en cours. Toute alerte critique déclenche automatiquement une prise en charge.</p> : (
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

const couleur = (etat: string | false) => (etat === "critique" ? "font-semibold text-critique" : etat === "alerte" ? "font-semibold text-alerte" : "")

function LignePatient({ m }: { m: Mesure }) {
  const u = useUtilisateur()
  const naviguer = useNavigate()
  const lien = u.role !== "AMBULANCIER"
  return (
    <TableRow
      className={cn(m.niveau === "CRITIQUE" && "bg-critique-soft hover:bg-critique-soft", m.niveau === "ALERTE" && "bg-alerte-soft/60", lien && "cursor-pointer")}
      onClick={lien ? () => naviguer(`/medecin/patients/${m.patientId}`) : undefined}
    >
      <TableCell className={cn("border-l-[3px] border-l-transparent font-semibold", m.niveau === "CRITIQUE" && "border-l-critique", m.niveau === "ALERTE" && "border-l-[#d97706]")}>
        {lien ? <Link to={`/medecin/patients/${m.patientId}`} className="hover:text-primary hover:underline" onClick={(e) => e.stopPropagation()}>{m.patient ?? "Patient"}</Link> : m.patient ?? "Patient"}
        {m.chute && <span className="ml-2 text-xs font-semibold text-critique">Chute</span>}
      </TableCell>
      <TableCell className={cn("chiffres text-right", couleur(etatFc(m.frequenceCardiaque)))}>{m.frequenceCardiaque}</TableCell>
      <TableCell className={cn("chiffres text-right", couleur(etatSpo2(m.spo2)))}>{m.spo2}</TableCell>
      <TableCell className={cn("chiffres text-right", couleur(m.frequenceRespiratoire >= 30 || m.frequenceRespiratoire <= 8 ? "critique" : m.frequenceRespiratoire >= 25 && "alerte"))}>{m.frequenceRespiratoire}</TableCell>
      <TableCell className={cn("chiffres text-right", couleur(m.tensionSystolique < 90 ? "critique" : m.tensionSystolique >= 180 && "alerte"))}>{m.tensionSystolique}/{m.tensionDiastolique}</TableCell>
      <TableCell className={cn("chiffres text-right", couleur(m.temperature >= 39 || m.temperature <= 35 ? "alerte" : false))}>{m.temperature.toFixed(1).replace(".", ",")}</TableCell>
      <TableCell className={cn("chiffres text-right", couleur(m.scoreNews2 >= 7 ? "critique" : m.scoreNews2 >= 5 && "alerte"))}>{m.scoreNews2}</TableCell>
      <TableCell>{m.niveau === "NIVEAU_INCONNU" ? <span className="text-sm text-muted-foreground">Stable</span> : m.niveau === "INFO" ? <span className="text-sm text-muted-foreground">À surveiller</span> : <BadgeNiveau niveau={m.niveau} />}</TableCell>
    </TableRow>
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
    <li className={cn("flex flex-wrap items-center justify-between gap-3 py-2.5", a.acquittee && "opacity-60")}>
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
