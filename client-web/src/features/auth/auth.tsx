import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { definirSurSessionExpiree, requete } from "@/lib/api"
import { ecrireSession, lireSession, type Session } from "@/lib/session"
import type { Role, Utilisateur } from "@/lib/types"

interface ContexteAuth {
  utilisateur: Utilisateur | null
  connecter: (identifiant: string, motDePasse: string) => Promise<Utilisateur>
  inscrire: (donnees: DonneesInscription) => Promise<{ utilisateur: Utilisateur; identifiant: string }>
  deconnecter: () => Promise<void>
  sessionExpiree: boolean
}

/** Données saisies lors de la création d'un espace patient. */
export interface DonneesInscription {
  prenom: string
  nomFamille: string
  dateNaissance: string
  sexe: "F" | "M"
  service: "CARDIOLOGIE" | "PNEUMOLOGIE" | "GERIATRIE"
  telephone: string
  email: string
  adresse: string
  contactUrgence: { nom: string; telephone: string }
  motDePasse: string
  consentement: boolean
}

interface ReponseSession { jeton: string; jetonRafraichissement: string; expireDans: number; utilisateur: Utilisateur }

const Contexte = createContext<ContexteAuth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => lireSession())
  const [sessionExpiree, setSessionExpiree] = useState(false)
  const client = useQueryClient()

  useEffect(() => {
    definirSurSessionExpiree(() => {
      setSession(null)
      setSessionExpiree(true)
      client.clear()
    })
  }, [client])

  const ouvrirSession = useCallback((d: ReponseSession) => {
    const s: Session = { jeton: d.jeton, jetonRafraichissement: d.jetonRafraichissement, expireA: Date.now() + d.expireDans * 1000, utilisateur: d.utilisateur }
    ecrireSession(s)
    setSessionExpiree(false)
    setSession(s)
    return d.utilisateur
  }, [])

  const connecter = useCallback(async (identifiant: string, motDePasse: string) => {
    return ouvrirSession(await requete<ReponseSession>("/api/auth/login", { methode: "POST", corps: { identifiant, motDePasse } }))
  }, [ouvrirSession])

  const inscrire = useCallback(async (donnees: DonneesInscription) => {
    const d = await requete<ReponseSession & { identifiant: string }>("/api/auth/inscription", { methode: "POST", corps: donnees })
    return { utilisateur: ouvrirSession(d), identifiant: d.identifiant }
  }, [ouvrirSession])

  const deconnecter = useCallback(async () => {
    const s = lireSession()
    ecrireSession(null)
    setSession(null)
    client.clear()
    if (s) await requete("/api/auth/deconnexion", { methode: "POST", corps: { jetonRafraichissement: s.jetonRafraichissement } }).catch(() => {})
  }, [client])

  const valeur = useMemo(() => ({ utilisateur: session?.utilisateur ?? null, connecter, inscrire, deconnecter, sessionExpiree }), [session, connecter, inscrire, deconnecter, sessionExpiree])
  return <Contexte value={valeur}>{children}</Contexte>
}

export function useAuth() {
  const c = use(Contexte)
  if (!c) throw new Error("useAuth hors de AuthProvider")
  return c
}

/** Utilisateur connecté (les pages protégées sont toujours rendues sous RequireAuth). */
export function useUtilisateur(): Utilisateur {
  const { utilisateur } = useAuth()
  if (!utilisateur) throw new Error("Aucun utilisateur connecté")
  return utilisateur
}

export const ACCUEIL_ROLE: Record<Role, string> = {
  PATIENT: "/patient",
  MEDECIN: "/medecin",
  ADMIN: "/admin",
  AMBULANCIER: "/ambulancier",
}

export const LIBELLE_ROLE: Record<Role, string> = {
  PATIENT: "Patient",
  MEDECIN: "Médecin",
  ADMIN: "Administration",
  AMBULANCIER: "Équipe ambulance",
}
