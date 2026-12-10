import { useState } from "react"
import { useFieldArray, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery } from "@tanstack/react-query"
import { BadgeCheckIcon, PlusIcon, ShieldCheckIcon, ShieldXIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { z } from "zod"
import { EtatChargement } from "@/components/etats"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { EchangeSoap, ErreurSoap } from "@/features/admin/echange-soap"
import { useMedecins } from "@/features/patient/requetes"
import { requete } from "@/lib/api"
import { date, dinars, jourISO, pourcent } from "@/lib/format"
import { appelSoap, listeXml, type ResultatSoap } from "@/lib/soap"
import type { Page, PatientRest } from "@/lib/types"

/** Nomenclature affichée (valeurs FICTIVES, identiques au service SOAP) pour l'estimation avant émission. */
const LETTRES: Record<string, { libelle: string; valeur: number }> = {
  C: { libelle: "Consultation de médecine générale", valeur: 45 },
  CS: { libelle: "Consultation de spécialiste", valeur: 60 },
  K: { libelle: "Acte technique", valeur: 3 },
  B: { libelle: "Acte de biologie", valeur: 0.35 },
  Z: { libelle: "Acte de radiologie", valeur: 2.5 },
  AMI: { libelle: "Soins infirmiers", valeur: 5 },
  FU: { libelle: "Forfait d'urgence", valeur: 150 },
}
const FILIERE: Record<string, string> = { PUBLIQUE: "Filière publique", PRIVEE: "Filière privée", REMBOURSEMENT: "Système de remboursement" }

interface Dossier { identifiantPatient: string; nom: string; dateNaissance: string; codeVignetteCNAM: string; identifiantUniqueCNAM: string; filiere: string; affectionLongueDuree: string; codeALD?: string; dateFinValidite: string; antecedents: string }

function usePatientsAdmin() {
  return useQuery({ queryKey: ["patients-rest"], queryFn: () => requete<Page<PatientRest>>("/api/patients?taille=100").then((p) => p.contenu), staleTime: 60_000 })
}

function ChoixPatient({ id, valeur, surChoix }: { id: string; valeur: string; surChoix: (v: string) => void }) {
  const patients = usePatientsAdmin()
  return (
    <Field>
      <FieldLabel htmlFor={id}>Assuré</FieldLabel>
      <Select value={valeur} onValueChange={surChoix} disabled={!patients.data}>
        <SelectTrigger id={id} className="w-full"><SelectValue placeholder={patients.isPending ? "Chargement des assurés…" : "Choisir un assuré"} /></SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {patients.data?.map((p) => <SelectItem key={p.id} value={p.id}>{p.nom} — {p.id}</SelectItem>)}
          </SelectGroup>
        </SelectContent>
      </Select>
      {patients.isError && <FieldError>Liste des assurés indisponible : {(patients.error as Error).message}</FieldError>}
    </Field>
  )
}

export function PageFacturation() {
  return (
    <>
      <PageHeader
        titre="Assurance CNAM"
        description="Vérification des droits, feuilles de soins certifiées et historique des prises en charge. Chaque action appelle le service SOAP du dossier patient."
      />
      <Tabs defaultValue="droits">
        <TabsList className="flex-wrap">
          <TabsTrigger value="droits">Vérifier les droits</TabsTrigger>
          <TabsTrigger value="feuille">Émettre une feuille de soins</TabsTrigger>
          <TabsTrigger value="historique">Historique et comparaison</TabsTrigger>
        </TabsList>
        <TabsContent value="droits" className="pt-4"><VerificationDroits /></TabsContent>
        <TabsContent value="feuille" className="pt-4"><EmissionFeuille /></TabsContent>
        <TabsContent value="historique" className="pt-4"><Historique /></TabsContent>
      </Tabs>
    </>
  )
}

// ------------------------------------------------------------------ verifierDroitsCNAM
interface Droits { droitsOuverts: string; filiere: string; affectionLongueDuree: string; tauxRemboursement: string; dateFinValidite: string; plafondAnnuelRestant: string; motif: string }

function VerificationDroits() {
  const [patientId, setPatientId] = useState("")
  const [vignetteSaisie, setVignette] = useState<string | null>(null)
  const [acte, setActe] = useState("CS")
  const dossier = useQuery({
    queryKey: ["soap-dossier", patientId],
    queryFn: () => appelSoap<Dossier>("consulterDossier", { identifiantPatient: patientId }),
    enabled: !!patientId,
    retry: false,
  })
  // Code de vignette : celui du dossier, sauf s'il a été modifié à la main (pour tester un refus)
  const vignette = vignetteSaisie ?? dossier.data?.resultat.codeVignetteCNAM ?? ""
  const verification = useMutation({ mutationFn: () => appelSoap<Droits>("verifierDroitsCNAM", { identifiantPatient: patientId, codeVignetteCNAM: vignette, codeActe: acte }) })
  const d = dossier.data?.resultat

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Assuré et acte</CardTitle>
          <CardDescription>Le code de vignette est repris du dossier ; modifiez-le pour tester un refus.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <FieldGroup>
            <ChoixPatient id="droits-patient" valeur={patientId} surChoix={(v) => { setPatientId(v); setVignette(null); verification.reset() }} />
            <Field>
              <FieldLabel htmlFor="vignette">Code de vignette CNAM</FieldLabel>
              <Input id="vignette" value={vignette} onChange={(e) => setVignette(e.target.value)} disabled={!patientId} className="chiffres" autoComplete="off" spellCheck={false} />
            </Field>
            <Field>
              <FieldLabel htmlFor="acte">Acte (lettre-clé)</FieldLabel>
              <Select value={acte} onValueChange={setActe}>
                <SelectTrigger id="acte" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectGroup>{Object.entries(LETTRES).map(([k, l]) => <SelectItem key={k} value={k}>{k} — {l.libelle}</SelectItem>)}</SelectGroup></SelectContent>
              </Select>
            </Field>
          </FieldGroup>
          {dossier.isPending && patientId && <EtatChargement lignes={1} hauteur="h-20" />}
          {dossier.isError && <ErreurSoap erreur={dossier.error} />}
          {d && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-md border bg-muted/40 p-3 text-sm">
              <dt className="text-muted-foreground">Identifiant unique</dt><dd className="chiffres">{d.identifiantUniqueCNAM}</dd>
              <dt className="text-muted-foreground">Filière</dt><dd>{FILIERE[d.filiere]}{d.affectionLongueDuree === "true" ? ` · ALD ${d.codeALD ?? ""}` : ""}</dd>
              <dt className="text-muted-foreground">Fin de validité</dt><dd>{date(d.dateFinValidite)}</dd>
            </dl>
          )}
        </CardContent>
        <CardFooter className="justify-end">
          <Button disabled={!patientId || !vignette || verification.isPending} onClick={() => verification.mutate()}>
            {verification.isPending ? <Spinner data-icon="inline-start" /> : <ShieldCheckIcon data-icon="inline-start" />}
            Vérifier les droits
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Résultat</CardTitle>
          <CardDescription>Opération SOAP verifierDroitsCNAM</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {verification.isIdle && <p className="text-sm text-muted-foreground">Choisissez un assuré et un acte, puis lancez la vérification.</p>}
          {verification.isError && <ErreurSoap erreur={verification.error} />}
          {verification.data && <ResultatDroits r={verification.data} />}
        </CardContent>
      </Card>
    </div>
  )
}

