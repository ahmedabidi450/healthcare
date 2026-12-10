import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { heureSec } from "@/lib/format"
import type { Constante } from "@/lib/types"
import { cn } from "@/lib/utils"

type Etat = "normal" | "alerte" | "critique"

/** Seuils d'affichage (valeurs de démonstration, alignés sur la centrale de télémétrie). */
export function etatFc(v: number): Etat {
  if (v === 0 || v > 130 || v < 40) return "critique"
  if (v > 110 || v < 50) return "alerte"
  return "normal"
}
export function etatSpo2(v: number): Etat {
  if (v < 90) return "critique"
  if (v < 93) return "alerte"
  return "normal"
}
export function etatFr(v: number): Etat {
  if (v >= 30 || v <= 8) return "critique"
  if (v >= 25) return "alerte"
  return "normal"
}
export function etatTa(sys: number): Etat {
  if (sys < 90) return "critique"
  if (sys >= 180) return "alerte"
  return "normal"
}
export function etatTemp(t: number): Etat {
  if (t >= 39 || t <= 35) return "alerte"
  return "normal"
}

const COULEUR: Record<Etat, string> = { normal: "text-foreground", alerte: "text-alerte", critique: "text-critique" }

/** Une constante : valeur, unité, état (couleur + libellé pour ne pas dépendre de la couleur seule). */
export function Vital({ libelle, valeur, unite, etat = "normal", taille = "md" }: { libelle: string; valeur: string | number; unite: string; etat?: Etat; taille?: "sm" | "md" }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-xs text-muted-foreground">{libelle}</span>
      <span className="flex items-baseline gap-1">
        <span className={cn("chiffres font-semibold leading-none", taille === "md" ? "text-[1.75rem]" : "text-lg", COULEUR[etat])}>{valeur}</span>
        <span className="text-xs text-muted-foreground">{unite}</span>
      </span>
      {etat !== "normal" && <span className={cn("text-[0.7rem] font-semibold", COULEUR[etat])}>{etat === "critique" ? "Seuil critique" : "Hors norme"}</span>}
    </div>
  )
}

/** Toutes les constantes d'une mesure. */
export function GrilleVitals({ c, taille = "md" }: { c: Constante; taille?: "sm" | "md" }) {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
      <Vital taille={taille} libelle="Fréquence cardiaque" valeur={c.frequenceCardiaque} unite="bpm" etat={etatFc(c.frequenceCardiaque)} />
      <Vital taille={taille} libelle="Saturation SpO₂" valeur={c.spo2} unite="%" etat={etatSpo2(c.spo2)} />
      <Vital taille={taille} libelle="Fréquence respiratoire" valeur={c.frequenceRespiratoire} unite="/min" etat={etatFr(c.frequenceRespiratoire)} />
      <Vital taille={taille} libelle="Tension artérielle" valeur={`${c.tensionSystolique}/${c.tensionDiastolique}`} unite="mmHg" etat={etatTa(c.tensionSystolique)} />
      <Vital taille={taille} libelle="Température" valeur={c.temperature.toFixed(1).replace(".", ",")} unite="°C" etat={etatTemp(c.temperature)} />
    </div>
  )
}

/**
 * Courbes FC et SpO2 en temps réel. Les zones normales sont matérialisées en fond (sarcelle très clair),
 * deux axes pour deux unités ; pas d'animation d'entrée pour un flux continu.
 */
export function GraphiqueConstantes({ donnees, hauteur = 260 }: { donnees: Constante[]; hauteur?: number }) {
  const points = donnees.map((c) => ({ t: new Date(c.horodatage).getTime(), fc: c.frequenceCardiaque, spo2: c.spo2 }))
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-chart-2" />Fréquence cardiaque (bpm, axe gauche)</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-chart-1" />SpO₂ (%, axe droit)</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-stable-soft" />Zone normale de la FC</span>
      </figcaption>
      <div style={{ height: hauteur }} role="img" aria-label={`Évolution de la fréquence cardiaque et de la saturation sur ${points.length} mesures`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <ReferenceArea yAxisId="fc" y1={50} y2={110} fill="var(--stable-soft)" fillOpacity={0.7} />
            <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(t) => heureSec(t).slice(0, 5)} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" minTickGap={40} />
            <YAxis yAxisId="fc" domain={[30, 180]} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" width={40} />
            <YAxis yAxisId="spo2" orientation="right" domain={[70, 100]} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" width={36} />
            <Tooltip
              labelFormatter={(t) => heureSec(Number(t))}
              formatter={(v, nom) => (nom === "fc" ? [`${v} bpm`, "FC"] : [`${v} %`, "SpO₂"])}
              contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }}
            />
            <Line yAxisId="fc" type="monotone" dataKey="fc" stroke="var(--chart-2)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line yAxisId="spo2" type="monotone" dataKey="spo2" stroke="var(--chart-1)" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  )
}
