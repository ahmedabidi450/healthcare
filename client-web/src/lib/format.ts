const TZ = "Africa/Tunis"

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, ...o })
const fDateHeure = fmt({ weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
const fDate = fmt({ day: "numeric", month: "long", year: "numeric" })
const fDateCourte = fmt({ day: "2-digit", month: "2-digit", year: "numeric" })
const fHeure = fmt({ hour: "2-digit", minute: "2-digit" })
const fHeureSec = fmt({ hour: "2-digit", minute: "2-digit", second: "2-digit" })
const fJour = fmt({ weekday: "long", day: "numeric", month: "long" })
const fMontant = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })
const fRelatif = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" })

const d = (v: string | number | Date) => (v instanceof Date ? v : new Date(v))

export const dateHeure = (v: string | number | Date) => fDateHeure.format(d(v))
export const date = (v: string) => fDate.format(new Date(v.length === 10 ? `${v}T12:00:00Z` : v))
export const dateCourte = (v: string) => fDateCourte.format(new Date(v.length === 10 ? `${v}T12:00:00Z` : v))
export const heure = (v: string | number | Date) => fHeure.format(d(v))
export const heureSec = (v: string | number | Date) => fHeureSec.format(d(v))
export const jour = (v: string | Date) => fJour.format(d(v))
export const jourISO = (v: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d(v))

/** Montant en dinars tunisiens (3 décimales : millimes). */
export const dinars = (v: number | string) => `${fMontant.format(Number(v))} DT`
export const pourcent = (taux: number | string) => `${Math.round(Number(taux) * 100)} %`

export function ilYA(v: string | number | Date) {
  const s = Math.round((d(v).getTime() - Date.now()) / 1000)
  const abs = Math.abs(s)
  if (abs < 45) return "à l'instant"
  if (abs < 3600) return fRelatif.format(Math.round(s / 60), "minute")
  if (abs < 86400) return fRelatif.format(Math.round(s / 3600), "hour")
  return fRelatif.format(Math.round(s / 86400), "day")
}

export const duree = (ms?: number | null) => (ms == null ? "—" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1).replace(".", ",")} s`)

export function age(dateNaissance: string) {
  const n = new Date(`${dateNaissance}T00:00:00Z`)
  const a = new Date()
  let ans = a.getUTCFullYear() - n.getUTCFullYear()
  if (a < new Date(Date.UTC(a.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()))) ans--
  return ans
}

export const initiales = (nom: string) =>
  nom.replace(/^Dr\.?\s+/, "").split(/\s+/).slice(0, 2).map((x) => x[0]?.toUpperCase() ?? "").join("")
