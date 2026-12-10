import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2Icon, CircleAlertIcon, InboxIcon, RefreshCwIcon, ShieldCheckIcon } from "lucide-react"
import { EtatChargement, EtatErreur, EtatVide } from "@/components/etats"
import { PageHeader, TitreSection } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useLive } from "@/features/live/live"
import { requete } from "@/lib/api"
import { heure, heureSec } from "@/lib/format"
import { notifierErreur, notifierSucces } from "@/lib/notifier"
import type { Disjoncteur, EtatResilience } from "@/lib/types"
import { toast } from "sonner"

/** Les connexions sortantes de la coordination des urgences, décrites en termes d'exploitation. */
const CONNEXION: Record<Disjoncteur["service"], { nom: string; role: string; effet: string }> = {
  soap: {
    nom: "Caisse d'assurance (CNAM)",
    role: "Vérification des droits et émission des feuilles de soins.",
    effet: "Sans elle, les urgences sont prises en charge normalement ; la couverture passe « à régulariser » et les feuilles de soins sont émises dès le retour de la caisse.",
  },
  rest: {
    nom: "Rendez-vous et ambulances",
    role: "Réservation des consultations d'urgence et engagement des ambulances.",
    effet: "Sans elle, la régulation reprend la main et contacte le SAMU (190).",
  },
  graphql: {
    nom: "Tableau de bord médical",
    role: "Publication des fiches d'intervention auprès des médecins.",
    effet: "Sans elle, les fiches sont conservées et publiées automatiquement dès son retour.",
  },
}

const ETAT: Record<Disjoncteur["etat"], { libelle: string; variante: "stable" | "critique" | "alerte"; aide: string }> = {
  FERME: { libelle: "Opérationnelle", variante: "stable", aide: "Les échanges se déroulent normalement." },
  OUVERT: { libelle: "Suspendue", variante: "critique", aide: "Les échanges sont suspendus pour ne pas ralentir les urgences ; la plateforme fonctionne en mode dégradé." },
  DEMI_OUVERT: { libelle: "Rétablissement", variante: "alerte", aide: "Un échange de contrôle vérifie que la connexion est rétablie." },
}

const OPERATION: Record<string, string> = {
  feuille: "Émission de feuille de soins",
  fiche: "Publication de fiche d'intervention",
  cloture: "Clôture de fiche d'intervention",
}

