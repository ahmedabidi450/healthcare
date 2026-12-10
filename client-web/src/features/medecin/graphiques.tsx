/**
 * Graphiques du tableau de bord, calculés à partir des données réelles (fiches d'intervention, patients suivis).
 */
import { useMemo, useState } from "react"
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { CadreGraphique, PastilleLegende } from "@/components/indicateurs"
import type { FicheResume, PatientResume } from "@/features/medecin/requetes"
import { jourISO } from "@/lib/format"

const fCourt = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", day: "numeric", month: "short" })
const COULEURS = { ambulance: "#176b87", rdv: "#0d9488", eleve: "#dc2626", moyen: "#d97706", faible: "#0d9488", inconnu: "#cbd5e1" }
const styleInfobulle = { borderRadius: 10, border: "1px solid var(--border)", fontSize: 12, boxShadow: "0 8px 24px -12px rgb(19 32 58 / 0.25)" }

/** Interventions par jour sur 30 jours, selon la réponse apportée. */
export function GraphiqueInterventions({ fiches, jours = 30 }: { fiches: FicheResume[]; jours?: number }) {
  const [maintenant] = useState(() => Date.now())
  const donnees = useMemo(() => {
    const parJour = new Map<string, { jour: string; ambulance: number; rdv: number }>()
    for (let i = jours - 1; i >= 0; i--) {
      const j = jourISO(new Date(maintenant - i * 86400e3))
      parJour.set(j, { jour: j, ambulance: 0, rdv: 0 })
    }
    for (const f of fiches) {
      const e = parJour.get(jourISO(f.creeLe))
      if (!e) continue
      if (f.decision === "AMBULANCE") e.ambulance++
      else e.rdv++
    }
    return [...parJour.values()]
  }, [fiches, jours, maintenant])
  const total = donnees.reduce((s, d) => s + d.ambulance + d.rdv, 0)
  const ambulances = donnees.reduce((s, d) => s + d.ambulance, 0)

  return (
    <CadreGraphique
      titre="Interventions sur 30 jours"
      description={`${total} prise${total > 1 ? "s" : ""} en charge, dont ${ambulances} avec envoi d'ambulance.`}
      legende={<><PastilleLegende couleur={COULEURS.ambulance} libelle="Ambulance" /><PastilleLegende couleur={COULEURS.rdv} libelle="Consultation d'urgence" /></>}
    >
      <div className="h-56" role="img" aria-label={`Histogramme des interventions quotidiennes sur ${jours} jours : ${total} au total`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={donnees} margin={{ top: 4, right: 4, bottom: 0, left: -24 }} barCategoryGap={3}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="jour" tickFormatter={(j) => fCourt.format(new Date(`${j}T12:00:00Z`))} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" interval={6} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: "var(--muted)" }} contentStyle={styleInfobulle}
              labelFormatter={(j) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
              formatter={(v, n) => [v, n === "ambulance" ? "Ambulance" : "Consultation d'urgence"]} />
            <Bar dataKey="ambulance" stackId="a" fill={COULEURS.ambulance} radius={[0, 0, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="rdv" stackId="a" fill={COULEURS.rdv} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </CadreGraphique>
  )
}

/** Répartition du niveau de risque des patients par service. */
export function GraphiqueRisqueParService({ patients }: { patients: PatientResume[] }) {
  const donnees = useMemo(() => {
    const services = new Map<string, { service: string; eleve: number; moyen: number; faible: number; inconnu: number }>()
    for (const p of patients) {
      const s = services.get(p.service.nom) ?? { service: p.service.nom, eleve: 0, moyen: 0, faible: 0, inconnu: 0 }
      s[p.niveauRisque === "ELEVE" ? "eleve" : p.niveauRisque === "MOYEN" ? "moyen" : p.niveauRisque === "FAIBLE" ? "faible" : "inconnu"]++
      services.set(p.service.nom, s)
    }
    return [...services.values()].sort((a, b) => a.service.localeCompare(b.service))
  }, [patients])

  return (
    <CadreGraphique
      titre="Niveau de risque par service"
      description="Patients télésurveillés, selon leurs dernières constantes."
      legende={<>
        <PastilleLegende couleur={COULEURS.eleve} libelle="Élevé" />
        <PastilleLegende couleur={COULEURS.moyen} libelle="Moyen" />
        <PastilleLegende couleur={COULEURS.faible} libelle="Faible" />
        <PastilleLegende couleur={COULEURS.inconnu} libelle="Non évalué" />
      </>}
    >
      <div className="h-56" role="img" aria-label={donnees.map((d) => `${d.service} : ${d.eleve} à risque élevé, ${d.moyen} moyen, ${d.faible} faible`).join(" ; ")}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={donnees} layout="vertical" margin={{ top: 4, right: 8, bottom: 0, left: 8 }} barCategoryGap={18}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" tickLine={false} />
            <YAxis type="category" dataKey="service" width={92} tick={{ fontSize: 12, fill: "var(--foreground)" }} stroke="var(--border)" tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: "var(--muted)" }} contentStyle={styleInfobulle}
              formatter={(v, n) => [v, { eleve: "Risque élevé", moyen: "Risque moyen", faible: "Risque faible", inconnu: "Non évalué" }[String(n)] ?? n]} />
            <Bar dataKey="eleve" stackId="r" fill={COULEURS.eleve} isAnimationActive={false} />
            <Bar dataKey="moyen" stackId="r" fill={COULEURS.moyen} isAnimationActive={false} />
            <Bar dataKey="faible" stackId="r" fill={COULEURS.faible} isAnimationActive={false} />
            <Bar dataKey="inconnu" stackId="r" fill={COULEURS.inconnu} radius={[0, 3, 3, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </CadreGraphique>
  )
}
