import { useState } from "react"
import { Link } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CalendarClockIcon, CalendarPlusIcon, CalendarXIcon } from "lucide-react"
import { toast } from "sonner"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { LIBELLE_SERVICE } from "@/components/statut"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useRendezVous } from "@/features/patient/requetes"
import { SelecteurCreneau } from "@/features/patient/selecteur-creneau"
import { messageErreur, requete } from "@/lib/api"
import { dateHeure, heure, jour } from "@/lib/format"
import type { RendezVous } from "@/lib/types"

const STATUT: Record<RendezVous["statut"], { libelle: string; variante: "info" | "secondary" | "outline" }> = {
  CONFIRME: { libelle: "Confirmé", variante: "info" },
  HONORE: { libelle: "Honoré", variante: "secondary" },
  ANNULE: { libelle: "Annulé", variante: "outline" },
}

export function PageRendezVous() {
  const aVenir = useRendezVous({ aVenir: true, taille: 50 })
  const tous = useRendezVous({ taille: 50 })
  const [aModifier, setAModifier] = useState<RendezVous | null>(null)
  const [aAnnuler, setAAnnuler] = useState<RendezVous | null>(null)
  const client = useQueryClient()

  const annulation = useMutation({
    mutationFn: (r: RendezVous) => requete(`/api/rendez-vous/${r.id}`, { methode: "DELETE" }),
    onSuccess: (_, r) => {
      toast.success("Rendez-vous annulé", { description: `${jour(r.debut)} à ${heure(r.debut)} avec ${r.medecin}. Le créneau est libéré.` })
      void client.invalidateQueries({ queryKey: ["rendez-vous"] })
      setAAnnuler(null)
    },
    onError: (e) => toast.error("Annulation impossible", { description: messageErreur(e) }),
  })

  const passes = (tous.data?.contenu ?? []).filter((r) => new Date(r.debut) < new Date() || r.statut !== "CONFIRME")
  const prochains = (aVenir.data?.contenu ?? []).filter((r) => r.statut === "CONFIRME")

  return (
    <>
      <PageHeader
        titre="Mes rendez-vous"
        description="Modifiez ou annulez un rendez-vous jusqu'à son heure de début."
        actions={<Button asChild><Link to="/patient/rendez-vous/nouveau"><CalendarPlusIcon data-icon="inline-start" />Prendre rendez-vous</Link></Button>}
      />
      <Tabs defaultValue="a-venir">
        <TabsList>
          <TabsTrigger value="a-venir">À venir{aVenir.data ? ` (${prochains.length})` : ""}</TabsTrigger>
          <TabsTrigger value="historique">Historique</TabsTrigger>
        </TabsList>
        <TabsContent value="a-venir" className="pt-4">
          {aVenir.isPending ? <EtatChargement /> : aVenir.isError ? <EtatErreur erreur={aVenir.error} reessayer={() => void aVenir.refetch()} />
            : !prochains.length ? (
              <EtatVide icone={CalendarXIcon} titre="Aucun rendez-vous à venir" description="Choisissez un médecin et un créneau libre sur les deux prochaines semaines."
                action={<Button asChild size="sm"><Link to="/patient/rendez-vous/nouveau">Prendre rendez-vous</Link></Button>} />
            ) : (
              <ul className="flex flex-col gap-3">
                {prochains.map((r) => (
                  <li key={r.id} className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-4">
                      <CalendarClockIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                      <div className="flex flex-col gap-0.5">
                        <p className="font-semibold capitalize">{jour(r.debut)} · <span className="chiffres">{heure(r.debut)}</span></p>
                        <p>{r.medecin} — {LIBELLE_SERVICE[r.service] ?? r.service}</p>
                        <p className="text-sm text-muted-foreground">{r.motif}</p>
                        {r.urgence && <Badge variant="alerte" className="mt-1">Consultation d'urgence</Badge>}
                      </div>
                    </div>
                    <div className="flex gap-2 sm:shrink-0">
                      <Button variant="outline" size="sm" onClick={() => setAModifier(r)}>Modifier</Button>
                      <Button variant="destructive" size="sm" onClick={() => setAAnnuler(r)}>Annuler</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </TabsContent>
        <TabsContent value="historique" className="pt-4">
          {tous.isPending ? <EtatChargement /> : tous.isError ? <EtatErreur erreur={tous.error} reessayer={() => void tous.refetch()} />
            : !passes.length ? <EtatVide icone={CalendarXIcon} titre="Pas encore d'historique" description="Vos rendez-vous passés et annulés apparaîtront ici." />
            : (
              <ul className="flex flex-col divide-y rounded-lg border bg-card">
                {passes.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="flex flex-col">
                      <span className="chiffres">{dateHeure(r.debut)}</span>
                      <span className="text-sm text-muted-foreground">{r.medecin} · {r.motif}</span>
                    </div>
                    <Badge variant={STATUT[r.statut].variante}>{STATUT[r.statut].libelle}</Badge>
                  </li>
                ))}
              </ul>
            )}
        </TabsContent>
      </Tabs>

      {aModifier && <DialogueModification rdv={aModifier} fermer={() => setAModifier(null)} />}

      <AlertDialog open={!!aAnnuler} onOpenChange={(o) => !o && setAAnnuler(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annuler ce rendez-vous ?</AlertDialogTitle>
            <AlertDialogDescription>
              {aAnnuler && `${jour(aAnnuler.debut)} à ${heure(aAnnuler.debut)} avec ${aAnnuler.medecin}. Le créneau sera proposé à d'autres patients.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Garder le rendez-vous</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={annulation.isPending} onClick={(e) => { e.preventDefault(); if (aAnnuler) annulation.mutate(aAnnuler) }}>
              {annulation.isPending && <Spinner data-icon="inline-start" />}
              Annuler le rendez-vous
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function DialogueModification({ rdv, fermer }: { rdv: RendezVous; fermer: () => void }) {
  const [jourChoisi, setJour] = useState<string | null>(null)
  const [creneau, setCreneau] = useState<string | null>(null)
  const client = useQueryClient()
  const modification = useMutation({
    mutationFn: () => requete<RendezVous>(`/api/rendez-vous/${rdv.id}`, { methode: "PUT", corps: { debut: creneau, motif: rdv.motif } }),
    onSuccess: (r) => {
      toast.success("Rendez-vous déplacé", { description: `Nouveau créneau : ${jour(r.debut)} à ${heure(r.debut)}.` })
      void client.invalidateQueries({ queryKey: ["rendez-vous"] })
      void client.invalidateQueries({ queryKey: ["creneaux"] })
      fermer()
    },
    onError: (e) => {
      toast.error("Déplacement impossible", { description: messageErreur(e) })
      void client.invalidateQueries({ queryKey: ["creneaux"] })
    },
  })
  return (
    <Dialog open onOpenChange={(o) => !o && fermer()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Déplacer le rendez-vous</DialogTitle>
          <DialogDescription>Actuellement : {jour(rdv.debut)} à {heure(rdv.debut)} avec {rdv.medecin}.</DialogDescription>
        </DialogHeader>
        <SelecteurCreneau medecinId={rdv.medecinId} jourChoisi={jourChoisi} surJour={setJour} creneauChoisi={creneau} surCreneau={setCreneau} />
        <DialogFooter>
          <Button variant="outline" onClick={fermer}>Fermer</Button>
          <Button disabled={!creneau || modification.isPending} onClick={() => modification.mutate()}>
            {modification.isPending && <Spinner data-icon="inline-start" />}
            Déplacer le rendez-vous
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