/** Continuité de service : état des connexions, test de bascule en mode dégradé, synchronisation différée. */
export function PageContinuite() {
  const live = useLive()
  const client = useQueryClient()
  const q = useQuery({ queryKey: ["resilience"], queryFn: () => requete<EtatResilience>("/api/orchestration/resilience"), refetchInterval: 2000 })
  const etat = q.data ?? live.resilience

  const bascule = useMutation({
    mutationFn: ({ service, active }: { service: Disjoncteur["service"]; active: boolean }) =>
      requete<Disjoncteur>(`/api/orchestration/resilience/pannes/${service}`, { methode: "PUT", corps: { active } }),
    onSuccess: (d) => {
      if (d.panneSimulee) toast.warning(`${CONNEXION[d.service].nom} mise hors ligne`, { description: "Test de continuité en cours : les prochaines urgences seront traitées en mode dégradé." })
      else notifierSucces(`${CONNEXION[d.service].nom} remise en ligne`, "La connexion reprendra au prochain échange réussi.")
      void client.invalidateQueries({ queryKey: ["resilience"] })
    },
    onError: (e) => notifierErreur(e, "Test de continuité"),
  })
  const synchro = useMutation({
    mutationFn: () => requete<{ rejoues: number; restants: number }>("/api/orchestration/resilience/rejeu", { methode: "POST" }),
    onSuccess: (r) => {
      if (r.rejoues) notifierSucces(`${r.rejoues} opération${r.rejoues > 1 ? "s" : ""} synchronisée${r.rejoues > 1 ? "s" : ""}`, r.restants ? `${r.restants} encore en attente.` : "Toutes les opérations sont à jour.")
      else toast.info("Synchronisation impossible pour le moment", { description: r.restants ? "La connexion concernée n'est pas encore rétablie. Une nouvelle tentative est faite automatiquement." : "Aucune opération en attente." })
      void client.invalidateQueries({ queryKey: ["resilience"] })
    },
    onError: (e) => notifierErreur(e, "Synchronisation"),
  })

  if (!etat) return q.isError ? <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} contexte="Continuité de service" /> : <EtatChargement lignes={3} hauteur="h-40" />
  const degrade = etat.disjoncteurs.some((d) => d.etat !== "FERME" || d.panneSimulee)

  return (
    <>
      <PageHeader
        titre="Continuité de service"
        description="SahaLink continue de prendre en charge les urgences même si un système partenaire ne répond plus. Testez la bascule en mode dégradé et suivez la synchronisation."
      >
        <div className="pt-1">
          {degrade ? <Badge variant="alerte"><CircleAlertIcon />Mode dégradé actif</Badge> : <Badge variant="stable"><ShieldCheckIcon />Fonctionnement nominal</Badge>}
        </div>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-3">
        {etat.disjoncteurs.map((d) => {
          const c = CONNEXION[d.service]
          return (
            <Card key={d.service}>
              <CardHeader>
                <CardTitle>{c.nom}</CardTitle>
                <CardDescription>{c.role}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-muted-foreground">Connexion</span>
                  <Badge variant={ETAT[d.etat].variante}>{ETAT[d.etat].libelle}{d.etat === "OUVERT" && d.reessaiDansMs > 0 ? ` · nouvel essai dans ${Math.ceil(d.reessaiDansMs / 1000)} s` : ""}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">{ETAT[d.etat].aide}</p>
                <dl className="chiffres grid grid-cols-3 gap-2 text-center text-sm">
                  {([["Échanges", d.stats.appels], ["Réussis", d.stats.succes], ["Différés", d.stats.echecs + d.stats.rejets]] as const).map(([l, v]) => (
                    <div key={l} className="flex flex-col rounded-lg bg-muted px-1 py-2">
                      <dt className="text-[0.7rem] text-muted-foreground">{l}</dt>
                      <dd className="text-lg font-semibold">{v}</dd>
                    </div>
                  ))}
                </dl>
                {d.derniereErreur && <p className="text-xs text-muted-foreground">Dernier incident à {heure(d.derniereErreur.le)}.</p>}
                <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">{c.effet}</p>
                <Field orientation="horizontal" className="justify-between border-t pt-4">
                  <div className="flex flex-col">
                    <FieldLabel htmlFor={`bascule-${d.service}`}>Mettre hors ligne</FieldLabel>
                    <FieldDescription>Test de continuité</FieldDescription>
                  </div>
                  <Switch id={`bascule-${d.service}`} checked={d.panneSimulee} disabled={bascule.isPending} onCheckedChange={(active) => bascule.mutate({ service: d.service, active })} />
                </Field>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <section className="flex flex-col gap-3">
        <TitreSection
          titre="Opérations en attente de synchronisation"
          description="Opérations mises en attente pendant une indisponibilité. Elles sont transmises automatiquement dès le retour du système concerné."
          actions={
            <Button variant="outline" disabled={synchro.isPending || !etat.fileRejeu.length} onClick={() => synchro.mutate()}>
              {synchro.isPending ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}
              Synchroniser maintenant
            </Button>
          }
        />
        {!etat.fileRejeu.length ? (
          <EtatVide compact icone={InboxIcon} titre="Tout est synchronisé" description="Aucune opération en attente." action={<span className="flex items-center gap-1.5 text-sm text-stable"><CheckCircle2Icon className="size-4" aria-hidden />À jour</span>} />
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader><TableRow className="bg-muted/50"><TableHead>Mise en attente à</TableHead><TableHead>Opération</TableHead><TableHead className="text-right">Tentatives</TableHead></TableRow></TableHeader>
              <TableBody>
                {etat.fileRejeu.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell className="chiffres">{heureSec(x.ajouteLe)}</TableCell>
                    <TableCell>{OPERATION[x.type] ?? x.libelle}</TableCell>
                    <TableCell className="chiffres text-right">{x.tentatives}</TableCell>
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
