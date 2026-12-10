import { useEffect } from "react"
import { useBlocker } from "react-router"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { z } from "zod"
import { EtatChargement, EtatErreur } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { LIBELLE_SERVICE } from "@/components/statut"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useUtilisateur } from "@/features/auth/auth"
import { usePatient } from "@/features/patient/requetes"
import { ApiError, requete } from "@/lib/api"
import { notifierErreur } from "@/lib/notifier"
import { age, date } from "@/lib/format"
import type { PatientRest } from "@/lib/types"

const TEL = /^\+216 ?\d{2} ?\d{3} ?\d{3}$/
const schema = z.object({
  telephone: z.string().trim().regex(TEL, "Format attendu : +216 XX XXX XXX"),
  email: z.string().trim().email("Adresse e-mail invalide"),
  adresse: z.string().trim().min(5, "Indiquez une adresse complète (5 caractères minimum)").max(200),
  contactUrgence: z.object({
    nom: z.string().trim().min(2, "Indiquez le nom de la personne à prévenir").max(80),
    telephone: z.string().trim().regex(TEL, "Format attendu : +216 XX XXX XXX"),
  }),
})
type Valeurs = z.infer<typeof schema>

export function PageProfil() {
  const u = useUtilisateur()
  const patient = usePatient(u.patientId)
  const client = useQueryClient()
  const form = useForm<Valeurs>({ resolver: zodResolver(schema) })
  const { errors, isDirty } = form.formState
  // Modifications non enregistrées : confirmation avant de quitter la page (navigation interne et onglet)
  const blocage = useBlocker(({ currentLocation, nextLocation }) => isDirty && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (!isDirty) return
    const avertir = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", avertir)
    return () => window.removeEventListener("beforeunload", avertir)
  }, [isDirty])

  useEffect(() => {
    if (patient.data) {
      const p = patient.data
      form.reset({ telephone: p.telephone, email: p.email, adresse: p.adresse, contactUrgence: { ...p.contactUrgence } })
    }
  }, [patient.data, form])

  const enregistrement = useMutation({
    mutationFn: (v: Valeurs) => requete<PatientRest>(`/api/patients/${u.patientId}`, { methode: "PUT", corps: v }),
    onSuccess: (p) => {
      client.setQueryData(["patient-rest", u.patientId], p)
      form.reset({ telephone: p.telephone, email: p.email, adresse: p.adresse, contactUrgence: { ...p.contactUrgence } })
      toast.success("Coordonnées enregistrées")
    },
    onError: (e) => {
      if (e instanceof ApiError && e.details) {
        for (const d of e.details) form.setError(d.champ as keyof Valeurs, { message: d.message })
      }
      notifierErreur(e, "Enregistrement impossible")
    },
  })

  if (patient.isPending) return <EtatChargement lignes={6} />
  if (patient.isError) return <EtatErreur erreur={patient.error} reessayer={() => void patient.refetch()} />
  const p = patient.data

  return (
    <>
      <PageHeader titre="Mon profil" description="Vos coordonnées servent à vous joindre et, en cas d'alerte, à prévenir vos proches et l'équipe d'ambulance." />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <form onSubmit={form.handleSubmit((v) => enregistrement.mutate(v))} noValidate>
          <Card>
            <CardHeader>
              <CardTitle>Coordonnées</CardTitle>
              <CardDescription>Dernière mise à jour le {date(p.misAJourLe)}.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-8">
              <FieldGroup className="grid gap-5 md:grid-cols-2">
                <Field data-invalid={!!errors.telephone}>
                  <FieldLabel htmlFor="telephone">Téléphone</FieldLabel>
                  <Input id="telephone" type="tel" autoComplete="tel" aria-invalid={!!errors.telephone} {...form.register("telephone")} />
                  <FieldError errors={[errors.telephone]} />
                </Field>
                <Field data-invalid={!!errors.email}>
                  <FieldLabel htmlFor="email">E-mail</FieldLabel>
                  <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...form.register("email")} />
                  <FieldError errors={[errors.email]} />
                </Field>
                <Field data-invalid={!!errors.adresse} className="md:col-span-2">
                  <FieldLabel htmlFor="adresse">Adresse du domicile</FieldLabel>
                  <Input id="adresse" autoComplete="street-address" aria-invalid={!!errors.adresse} {...form.register("adresse")} />
                  <FieldDescription>L'ambulance est envoyée à cette adresse en cas d'alerte grave.</FieldDescription>
                  <FieldError errors={[errors.adresse]} />
                </Field>
              </FieldGroup>
              <FieldSet>
                <FieldLegend>Personne à prévenir</FieldLegend>
                <FieldGroup className="grid gap-5 md:grid-cols-2">
                  <Field data-invalid={!!errors.contactUrgence?.nom}>
                    <FieldLabel htmlFor="contact-nom">Nom et lien de parenté</FieldLabel>
                    <Input id="contact-nom" autoComplete="off" aria-invalid={!!errors.contactUrgence?.nom} {...form.register("contactUrgence.nom")} />
                    <FieldError errors={[errors.contactUrgence?.nom]} />
                  </Field>
                  <Field data-invalid={!!errors.contactUrgence?.telephone}>
                    <FieldLabel htmlFor="contact-tel">Téléphone</FieldLabel>
                    <Input id="contact-tel" type="tel" autoComplete="off" aria-invalid={!!errors.contactUrgence?.telephone} {...form.register("contactUrgence.telephone")} />
                    <FieldError errors={[errors.contactUrgence?.telephone]} />
                  </Field>
                </FieldGroup>
              </FieldSet>
            </CardContent>
            <CardFooter className="justify-end gap-2">
              <Button type="button" variant="outline" disabled={!isDirty || enregistrement.isPending} onClick={() => form.reset()}>Annuler les modifications</Button>
              <Button type="submit" disabled={!isDirty || enregistrement.isPending}>
                {enregistrement.isPending && <Spinner data-icon="inline-start" />}
                Enregistrer
              </Button>
            </CardFooter>
          </Card>
        </form>

        <AlertDialog open={blocage.state === "blocked"}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Quitter sans enregistrer ?</AlertDialogTitle>
              <AlertDialogDescription>Vos modifications de coordonnées seront perdues.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => blocage.reset?.()}>Rester sur la page</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => blocage.proceed?.()}>Quitter sans enregistrer</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Card>
          <CardHeader>
            <CardTitle>Dossier administratif</CardTitle>
            <CardDescription>Ces informations sont tenues par l'hôpital. Adressez-vous à l'accueil pour les corriger.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Identifiant</dt><dd className="chiffres font-medium">{p.id}</dd>
              <dt className="text-muted-foreground">Nom</dt><dd className="font-medium">{p.nom}</dd>
              <dt className="text-muted-foreground">Naissance</dt><dd>{date(p.dateNaissance)} ({age(p.dateNaissance)} ans)</dd>
              <dt className="text-muted-foreground">Service</dt><dd>{LIBELLE_SERVICE[p.service]}</dd>
              <dt className="text-muted-foreground">Médecin traitant</dt><dd>{p.medecinTraitant?.nom}</dd>
            </dl>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
