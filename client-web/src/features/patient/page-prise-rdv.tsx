import { useState } from "react"
import { useNavigate } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CheckIcon } from "lucide-react"
import { toast } from "sonner"
import { EtatChargement, EtatErreur } from "@/components/etats"
import { PageHeader, TitreSection } from "@/components/page-header"
import { LIBELLE_SERVICE } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useUtilisateur } from "@/features/auth/auth"
import { useMedecins, usePatient } from "@/features/patient/requetes"
import { SelecteurCreneau } from "@/features/patient/selecteur-creneau"
import { ApiError, requete } from "@/lib/api"
import { notifierErreur } from "@/lib/notifier"
import { heure, initiales, jour } from "@/lib/format"
import type { RendezVous } from "@/lib/types"
import { cn } from "@/lib/utils"

export function PagePriseRdv() {
  const u = useUtilisateur()
  const patient = usePatient(u.patientId)
  const medecins = useMedecins()
  const [service, setService] = useState<string | null>(null)
  const [medecinId, setMedecinId] = useState<string | null>(null)
  const [jourChoisi, setJour] = useState<string | null>(null)
  const [creneau, setCreneau] = useState<string | null>(null)
  const [motif, setMotif] = useState("")
  const naviguer = useNavigate()
  const client = useQueryClient()

  const serviceActif = service ?? patient.data?.service ?? null
  const liste = (medecins.data ?? []).filter((m) => !serviceActif || m.service === serviceActif)
  const medecin = medecins.data?.find((m) => m.id === medecinId)

  const reservation = useMutation({
    mutationFn: () => requete<RendezVous>("/api/rendez-vous", { methode: "POST", corps: { medecinId, debut: creneau, motif: motif.trim() || undefined } }),
    onSuccess: (r) => {
      toast.success("Rendez-vous confirmé", { description: `${jour(r.debut)} à ${heure(r.debut)} avec ${r.medecin}.` })
      void client.invalidateQueries({ queryKey: ["rendez-vous"] })
      naviguer("/patient/rendez-vous")
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) {
        toast.error("Ce créneau vient d'être pris", { description: "Un autre patient l'a réservé entre-temps. Choisissez un autre horaire." })
        setCreneau(null)
        void client.invalidateQueries({ queryKey: ["creneaux"] })
      } else notifierErreur(e, "Réservation impossible")
    },
  })

  return (
    <>
      <PageHeader titre="Prendre rendez-vous" description="Choisissez un médecin, puis un créneau libre sur les deux prochaines semaines." />
      <Etapes courante={creneau ? 3 : medecinId ? 2 : 1} />

      <section className="flex flex-col gap-4">
        <TitreSection titre="Médecin" description="Votre service de suivi est présélectionné." />
        <ToggleGroup type="single" variant="outline" value={serviceActif ?? ""} onValueChange={(v) => { if (v) { setService(v); setMedecinId(null); setCreneau(null) } }} aria-label="Service">
          {Object.entries(LIBELLE_SERVICE).map(([code, nom]) => <ToggleGroupItem key={code} value={code} className="px-3">{nom}</ToggleGroupItem>)}
        </ToggleGroup>
        {medecins.isPending ? <EtatChargement lignes={2} hauteur="h-16" /> : medecins.isError ? <EtatErreur erreur={medecins.error} reessayer={() => void medecins.refetch()} /> : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="Médecin">
            {liste.map((m) => {
              const choisi = m.id === medecinId
              const traitant = patient.data?.medecinTraitant?.id === m.id
              return (
                <button key={m.id} type="button" role="radio" aria-checked={choisi}
                  onClick={() => { setMedecinId(m.id); setCreneau(null); setJour(null) }}
                  className={cn("flex items-center gap-3 rounded-lg border bg-card p-4 text-left outline-none transition-colors hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50", choisi && "border-primary bg-secondary")}>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">{initiales(m.nom)}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{m.nom}</span>
                    <span className="text-sm text-muted-foreground">{m.specialite}{traitant ? " · votre médecin traitant" : ""}</span>
                  </span>
                  {choisi && <CheckIcon className="size-5 text-primary" aria-hidden />}
                </button>
              )
            })}
          </div>
        )}
      </section>

      {medecinId && (
        <section className="flex flex-col gap-4">
          <TitreSection titre="Créneau" description={`Disponibilités de ${medecin?.nom}.`} />
          <SelecteurCreneau medecinId={medecinId} jourChoisi={jourChoisi} surJour={setJour} creneauChoisi={creneau} surCreneau={setCreneau} />
        </section>
      )}

      {creneau && medecin && (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Confirmer le rendez-vous</CardTitle>
            <CardDescription className="capitalize">{jour(creneau)} à {heure(creneau)} · {medecin.nom}</CardDescription>
          </CardHeader>
          <CardContent>
            <Field>
              <FieldLabel htmlFor="motif">Motif de la consultation (facultatif)</FieldLabel>
              <Textarea id="motif" maxLength={200} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Par exemple : contrôle du traitement…" />
              <FieldDescription>{200 - motif.length} caractères restants. Le motif aide le médecin à préparer la consultation.</FieldDescription>
            </Field>
          </CardContent>
          <CardFooter className="justify-end gap-2">
            <Button variant="outline" onClick={() => setCreneau(null)}>Changer de créneau</Button>
            <Button disabled={reservation.isPending} onClick={() => reservation.mutate()}>
              {reservation.isPending && <Spinner data-icon="inline-start" />}
              Confirmer le rendez-vous
            </Button>
          </CardFooter>
        </Card>
      )}
    </>
  )
}

const ETAPES = ["Médecin", "Créneau", "Confirmation"]

/** Indicateur d'avancement de la réservation (séquence réelle en trois étapes). */
function Etapes({ courante }: { courante: number }) {
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Étapes de la réservation">
      {ETAPES.map((e, i) => {
        const n = i + 1
        const etat = n < courante ? "fait" : n === courante ? "courant" : "avenir"
        return (
          <li key={e} className="flex items-center gap-2" aria-current={etat === "courant" ? "step" : undefined}>
            <span className={cn("flex size-6 items-center justify-center rounded-full text-xs font-semibold",
              etat === "fait" && "bg-stable text-white", etat === "courant" && "bg-primary text-primary-foreground", etat === "avenir" && "bg-muted text-muted-foreground")}>
              {etat === "fait" ? <CheckIcon className="size-3.5" aria-hidden /> : n}
            </span>
            <span className={cn(etat === "avenir" ? "text-muted-foreground" : "font-medium")}>{e}</span>
            {n < ETAPES.length && <span className="mx-1 h-px w-6 bg-border sm:w-10" aria-hidden />}
          </li>
        )
      })}
    </ol>
  )
}
