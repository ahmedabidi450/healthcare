import {
  AmbulanceIcon, CalendarCheckIcon, CalendarDaysIcon, CalendarPlusIcon, FileHeartIcon, HeartPulseIcon, HouseIcon, LayoutDashboardIcon,
  LifeBuoyIcon, ReceiptTextIcon, SirenIcon, SquareActivityIcon, UserRoundIcon, UsersRoundIcon, type LucideIcon,
} from "lucide-react"
import type { Role } from "@/lib/types"

export type Compteur = "alertes" | "interventions"

export interface LienNav {
  libelle: string
  vers: string
  icone: LucideIcon
  exact?: boolean
  compteur?: Compteur
}

export interface GroupeNav {
  titre?: string
  liens: LienNav[]
}

/** Navigation dédiée à chaque rôle. */
export const NAVIGATION: Record<Role, GroupeNav[]> = {
  PATIENT: [
    {
      liens: [
        { libelle: "Accueil", vers: "/patient", icone: HouseIcon, exact: true },
        { libelle: "Mes rendez-vous", vers: "/patient/rendez-vous", icone: CalendarCheckIcon, exact: true },
        { libelle: "Prendre rendez-vous", vers: "/patient/rendez-vous/nouveau", icone: CalendarPlusIcon },
        { libelle: "Ordonnances", vers: "/patient/ordonnances", icone: FileHeartIcon },
        { libelle: "Mon profil", vers: "/patient/profil", icone: UserRoundIcon },
      ],
    },
  ],
  MEDECIN: [
    {
      titre: "Activité",
      liens: [
        { libelle: "Tableau de bord", vers: "/medecin", icone: LayoutDashboardIcon, exact: true },
        { libelle: "Surveillance en direct", vers: "/surveillance", icone: HeartPulseIcon, compteur: "alertes" },
        { libelle: "Interventions", vers: "/interventions", icone: SirenIcon, compteur: "interventions" },
      ],
    },
    {
      titre: "Patients",
      liens: [
        { libelle: "Patients suivis", vers: "/medecin/patients", icone: UsersRoundIcon },
        { libelle: "Mon agenda", vers: "/medecin/agenda", icone: CalendarDaysIcon },
      ],
    },
  ],
  AMBULANCIER: [
    {
      liens: [
        { libelle: "Mes missions", vers: "/ambulancier", icone: AmbulanceIcon, exact: true },
        { libelle: "Surveillance en direct", vers: "/surveillance", icone: HeartPulseIcon, compteur: "alertes" },
      ],
    },
  ],
  ADMIN: [
    {
      titre: "Pilotage",
      liens: [
        { libelle: "Tableau de bord", vers: "/admin", icone: LayoutDashboardIcon, exact: true },
        { libelle: "Interventions", vers: "/interventions", icone: SirenIcon, compteur: "interventions" },
        { libelle: "Surveillance en direct", vers: "/surveillance", icone: HeartPulseIcon, compteur: "alertes" },
      ],
    },
    {
      titre: "Facturation",
      liens: [{ libelle: "Assurance CNAM", vers: "/admin/facturation", icone: ReceiptTextIcon }],
    },
    {
      titre: "Exploitation",
      liens: [
        { libelle: "Exercices d'urgence", vers: "/admin/exercices", icone: SquareActivityIcon },
        { libelle: "Continuité de service", vers: "/admin/continuite", icone: LifeBuoyIcon },
      ],
    },
  ],
}

const ESPACE: Record<Role, { libelle: string; vers: string }> = {
  PATIENT: { libelle: "Espace patient", vers: "/patient" },
  MEDECIN: { libelle: "Espace médecin", vers: "/medecin" },
  ADMIN: { libelle: "Administration", vers: "/admin" },
  AMBULANCIER: { libelle: "Équipage", vers: "/ambulancier" },
}

/** Pages de détail, accessibles depuis une liste mais absentes du menu. */
const DETAILS: { prefixe: string; libelle: string }[] = [
  { prefixe: "/medecin/patients/", libelle: "Dossier patient" },
  { prefixe: "/interventions/", libelle: "Détail de l'intervention" },
]

export interface Miette { libelle: string; vers?: string }

/** Fil d'Ariane : espace > rubrique > page (> détail). */
export function filAriane(role: Role, chemin: string): Miette[] {
  const espace = ESPACE[role]
  const liens = NAVIGATION[role].flatMap((g) => g.liens)
  const miettes: Miette[] = [{ libelle: espace.libelle, vers: espace.vers }]
  const page = liens.find((l) => l.vers === chemin)
    ?? liens.filter((l) => !l.exact && chemin.startsWith(`${l.vers}/`)).sort((a, b) => b.vers.length - a.vers.length)[0]
  if (page && page.vers !== espace.vers) miettes.push({ libelle: page.libelle, vers: page.vers })
  const detail = DETAILS.find((d) => chemin.startsWith(d.prefixe) && chemin.length > d.prefixe.length)
  if (detail && !(page && page.vers === chemin)) miettes.push({ libelle: detail.libelle })
  else if (page?.vers === espace.vers && chemin === espace.vers) miettes.push({ libelle: page.libelle })
  delete miettes[miettes.length - 1].vers
  return miettes
}
