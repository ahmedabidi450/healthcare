/**
 * Couche temps réel partagée (« notre touche » 7.2) : une seule connexion SSE /flux/alertes par session,
 * relayée par l'orchestrateur depuis les flux gRPC. Fournit alertes, workflows, état de la résilience,
 * bandeau d'urgence et signal sonore.
 */
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/features/auth/auth"
import { useFlux, type EtatFlux } from "@/lib/flux"
import type { AlerteLive, EtatResilience, Workflow } from "@/lib/types"

interface ContexteLive {
  etat: EtatFlux
  alertes: AlerteLive[]
  workflows: Workflow[]
  resilience: EtatResilience | null
  urgences: Workflow[]
  fermerUrgence: (id: string) => void
  son: boolean
  basculerSon: () => void
  marquerAcquittee: (id: string) => void
}

const Contexte = createContext<ContexteLive | null>(null)

/** Signal sonore discret à deux tons (Web Audio, aucune ressource externe). */
function bip() {
  try {
    const ctx = new AudioContext()
    ;[880, 660].forEach((f, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = f
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.22)
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + i * 0.22 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.22 + 0.2)
      o.connect(g).connect(ctx.destination)
      o.start(ctx.currentTime + i * 0.22)
      o.stop(ctx.currentTime + i * 0.22 + 0.21)
    })
    setTimeout(() => void ctx.close(), 800)
  } catch {
    /* audio indisponible */
  }
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const { utilisateur } = useAuth()
  const client = useQueryClient()
  const [alertes, setAlertes] = useState<AlerteLive[]>([])
  const [workflows, setWorkflows] = useState<Map<string, Workflow>>(new Map())
  const [resilience, setResilience] = useState<EtatResilience | null>(null)
  const [urgences, setUrgences] = useState<Workflow[]>([])
  const [son, setSon] = useState(true)
  const refSon = useRef(son)
  useEffect(() => {
    refSon.current = son
  }, [son])
  const derniereInvalidation = useRef(0)

  const actif = utilisateur && utilisateur.role !== "PATIENT"

  const invalider = useCallback(() => {
    // Les listes (fiches, missions, rendez-vous) se rafraîchissent au plus une fois par seconde
    if (Date.now() - derniereInvalidation.current < 1000) return
    derniereInvalidation.current = Date.now()
    void client.invalidateQueries({ predicate: (q) => ["fiches", "missions", "statistiques", "patients", "workflows"].includes(String(q.queryKey[0])) })
  }, [client])

  const etat = useFlux(actif ? "/flux/alertes" : null, {
    instantane: (d) => {
      const s = d as { alertes: AlerteLive[]; workflows: Workflow[]; resilience: EtatResilience }
      setAlertes(s.alertes)
      setWorkflows(new Map(s.workflows.map((w) => [w.id, w])))
      setResilience(s.resilience)
    },
    alerte: (d) => setAlertes((l) => [d as AlerteLive, ...l].slice(0, 100)),
    workflow: (d) => {
      const w = d as Workflow
      setWorkflows((m) => new Map(m).set(w.id, w))
      invalider()
    },
    urgence: (d) => {
      const w = d as Workflow
      setUrgences((l) => [w, ...l.filter((x) => x.patientId !== w.patientId)].slice(0, 3))
      if (refSon.current) bip()
    },
    resilience: (d) => setResilience(d as EtatResilience),
  })

  const fermerUrgence = useCallback((id: string) => setUrgences((l) => l.filter((w) => w.id !== id)), [])
  const basculerSon = useCallback(() => setSon((s) => !s), [])
  const marquerAcquittee = useCallback((id: string) => setAlertes((l) => l.map((a) => (a.id === id ? { ...a, acquittee: true } : a))), [])

  const valeur = useMemo<ContexteLive>(() => ({
    etat,
    alertes,
    workflows: [...workflows.values()].sort((a, b) => b.debut.localeCompare(a.debut)),
    resilience,
    urgences,
    fermerUrgence,
    son,
    basculerSon,
    marquerAcquittee,
  }), [etat, alertes, workflows, resilience, urgences, fermerUrgence, son, basculerSon, marquerAcquittee])

  return <Contexte value={valeur}>{children}</Contexte>
}

export function useLive() {
  const c = use(Contexte)
  if (!c) throw new Error("useLive hors de LiveProvider")
  return c
}
