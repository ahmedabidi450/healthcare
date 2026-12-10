import { useState } from "react"
import { Link } from "react-router"
import { BellIcon, BellOffIcon, Volume2Icon, VolumeXIcon } from "lucide-react"
import { BadgeNiveau, libelleAlerte } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { useUtilisateur } from "@/features/auth/auth"
import { useLive } from "@/features/live/live"
import { ilYA } from "@/lib/format"
import { cn } from "@/lib/utils"

/** Centre de notifications : dernières alertes reçues en direct, préférence sonore. */
export function CentreNotifications() {
  const u = useUtilisateur()
  const { alertes, son, basculerSon } = useLive()
  const [ouvert, setOuvert] = useState(false)
  const pertinentes = alertes.filter((a) => a.niveau !== "INFO")
  const enAttente = pertinentes.filter((a) => !a.acquittee).length
  const peutOuvrirDossier = u.role === "MEDECIN" || u.role === "ADMIN"

  return (
    <Popover open={ouvert} onOpenChange={setOuvert}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={enAttente ? `Notifications : ${enAttente} alerte${enAttente > 1 ? "s" : ""} en attente` : "Notifications"}>
          <BellIcon />
          {enAttente > 0 && (
            <span className="chiffres absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-critique px-1 text-[0.625rem] leading-4 font-semibold text-white">
              {enAttente > 9 ? "9+" : enAttente}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between px-4 py-3">
          <p className="font-semibold">Notifications</p>
          <Button variant="ghost" size="sm" onClick={basculerSon} aria-pressed={son}>
            {son ? <Volume2Icon data-icon="inline-start" /> : <VolumeXIcon data-icon="inline-start" />}
            {son ? "Son activé" : "Son coupé"}
          </Button>
        </div>
        <Separator />
        {!pertinentes.length ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
            <BellOffIcon className="size-5" aria-hidden />
            Aucune alerte récente. Les dépassements de seuil s'afficheront ici en temps réel.
          </div>
        ) : (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {pertinentes.slice(0, 8).map((a) => {
              const contenu = (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{a.patient ?? "Patient"}</span>
                    <BadgeNiveau niveau={a.niveau} />
                  </div>
                  <p className="text-sm text-muted-foreground">{libelleAlerte(a.type)} · {a.valeur} · {ilYA(a.horodatage)}</p>
                </>
              )
              const classes = cn("flex flex-col gap-1 px-4 py-3", a.acquittee && "opacity-60")
              return (
                <li key={a.id}>
                  {peutOuvrirDossier ? (
                    <Link to={`/medecin/patients/${a.patientId}`} onClick={() => setOuvert(false)} className={cn(classes, "outline-none hover:bg-muted/60 focus-visible:bg-muted")}>{contenu}</Link>
                  ) : <div className={classes}>{contenu}</div>}
                </li>
              )
            })}
          </ul>
        )}
        <Separator />
        <div className="p-2">
          <Button variant="ghost" size="sm" className="w-full" asChild>
            <Link to="/surveillance" onClick={() => setOuvert(false)}>Ouvrir la surveillance en direct</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
