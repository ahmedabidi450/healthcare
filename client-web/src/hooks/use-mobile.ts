import { useSyncExternalStore } from "react"

const MOBILE_BREAKPOINT = 768
const requete = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`

function abonner(rappel: () => void) {
  const mql = window.matchMedia(requete)
  mql.addEventListener("change", rappel)
  return () => mql.removeEventListener("change", rappel)
}

/** Vrai sous 768 px : la navigation passe alors en panneau coulissant. */
export function useIsMobile() {
  return useSyncExternalStore(abonner, () => window.matchMedia(requete).matches, () => false)
}
