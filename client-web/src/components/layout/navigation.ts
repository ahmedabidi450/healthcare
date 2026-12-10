import {
  ActivityIcon, AmbulanceIcon, CalendarCheckIcon, CalendarPlusIcon, FileHeartIcon, FlaskConicalIcon, HeartPulseIcon, HouseIcon,
  LayoutDashboardIcon, ReceiptTextIcon, ServerCogIcon, ShieldAlertIcon, SirenIcon, UserRoundIcon, UsersRoundIcon, type LucideIcon,
} from "lucide-react"
import type { Role } from "@/lib/types"

export interface LienNav {
  libelle: string
  vers: string
  icone: LucideIcon
  exact?: boolean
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
      liens: [
        { libelle: "Vue d'ensemble", vers: "/medecin", icone: LayoutDashboardIcon, exact: true },
        { libelle: "Patients", vers: "/medecin/patients", icone: UsersRoundIcon },
        { libelle: "Surveillance en direct", vers: "/surveillance", icone: HeartPulseIcon },
        { libelle: "Interventions", vers: "/interventions", icone: SirenIcon },
      ],
    },
  ],
  AMBULANCIER: [
    {
      liens: [
        { libelle: "Mes missions", vers: "/ambulancier", icone: AmbulanceIcon, exact: true },
        { libelle: "Surveillance en direct", vers: "/surveillance", icone: HeartPulseIcon },
      ],
    },
  ],
  ADMIN: [
    {
      titre: "Pilotage",
      liens: [
        { libelle: "État de la plateforme", vers: "/admin", icone: ServerCogIcon, exact: true },
        { libelle: "Surveillance en direct", vers: "/surveillance", icone: ActivityIcon },
        { libelle: "Interventions", vers: "/interventions", icone: SirenIcon },
      ],
    },
    {
      titre: "Facturation",
      liens: [{ libelle: "Assurance CNAM", vers: "/admin/facturation", icone: ReceiptTextIcon }],
    },
    {
      titre: "Démonstration",
      liens: [
        { libelle: "Scénarios patients", vers: "/admin/scenarios", icone: FlaskConicalIcon },
        { libelle: "Pannes et résilience", vers: "/admin/resilience", icone: ShieldAlertIcon },
      ],
    },
  ],
}
