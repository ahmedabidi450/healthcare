import { useQuery } from "@tanstack/react-query"
import { gql } from "@/lib/graphql"
import type { AlerteGql, Constante, Decision, NiveauAlerte, NiveauRisque, StatutFiche } from "@/lib/types"

export interface PatientResume {
  id: string
  nom: string
  age: number
  sexe: string
  service: { code: string; nom: string }
  pathologies: string[]
  niveauRisque: NiveauRisque
  scoreNews2: number | null
  capteurConnecte: boolean
  derniereConstante: Pick<Constante, "frequenceCardiaque" | "spo2" | "horodatage"> | null
}

export interface FiltrePatients {
  service?: string
  pathologie?: string
  niveauRisque?: NiveauRisque
  recherche?: string
}

const CHAMPS_PATIENT = `id nom age sexe service { code nom } pathologies niveauRisque scoreNews2 capteurConnecte derniereConstante { frequenceCardiaque spo2 horodatage }`

export const usePatients = (filtre: FiltrePatients = {}) =>
  useQuery({
    queryKey: ["patients", filtre],
    queryFn: () => gql<{ patients: PatientResume[] }>(`query Patients($f: FiltrePatients) { patients(filtre: $f) { ${CHAMPS_PATIENT} } }`, { f: filtre }).then((d) => d.patients),
    refetchInterval: 10_000,
  })

export interface Statistiques {
  totalPatients: number
  capteursConnectes: number
  alertesNonAcquittees: number
  fichesOuvertes: number
  parNiveau: { niveau: NiveauRisque; total: number }[]
  parService: { service: string; total: number; aRisqueEleve: number }[]
}

export const useStatistiques = () =>
  useQuery({
    queryKey: ["statistiques"],
    queryFn: () => gql<{ statistiques: Statistiques }>(`{ statistiques { totalPatients capteursConnectes alertesNonAcquittees fichesOuvertes parNiveau { niveau total } parService { service total aRisqueEleve } } }`).then((d) => d.statistiques),
    refetchInterval: 15_000,
  })

export interface DossierPatient extends PatientResume {
  groupeSanguin: string
  codesCIM10: string[]
  antecedents: string
  medecinTraitant: { id: string; nom: string; matricule: string } | null
  traitements: { medicament: string; dosage: string; frequence: string; debut: string }[]
  dernieresConstantes: Constante[]
  alertesRecentes: AlerteGql[]
  historiqueSoins: { id: string; date: string; type: string; libelle: string; service: string | null; medecin: string | null; notes: string | null }[]
  fichesIntervention: FicheResume[]
}

export const useDossier = (id: string) =>
  useQuery({
    queryKey: ["dossier", id],
    queryFn: () =>
      gql<{ patient: DossierPatient | null }>(`query Dossier($id: ID!) { patient(id: $id) {
        ${CHAMPS_PATIENT} groupeSanguin codesCIM10 antecedents
        medecinTraitant { id nom matricule }
        traitements { medicament dosage frequence debut }
        dernieresConstantes(limite: 120) { horodatage frequenceCardiaque spo2 frequenceRespiratoire tensionSystolique tensionDiastolique temperature conscience chute scoreNews2 niveau source }
        alertesRecentes(limite: 8) { id patientId niveau type valeur description horodatage scoreNews2 acquittee }
        historiqueSoins(limite: 12) { id date type libelle service medecin notes }
        fichesIntervention { ${CHAMPS_FICHE} }
      } }`, { id }).then((d) => d.patient),
  })

export interface FicheResume {
  id: string
  correlationId: string
  patientId: string
  patient: { nom: string } | null
  statut: StatutFiche
  creeLe: string
  niveauAlerte: NiveauAlerte
  typeAlerte: string
  scoreNews2: number
  decision: Decision
  couverture: { statut: "OUVERTE" | "A_REGULARISER"; tauxRemboursement: number | null; motif: string | null }
  mission: { id: string; ambulance: string; etaMinutes: number | null } | null
  rendezVous: { id: string; debut: string; medecin: string } | null
  valideePar: string | null
  numeroFeuilleSoins: string | null
  timeline: { etape: string; protocole: string; statut: string; horodatage: string; dureeMs: number | null; detail: string | null }[]
}

const CHAMPS_FICHE = `id correlationId patientId patient { nom } statut creeLe niveauAlerte typeAlerte scoreNews2 decision
  couverture { statut tauxRemboursement motif } mission { id ambulance etaMinutes } rendezVous { id debut medecin }
  valideePar numeroFeuilleSoins timeline { etape protocole statut horodatage dureeMs detail }`

export const useFiches = (statut?: StatutFiche) =>
  useQuery({
    queryKey: ["fiches", statut ?? "toutes"],
    queryFn: () => gql<{ fichesIntervention: FicheResume[] }>(`query Fiches($s: StatutFiche) { fichesIntervention(statut: $s, limite: 100) { ${CHAMPS_FICHE} } }`, { s: statut }).then((d) => d.fichesIntervention),
  })

/** Toutes les fiches (historique de 30 jours et plus) pour les indicateurs et graphiques. */
export const useToutesFiches = () =>
  useQuery({
    queryKey: ["fiches", "toutes", 200],
    queryFn: () => gql<{ fichesIntervention: FicheResume[] }>(`{ fichesIntervention(limite: 200) { ${CHAMPS_FICHE} } }`).then((d) => d.fichesIntervention),
    refetchInterval: 30_000,
  })
