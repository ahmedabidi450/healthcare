/**
 * Badges d'état cliniques et métier. Le rouge est réservé au CRITIQUE / risque élevé ;
 * chaque badge porte aussi une icône ou un libellé (l'état n'est jamais transmis par la seule couleur).
 */
import { AlertOctagonIcon, AlertTriangleIcon, CheckCircle2Icon, CircleDotIcon, InfoIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import type { Decision, NiveauAlerte, NiveauRisque, StatutEtape, StatutFiche, StatutMission, StatutWorkflow } from "@/lib/types"

export function BadgeNiveau({ niveau }: { niveau: NiveauAlerte | "NIVEAU_INCONNU" | null | undefined }) {
  if (niveau === "CRITIQUE") return <Badge variant="critique"><AlertOctagonIcon />Critique</Badge>
  if (niveau === "ALERTE") return <Badge variant="alerte"><AlertTriangleIcon />Alerte</Badge>
  if (niveau === "INFO") return <Badge variant="info"><InfoIcon />Info</Badge>
  return <Badge variant="stable"><CheckCircle2Icon />Normal</Badge>
}

const RISQUE: Record<NiveauRisque, { libelle: string; variante: "critique" | "alerte" | "stable" | "outline" }> = {
  ELEVE: { libelle: "Risque élevé", variante: "critique" },
  MOYEN: { libelle: "Risque moyen", variante: "alerte" },
  FAIBLE: { libelle: "Risque faible", variante: "stable" },
  INCONNU: { libelle: "Non évalué", variante: "outline" },
}

export function BadgeRisque({ niveau, score }: { niveau: NiveauRisque; score?: number | null }) {
  const r = RISQUE[niveau]
  return (
    <Badge variant={r.variante}>
      {niveau === "ELEVE" ? <AlertOctagonIcon /> : niveau === "MOYEN" ? <AlertTriangleIcon /> : <CircleDotIcon />}
      {r.libelle}
      {score != null && <span className="chiffres opacity-80">· {score}</span>}
    </Badge>
  )
}

export const LIBELLE_DECISION: Record<Decision, string> = {
  AMBULANCE: "Ambulance envoyée",
  RDV_URGENCE: "Consultation d'urgence",
  SURVEILLANCE: "Surveillance à domicile",
}

const WORKFLOW: Record<StatutWorkflow, { libelle: string; variante: "info" | "alerte" | "stable" | "critique" | "secondary" }> = {
  EN_COURS: { libelle: "En cours", variante: "info" },
  EN_ATTENTE_VALIDATION: { libelle: "À valider", variante: "alerte" },
  EN_ATTENTE_CNAM: { libelle: "En attente CNAM", variante: "alerte" },
  CLOTURE: { libelle: "Clôturée", variante: "stable" },
  ECHEC: { libelle: "Échec", variante: "critique" },
}
export const BadgeWorkflow = ({ statut }: { statut: StatutWorkflow }) => <Badge variant={WORKFLOW[statut].variante}>{WORKFLOW[statut].libelle}</Badge>

const FICHE: Record<StatutFiche, { libelle: string; variante: "info" | "alerte" | "stable" }> = {
  OUVERTE: { libelle: "À valider", variante: "alerte" },
  EN_COURS: { libelle: "En cours", variante: "info" },
  A_VALIDER: { libelle: "En attente CNAM", variante: "alerte" },
  CLOTUREE: { libelle: "Clôturée", variante: "stable" },
}
export const BadgeFiche = ({ statut }: { statut: StatutFiche }) => <Badge variant={FICHE[statut].variante}>{FICHE[statut].libelle}</Badge>

export const LIBELLE_MISSION: Record<StatutMission, string> = {
  ENGAGEE: "Engagée",
  SUR_PLACE: "Sur place",
  TRANSPORT: "Transport",
  ARRIVEE_HOPITAL: "À l'hôpital",
  CLOTUREE: "Clôturée",
}
export const BadgeMission = ({ statut }: { statut: StatutMission }) => (
  <Badge variant={statut === "CLOTUREE" ? "secondary" : statut === "ENGAGEE" ? "alerte" : "info"}>{LIBELLE_MISSION[statut]}</Badge>
)

export const LIBELLE_ETAPE: Record<StatutEtape, string> = {
  EN_COURS: "En cours",
  SUCCES: "Terminée",
  DEGRADE: "Différée",
  AVERTISSEMENT: "À régulariser",
  IGNORE: "Sans objet",
  ECHEC: "Interrompue",
}

export const LIBELLE_SERVICE: Record<string, string> = {
  CARDIOLOGIE: "Cardiologie",
  PNEUMOLOGIE: "Pneumologie",
  GERIATRIE: "Gériatrie",
}

export const LIBELLE_TYPE_ALERTE: Record<string, string> = {
  TACHYCARDIE: "Tachycardie",
  BRADYCARDIE: "Bradycardie",
  ARRET_CARDIAQUE: "Arrêt cardiaque",
  DESATURATION: "Désaturation",
  DETRESSE_RESPIRATOIRE: "Détresse respiratoire",
  TACHYPNEE: "Respiration rapide",
  CHUTE: "Chute",
  HYPOTENSION: "Hypotension",
  HYPERTENSION_SEVERE: "Poussée hypertensive",
  HYPERTHERMIE: "Fièvre élevée",
  HYPOTHERMIE: "Hypothermie",
  TROUBLE_CONSCIENCE: "Trouble de conscience",
  CONFUSION: "Confusion",
  DETERIORATION_NEWS2: "Dégradation du score",
  SURVEILLANCE_NEWS2: "Constantes à surveiller",
  EPISODE_MODERE: "Épisode modéré",
  DERIVE_DETECTEE_IA: "Tendance inhabituelle",
  DECLENCHEMENT_MANUEL: "Prise en charge manuelle",
}
export const libelleAlerte = (type: string) => LIBELLE_TYPE_ALERTE[type] ?? type
