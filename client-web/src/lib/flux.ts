import { useEffect, useRef, useState } from "react"
import { API_URL, jetonValide } from "@/lib/api"

export type EtatFlux = "connexion" | "connecte" | "interrompu"

/**
 * Abonnement à un flux Server-Sent Events de la Gateway (/flux/...).
 * EventSource ne peut pas envoyer d'en-tête : le jeton part en ?token= ; à chaque reconnexion,
 * un jeton frais est redemandé (il peut avoir été renouvelé entre-temps).
 */
export function useFlux(chemin: string | null, gestionnaires: Record<string, (donnees: unknown) => void>): EtatFlux {
  const [etat, setEtat] = useState<EtatFlux>("connexion")
  const refGestionnaires = useRef(gestionnaires)

  useEffect(() => {
    refGestionnaires.current = gestionnaires
  })

  useEffect(() => {
    if (!chemin) return
    let source: EventSource | null = null
    let minuterie: ReturnType<typeof setTimeout> | undefined
    let actif = true

    const ouvrir = async () => {
      const jeton = await jetonValide()
      if (!actif || !jeton) return
      const separateur = chemin.includes("?") ? "&" : "?"
      source = new EventSource(`${API_URL}${chemin}${separateur}token=${encodeURIComponent(jeton)}`)
      source.onopen = () => setEtat("connecte")
      source.onerror = () => {
        setEtat("interrompu")
        source?.close()
        if (actif) minuterie = setTimeout(ouvrir, 3000)
      }
      for (const evenement of Object.keys(refGestionnaires.current)) {
        source.addEventListener(evenement, (e) => {
          try {
            refGestionnaires.current[evenement]?.(JSON.parse((e as MessageEvent).data))
          } catch {
            /* message mal formé : ignoré */
          }
        })
      }
    }
    void ouvrir()
    return () => {
      actif = false
      clearTimeout(minuterie)
      source?.close()
    }
  }, [chemin])

  return chemin ? etat : "interrompu"
}
