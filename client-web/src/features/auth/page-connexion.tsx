import { useState } from "react"
import { useForm } from "react-hook-form"
import { Link, Navigate, useLocation, useNavigate } from "react-router"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQuery } from "@tanstack/react-query"
import { CircleAlertIcon, EyeIcon, EyeOffIcon, LockKeyholeIcon, ShieldCheckIcon } from "lucide-react"
import { z } from "zod"
import { ImageMedicale } from "@/components/image-medicale"
import { IMAGES } from "@/lib/images"
import { Logo } from "@/components/layout/app-shell"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Spinner } from "@/components/ui/spinner"
import { ACCUEIL_ROLE, LIBELLE_ROLE, useAuth } from "@/features/auth/auth"
import { ApiError, requete } from "@/lib/api"
import { lireErreur } from "@/lib/erreurs"
import type { Role } from "@/lib/types"

const schema = z.object({
  identifiant: z.string().trim().min(1, "Saisissez votre identifiant"),
  motDePasse: z.string().min(1, "Saisissez votre mot de passe"),
})
type Valeurs = z.infer<typeof schema>

interface Compte { identifiant: string; role: Role; nom: string }

/** Accès rapide aux comptes (présentations commerciales) : affiché seulement si VITE_ACCES_RAPIDE=true. */
const ACCES_RAPIDE = import.meta.env.VITE_ACCES_RAPIDE === "true"

/** Photographie de l'établissement (grand écran), partagée par la connexion et l'inscription. */
export function PanneauAccueil({
  legende = "Hôpital Universitaire Nour",
  detail = "Boulevard du 9 Avril 1938, Tunis",
}: { legende?: string; detail?: string }) {
  return (
    <section className="relative hidden overflow-hidden bg-[#12304a] lg:block" aria-label="Hôpital Universitaire Nour">
      <ImageMedicale src={IMAGES.connexion} alt="Hall d'accueil de l'Hôpital Universitaire Nour" icone={null} className="absolute inset-0" />
      <div className="absolute inset-x-0 bottom-0 h-48 bg-linear-to-t from-[#12304a]/85 to-transparent" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-6 p-10 text-white">
        <div className="flex flex-col gap-0.5">
          <span className="text-lg font-semibold">{legende}</span>
          <span className="text-sm text-white/80">{detail}</span>
        </div>
        <span className="text-sm text-white/80">Standard : <span className="chiffres">+216 71 100 100</span></span>
      </div>
    </section>
  )
}

