import { useQuery } from "@tanstack/react-query"
import { CheckCircle2Icon, ExternalLinkIcon, XCircleIcon } from "lucide-react"
import { EtatChargement, EtatErreur } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { PastilleProtocole } from "@/components/protocol-rail"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { API_URL, requete } from "@/lib/api"
import { heureSec } from "@/lib/format"

interface Sante {
  statut: "OPERATIONNEL" | "DEGRADE"
  horodatage: string
  authentification: string
  services: { cle: string; service: string; protocole: string; statut: "UP" | "DOWN"; latenceMs: number | null; erreur?: string }[]
}
interface Route { chemins: string[]; cible: string; acces: string }

const PROTOCOLE_COURT: Record<string, string> = { rest: "REST", soap: "SOAP", graphql: "GraphQL", grpc: "gRPC", orchestrateur: "SSE", keycloak: "Interne" }

const CONTRATS = [
  { titre: "WSDL du service SOAP", url: "/soap/dossier?wsdl", protocole: "SOAP" },
  { titre: "Schéma XSD (dossier & assurance)", url: "/contrats/dossier-assurance.xsd", protocole: "SOAP" },
  { titre: "OpenAPI 3 — Swagger UI", url: "/docs/", protocole: "REST" },
  { titre: "OpenAPI 3 — fichier YAML", url: "/contrats/openapi.yaml", protocole: "REST" },
  { titre: "SDL GraphQL", url: "/schema.graphql", protocole: "GraphQL" },
  { titre: "Contrat Protobuf (.proto)", url: "/contrats/telemetrie.proto", protocole: "gRPC" },
]

export function PagePlateforme() {
  const sante = useQuery({ queryKey: ["sante"], queryFn: () => requete<Sante>("/api/gateway/sante"), refetchInterval: 5000 })
  const routes = useQuery({ queryKey: ["routes"], queryFn: () => requete<Route[]>("/api/gateway/routes"), staleTime: Infinity })

  return (
    <>
      <PageHeader
        titre="État de la plateforme"
        description="Tout passe par l'API Gateway : le client web n'appelle jamais un service directement. État vérifié toutes les 5 secondes."
      >
        {sante.data && (
          <div className="pt-1">
            {sante.data.statut === "OPERATIONNEL" ? <Badge variant="stable"><CheckCircle2Icon />Tous les services répondent</Badge> : <Badge variant="alerte">Fonctionnement dégradé</Badge>}
          </div>
        )}
      </PageHeader>

      {sante.isPending ? <EtatChargement lignes={6} /> : sante.isError ? <EtatErreur erreur={sante.error} reessayer={() => void sante.refetch()} /> : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sante.data.services.map((s) => (
            <li key={s.cle} className="flex items-start justify-between gap-3 rounded-lg border bg-card p-4">
              <div className="flex flex-col gap-1.5">
                <PastilleProtocole protocole={PROTOCOLE_COURT[s.cle] ?? "Interne"} className="self-start" />
                <span className="font-semibold">{s.service}</span>
                <span className="text-sm text-muted-foreground">{s.protocole}{s.latenceMs != null ? ` · ${s.latenceMs} ms` : ""}{s.erreur ? ` · ${s.erreur}` : ""}</span>
              </div>
              {s.statut === "UP"
                ? <span className="flex items-center gap-1 text-sm font-medium text-stable"><CheckCircle2Icon className="size-4" aria-hidden />Opérationnel</span>
                : <span className="flex items-center gap-1 text-sm font-medium text-critique"><XCircleIcon className="size-4" aria-hidden />Injoignable</span>}
            </li>
          ))}
        </ul>
      )}
      {sante.data && <p className="text-xs text-muted-foreground">Dernière vérification à {heureSec(sante.data.horodatage)} · authentification {sante.data.authentification === "keycloak" ? "Keycloak (OpenID Connect)" : "JWT local"}</p>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Table de routage de la Gateway</CardTitle>
            <CardDescription>Chemin public, service cible sur le réseau interne et contrôle d'accès.</CardDescription>
          </CardHeader>
          <CardContent>
            {routes.isPending ? <EtatChargement lignes={5} hauteur="h-8" /> : routes.isError ? <EtatErreur erreur={routes.error} /> : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Chemins</TableHead><TableHead>Service</TableHead><TableHead>Accès</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {routes.data.map((r) => (
                      <TableRow key={r.chemins.join()}>
                        <TableCell className="whitespace-normal"><span className="chiffres text-sm">{r.chemins.join(", ")}</span></TableCell>
                        <TableCell className="text-sm">{r.cible}</TableCell>
                        <TableCell className="text-sm text-muted-foreground whitespace-normal">{r.acces}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Contrats des services</CardTitle>
            <CardDescription>Documentation technique publiée par la Gateway.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y">
              {CONTRATS.map((c) => (
                <li key={c.url}>
                  <a href={`${API_URL}${c.url}`} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 rounded-sm py-2.5 outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50">
                    <span className="flex items-center gap-3"><PastilleProtocole protocole={c.protocole} />{c.titre}</span>
                    <ExternalLinkIcon className="size-4 shrink-0 text-muted-foreground" aria-label="(nouvel onglet)" />
                  </a>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