function ResultatDroits({ r }: { r: ResultatSoap<Droits> }) {
  const x = r.resultat
  const ouverts = x.droitsOuverts === "true"
  return (
    <>
      <div className="flex items-center gap-3">
        {ouverts ? <ShieldCheckIcon className="size-8 text-stable" aria-hidden /> : <ShieldXIcon className="size-8 text-critique" aria-hidden />}
        <div className="flex flex-col">
          <span className="text-lg font-semibold">{ouverts ? "Droits ouverts" : "Droits non reconnus"}</span>
          <span className="text-sm text-muted-foreground">{x.motif}</span>
        </div>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">Taux de remboursement</dt><dd className="chiffres text-base font-semibold">{pourcent(x.tauxRemboursement)}</dd>
        <dt className="text-muted-foreground">Filière</dt><dd>{FILIERE[x.filiere]}</dd>
        <dt className="text-muted-foreground">Valable jusqu'au</dt><dd>{date(x.dateFinValidite)}</dd>
        <dt className="text-muted-foreground">Plafond annuel restant</dt><dd className="chiffres">{Number(x.plafondAnnuelRestant) < 0 ? "Sans plafond (ALD)" : dinars(x.plafondAnnuelRestant)}</dd>
      </dl>
      <EchangeSoap operation="verifierDroitsCNAM" xmlRequete={r.xmlRequete} xmlReponse={r.xmlReponse} dureeMs={r.dureeMs} />
    </>
  )
}

