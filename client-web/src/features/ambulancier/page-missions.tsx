import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AmbulanceIcon, MapPinIcon } from "lucide-react"
import { toast } from "sonner"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { TitreSection } from "@/components/page-header"
import { BanniereAccueil } from "@/components/banniere-accueil"
import { ImageMedicale } from "@/components/image-medicale"
import { IMAGES } from "@/lib/images"
import { BadgeMission, LIBELLE_MISSION, libelleAlerte } from "@/components/statut"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useUtilisateur } from "@/features/auth/auth"
import { requete } from "@/lib/api"
import { notifierErreur } from "@/lib/notifier"
import { dateHeure, heure } from "@/lib/format"
import type { Ambulance, Mission, Page, StatutMission } from "@/lib/types"
import { cn } from "@/lib/utils"

const ETAPES: StatutMission[] = ["ENGAGEE", "SUR_PLACE", "TRANSPORT", "ARRIVEE_HOPITAL", "CLOTUREE"]
const ACTION: Partial<Record<StatutMission, string>> = {
  ENGAGEE: "Je suis sur place",
  SUR_PLACE: "Je pars vers l'hôpital",
  TRANSPORT: "Je suis arrivé à l'hôpital",
  ARRIVEE_HOPITAL: "Clôturer la mission",
}

export function PageMissions() {
  const u = useUtilisateur()
  const actives = useQuery({
    queryKey: ["missions", "actives", u.ambulanceId],
    queryFn: () => requete<Page<Mission>>(`/api/ambulances/missions?actives=true&taille=20${u.ambulanceId ? `&ambulanceId=${u.ambulanceId}` : ""}`),
    refetchInterval: 10_000,
  })
  const historique = useQuery({
    queryKey: ["missions", "historique", u.ambulanceId],
    queryFn: () => requete<Page<Mission>>(`/api/ambulances/missions?statut=CLOTUREE&taille=10${u.ambulanceId ? `&ambulanceId=${u.ambulanceId}` : ""}`),
  })
  const flotte = useQuery({ queryKey: ["missions", "flotte"], queryFn: () => requete<Ambulance[]>("/api/ambulances"), refetchInterval: 15_000 })
  const moi = flotte.data?.find((a) => a.id === u.ambulanceId)

  return (
    <>
      <BanniereAccueil
        titre="Mes missions"
        sousTitre="Mettez à jour votre statut à chaque étape : la régulation et l'équipe médicale le voient en direct."
      />
      {moi && (
        <Card className="flex-row gap-0 py-0">
          <ImageMedicale src={IMAGES.banniereAmbulancier} alt={`Équipage ${moi.indicatif}`} icone={AmbulanceIcon} className="hidden w-56 shrink-0 sm:block" />
          <div className="flex flex-1 flex-wrap items-center justify-between gap-4 p-5">
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Véhicule</dt><dd className="font-semibold">{moi.indicatif} · {moi.type}</dd>
              <dt className="text-muted-foreground">Équipage</dt><dd>{moi.equipage}</dd>
              <dt className="text-muted-foreground">Base</dt><dd>{moi.base}</dd>
            </dl>
            <Badge variant={moi.statut === "DISPONIBLE" ? "stable" : "info"} className="h-6 px-2 text-sm">{moi.statut === "DISPONIBLE" ? "Disponible" : "En mission"}</Badge>
          </div>
        </Card>
      )}
      {actives.isPending ? <EtatChargement lignes={2} hauteur="h-40" /> : actives.isError ? <EtatErreur erreur={actives.error} reessayer={() => void actives.refetch()} />
        : !actives.data.contenu.length ? (
          <EtatVide compact icone={AmbulanceIcon} titre="Aucune mission en cours" description="Vous serez affecté automatiquement si votre véhicule est le plus proche d'un patient en urgence." />
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {actives.data.contenu.map((m) => <CarteMission key={m.id} m={m} />)}
          </div>
        )}

      <section className="flex flex-col gap-3">
        <TitreSection titre="Missions terminées" />
        {historique.isPending ? <EtatChargement lignes={3} /> : historique.isError ? <EtatErreur erreur={historique.error} /> : !historique.data.contenu.length ? (
          <p className="text-sm text-muted-foreground">Aucune mission terminée pour le moment.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow><TableHead>Engagée le</TableHead><TableHead>Patient</TableHead><TableHead>Motif</TableHead><TableHead>Priorité</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {historique.data.contenu.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="chiffres">{dateHeure(m.creeLe)}</TableCell>
                    <TableCell>{m.patient}</TableCell>
                    <TableCell>{libelleAlerte(m.motif.split(" — ")[0])}</TableCell>
                    <TableCell>{m.priorite}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </>
  )
}

function CarteMission({ m }: { m: Mission }) {
  const client = useQueryClient()
  const suivant = ETAPES[ETAPES.indexOf(m.statut) + 1]
  const avancer = useMutation({
    mutationFn: () => requete<Mission>(`/api/ambulances/missions/${m.id}/statut`, { methode: "PATCH", corps: { statut: suivant } }),
    onSuccess: (r) => {
      toast.success(`Statut mis à jour : ${LIBELLE_MISSION[r.statut]}`)
      void client.invalidateQueries({ queryKey: ["missions"] })
    },
    onError: (e) => notifierErreur(e, "Mise à jour de mission"),
  })
  const [type, mesure] = m.motif.split(" — ")
  return (
    <Card className={cn(m.priorite === "P1" && "border-critique/50")}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {m.patient}
          {m.priorite === "P1" ? <Badge variant="critique">Priorité 1</Badge> : <Badge variant="alerte">Priorité 2</Badge>}
        </CardTitle>
        <CardDescription>{libelleAlerte(type)}{mesure ? ` · ${mesure}` : ""} · engagée à {heure(m.creeLe)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <p className="flex items-start gap-2"><MapPinIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /><span>{m.adresse}<span className="chiffres block text-sm text-muted-foreground">{m.distanceKm} km · arrivée estimée {m.etaMinutes} min</span></span></p>
        <ol className="grid grid-cols-5 gap-1" aria-label="Avancement de la mission">
          {ETAPES.map((e, i) => {
            const fait = i <= ETAPES.indexOf(m.statut)
            return (
              <li key={e} className="flex flex-col gap-1.5" aria-current={e === m.statut ? "step" : undefined}>
                <span className={cn("h-1.5 rounded-full", fait ? "bg-primary" : "bg-border")} />
                <span className={cn("text-[0.7rem] leading-tight", e === m.statut ? "font-semibold text-foreground" : "text-muted-foreground")}>{LIBELLE_MISSION[e]}</span>
              </li>
            )
          })}
        </ol>
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>Statut actuel</span>
          <BadgeMission statut={m.statut} />
        </div>
      </CardContent>
      {suivant && (
        <CardFooter className="justify-end">
          <Button size="lg" disabled={avancer.isPending} onClick={() => avancer.mutate()} variant={suivant === "CLOTUREE" ? "outline" : "default"}>
            {avancer.isPending && <Spinner data-icon="inline-start" />}
            {ACTION[m.statut]}
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}
