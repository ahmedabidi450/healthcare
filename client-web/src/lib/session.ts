import type { Utilisateur } from "@/lib/types"

export interface Session {
  jeton: string
  jetonRafraichissement: string
  expireA: number
  utilisateur: Utilisateur
}

const CLE = "sahalink.session"

/** Le stockage peut être indisponible (navigation privée, données bloquées) : on retombe sur la mémoire. */
let memoire: Session | null = null

export function lireSession(): Session | null {
  try {
    const brut = sessionStorage.getItem(CLE)
    if (brut) return JSON.parse(brut) as Session
  } catch {
    /* stockage indisponible */
  }
  return memoire
}

export function ecrireSession(s: Session | null) {
  memoire = s
  try {
    if (s) sessionStorage.setItem(CLE, JSON.stringify(s))
    else sessionStorage.removeItem(CLE)
  } catch {
    /* stockage indisponible */
  }
}