export function PageConnexion() {
  const { utilisateur, connecter, sessionExpiree } = useAuth()
  const naviguer = useNavigate()
  const lieu = useLocation()
  const [voirMdp, setVoirMdp] = useState(false)
  const [erreur, setErreur] = useState<{ titre: string; message: string } | null>(null)
  const form = useForm<Valeurs>({ resolver: zodResolver(schema), defaultValues: { identifiant: "", motDePasse: "" } })
  const comptes = useQuery({ queryKey: ["comptes"], queryFn: () => requete<Compte[]>("/api/auth/comptes-demo"), enabled: ACCES_RAPIDE, staleTime: Infinity, retry: 1 })

  if (utilisateur) return <Navigate to={ACCUEIL_ROLE[utilisateur.role]} replace />

  const soumettre = form.handleSubmit(async (v) => {
    setErreur(null)
    try {
      const u = await connecter(v.identifiant, v.motDePasse)
      const depuis = (lieu.state as { depuis?: string } | null)?.depuis
      naviguer(depuis && depuis !== "/" ? depuis : ACCUEIL_ROLE[u.role], { replace: true })
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setErreur({ titre: "Identifiants incorrects", message: "L'identifiant ou le mot de passe est incorrect. Vérifiez votre saisie et réessayez." })
      else setErreur(lireErreur(e, "Connexion"))
    }
  })

  return (
    <div className="grid min-h-svh bg-card lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <PanneauAccueil />

      <section className="flex flex-col items-center justify-between px-4 py-8 sm:px-8">
        <div className="flex w-full max-w-sm flex-1 flex-col justify-center gap-7 py-10">
          <div className="flex items-center gap-3">
            <Logo className="size-10" />
            <div className="flex flex-col leading-tight">
              <span className="text-lg font-bold text-[#12304a]">SahaLink</span>
              <span className="text-sm text-muted-foreground">Hôpital Universitaire Nour</span>
            </div>
          </div>
          <div className="flex flex-col gap-1.5 border-t pt-6">
            <h1 className="text-[1.375rem] font-semibold">Connexion à votre espace</h1>
            <p className="text-muted-foreground">Accès réservé aux patients et aux professionnels de l'établissement.</p>
          </div>

          {sessionExpiree && !erreur && (
            <Alert>
              <LockKeyholeIcon />
              <AlertTitle>Votre session a expiré</AlertTitle>
              <AlertDescription>Reconnectez-vous pour reprendre là où vous en étiez.</AlertDescription>
            </Alert>
          )}
          {erreur && (
            <Alert variant="destructive" aria-live="polite">
              <CircleAlertIcon />
              <AlertTitle>{erreur.titre}</AlertTitle>
              <AlertDescription>{erreur.message}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={soumettre} noValidate className="flex flex-col gap-6">
            <FieldGroup>
              <Field data-invalid={!!form.formState.errors.identifiant}>
                <FieldLabel htmlFor="identifiant">Identifiant</FieldLabel>
                <Input id="identifiant" className="h-10" autoComplete="username" spellCheck={false} autoCapitalize="none" autoFocus aria-invalid={!!form.formState.errors.identifiant} {...form.register("identifiant")} />
                <FieldError errors={[form.formState.errors.identifiant]} />
              </Field>
              <Field data-invalid={!!form.formState.errors.motDePasse}>
                <div className="flex items-center justify-between">
                  <FieldLabel htmlFor="motDePasse">Mot de passe</FieldLabel>
                  <AideConnexion libelle="Mot de passe oublié ?" />
                </div>
                <div className="relative">
                  <Input id="motDePasse" type={voirMdp ? "text" : "password"} autoComplete="current-password" className="h-10 pr-10" aria-invalid={!!form.formState.errors.motDePasse} {...form.register("motDePasse")} />
                  <Button type="button" variant="ghost" size="icon-sm" className="absolute top-1/2 right-1.5 -translate-y-1/2" onClick={() => setVoirMdp((v) => !v)} aria-label={voirMdp ? "Masquer le mot de passe" : "Afficher le mot de passe"}>
                    {voirMdp ? <EyeOffIcon /> : <EyeIcon />}
                  </Button>
                </div>
                <FieldError errors={[form.formState.errors.motDePasse]} />
              </Field>
            </FieldGroup>
            <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting && <Spinner data-icon="inline-start" />}
              {form.formState.isSubmitting ? "Connexion…" : "Se connecter"}
            </Button>
          </form>

          <p className="flex items-start gap-2 text-[0.8125rem] text-muted-foreground">
            <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-stable" aria-hidden />
            Connexion chiffrée. Ne communiquez jamais votre mot de passe, y compris au personnel de l'hôpital.
          </p>

          <p className="border-t pt-5 text-sm text-muted-foreground">
            Patient de l'établissement sans compte en ligne ?{" "}
            <Link to="/inscription" className="font-semibold text-primary underline-offset-4 hover:underline">Créer mon espace patient</Link>
          </p>

          {ACCES_RAPIDE && comptes.data && (
            <div className="flex flex-col gap-3 border-t pt-6">
              <p className="text-sm font-semibold">Accès rapide</p>
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {comptes.data.map((c) => (
                  <li key={c.identifiant}>
                    <button type="button" onClick={() => { form.setValue("identifiant", c.identifiant, { shouldValidate: true }); form.setFocus("motDePasse") }}
                      className="flex w-full flex-col items-start rounded-lg border bg-card px-3 py-2 text-left text-sm outline-none transition-colors hover:border-primary/40 hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50">
                      <span className="font-medium">{c.nom}</span>
                      <span className="text-xs text-muted-foreground">{LIBELLE_ROLE[c.role]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <footer className="flex w-full max-w-sm flex-wrap justify-between gap-2 text-xs text-muted-foreground">
          <span>© 2026 Hôpital Universitaire Nour</span>
          <AideConnexion libelle="Besoin d'aide pour vous connecter ?" />
        </footer>
      </section>
    </div>
  )
}

export function AideConnexion({ libelle }: { libelle: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="rounded-sm text-xs font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">{libelle}</button>
      </PopoverTrigger>
      <PopoverContent className="w-72 text-sm">
        <p className="font-semibold">Assistance à la connexion</p>
        <p className="mt-1 text-muted-foreground">
          Vos identifiants sont gérés par le service informatique de l'hôpital. Pour réinitialiser votre mot de passe ou débloquer votre compte,
          contactez le support au <span className="chiffres font-medium text-foreground">+216 71 100 200</span>, du lundi au vendredi de 8 h à 18 h.
        </p>
      </PopoverContent>
    </Popover>
  )
}
