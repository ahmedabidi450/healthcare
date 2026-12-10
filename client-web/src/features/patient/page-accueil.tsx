import { Link } from "react-router"
import { ArrowRightIcon, CalendarClockIcon, CalendarPlusIcon, CalendarXIcon, FileHeartIcon, HeartHandshakeIcon, MapPinIcon, PhoneIcon, PillIcon, UserRoundIcon } from "lucide-react"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { BanniereAccueil } from "@/components/banniere-accueil"
import { IMAGES, photoMedecin } from "@/lib/images"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { LIBELLE_SERVICE } from "@/components/statut"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useUtilisateur } from "@/features/auth/auth"
import { useOrdonnances, usePatient, useRendezVous } from "@/features/patient/requetes"
import { date, heure, initiales, jour } from "@/lib/format"

const fJour = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", day: "numeric" })
const fMois = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", month: "short" })
const fJourSemaine = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", weekday: "long" })

function salutation() {
  const h = Number(new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", hour: "numeric", hour12: false }).format(new Date()))
  return h < 18 ? "Bonjour" : "Bonsoir"
}

export function PageAccueilPatient() {
  const u = useUtilisateur()
  const patient = usePatient(u.patientId)
  const aVenir = useRendezVous({ aVenir: true, taille: 5 })
  const tous = useRendezVous({ taille: 30 })
  const ordonnances = useOrdonnances(u.patientId)
  const prochains = aVenir.data?.contenu.filter((r) => r.statut === "CONFIRME") ?? []
  const prochain = prochains[0]
  const recents = (tous.data?.contenu ?? []).filter((r) => r.statut === "HONORE").slice(0, 4)
  const actives = ordonnances.data?.contenu.filter((o) => o.statut === "ACTIVE") ?? []

  return (
    <>
      <BanniereAccueil
        titre={`${salutation()} ${u.nom.split(" ")[0]}`}
        image={IMAGES.bannierePatient}
        icone={HeartHandshakeIcon}
        sousTitre={prochain ? `Votre prochain rendez-vous est ${jour(prochain.debut)} à ${heure(prochain.debut)}.` : "Retrouvez vos rendez-vous, vos traitements et vos informations personnelles."}
        actions={<>
          <Button asChild className="bg-white text-[#0b5566] shadow-sm hover:bg-white/90"><Link to="/patient/rendez-vous/nouveau"><CalendarPlusIcon data-icon="inline-start" />Prendre rendez-vous</Link></Button>
          <Button asChild variant="outline" className="border-white/40 bg-white/10 text-white hover:bg-white/20 hover:text-white"><Link to="/patient/ordonnances"><FileHeartIcon data-icon="inline-start" />Mes ordonnances</Link></Button>
        </>}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Prochains rendez-vous</CardTitle>
            <CardDescription>Présentez-vous 15 minutes avant l'heure à l'accueil du service.</CardDescription>
            <CardAction><Button variant="ghost" size="sm" asChild><Link to="/patient/rendez-vous">Tout voir<ArrowRightIcon data-icon="inline-end" /></Link></Button></CardAction>
          </CardHeader>
          <CardContent>
            {aVenir.isPending ? <EtatChargement lignes={2} hauteur="h-20" />
              : aVenir.isError ? <EtatErreur erreur={aVenir.error} reessayer={() => void aVenir.refetch()} compact />
              : !prochains.length ? (
                <EtatVide compact icone={CalendarXIcon} titre="Aucun rendez-vous prévu" description="Réservez une consultation en quelques secondes avec votre médecin traitant ou un spécialiste."
                  action={<Button asChild size="sm"><Link to="/patient/rendez-vous/nouveau">Choisir un créneau</Link></Button>} />
              ) : (
                <ul className="flex flex-col gap-3">
                  {prochains.slice(0, 3).map((r, i) => (
                    <li key={r.id} className="flex items-center gap-4 rounded-lg border p-3">
                      <div className={i === 0 ? "flex w-16 shrink-0 flex-col items-center rounded-lg bg-primary py-2 text-primary-foreground" : "flex w-16 shrink-0 flex-col items-center rounded-lg bg-secondary py-2 text-secondary-foreground"}>
                        <span className="text-[0.7rem] capitalize opacity-90">{fMois.format(new Date(r.debut))}</span>
                        <span className="chiffres text-2xl leading-none font-bold">{fJour.format(new Date(r.debut))}</span>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="font-semibold capitalize">{fJourSemaine.format(new Date(r.debut))} · <span className="chiffres">{heure(r.debut)}</span></span>
                        <span className="truncate text-sm">{r.medecin} · {LIBELLE_SERVICE[r.service] ?? r.service}</span>
                        <span className="truncate text-sm text-muted-foreground">{r.motif}</span>
                      </div>
                      {r.urgence && <Badge variant="alerte">Urgence</Badge>}
                    </li>
                  ))}
                </ul>
              )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Mon équipe de soins</CardTitle>
            <CardDescription>Hôpital Universitaire Nour</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {patient.isPending ? <EtatChargement lignes={3} hauteur="h-10" /> : patient.isError ? <EtatErreur erreur={patient.error} reessayer={() => void patient.refetch()} compact /> : (
              <>
                <div className="flex items-center gap-3">
                  <Avatar className="size-12 rounded-xl ring-2 ring-secondary">
                    <AvatarImage src={photoMedecin(patient.data.medecinTraitant?.id)} alt="" className="object-cover" />
                    <AvatarFallback className="rounded-xl bg-linear-to-br from-[#22c3d6] to-[#0e7490] text-sm font-semibold text-white">{initiales(patient.data.medecinTraitant?.nom ?? "?")}</AvatarFallback>
                  </Avatar>
                  <div className="flex min-w-0 flex-col">
                    <span className="text-xs text-muted-foreground">Médecin traitant</span>
                    <span className="font-semibold">{patient.data.medecinTraitant?.nom ?? "À désigner"}</span>
                    <span className="text-sm text-muted-foreground">{LIBELLE_SERVICE[patient.data.service]}{patient.data.medecinTraitant ? "" : " · lors de votre première consultation"}</span>
                  </div>
                </div>
                <Ligne icone={PhoneIcon} libelle="Personne à prévenir" valeur={patient.data.contactUrgence.nom} detail={patient.data.contactUrgence.telephone} />
                <Ligne icone={MapPinIcon} libelle="Adresse d'intervention" valeur={patient.data.adresse} />
                <Button variant="outline" size="sm" asChild className="self-start"><Link to="/patient/profil"><UserRoundIcon data-icon="inline-start" />Mettre à jour mes coordonnées</Link></Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Traitement en cours</CardTitle>
            <CardDescription>Prescriptions actives de vos médecins.</CardDescription>
            <CardAction><Button variant="ghost" size="sm" asChild><Link to="/patient/ordonnances">Ordonnances<ArrowRightIcon data-icon="inline-end" /></Link></Button></CardAction>
          </CardHeader>
          <CardContent>
            {ordonnances.isPending ? <EtatChargement lignes={2} /> : ordonnances.isError ? <EtatErreur erreur={ordonnances.error} reessayer={() => void ordonnances.refetch()} compact />
              : !actives.length ? <EtatVide compact icone={PillIcon} titre="Aucun traitement en cours" description="Vos prochaines prescriptions apparaîtront ici." />
              : (
                <ul className="flex flex-col divide-y">
                  {actives.map((o) => (
                    <li key={o.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"><PillIcon className="size-4" aria-hidden /></span>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="font-semibold">{o.medicament} <span className="font-normal text-muted-foreground">{o.dosage}</span></span>
                        <span className="text-sm text-muted-foreground">{o.posologie}</span>
                      </div>
                      {o.renouvelable && <Badge variant="stable">Renouvelable</Badge>}
                    </li>
                  ))}
                </ul>
              )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Dernières consultations</CardTitle>
            <CardDescription>Vos rendez-vous honorés les plus récents.</CardDescription>
          </CardHeader>
          <CardContent>
            {tous.isPending ? <EtatChargement lignes={3} hauteur="h-10" /> : tous.isError ? <EtatErreur erreur={tous.error} reessayer={() => void tous.refetch()} compact />
              : !recents.length ? <EtatVide compact icone={FileHeartIcon} titre="Pas encore de consultation" description="Vos consultations passées apparaîtront ici." />
              : (
                <ol className="flex flex-col divide-y">
                  {recents.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                      <CalendarClockIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium">{r.motif.replace(/^URGENCE — .*/, "Consultation d'urgence")}</span>
                        <span className="text-sm text-muted-foreground">{r.medecin}</span>
                      </div>
                      <span className="chiffres shrink-0 text-sm text-muted-foreground">{date(r.debut)}</span>
                    </li>
                  ))}
                </ol>
              )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

function Ligne({ icone: Icone, libelle, valeur, detail }: { icone: typeof PhoneIcon; libelle: string; valeur: string; detail?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary"><Icone className="size-4" aria-hidden /></span>
      <div className="flex min-w-0 flex-col">
        <span className="text-xs text-muted-foreground">{libelle}</span>
        <span className="font-medium">{valeur}</span>
        {detail && <span className="chiffres text-sm text-muted-foreground">{detail}</span>}
      </div>
    </div>
  )
}
