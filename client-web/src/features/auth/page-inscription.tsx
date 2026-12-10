import { useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { Link, Navigate, useNavigate } from "react-router"
import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowLeftIcon, CalendarCheckIcon, CircleAlertIcon, EyeIcon, EyeOffIcon, FileHeartIcon, ShieldCheckIcon } from "lucide-react"
import { toast } from "sonner"
import { z } from "zod"
import { Logo } from "@/components/layout/app-shell"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ACCUEIL_ROLE, useAuth, type DonneesInscription } from "@/features/auth/auth"
import { AideConnexion, PanneauAccueil } from "@/features/auth/page-connexion"
import { ApiError } from "@/lib/api"
import { lireErreur } from "@/lib/erreurs"

const TEL = /^\+216 ?\d{2} ?\d{3} ?\d{3}$/
const telephone = z.string().trim().regex(TEL, "Format attendu : +216 XX XXX XXX")
const aujourdhui = new Date().toISOString().slice(0, 10)

const schema = z.object({
  prenom: z.string().trim().min(2, "Saisissez votre prénom").max(40),
  nomFamille: z.string().trim().min(2, "Saisissez votre nom").max(40),
  dateNaissance: z.string().min(1, "Saisissez votre date de naissance").refine((d) => d < aujourdhui && d > "1900-01-01", "Date de naissance invalide"),
  sexe: z.enum(["F", "M"], { message: "Indiquez votre sexe" }),
  service: z.enum(["CARDIOLOGIE", "PNEUMOLOGIE", "GERIATRIE"], { message: "Choisissez le service qui vous suit" }),
  telephone,
  email: z.string().trim().email("Adresse e-mail invalide"),
  adresse: z.string().trim().min(5, "Saisissez votre adresse complète").max(200),
  contactNom: z.string().trim().min(2, "Saisissez le nom de la personne à prévenir").max(80),
  contactTelephone: telephone,
  motDePasse: z.string().min(8, "8 caractères minimum").regex(/[A-Za-z]/, "Au moins une lettre").regex(/\d/, "Au moins un chiffre"),
  confirmation: z.string(),
  consentement: z.boolean().refine((v) => v, "Votre accord est nécessaire pour créer votre espace"),
}).refine((v) => v.motDePasse === v.confirmation, { path: ["confirmation"], message: "Les deux mots de passe ne correspondent pas" })
type Valeurs = z.input<typeof schema>

/** Correspondance des champs renvoyés par le serveur vers ceux du formulaire. */
const CHAMP: Record<string, keyof Valeurs> = { "contactUrgence.nom": "contactNom", "contactUrgence.telephone": "contactTelephone" }

const ATOUTS_PATIENT = [
  { icone: CalendarCheckIcon, titre: "Vos rendez-vous en ligne", texte: "Réservez, déplacez ou annulez une consultation à tout moment." },
  { icone: FileHeartIcon, titre: "Vos ordonnances", texte: "Retrouvez vos traitements en cours et vos prescriptions passées." },
  { icone: ShieldCheckIcon, titre: "Vos données protégées", texte: "Seuls vous et votre équipe de soins accédez à votre dossier." },
]

const identifiantPrevu = (prenom: string, nom: string) => {
  const n = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "")
  return n(prenom) && n(nom) ? `${n(prenom)}.${n(nom)}` : ""
}

