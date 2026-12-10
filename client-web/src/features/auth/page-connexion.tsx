import { useState } from "react"
import { useForm } from "react-hook-form"
import { Navigate, useLocation, useNavigate } from "react-router"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQuery } from "@tanstack/react-query"
import { CircleAlertIcon, EyeIcon, EyeOffIcon, LogInIcon } from "lucide-react"
import { z } from "zod"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { ACCUEIL_ROLE, LIBELLE_ROLE, useAuth } from "@/features/auth/auth"
import { messageErreur, requete } from "@/lib/api"
import type { Role } from "@/lib/types"

const schema = z.object({
  identifiant: z.string().trim().min(1, "Saisissez votre identifiant"),
  motDePasse: z.string().min(1, "Saisissez votre mot de passe"),
})
type Valeurs = z.infer<typeof schema>

interface CompteDemo { identifiant: string; role: Role; nom: string }

export function PageConnexion() {
  const { utilisateur, connecter, sessionExpiree } = useAuth()
  const naviguer = useNavigate()
  const lieu = useLocation()
  const [voirMdp, setVoirMdp] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const form = useForm<Valeurs>({ resolver: zodResolver(schema), defaultValues: { identifiant: "", motDePasse: "" } })
  const comptes = useQuery({ queryKey: ["comptes-demo"], queryFn: () => requete<CompteDemo[]>("/api/auth/comptes-demo"), staleTime: Infinity, retry: 1 })

  if (utilisateur) return <Navigate to={ACCUEIL_ROLE[utilisateur.role]} replace />

  const soumettre = form.handleSubmit(async (v) => {
    setErreur(null)
    try {
      const u = await connecter(v.identifiant, v.motDePasse)
      const depuis = (lieu.state as { depuis?: string } | null)?.depuis
      naviguer(depuis && depuis !== "/" ? depuis : ACCUEIL_ROLE[u.role], { replace: true })
    } catch (e) {
      setErreur(messageErreur(e))
    }
  })

  const choisir = (c: CompteDemo) => {
    form.setValue("identifiant", c.identifiant, { shouldValidate: true })
    form.setFocus("motDePasse")
  }

  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 32 32" className="size-9" aria-hidden>
            <rect width="32" height="32" rx="8" fill="#1d5bd6" />
            <path d="M5 17h5l2.5-6 4 12 3-9 1.8 3H27" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-xl font-bold">SahaLink</span>
        </div>
        <div className="flex max-w-md flex-col gap-5">
          <h1 className="text-[2.5rem] leading-[1.1] font-bold">Du capteur au soignant, en moins de deux secondes.</h1>
          <p className="text-lg text-sidebar-foreground">
            Télésurveillance à domicile, rendez-vous, dossier patient et prise en charge CNAM réunis pour les équipes de l'Hôpital Universitaire Nour.
          </p>
        </div>
        {/* Tracé de constantes : l'image de marque est le signal vital lui-même */}
        <svg viewBox="0 0 600 80" className="w-full text-[#2a4a7f]" aria-hidden>
          <path d="M0 50 H150 l12-30 18 50 14-38 10 18 H330 l12-30 18 50 14-38 10 18 H600" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        <p className="text-xs text-sidebar-foreground/70">Démonstration pédagogique — toutes les données sont fictives.</p>
      </section>

      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="flex w-full max-w-md flex-col gap-8">
          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-semibold">Connexion</h2>
            <p className="text-muted-foreground">Accédez à votre espace avec votre identifiant hospitalier.</p>
          </div>

          {sessionExpiree && !erreur && (
            <Alert>
              <CircleAlertIcon />
              <AlertTitle>Votre session a expiré</AlertTitle>
              <AlertDescription>Reconnectez-vous pour reprendre là où vous en étiez.</AlertDescription>
            </Alert>
          )}
          {erreur && (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertTitle>Connexion refusée</AlertTitle>
              <AlertDescription>{erreur}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={soumettre} noValidate className="flex flex-col gap-6">
            <FieldGroup>
              <Field data-invalid={!!form.formState.errors.identifiant}>
                <FieldLabel htmlFor="identifiant">Identifiant</FieldLabel>
                <Input id="identifiant" autoComplete="username" spellCheck={false} autoCapitalize="none" autoFocus aria-invalid={!!form.formState.errors.identifiant} {...form.register("identifiant")} />
                <FieldError errors={[form.formState.errors.identifiant]} />
              </Field>
              <Field data-invalid={!!form.formState.errors.motDePasse}>
                <FieldLabel htmlFor="motDePasse">Mot de passe</FieldLabel>
                <div className="relative">
                  <Input id="motDePasse" type={voirMdp ? "text" : "password"} autoComplete="current-password" className="pr-10" aria-invalid={!!form.formState.errors.motDePasse} {...form.register("motDePasse")} />
                  <Button type="button" variant="ghost" size="icon-sm" className="absolute top-1/2 right-1 -translate-y-1/2" onClick={() => setVoirMdp((v) => !v)} aria-label={voirMdp ? "Masquer le mot de passe" : "Afficher le mot de passe"}>
                    {voirMdp ? <EyeOffIcon /> : <EyeIcon />}
                  </Button>
                </div>
                <FieldError errors={[form.formState.errors.motDePasse]} />
              </Field>
            </FieldGroup>
            <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? <Spinner data-icon="inline-start" /> : <LogInIcon data-icon="inline-start" />}
              {form.formState.isSubmitting ? "Connexion…" : "Se connecter"}
            </Button>
          </form>

          {comptes.data && (
            <div className="flex flex-col gap-3 border-t pt-6">
              <div className="flex flex-col gap-0.5">
                <h3 className="text-sm font-semibold">Comptes de démonstration</h3>
                <p className="text-sm text-muted-foreground">Choisissez un compte puis saisissez le mot de passe communiqué (par défaut : Demo2026!).</p>
              </div>
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {comptes.data.map((c) => (
                  <li key={c.identifiant}>
                    <button
                      type="button"
                      onClick={() => choisir(c)}
                      className="flex w-full flex-col items-start rounded-md border bg-card px-3 py-2 text-left text-sm outline-none transition-colors hover:border-primary/40 hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="font-medium">{c.nom}</span>
                      <span className="text-xs text-muted-foreground">{LIBELLE_ROLE[c.role]} · {c.identifiant}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
