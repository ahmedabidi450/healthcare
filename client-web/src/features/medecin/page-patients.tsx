import { useDeferredValue } from "react"
import { useSearchParams } from "react-router"
import { XIcon } from "lucide-react"
import { PageHeader } from "@/components/page-header"
import { LIBELLE_SERVICE } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { TableauPatients } from "@/features/medecin/liste-patients"
import { usePatients, type FiltrePatients } from "@/features/medecin/requetes"
import type { NiveauRisque } from "@/lib/types"

const TOUS = "TOUS"

export function PagePatients() {
  // Filtres dans l'URL : la vue se partage et survit au retour arrière
  const [params, setParams] = useSearchParams()
  const service = params.get("service") ?? TOUS
  const risque = params.get("risque") ?? TOUS
  const pathologie = params.get("pathologie") ?? ""
  const definir = (cle: string, valeur: string) => setParams((p) => {
    const n = new URLSearchParams(p)
    if (!valeur || valeur === TOUS) n.delete(cle)
    else n.set(cle, valeur)
    return n
  }, { replace: true })
  const filtre: FiltrePatients = {
    service: service === TOUS ? undefined : service,
    niveauRisque: risque === TOUS ? undefined : (risque as NiveauRisque),
    pathologie: useDeferredValue(pathologie.trim()) || undefined,
  }
  const q = usePatients(filtre)
  const actifs = service !== TOUS || risque !== TOUS || pathologie

  return (
    <>
      <PageHeader titre="Patients suivis" description="Patients télésurveillés à domicile, classés par niveau de risque. Les constantes sont celles de la dernière mesure reçue." />
      <TableauPatients
        q={q}
        recherche
        filtres={
          <>
            <Select value={service} onValueChange={(v) => definir("service", v)}>
              <SelectTrigger className="h-9 w-44 bg-card" aria-label="Service"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={TOUS}>Tous les services</SelectItem>
                  {Object.entries(LIBELLE_SERVICE).map(([code, nom]) => <SelectItem key={code} value={code}>{nom}</SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Input value={pathologie} onChange={(e) => definir("pathologie", e.target.value)} placeholder="Pathologie…" aria-label="Filtrer par pathologie" autoComplete="off" className="h-9 w-40 bg-card" />
            <ToggleGroup type="single" variant="outline" size="sm" value={risque} onValueChange={(v) => definir("risque", v || TOUS)} aria-label="Niveau de risque">
              <ToggleGroupItem value={TOUS}>Tous</ToggleGroupItem>
              <ToggleGroupItem value="ELEVE">Élevé</ToggleGroupItem>
              <ToggleGroupItem value="MOYEN">Moyen</ToggleGroupItem>
              <ToggleGroupItem value="FAIBLE">Faible</ToggleGroupItem>
            </ToggleGroup>
            {actifs && <Button variant="ghost" size="sm" onClick={() => setParams(new URLSearchParams(), { replace: true })}><XIcon data-icon="inline-start" />Effacer</Button>}
          </>
        }
      />
    </>
  )
}