// ------------------------------------------------------------------ emettreFeuilleDeSoins
const schemaFeuille = z.object({
  patientId: z.string().min(1, "Choisissez un assuré"),
  matriculeMedecin: z.string().min(1, "Choisissez le médecin prescripteur"),
  dateSoins: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date au format AAAA-MM-JJ"),
  actes: z.array(z.object({
    lettreCle: z.string().min(1),
    coefficient: z.coerce.number({ message: "Coefficient numérique attendu" }).positive("Le coefficient doit être positif").max(1000, "Coefficient trop élevé"),
  })).min(1, "Ajoutez au moins un acte").max(20),
})
type Feuille = z.output<typeof schemaFeuille>
interface FeuilleEmise { numeroFeuille: string; lignes: { ligne: { cotation: string; libelle: string; montant: string } | { cotation: string; libelle: string; montant: string }[] }; montantTotal: string; tauxRemboursement: string; partCNAM: string; partPatient: string; statut: string; dateEmission: string; signature: string }

function EmissionFeuille() {
  const medecins = useMedecins()
  const form = useForm<z.input<typeof schemaFeuille>, unknown, Feuille>({
    resolver: zodResolver(schemaFeuille),
    defaultValues: { patientId: "", matriculeMedecin: "", dateSoins: jourISO(new Date()), actes: [{ lettreCle: "CS", coefficient: 1 }] },
  })
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "actes" })
  const e = form.formState.errors
  const actes = useWatch({ control: form.control, name: "actes" }) ?? []
  const estimation = actes.reduce((s, a) => s + (LETTRES[a.lettreCle]?.valeur ?? 0) * (Number(a.coefficient) || 0), 0)

  const emission = useMutation({
    mutationFn: (v: Feuille) => appelSoap<FeuilleEmise>("emettreFeuilleDeSoins", {
      identifiantPatient: v.patientId, matriculeMedecin: v.matriculeMedecin, actes: { acte: v.actes }, dateSoins: v.dateSoins,
    }),
    onSuccess: (r) => toast.success("Feuille de soins certifiée", { description: `${r.resultat.numeroFeuille} — ${dinars(r.resultat.montantTotal)}` }),
  })
  const verification = useMutation({
    mutationFn: (f: FeuilleEmise) => appelSoap<{ signatureValide: string }>("verifierFeuilleDeSoins", { numeroFeuille: f.numeroFeuille, signature: f.signature }),
  })

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <form onSubmit={form.handleSubmit((v) => { verification.reset(); emission.mutate(v) })} noValidate>
        <Card>
          <CardHeader>
            <CardTitle>Actes réalisés</CardTitle>
            <CardDescription>Cotation en lettres-clés (valeurs de démonstration).</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <FieldGroup>
              <div data-invalid={!!e.patientId}>
                <ChoixPatient id="feuille-patient" valeur={form.watch("patientId")} surChoix={(v) => form.setValue("patientId", v, { shouldValidate: true })} />
                <FieldError errors={[e.patientId]} />
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Field data-invalid={!!e.matriculeMedecin}>
                  <FieldLabel htmlFor="matricule">Médecin</FieldLabel>
                  <Select value={form.watch("matriculeMedecin")} onValueChange={(v) => form.setValue("matriculeMedecin", v, { shouldValidate: true })}>
                    <SelectTrigger id="matricule" className="w-full" aria-invalid={!!e.matriculeMedecin}><SelectValue placeholder="Choisir un médecin…" /></SelectTrigger>
                    <SelectContent><SelectGroup>{medecins.data?.map((m) => <SelectItem key={m.id} value={m.matricule}>{m.nom} — {m.matricule}</SelectItem>)}</SelectGroup></SelectContent>
                  </Select>
                  <FieldError errors={[e.matriculeMedecin]} />
                </Field>
                <Field data-invalid={!!e.dateSoins}>
                  <FieldLabel htmlFor="date-soins">Date des soins</FieldLabel>
                  <Input id="date-soins" type="date" aria-invalid={!!e.dateSoins} {...form.register("dateSoins")} />
                  <FieldError errors={[e.dateSoins]} />
                </Field>
              </div>
            </FieldGroup>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-2 text-sm font-medium">Actes</legend>
              {fields.map((f, i) => (
                <div key={f.id} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-start gap-2">
                  <Select value={actes[i]?.lettreCle} onValueChange={(v) => form.setValue(`actes.${i}.lettreCle`, v)}>
                    <SelectTrigger className="w-full" aria-label={`Lettre-clé de l'acte ${i + 1}`}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectGroup>{Object.entries(LETTRES).map(([k, l]) => <SelectItem key={k} value={k}>{k} — {l.libelle}</SelectItem>)}</SelectGroup></SelectContent>
                  </Select>
                  <div className="flex flex-col gap-1">
                    <Input inputMode="decimal" aria-label={`Coefficient de l'acte ${i + 1}`} aria-invalid={!!e.actes?.[i]?.coefficient} {...form.register(`actes.${i}.coefficient`)} />
                    <FieldError errors={[e.actes?.[i]?.coefficient]} />
                  </div>
                  <Button type="button" variant="ghost" size="icon" disabled={fields.length === 1} onClick={() => remove(i)} aria-label={`Retirer l'acte ${i + 1}`}><Trash2Icon /></Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" className="self-start" disabled={fields.length >= 20} onClick={() => append({ lettreCle: "K", coefficient: 1 })}>
                <PlusIcon data-icon="inline-start" />Ajouter un acte
              </Button>
              <FieldDescription>Montant estimé avant prise en charge : <span className="chiffres font-semibold text-foreground">{dinars(estimation)}</span></FieldDescription>
            </fieldset>
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" disabled={emission.isPending}>
              {emission.isPending && <Spinner data-icon="inline-start" />}
              Émettre la feuille de soins
            </Button>
          </CardFooter>
        </Card>
      </form>

      <Card>
        <CardHeader>
          <CardTitle>Feuille de soins</CardTitle>
          <CardDescription>Opération SOAP emettreFeuilleDeSoins — signée en HMAC-SHA256</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {emission.isIdle && <p className="text-sm text-muted-foreground">La feuille certifiée s'affichera ici après émission.</p>}
          {emission.isError && <ErreurSoap erreur={emission.error} />}
          {emission.data && (() => {
            const f = emission.data.resultat
            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="chiffres text-lg font-semibold">{f.numeroFeuille}</span>
                  <Badge variant="stable"><BadgeCheckIcon />Certifiée</Badge>
                </div>
                <Table>
                  <TableHeader><TableRow><TableHead>Cotation</TableHead><TableHead>Libellé</TableHead><TableHead className="text-right">Montant</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {listeXml(f.lignes.ligne).map((l, i) => (
                      <TableRow key={i}><TableCell className="chiffres">{l.cotation}</TableCell><TableCell>{l.libelle}</TableCell><TableCell className="chiffres text-right">{dinars(l.montant)}</TableCell></TableRow>
                    ))}
                  </TableBody>
                </Table>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                  <dt className="text-muted-foreground">Montant total</dt><dd className="chiffres text-right font-semibold">{dinars(f.montantTotal)}</dd>
                  <dt className="text-muted-foreground">Part CNAM ({pourcent(f.tauxRemboursement)})</dt><dd className="chiffres text-right">{dinars(f.partCNAM)}</dd>
                  <dt className="text-muted-foreground">Part patient</dt><dd className="chiffres text-right">{dinars(f.partPatient)}</dd>
                </dl>
                <div className="flex flex-wrap items-center gap-3 border-t pt-3">
                  <Button variant="outline" size="sm" disabled={verification.isPending} onClick={() => verification.mutate(f)}>
                    {verification.isPending && <Spinner data-icon="inline-start" />}
                    Vérifier la signature
                  </Button>
                  {verification.data && (verification.data.resultat.signatureValide === "true"
                    ? <Badge variant="stable"><BadgeCheckIcon />Signature valide</Badge>
                    : <Badge variant="critique">Signature invalide</Badge>)}
                  {verification.isError && <ErreurSoap erreur={verification.error} />}
                </div>
                <EchangeSoap operation="emettreFeuilleDeSoins" xmlRequete={emission.data.xmlRequete} xmlReponse={emission.data.xmlReponse} dureeMs={emission.data.dureeMs} />
              </>
            )
          })()}
        </CardContent>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ consulterHistorique + comparerPrisesEnCharge
interface ActeCertifie { numeroFeuille: string; date: string; cotation: string; libelle: string; diagnostic: string; matriculeMedecin: string; montant: string; partCNAM: string; statut: string }
interface HistoriqueSoap { nomPatient: string; actes: { acte?: ActeCertifie | ActeCertifie[] } | ""; diagnostics: { diagnostic?: string | string[] } | ""; sejours: { sejour?: { service: string; dateEntree: string; dateSortie: string; motif: string } | { service: string; dateEntree: string; dateSortie: string; motif: string }[] } | ""; totalPartCNAM: string }
interface PriseEnCharge { numeroFeuille: string; date: string; cotation: string; montant: string; tauxRemboursement: string; partCNAM: string; partPatient: string }
interface Comparaison { priseEnCharge1: PriseEnCharge; priseEnCharge2: PriseEnCharge; ecartPartCNAM: string; ecartPartPatient: string; plusAvantageuse: string }

function Historique() {
  const [patientId, setPatientId] = useState("")
  const [debut, setDebut] = useState("")
  const [fin, setFin] = useState("")
  const [selection, setSelection] = useState<string[]>([])
  const historique = useMutation({ mutationFn: () => appelSoap<HistoriqueSoap>("consulterHistorique", { identifiantPatient: patientId, dateDebut: debut || undefined, dateFin: fin || undefined }) })
  const comparaison = useMutation({ mutationFn: () => appelSoap<Comparaison>("comparerPrisesEnCharge", { identifiantPatient: patientId, idPriseEnCharge1: selection[0], idPriseEnCharge2: selection[1] }) })
  const h = historique.data?.resultat
  const actes = h && h.actes ? listeXml(h.actes.acte) : []
  const sejours = h && h.sejours ? listeXml(h.sejours.sejour) : []
  const basculer = (n: string) => setSelection((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n].slice(-2)))

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardContent className="flex flex-col gap-4 md:flex-row md:items-end">
          <div className="md:w-80"><ChoixPatient id="histo-patient" valeur={patientId} surChoix={(v) => { setPatientId(v); setSelection([]); historique.reset(); comparaison.reset() }} /></div>
          <Field className="md:w-44"><FieldLabel htmlFor="debut">Du</FieldLabel><Input id="debut" type="date" value={debut} onChange={(x) => setDebut(x.target.value)} /></Field>
          <Field className="md:w-44"><FieldLabel htmlFor="fin">Au</FieldLabel><Input id="fin" type="date" value={fin} onChange={(x) => setFin(x.target.value)} /></Field>
          <Button disabled={!patientId || historique.isPending} onClick={() => { setSelection([]); comparaison.reset(); historique.mutate() }}>
            {historique.isPending && <Spinner data-icon="inline-start" />}
            Consulter l'historique
          </Button>
        </CardContent>
      </Card>

      {historique.isError && <ErreurSoap erreur={historique.error} />}
      {h && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle>Actes certifiés — {h.nomPatient}</CardTitle>
              <CardDescription>Total remboursé sur la période : <span className="chiffres font-semibold text-foreground">{dinars(h.totalPartCNAM)}</span>. Cochez deux feuilles pour comparer leur prise en charge.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {!actes.length ? <p className="text-sm text-muted-foreground">Aucun acte certifié sur cette période.</p> : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead className="w-10"><span className="sr-only">Sélection</span></TableHead><TableHead>Date</TableHead><TableHead>Feuille</TableHead><TableHead>Cotation</TableHead><TableHead className="text-right">Montant</TableHead><TableHead className="text-right">Part CNAM</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {actes.map((a) => (
                        <TableRow key={a.numeroFeuille} data-state={selection.includes(a.numeroFeuille) ? "selected" : undefined}>
                          <TableCell><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={selection.includes(a.numeroFeuille)} onChange={() => basculer(a.numeroFeuille)} aria-label={`Sélectionner ${a.numeroFeuille}`} /></TableCell>
                          <TableCell className="chiffres">{date(a.date)}</TableCell>
                          <TableCell className="chiffres">{a.numeroFeuille}</TableCell>
                          <TableCell><span className="chiffres">{a.cotation}</span><span className="block text-xs text-muted-foreground">{a.libelle}</span></TableCell>
                          <TableCell className="chiffres text-right">{dinars(a.montant)}</TableCell>
                          <TableCell className="chiffres text-right">{dinars(a.partCNAM)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              <div className="flex justify-end">
                <Button variant="outline" disabled={selection.length !== 2 || comparaison.isPending} onClick={() => comparaison.mutate()}>
                  {comparaison.isPending && <Spinner data-icon="inline-start" />}
                  Comparer les 2 prises en charge
                </Button>
              </div>
              {historique.data && <EchangeSoap operation="consulterHistorique" xmlRequete={historique.data.xmlRequete} xmlReponse={historique.data.xmlReponse} dureeMs={historique.data.dureeMs} />}
            </CardContent>
          </Card>
          <div className="flex flex-col gap-6">
            {(comparaison.data || comparaison.isError) && (
              <Card>
                <CardHeader><CardTitle>Comparaison</CardTitle><CardDescription>Opération SOAP comparerPrisesEnCharge</CardDescription></CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {comparaison.isError && <ErreurSoap erreur={comparaison.error} />}
                  {comparaison.data && (() => {
                    const c = comparaison.data.resultat
                    return (
                      <>
                        <Table>
                          <TableHeader><TableRow><TableHead /><TableHead className="text-right">{c.priseEnCharge1.numeroFeuille}</TableHead><TableHead className="text-right">{c.priseEnCharge2.numeroFeuille}</TableHead></TableRow></TableHeader>
                          <TableBody>
                            {([["Cotation", "cotation"], ["Montant", "montant"], ["Taux", "tauxRemboursement"], ["Part CNAM", "partCNAM"], ["Part patient", "partPatient"]] as const).map(([lib, k]) => (
                              <TableRow key={k}>
                                <TableCell className="text-muted-foreground">{lib}</TableCell>
                                {[c.priseEnCharge1, c.priseEnCharge2].map((p) => (
                                  <TableCell key={p.numeroFeuille} className="chiffres text-right">{k === "cotation" ? p[k] : k === "tauxRemboursement" ? pourcent(p[k]) : dinars(p[k])}</TableCell>
                                ))}
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                        <p className="text-sm">
                          {c.plusAvantageuse === "EQUIVALENTES" ? "Les deux prises en charge laissent le même reste à charge au patient."
                            : <>La plus avantageuse pour le patient est <strong className="chiffres">{c.plusAvantageuse}</strong> (écart de reste à charge : {dinars(c.ecartPartPatient)}).</>}
                        </p>
                        <EchangeSoap operation="comparerPrisesEnCharge" xmlRequete={comparaison.data.xmlRequete} xmlReponse={comparaison.data.xmlReponse} dureeMs={comparaison.data.dureeMs} />
                      </>
                    )
                  })()}
                </CardContent>
              </Card>
            )}
            <Card>
              <CardHeader><CardTitle>Séjours et diagnostics</CardTitle></CardHeader>
              <CardContent className="flex flex-col gap-3 text-sm">
                {!sejours.length ? <p className="text-muted-foreground">Aucun séjour hospitalier sur la période.</p> : sejours.map((s, i) => (
                  <p key={i}><span className="font-medium">{s.motif}</span> — {s.service.toLowerCase()}, du {date(s.dateEntree)} au {date(s.dateSortie)}</p>
                ))}
                <p className="text-muted-foreground">Diagnostics : {h.diagnostics ? listeXml(h.diagnostics.diagnostic).join(", ") || "aucun" : "aucun"}</p>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
      {!h && !historique.isError && !historique.isPending && <p className="text-sm text-muted-foreground">Choisissez un assuré pour afficher ses actes certifiés, ses diagnostics et ses séjours.</p>}
    </div>
  )
}
