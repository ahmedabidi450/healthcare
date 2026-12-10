import { Link } from "react-router"
import { CalendarPlusIcon, CalendarXIcon, PhoneIcon, PillIcon, StethoscopeIcon } from "lucide-react"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { LIBELLE_SERVICE } from "@/components/statut"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { useUtilisateur } from "@/features/auth/auth"
import { useOrdonnances, usePatient, useRendezVous } from "@/features/patient/requetes"
import { heure, jour } from "@/lib/format"

export function PageAccueilPatient() {
  const u = useUtilisateur()
  const patient = usePatient(u.patientId)
  const prochains = useRendezVous({ aVenir: true, taille: 3 })
  const ordonnances = useOrdonnances(u.patientId)
  const prochain = prochains.data?.contenu.find((r) => r.statut === "CONFIRME")
  const actives = ordonnances.data?.contenu.filter((o) => o.statut === "ACTIVE") ?? []

  return (
    <>
      <PageHeader
        titre={`Bonjour ${u.nom.split(" ")[0]}`}
        description="Retrouvez vos prochains rendez-vous, vos traitements en cours et vos coordonnées."
        actions={
          <Button asChild>
            <Link to="/patient/rendez-vous/nouveau"><CalendarPlusIcon data-icon="inline-start" />Prendre rendez-vous</Link>
          </Button>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Prochain rendez-vous</CardTitle>
            <CardDescription>Présentez-vous 15 minutes avant l'heure à l'accueil de votre service.</CardDescription>
            <CardAction>
              <Button variant="outline" size="sm" asChild><Link to="/patient/rendez-vous">Tous mes rendez-vous</Link></Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {prochains.isPending ? <EtatChargement lignes={2} hauteur="h-16" />
              : prochains.isError ? <EtatErreur erreur={prochains.error} reessayer={() => void prochains.refetch()} />
              : !prochain ? (
                <EtatVide icone={CalendarXIcon} titre="Aucun rendez-vous prévu" description="Réservez une consultation avec votre médecin traitant ou un spécialiste du service."
                  action={<Button asChild size="sm"><Link to="/patient/rendez-vous/nouveau">Choisir un créneau</Link></Button>} />
              ) : (
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                  <div className="flex w-28 shrink-0 flex-col items-center rounded-lg border bg-secondary px-3 py-3 text-secondary-foreground">
                    <span className="text-xs capitalize">{jour(prochain.debut).split(" ")[0]}</span>
                    <span className="chiffres text-3xl font-bold leading-none">{new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", day: "numeric" }).format(new Date(prochain.debut))}</span>
                    <span className="text-xs">{new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", month: "long" }).format(new Date(prochain.debut))}</span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="chiffres text-xl font-semibold">{heure(prochain.debut)} – {heure(prochain.fin)}</p>
                    <p>{prochain.medecin} · {LIBELLE_SERVICE[prochain.service] ?? prochain.service}</p>
                    <p className="text-sm text-muted-foreground">{prochain.motif}</p>
                    {prochain.urgence && <Badge variant="alerte" className="mt-1">Consultation d'urgence</Badge>}
                  </div>
                </div>
              )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Mon suivi</CardTitle>
            <CardDescription>Hôpital Universitaire Nour (fictif)</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {patient.isPending ? <EtatChargement lignes={3} hauteur="h-6" /> : patient.isError ? <EtatErreur erreur={patient.error} /> : (
              <>
                <div className="flex items-start gap-3">
                  <StethoscopeIcon className="mt-0.5 size-5 text-primary" aria-hidden />
                  <div className="flex flex-col">
                    <span className="text-sm text-muted-foreground">Médecin traitant</span>
                    <span className="font-medium">{patient.data.medecinTraitant?.nom}</span>
                    <span className="text-sm text-muted-foreground">{LIBELLE_SERVICE[patient.data.service]}</span>
                  </div>
                </div>
                <Separator />
                <div className="flex items-start gap-3">
                  <PhoneIcon className="mt-0.5 size-5 text-primary" aria-hidden />
                  <div className="flex flex-col">
                    <span className="text-sm text-muted-foreground">Personne à prévenir</span>
                    <span className="font-medium">{patient.data.contactUrgence.nom}</span>
                    <span className="chiffres text-sm text-muted-foreground">{patient.data.contactUrgence.telephone}</span>
                  </div>
                </div>
                <Button variant="outline" size="sm" asChild className="self-start"><Link to="/patient/profil">Mettre à jour mes coordonnées</Link></Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Traitement en cours</CardTitle>
          <CardDescription>Prescriptions actives de votre médecin.</CardDescription>
          <CardAction><Button variant="outline" size="sm" asChild><Link to="/patient/ordonnances">Historique des ordonnances</Link></Button></CardAction>
        </CardHeader>
        <CardContent>
          {ordonnances.isPending ? <EtatChargement lignes={2} /> : ordonnances.isError ? <EtatErreur erreur={ordonnances.error} reessayer={() => void ordonnances.refetch()} />
            : !actives.length ? <EtatVide icone={PillIcon} titre="Aucun traitement actif" description="Vos prochaines prescriptions apparaîtront ici." />
            : (
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {actives.map((o) => (
                  <li key={o.id} className="flex items-start gap-3 rounded-lg border p-4">
                    <PillIcon className="mt-0.5 size-5 shrink-0 text-accent-foreground" aria-hidden />
                    <div className="flex flex-col gap-0.5">
                      <span className="font-semibold">{o.medicament} <span className="font-normal text-muted-foreground">{o.dosage}</span></span>
                      <span className="text-sm">{o.posologie}</span>
                      {o.renouvelable && <span className="text-xs text-accent-foreground">Renouvelable</span>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </CardContent>
      </Card>
    </>
  )
}
