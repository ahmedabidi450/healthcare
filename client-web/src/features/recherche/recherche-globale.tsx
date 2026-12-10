import { useEffect, useState } from "react"
import { useNavigate } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { SearchIcon } from "lucide-react"
import { NAVIGATION } from "@/components/layout/navigation"
import { BadgeRisque } from "@/components/statut"
import { Button } from "@/components/ui/button"
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command"
import { useUtilisateur } from "@/features/auth/auth"
import { gql } from "@/lib/graphql"
import type { NiveauRisque } from "@/lib/types"

interface PatientRecherche { id: string; nom: string; age: number; service: { nom: string }; pathologies: string[]; niveauRisque: NiveauRisque }

/** Recherche globale (Ctrl+K) : patients et pages, pour le personnel soignant et l'administration. */
export function RechercheGlobale() {
  const u = useUtilisateur()
  const [ouvert, setOuvert] = useState(false)
  const naviguer = useNavigate()
  const patients = useQuery({
    queryKey: ["recherche-patients"],
    queryFn: () => gql<{ patients: PatientRecherche[] }>("{ patients { id nom age service { nom } pathologies niveauRisque } }").then((d) => d.patients),
    enabled: ouvert,
    staleTime: 60_000,
  })

  useEffect(() => {
    const raccourci = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOuvert((o) => !o)
      }
    }
    window.addEventListener("keydown", raccourci)
    return () => window.removeEventListener("keydown", raccourci)
  }, [])

  const aller = (chemin: string) => {
    setOuvert(false)
    naviguer(chemin)
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOuvert(true)} className="h-9 w-9 justify-start gap-2 px-0 text-muted-foreground sm:w-64 sm:px-3" aria-label="Rechercher un patient">
        <SearchIcon className="mx-auto sm:mx-0" />
        <span className="hidden flex-1 text-left font-normal sm:inline">Rechercher un patient…</span>
        <kbd className="pointer-events-none hidden rounded border bg-muted px-1.5 text-[0.625rem] font-medium text-muted-foreground sm:inline">Ctrl K</kbd>
      </Button>
      <CommandDialog open={ouvert} onOpenChange={setOuvert} title="Recherche" description="Rechercher un patient ou une page">
        <CommandInput placeholder="Nom, numéro de dossier, pathologie…" />
        <CommandList>
          <CommandEmpty>{patients.isPending ? "Recherche…" : patients.isError ? "Recherche momentanément indisponible." : "Aucun résultat."}</CommandEmpty>
          {patients.data && (
            <CommandGroup heading="Patients">
              {patients.data.map((p) => (
                <CommandItem key={p.id} value={`${p.nom} ${p.id} ${p.pathologies.join(" ")} ${p.service.nom}`} onSelect={() => aller(`/medecin/patients/${p.id}`)}>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">{p.nom}</span>
                    <span className="truncate text-xs text-muted-foreground">{p.age} ans · {p.service.nom} · {p.pathologies.join(", ")}</span>
                  </div>
                  {p.niveauRisque !== "INCONNU" && <BadgeRisque niveau={p.niveauRisque} />}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandSeparator />
          <CommandGroup heading="Aller à">
            {NAVIGATION[u.role].flatMap((g) => g.liens).map((l) => (
              <CommandItem key={l.vers} value={`page ${l.libelle}`} onSelect={() => aller(l.vers)}>
                <l.icone aria-hidden />
                {l.libelle}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  )
}
