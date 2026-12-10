import { useDeferredValue } from "react"
import { useSearchParams } from "react-router"
import { SearchIcon, XIcon } from "lucide-react"
import { PageHeader } from "@/components/page-header"
import { LIBELLE_SERVICE } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { TableauPatients } from "@/features/medecin/liste-patients"
import { usePatients, type FiltrePatients } from "@/features/medecin/requetes"
import type { NiveauRisque } from "@/lib/types"

const TOUS = "TOUS"

export function PagePatients() {
  // Les filtres vivent dans l'URL : la vue se partage et survit au retour arrière
  const [params, setParams] = useSearchParams()
  const service = params.get("service") ?? TOUS
  const risque = params.get("risque") ?? TOUS
  const pathologie = params.get("pathologie") ?? ""
  const recherche = params.get("q") ?? ""
  const definir = (cle: string, valeur: string) => setParams((p) => {
    const n = new URLSearchParams(p)
    if (!valeur || valeur === TOUS) n.delete(cle)
    else n.set(cle, valeur)
    return n
  }, { replace: true })
  const setService = (v: string) => definir("service", v)
  const setRisque = (v: string) => definir("risque", v)
  const setPathologie = (v: string) => definir("pathologie", v)
  const setRecherche = (v: string) => definir("q", v)
  const filtre: FiltrePatients = {
    service: service === TOUS ? undefined : service,
    niveauRisque: risque === TOUS ? undefined : (risque as NiveauRisque),
    pathologie: useDeferredValue(pathologie.trim()) || undefined,
    recherche: useDeferredValue(recherche.trim()) || undefined,
  }
  const q = usePatients(filtre)
  const actifs = service !== TOUS || risque !== TOUS || pathologie || recherche

  return (
    <>
      <PageHeader titre="Patients" description="Filtrez par service, pathologie ou niveau de risque. Les constantes affichées sont les dernières reçues du capteur." />
      <div className="flex flex-col gap-4 rounded-lg border bg-card p-4">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <Field>
            <FieldLabel htmlFor="recherche">Rechercher</FieldLabel>
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input id="recherche" className="pl-8" placeholder="Nom, identifiant ou code CIM-10…" autoComplete="off" spellCheck={false} value={recherche} onChange={(e) => setRecherche(e.target.value)} />
            </div>
          </Field>
          <Field>
            <FieldLabel htmlFor="pathologie">Pathologie</FieldLabel>
            <Input id="pathologie" placeholder="Par exemple : BPCO, diabète…" autoComplete="off" value={pathologie} onChange={(e) => setPathologie(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="service">Service</FieldLabel>
            <Select value={service} onValueChange={setService}>
              <SelectTrigger id="service" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={TOUS}>Tous les services</SelectItem>
                  {Object.entries(LIBELLE_SERVICE).map(([code, nom]) => <SelectItem key={code} value={code}>{nom}</SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium" id="libelle-risque">Niveau de risque</span>
            <ToggleGroup type="single" variant="outline" size="sm" value={risque} onValueChange={(v) => setRisque(v || TOUS)} aria-labelledby="libelle-risque">
              <ToggleGroupItem value={TOUS}>Tous</ToggleGroupItem>
              <ToggleGroupItem value="ELEVE">Élevé</ToggleGroupItem>
              <ToggleGroupItem value="MOYEN">Moyen</ToggleGroupItem>
              <ToggleGroupItem value="FAIBLE">Faible</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground" role="status">{q.data ? `${q.data.length} patient${q.data.length > 1 ? "s" : ""}` : ""}</span>
            {actifs && (
              <Button variant="ghost" size="sm" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
                <XIcon data-icon="inline-start" />Effacer les filtres
              </Button>
            )}
          </div>
        </div>
      </div>
      <TableauPatients q={q} />
    </>
  )
}
