/**
 * Client HTTP unique : toutes les requêtes passent par l'API Gateway (VITE_API_URL).
 * Ajoute le jeton, renouvelle la session une fois sur 401, normalise les erreurs.
 */
import { ecrireSession, lireSession, type Session } from "@/lib/session"

export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8080").replace(/\/$/, "")

export class ApiError extends Error {
  status: number
  code: string
  details?: { champ: string; message: string }[]
  correlationId?: string

  constructor(status: number, code: string, message: string, details?: ApiError["details"], correlationId?: string) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
    this.correlationId = correlationId
  }
}

/** Notifié quand la session expire définitivement (retour à la connexion). */
let surSessionExpiree: () => void = () => {}
export function definirSurSessionExpiree(fn: () => void) {
  surSessionExpiree = fn
}

let rafraichissement: Promise<Session | null> | null = null

async function rafraichir(): Promise<Session | null> {
  const s = lireSession()
  if (!s?.jetonRafraichissement) return null
  rafraichissement ??= fetch(`${API_URL}/api/auth/rafraichir`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jetonRafraichissement: s.jetonRafraichissement }),
  })
    .then(async (r) => {
      if (!r.ok) return null
      const d = await r.json()
      const nouvelle: Session = { jeton: d.jeton, jetonRafraichissement: d.jetonRafraichissement, expireA: Date.now() + d.expireDans * 1000, utilisateur: d.utilisateur }
      ecrireSession(nouvelle)
      return nouvelle
    })
    .catch(() => null)
    .finally(() => {
      rafraichissement = null
    })
  return rafraichissement
}

/** Jeton valide (renouvelé s'il expire dans moins d'une minute) : utile pour SSE et WebSocket. */
export async function jetonValide(): Promise<string | null> {
  const s = lireSession()
  if (!s) return null
  if (s.expireA - Date.now() < 60_000) return (await rafraichir())?.jeton ?? null
  return s.jeton
}

export interface OptionsRequete {
  methode?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  corps?: unknown
  texte?: string
  entetes?: Record<string, string>
  signal?: AbortSignal
  brut?: boolean
}

async function envoyer(chemin: string, o: OptionsRequete, jeton: string | null) {
  const entetes: Record<string, string> = { ...o.entetes }
  if (jeton) entetes.authorization = `Bearer ${jeton}`
  let body: BodyInit | undefined
  if (o.texte !== undefined) body = o.texte
  else if (o.corps !== undefined) {
    entetes["content-type"] = "application/json"
    body = JSON.stringify(o.corps)
  }
  try {
    return await fetch(`${API_URL}${chemin}`, { method: o.methode ?? "GET", headers: entetes, body, signal: o.signal })
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e
    throw new ApiError(0, "RESEAU", "La plateforme ne répond pas. Vérifiez que la Gateway est démarrée.")
  }
}

export async function requete<T>(chemin: string, o: OptionsRequete = {}): Promise<T> {
  let r = await envoyer(chemin, o, await jetonValide())
  if (r.status === 401 && lireSession()) {
    const s = await rafraichir()
    if (s) r = await envoyer(chemin, o, s.jeton)
    else {
      ecrireSession(null)
      surSessionExpiree()
    }
  }
  if (o.brut) {
    if (!r.ok && r.status !== 500) throw await erreurDe(r)
    return (await r.text()) as T
  }
  if (!r.ok) throw await erreurDe(r)
  if (r.status === 204) return undefined as T
  return (await r.json()) as T
}

async function erreurDe(r: Response): Promise<ApiError> {
  const corps = await r.json().catch(() => null)
  const e = corps?.erreur
  const message = e?.message ?? (r.status === 502 ? "Le service demandé ne répond pas." : `Erreur ${r.status}`)
  return new ApiError(r.status, e?.code ?? `HTTP_${r.status}`, message, e?.details, e?.correlationId ?? r.headers.get("x-correlation-id") ?? undefined)
}

export const messageErreur = (e: unknown) => (e instanceof Error ? e.message : "Une erreur inattendue est survenue.")
