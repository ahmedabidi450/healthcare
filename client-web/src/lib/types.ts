export type Role = "PATIENT" | "MEDECIN" | "ADMIN" | "AMBULANCIER"

export interface Utilisateur {
  identifiant: string
  nom: string
  fonction?: string | null
  role: Role
  patientId: string | null
  medecinId: string | null
  ambulanceId: string | null
}

export interface Page<T> {
  contenu: T[]
  page: number
  taille: number
  totalElements: number
  totalPages: number
}

// ------------------------------------------------------------------ REST
export interface Medecin {
  id: string
  matricule: string
  nom: string
  specialite: string
  service: string
}

export interface PatientRest {
  id: string
  nom: string
  dateNaissance: string
  sexe: "F" | "M"
  service: string
  medecinTraitant: Medecin | null
  telephone: string
  email: string
  adresse: string
  contactUrgence: { nom: string; telephone: string }
  misAJourLe: string
}

export interface Ordonnance {
  id: string
  date: string
  prescripteur: string
  medicament: string
  dosage: string
  posologie: string
  renouvelable: boolean
  statut: "ACTIVE" | "TERMINEE"
}

export interface Creneau {
  medecinId: string
  medecin: string
  service: string
  debut: string
  fin: string
}

export interface RendezVous {
  id: string
  patientId: string
  patient: string
  medecinId: string
  medecin: string
  service: string
  debut: string
  fin: string
  motif: string
  statut: "CONFIRME" | "HONORE" | "ANNULE"
  urgence: boolean
}

export type StatutMission = "ENGAGEE" | "SUR_PLACE" | "TRANSPORT" | "ARRIVEE_HOPITAL" | "CLOTUREE"

export interface Mission {
  id: string
  patientId: string
  patient: string
  adresse: string
  motif: string
  priorite: "P1" | "P2"
  ambulanceId: string
  ambulance: string
  equipage: string
  distanceKm: number
  etaMinutes: number
  statut: StatutMission
  correlationId: string | null
  journal: { statut: string; le: string; commentaire: string | null }[]
  creeLe: string
}

export interface Ambulance {
  id: string
  indicatif: string
  type: string
  equipage: string
  base: string
  statut: "DISPONIBLE" | "EN_MISSION"
}

// ------------------------------------------------------------------ GraphQL
export type NiveauRisque = "INCONNU" | "FAIBLE" | "MOYEN" | "ELEVE"
export type NiveauAlerte = "INFO" | "ALERTE" | "CRITIQUE"
export type StatutFiche = "OUVERTE" | "EN_COURS" | "A_VALIDER" | "CLOTUREE"
export type Decision = "SURVEILLANCE" | "RDV_URGENCE" | "AMBULANCE"

export interface Constante {
  horodatage: string
  frequenceCardiaque: number
  spo2: number
  frequenceRespiratoire: number
  tensionSystolique: number
  tensionDiastolique: number
  temperature: number
  conscience?: string
  chute?: boolean
  scoreNews2: number | null
  niveau?: NiveauAlerte | null
  source?: "CAPTEUR" | "SAISIE"
}

export interface AlerteGql {
  id: string
  patientId: string
  niveau: NiveauAlerte
  type: string
  valeur: string
  description: string
  horodatage: string
  scoreNews2: number | null
  acquittee: boolean
}

// ------------------------------------------------------------------ orchestrateur
export type StatutEtape = "EN_COURS" | "SUCCES" | "DEGRADE" | "AVERTISSEMENT" | "IGNORE" | "ECHEC"

export interface Echange {
  operation: string
  requete?: unknown
  reponse?: unknown
  status?: number
}

export interface Etape {
  etape: string
  protocole: string
  statut: StatutEtape
  horodatage: string
  dureeMs: number
  detail: string
  echanges?: Echange[]
  nbEchanges?: number
}

export type StatutWorkflow = "EN_COURS" | "EN_ATTENTE_VALIDATION" | "EN_ATTENTE_CNAM" | "CLOTURE" | "ECHEC"

export interface Workflow {
  id: string
  correlationId: string
  patientId: string
  patient: string
  service: string
  declencheur: "AUTOMATIQUE" | "MANUEL"
  statut: StatutWorkflow
  modeDegrade: boolean
  debut: string
  fin?: string
  dureeMs?: number
  etapes: Etape[]
  alerte: { niveau: NiveauAlerte; type: string; valeur: string; scoreNews2: number } | null
  triage: { score: number; niveauRisque: string; decision: Decision; priorite: string; conduiteATenir: string[]; justification: string } | null
  couverture: { statut: "OUVERTE" | "A_REGULARISER"; filiere?: string; tauxRemboursement?: number; motif?: string } | null
  rendezVous: { id: string; debut: string; medecin: string } | null
  mission: { id: string; ambulance: string; etaMinutes: number; statut: string; distanceKm?: number } | null
  ficheId: string | null
  feuille: { numero: string; montantTotal: number; partCNAM: number; partPatient: number } | null
  valideePar?: string
}

export interface AlerteLive {
  id: string
  patientId: string
  patient?: string
  niveau: NiveauAlerte
  type: string
  valeur: string
  description: string
  horodatage: string
  scoreNews2: number
  acquittee?: boolean
}

export interface MesureLive {
  patientId: string
  capteurId: string
  horodatage: string
  frequenceCardiaque: number
  spo2: number
  frequenceRespiratoire: number
  tensionSystolique: number
  tensionDiastolique: number
  temperature: number
  conscience: string
  chute: boolean
  scoreNews2: number
  niveau: NiveauAlerte | "NIVEAU_INCONNU"
}

export interface Disjoncteur {
  service: "soap" | "rest" | "graphql"
  etat: "FERME" | "OUVERT" | "DEMI_OUVERT"
  panneSimulee: boolean
  seuil: number
  delaiMs: number
  tentatives: number
  echecsConsecutifs: number
  reessaiDansMs: number
  stats: { appels: number; succes: number; echecs: number; rejets: number; nouvellesTentatives: number }
  derniereErreur: { message: string; le: string } | null
}

export interface EtatResilience {
  disjoncteurs: Disjoncteur[]
  fileRejeu: { id: string; workflowId: string; type: string; libelle: string; tentatives: number; ajouteLe: string; derniereErreur: string | null }[]
}