export function PageInscription() {
  const { utilisateur, inscrire } = useAuth()
  const naviguer = useNavigate()
  const [voirMdp, setVoirMdp] = useState(false)
  const [erreur, setErreur] = useState<{ titre: string; message: string } | null>(null)
  const form = useForm<Valeurs>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { prenom: "", nomFamille: "", dateNaissance: "", telephone: "+216 ", email: "", adresse: "", contactNom: "", contactTelephone: "+216 ", motDePasse: "", confirmation: "", consentement: false },
  })
  const e = form.formState.errors
  const prevu = identifiantPrevu(form.watch("prenom") ?? "", form.watch("nomFamille") ?? "")

  if (utilisateur) return <Navigate to={ACCUEIL_ROLE[utilisateur.role]} replace />

  const soumettre = form.handleSubmit(async (v) => {
    setErreur(null)
    const donnees: DonneesInscription = {
      prenom: v.prenom, nomFamille: v.nomFamille, dateNaissance: v.dateNaissance, sexe: v.sexe!, service: v.service!,
      telephone: v.telephone, email: v.email, adresse: v.adresse, contactUrgence: { nom: v.contactNom, telephone: v.contactTelephone },
      motDePasse: v.motDePasse, consentement: v.consentement,
    }
    try {
      const { identifiant } = await inscrire(donnees)
      toast.success("Votre espace patient est prêt", { description: `Votre identifiant de connexion : ${identifiant}. Conservez-le avec votre mot de passe.`, duration: 12_000 })
      naviguer("/patient", { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && err.details?.length) {
        for (const d of err.details) {
          const champ = CHAMP[d.champ] ?? (d.champ as keyof Valeurs)
          if (champ in form.getValues()) form.setError(champ, { message: d.message })
        }
        setErreur({ titre: "Certaines informations sont à corriger", message: "Vérifiez les champs signalés ci-dessous." })
      } else if (err instanceof ApiError && err.status === 409) {
        form.setError("email", { message: "Un espace existe déjà avec cette adresse" })
        setErreur({ titre: "Vous avez déjà un espace patient", message: "Un compte est déjà associé à cette adresse e-mail. Connectez-vous ou contactez le support pour retrouver vos identifiants." })
      } else setErreur(lireErreur(err, "Création de l'espace patient"))
    }
  })

  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <PanneauAccueil
        titre="Votre santé, suivie avec votre équipe de soins."
        sousTitre="Créez votre espace patient de l'Hôpital Universitaire Nour en quelques minutes."
        atouts={ATOUTS_PATIENT}
      />

      <section className="flex flex-col items-center px-4 py-8 sm:px-8">
        <div className="flex w-full max-w-2xl items-center justify-between gap-2">
          <div className="flex items-center gap-2 lg:invisible">
            <Logo />
            <span className="text-lg font-bold tracking-tight">SahaLink</span>
          </div>
          <Button variant="ghost" size="sm" asChild><Link to="/connexion"><ArrowLeftIcon data-icon="inline-start" />J'ai déjà un compte</Link></Button>
        </div>

        <div className="flex w-full max-w-2xl flex-1 flex-col gap-6 py-8">
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Créer mon espace patient</h1>
            <p className="text-muted-foreground">Ces informations ouvrent votre dossier à l'hôpital. Elles doivent correspondre à votre pièce d'identité.</p>
          </div>

          {erreur && (
            <Alert variant="destructive" aria-live="polite">
              <CircleAlertIcon />
              <AlertTitle>{erreur.titre}</AlertTitle>
              <AlertDescription>
                {erreur.message}
                {erreur.titre === "Vous avez déjà un espace patient" && <Link to="/connexion" className="mt-1 block font-medium underline underline-offset-4">Aller à la connexion</Link>}
              </AlertDescription>
            </Alert>
          )}

          <form onSubmit={soumettre} noValidate className="flex flex-col gap-8">
            <FieldSet>
              <FieldLegend>Identité</FieldLegend>
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!e.prenom}>
                  <FieldLabel htmlFor="prenom">Prénom</FieldLabel>
                  <Input id="prenom" autoComplete="given-name" aria-invalid={!!e.prenom} {...form.register("prenom")} />
                  <FieldError errors={[e.prenom]} />
                </Field>
                <Field data-invalid={!!e.nomFamille}>
                  <FieldLabel htmlFor="nomFamille">Nom</FieldLabel>
                  <Input id="nomFamille" autoComplete="family-name" aria-invalid={!!e.nomFamille} {...form.register("nomFamille")} />
                  <FieldError errors={[e.nomFamille]} />
                </Field>
                <Field data-invalid={!!e.dateNaissance}>
                  <FieldLabel htmlFor="dateNaissance">Date de naissance</FieldLabel>
                  <Input id="dateNaissance" type="date" max={aujourdhui} min="1900-01-01" autoComplete="bday" aria-invalid={!!e.dateNaissance} {...form.register("dateNaissance")} />
                  <FieldError errors={[e.dateNaissance]} />
                </Field>
                <Field data-invalid={!!e.sexe}>
                  <FieldLabel id="libelle-sexe">Sexe</FieldLabel>
                  <Controller control={form.control} name="sexe" render={({ field }) => (
                    <ToggleGroup type="single" variant="outline" value={field.value ?? ""} onValueChange={(v) => v && field.onChange(v)} aria-labelledby="libelle-sexe" className="w-full">
                      <ToggleGroupItem value="F" className="flex-1">Femme</ToggleGroupItem>
                      <ToggleGroupItem value="M" className="flex-1">Homme</ToggleGroupItem>
                    </ToggleGroup>
                  )} />
                  <FieldError errors={[e.sexe]} />
                </Field>
              </FieldGroup>
            </FieldSet>

            <FieldSet>
              <FieldLegend>Coordonnées</FieldLegend>
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!e.telephone}>
                  <FieldLabel htmlFor="telephone">Téléphone mobile</FieldLabel>
                  <Input id="telephone" type="tel" inputMode="tel" autoComplete="tel" aria-invalid={!!e.telephone} {...form.register("telephone")} />
                  <FieldError errors={[e.telephone]} />
                </Field>
                <Field data-invalid={!!e.email}>
                  <FieldLabel htmlFor="email">Adresse e-mail</FieldLabel>
                  <Input id="email" type="email" autoComplete="email" spellCheck={false} aria-invalid={!!e.email} {...form.register("email")} />
                  <FieldError errors={[e.email]} />
                </Field>
                <Field data-invalid={!!e.adresse} className="sm:col-span-2">
                  <FieldLabel htmlFor="adresse">Adresse du domicile</FieldLabel>
                  <Input id="adresse" autoComplete="street-address" placeholder="Rue, numéro, ville" aria-invalid={!!e.adresse} {...form.register("adresse")} />
                  <FieldDescription>Utilisée pour envoyer une ambulance en cas d'urgence.</FieldDescription>
                  <FieldError errors={[e.adresse]} />
                </Field>
              </FieldGroup>
            </FieldSet>

            <FieldSet>
              <FieldLegend>Personne à prévenir</FieldLegend>
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!e.contactNom}>
                  <FieldLabel htmlFor="contactNom">Nom et lien</FieldLabel>
                  <Input id="contactNom" placeholder="Par exemple : Sami Ben Ali (fils)" aria-invalid={!!e.contactNom} {...form.register("contactNom")} />
                  <FieldError errors={[e.contactNom]} />
                </Field>
                <Field data-invalid={!!e.contactTelephone}>
                  <FieldLabel htmlFor="contactTelephone">Téléphone</FieldLabel>
                  <Input id="contactTelephone" type="tel" inputMode="tel" aria-invalid={!!e.contactTelephone} {...form.register("contactTelephone")} />
                  <FieldError errors={[e.contactTelephone]} />
                </Field>
              </FieldGroup>
            </FieldSet>

            <FieldSet>
              <FieldLegend>Suivi médical</FieldLegend>
              <Field data-invalid={!!e.service}>
                <FieldLabel htmlFor="service">Service qui vous suit</FieldLabel>
                <Controller control={form.control} name="service" render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={field.onChange}>
                    <SelectTrigger id="service" className="w-full sm:w-80" aria-invalid={!!e.service} onBlur={field.onBlur}><SelectValue placeholder="Choisissez un service" /></SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="CARDIOLOGIE">Cardiologie</SelectItem>
                        <SelectItem value="PNEUMOLOGIE">Pneumologie</SelectItem>
                        <SelectItem value="GERIATRIE">Gériatrie</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )} />
                <FieldDescription>Votre médecin traitant sera désigné par le service lors de votre première consultation.</FieldDescription>
                <FieldError errors={[e.service]} />
              </Field>
            </FieldSet>

            <FieldSet>
              <FieldLegend>Connexion</FieldLegend>
              {prevu && <FieldDescription>Votre identifiant de connexion sera <span className="font-semibold text-foreground">{prevu}</span> (un chiffre est ajouté s'il est déjà pris).</FieldDescription>}
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!e.motDePasse}>
                  <FieldLabel htmlFor="motDePasse">Mot de passe</FieldLabel>
                  <div className="relative">
                    <Input id="motDePasse" type={voirMdp ? "text" : "password"} autoComplete="new-password" className="pr-10" aria-invalid={!!e.motDePasse} {...form.register("motDePasse")} />
                    <Button type="button" variant="ghost" size="icon-sm" className="absolute top-1/2 right-1.5 -translate-y-1/2" onClick={() => setVoirMdp((x) => !x)} aria-label={voirMdp ? "Masquer le mot de passe" : "Afficher le mot de passe"}>
                      {voirMdp ? <EyeOffIcon /> : <EyeIcon />}
                    </Button>
                  </div>
                  <FieldDescription>8 caractères minimum, dont une lettre et un chiffre.</FieldDescription>
                  <FieldError errors={[e.motDePasse]} />
                </Field>
                <Field data-invalid={!!e.confirmation}>
                  <FieldLabel htmlFor="confirmation">Confirmer le mot de passe</FieldLabel>
                  <Input id="confirmation" type={voirMdp ? "text" : "password"} autoComplete="new-password" aria-invalid={!!e.confirmation} {...form.register("confirmation")} />
                  <FieldError errors={[e.confirmation]} />
                </Field>
              </FieldGroup>
            </FieldSet>

            <Field orientation="horizontal" data-invalid={!!e.consentement} className="items-start rounded-lg border bg-card p-4">
              <Controller control={form.control} name="consentement" render={({ field }) => (
                <Checkbox id="consentement" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} aria-invalid={!!e.consentement} className="mt-0.5" />
              )} />
              <div className="flex flex-col gap-1">
                <FieldLabel htmlFor="consentement" className="font-normal leading-snug">
                  J'accepte que l'Hôpital Universitaire Nour traite mes données de santé pour assurer mon suivi médical, conformément à la loi organique n° 2004-63 sur la protection des données personnelles.
                </FieldLabel>
                <FieldError errors={[e.consentement]} />
              </div>
            </Field>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <AideConnexion libelle="Besoin d'aide ?" />
              <Button type="submit" size="lg" className="h-10 sm:min-w-56" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Spinner data-icon="inline-start" />}
                {form.formState.isSubmitting ? "Création de votre espace…" : "Créer mon espace patient"}
              </Button>
            </div>
          </form>
        </div>
      </section>
    </div>
  )
}
