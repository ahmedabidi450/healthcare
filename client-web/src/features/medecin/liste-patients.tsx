import type { ReactNode } from "react"
import { Link, useNavigate } from "react-router"
import type { UseQueryResult } from "@tanstack/react-query"
import { ChevronRightIcon, RadioIcon, UsersRoundIcon } from "lucide-react"
import { EtatChargement, EtatErreur } from "@/components/etats"
import { BadgeRisque } from "@/components/statut"
import { TableauDonnees } from "@/components/tableau-donnees"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { etatFc, etatSpo2 } from "@/components/vitals"
import type { PatientResume } from "@/features/medecin/requetes"
import { ilYA, initiales } from "@/lib/format"
import { cn } from "@/lib/utils"

const COULEUR = { normal: "", alerte: "text-alerte font-semibold", critique: "text-critique font-semibold" }

function Identite({ p }: { p: PatientResume }) {
  return (
    <span className="flex items-center gap-3">
      <Avatar className="size-9">
        <AvatarFallback className="bg-secondary text-xs font-semibold text-secondary-foreground">{initiales(p.nom)}</AvatarFallback>
      </Avatar>
      <span className="flex min-w-0 flex-col">
        <Link to={`/medecin/patients/${p.id}`} className="truncate font-semibold text-foreground outline-none hover:text-primary hover:underline focus-visible:underline">{p.nom}</Link>
        <span className="text-xs text-muted-foreground">{p.age} ans · {p.sexe === "F" ? "Femme" : "Homme"}</span>
      </span>
    </span>
  )
}

const Constante = ({ valeur, etat, unite = "" }: { valeur?: number; etat: keyof typeof COULEUR; unite?: string }) =>
  <span className={cn("chiffres", COULEUR[etat])}>{valeur == null ? "—" : `${valeur}${unite}`}</span>

/** Tableau des patients suivis, trié par risque (ordre clinique renvoyé par le serveur). */
export function TableauPatients({ q, limite, recherche = false, filtres }: { q: UseQueryResult<PatientResume[]>; limite?: number; recherche?: boolean; filtres?: ReactNode }) {
  const naviguer = useNavigate()
  if (q.isPending) return <EtatChargement lignes={limite ?? 8} />
  if (q.isError) return <EtatErreur erreur={q.error} reessayer={() => void q.refetch()} />
  const lignes = limite ? q.data.slice(0, limite) : q.data
  return (
    <TableauDonnees
      libelle="Patients suivis"
      lignes={lignes}
      cle={(p) => p.id}
      parPage={limite ?? 12}
      recherche={recherche ? (p) => `${p.nom} ${p.id} ${p.pathologies.join(" ")} ${p.service.nom}` : undefined}
      placeholderRecherche="Rechercher un patient, une pathologie…"
      filtres={filtres}
      surLigne={(p) => naviguer(`/medecin/patients/${p.id}`)}
      accentuer={(p) => p.niveauRisque === "ELEVE" && "bg-critique-soft/50 hover:bg-critique-soft/80"}
      vide={{ icone: UsersRoundIcon, titre: "Aucun patient ne correspond", description: "Modifiez les filtres pour élargir la recherche." }}
      colonnes={[
        { entete: "Patient", cellule: (p) => <Identite p={p} /> },
        { entete: "Service", cellule: (p) => p.service.nom, masquer: "md" },
        { entete: "Pathologies", cellule: (p) => <span className="line-clamp-1 max-w-56" title={p.pathologies.join(", ")}>{p.pathologies.join(", ")}</span>, masquer: "xl" },
        { entete: "FC", className: "text-right", cellule: (p) => <Constante valeur={p.derniereConstante?.frequenceCardiaque} etat={p.derniereConstante ? etatFc(p.derniereConstante.frequenceCardiaque) : "normal"} /> },
        { entete: "SpO₂", className: "text-right", cellule: (p) => <Constante valeur={p.derniereConstante?.spo2} unite=" %" etat={p.derniereConstante ? etatSpo2(p.derniereConstante.spo2) : "normal"} /> },
        { entete: "Risque", cellule: (p) => <BadgeRisque niveau={p.niveauRisque} score={p.scoreNews2} /> },
        {
          entete: "Dispositif", masquer: "lg",
          cellule: (p) => p.capteurConnecte
            ? <span className="flex items-center gap-1.5 text-sm text-stable"><RadioIcon className="size-3.5" aria-hidden />Connecté{p.derniereConstante ? ` · ${ilYA(p.derniereConstante.horodatage)}` : ""}</span>
            : <span className="text-sm text-muted-foreground">Hors ligne</span>,
        },
      ]}
      actions={(p) => (
        <Button variant="ghost" size="icon-sm" asChild>
          <Link to={`/medecin/patients/${p.id}`} aria-label={`Ouvrir le dossier de ${p.nom}`}><ChevronRightIcon /></Link>
        </Button>
      )}
      carte={(p) => (
        <div className="flex flex-col gap-2">
          <Identite p={p} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="text-muted-foreground">{p.service.nom}</span>
            <span>FC <Constante valeur={p.derniereConstante?.frequenceCardiaque} etat={p.derniereConstante ? etatFc(p.derniereConstante.frequenceCardiaque) : "normal"} /></span>
            <span>SpO₂ <Constante valeur={p.derniereConstante?.spo2} unite=" %" etat={p.derniereConstante ? etatSpo2(p.derniereConstante.spo2) : "normal"} /></span>
          </div>
          <BadgeRisque niveau={p.niveauRisque} score={p.scoreNews2} />
        </div>
      )}
    />
  )
}
