import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { InboxIcon, RotateCwIcon } from "lucide-react"
import { toast } from "sonner"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { PageHeader, TitreSection } from "@/components/page-header"
import { PastilleProtocole } from "@/components/protocol-rail"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useLive } from "@/features/live/live"
import { messageErreur, requete } from "@/lib/api"
import { heureSec } from "@/lib/format"
import type { Disjoncteur, EtatResilience } from "@/lib/types"

const SERVICE: Record<Disjoncteur["service"], { nom: string; protocole: string; effet: string }> = {
  soap: { nom: "Dossier & assurance CNAM", protocole: "SOAP", effet: "L'urgence continue avec la mention « couverture à régulariser » ; la feuille de soins est rejouée plus tard." },
  rest: { nom: "Portail patient & ambulances", protocole: "REST", effet: "Ni rendez-vous ni ambulance automatiques : la régulation passe en mode manuel." },
  graphql: { nom: "Tableau de bord médical", protocole: "GraphQL", effet: "La fiche d'intervention part en file de rejeu et sera publiée au retour du service." },
}

const ETAT: Record<Disjoncteur["etat"], { libelle: string; variante: "stable" | "critique" | "alerte"; aide: string }> = {
  FERME: { libelle: "Fermé", variante: "stable", aide: "Les appels passent normalement." },
  OUVERT: { libelle: "Ouvert", variante: "critique", aide: "Les appels sont court-circuités pour ne pas attendre un service en panne." },
  DEMI_OUVERT: { libelle: "Demi-ouvert", variante: "alerte", aide: "Un appel d'essai décidera de la réouverture du circuit." },
}

/** « Notre touche » 7.4 : démontrer le mode dégradé en direct, sans couper de conteneur. */
export function PageResilience() {
  const live = useLive()
  const client = useQueryClient()
  const q = useQuery({ queryKey: ["resilience"], queryFn: () => requete<EtatResilience>("/api/orchestration/resilience"), refetchInterval: 2000 })
  const etat = q.data ?? live.resilience

  const panne = useMutation({
    mutationFn: ({ service, active }: { service: string; active: boolean }) => requete<Disjoncteur>(`/api/orchestration/resilience/pannes/${service}`, { methode: "PUT", corps: { active } }),
    onSuccess: (d) => {
      toast.success(d.panneSimulee ? `Panne simulée sur ${SERVICE[d.service].protocole}` : `Panne levée sur ${SERVICE[d.service].protocole}`, {
        description: d.panneSimulee ? "Lancez un scénario pour observer le mode dégradé." : "Le circuit se refermera au prochain appel réussi.",
      })
      void client.invalidateQueries({ queryKey: ["resilience"] })
    },
    onError: (e) => toast.error("Action impossible", { description: messageErreur(e) }),
  })
  const rejeu = useMutation({
    mutationFn: () => requete<{ rejoues: number; restants: number }>("/api/orchestration/resilience/rejeu", { methode: "POST" }),
    onSuccess: (r) => {
      if (r.rejoues) toast.success(`${r.rejoues} opération${r.rejoues > 1 ? "s" : ""} rejouée${r.rejoues > 1 ? "s" : ""}`, { description: r.restants ? `${r.restants} encore en attente.` : "La file est vide." })
      else toast.info("Rien n'a pu être rejoué", { description: r.restants ? "Le service concerné est toujours indisponible." : "La file est vide." })
      void client.invalidateQueries({ queryKey: ["resilience"] })
    },
    onError: (e) => toast.error("Rejeu impossible", { description: messageErreur(e) }),
  })

  return (
    <>
      <PageHeader
        titre="Pannes et résilience"
        description="Chaque appel de l'orchestrateur passe par un disjoncteur, avec nouvelles tentatives. Simulez une panne pour montrer que l'urgence n'est jamais bloquée."
      />
      {!etat ? (q.isError ? <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} /> : <EtatChargement lignes={3} hauteur="h-40" />) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            {etat.disjoncteurs.map((d) => (
              <Card key={d.service}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><PastilleProtocole protocole={SERVICE[d.service].protocole} />{SERVICE[d.service].nom}</CardTitle>
                  <CardDescription>{SERVICE[d.service].effet}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-muted-foreground">Disjoncteur</span>
                    <Badge variant={ETAT[d.etat].variante}>{ETAT[d.etat].libelle}{d.etat === "OUVERT" && d.reessaiDansMs > 0 ? ` · essai dans ${Math.ceil(d.reessaiDansMs / 1000)} s` : ""}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{ETAT[d.etat].aide}</p>
                  <dl className="chiffres grid grid-cols-4 gap-2 text-center text-sm">
                    {([["Appels", d.stats.appels], ["Succès", d.stats.succes], ["Échecs", d.stats.echecs], ["Rejetés", d.stats.rejets]] as const).map(([l, v]) => (
                      <div key={l} className="flex flex-col rounded-md bg-muted px-1 py-2">
                        <dt className="text-[0.7rem] text-muted-foreground">{l}</dt>
                        <dd className="text-lg font-semibold">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  {d.derniereErreur && <p className="text-xs text-muted-foreground">Dernière erreur à {heureSec(d.derniereErreur.le)} : {d.derniereErreur.message}</p>}
                  <Field orientation="horizontal" className="justify-between border-t pt-4">
                    <div className="flex flex-col">
                      <FieldLabel htmlFor={`panne-${d.service}`}>Simuler une panne</FieldLabel>
                      <FieldDescription>Seuil : {d.seuil} échecs · {d.tentatives} nouvelles tentatives</FieldDescription>
                    </div>
                    <Switch id={`panne-${d.service}`} checked={d.panneSimulee} disabled={panne.isPending} onCheckedChange={(active) => panne.mutate({ service: d.service, active })} />
                  </Field>
                </CardContent>
              </Card>
            ))}
          </div>

          <section className="flex flex-col gap-3">
            <TitreSection
              titre="File de rejeu"
              description="Opérations différées pendant une panne. Elles sont rejouées automatiquement dès qu'un circuit se referme, et toutes les 20 secondes."
              actions={
                <Button variant="outline" disabled={rejeu.isPending || !etat.fileRejeu.length} onClick={() => rejeu.mutate()}>
                  {rejeu.isPending ? <Spinner data-icon="inline-start" /> : <RotateCwIcon data-icon="inline-start" />}
                  Rejouer maintenant
                </Button>
              }
            />
            {!etat.fileRejeu.length ? <EtatVide icone={InboxIcon} titre="La file est vide" description="Aucune opération en attente : tous les services ont répondu." /> : (
              <div className="overflow-x-auto rounded-lg border bg-card">
                <Table>
                  <TableHeader><TableRow><TableHead>Ajoutée à</TableHead><TableHead>Opération</TableHead><TableHead>Intervention</TableHead><TableHead className="text-right">Tentatives</TableHead><TableHead>Dernière erreur</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {etat.fileRejeu.map((x) => (
                      <TableRow key={x.id}>
                        <TableCell className="chiffres">{heureSec(x.ajouteLe)}</TableCell>
                        <TableCell>{x.libelle}</TableCell>
                        <TableCell className="chiffres">{x.workflowId}</TableCell>
                        <TableCell className="chiffres text-right">{x.tentatives}</TableCell>
                        <TableCell className="text-sm text-muted-foreground whitespace-normal">{x.derniereErreur ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  )
}
