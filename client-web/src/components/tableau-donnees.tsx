/**
 * Tableau de données réutilisable : recherche, filtres, pagination, actions par ligne,
 * et affichage en cartes sur mobile (pas de défilement horizontal sur petit écran).
 */
import { useDeferredValue, useMemo, useState, type ComponentType, type ReactNode } from "react"
import { ChevronLeftIcon, ChevronRightIcon, SearchIcon, SearchXIcon } from "lucide-react"
import { EtatVide } from "@/components/etats"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"

export interface Colonne<T> {
  entete: string
  cellule: (ligne: T) => ReactNode
  className?: string
  /** Colonne masquée sous ce point de rupture (tableau bureau uniquement). */
  masquer?: "md" | "lg" | "xl"
}

const MASQUER = { md: "hidden md:table-cell", lg: "hidden lg:table-cell", xl: "hidden xl:table-cell" }

export function TableauDonnees<T>({
  lignes, colonnes, cle, recherche, placeholderRecherche = "Rechercher…", filtres, parPage = 10, carte, actions,
  vide, surLigne, libelle, accentuer,
}: {
  lignes: T[]
  colonnes: Colonne<T>[]
  cle: (ligne: T) => string
  /** Texte indexé pour la recherche (absent : pas de champ de recherche). */
  recherche?: (ligne: T) => string
  placeholderRecherche?: string
  filtres?: ReactNode
  parPage?: number
  /** Rendu en carte pour les écrans étroits. */
  carte: (ligne: T) => ReactNode
  actions?: (ligne: T) => ReactNode
  vide: { icone: ComponentType; titre: string; description: string; action?: ReactNode }
  surLigne?: (ligne: T) => void
  libelle: string
  accentuer?: (ligne: T) => string | false | undefined
}) {
  const [texte, setTexte] = useState("")
  const [page, setPage] = useState(0)
  const requete = useDeferredValue(texte.trim().toLowerCase())

  const filtrees = useMemo(
    () => (recherche && requete ? lignes.filter((l) => recherche(l).toLowerCase().includes(requete)) : lignes),
    [lignes, recherche, requete],
  )
  const pages = Math.max(1, Math.ceil(filtrees.length / parPage))
  const courante = Math.min(page, pages - 1)
  const visibles = filtrees.slice(courante * parPage, (courante + 1) * parPage)

  return (
    <div className="flex flex-col gap-3">
      {(recherche || filtres) && (
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between">
          {recherche && (
            <div className="relative w-full md:max-w-sm">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={texte}
                onChange={(e) => { setTexte(e.target.value); setPage(0) }}
                placeholder={placeholderRecherche}
                aria-label={placeholderRecherche.replace("…", "")}
                autoComplete="off"
                className="h-9 bg-card pl-9"
              />
            </div>
          )}
          {filtres && <div className="flex flex-wrap items-center gap-2">{filtres}</div>}
        </div>
      )}

      {!lignes.length ? (
        <EtatVide {...vide} />
      ) : !filtrees.length ? (
        <EtatVide icone={SearchXIcon} titre="Aucun résultat" description="Aucun élément ne correspond à votre recherche. Essayez un autre terme." compact />
      ) : (
        <>
          {/* Bureau et tablette */}
          <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
            <Table aria-label={libelle}>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  {colonnes.map((c) => <TableHead key={c.entete} className={cn("h-10 text-xs font-semibold text-muted-foreground", c.className, c.masquer && MASQUER[c.masquer])}>{c.entete}</TableHead>)}
                  {actions && <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibles.map((l) => (
                  <TableRow
                    key={cle(l)}
                    className={cn(surLigne && "cursor-pointer", accentuer?.(l))}
                    onClick={surLigne ? (e) => { if (!(e.target as HTMLElement).closest("a,button,[role=menuitem]")) surLigne(l) } : undefined}
                  >
                    {colonnes.map((c) => <TableCell key={c.entete} className={cn("py-3", c.className, c.masquer && MASQUER[c.masquer])}>{c.cellule(l)}</TableCell>)}
                    {actions && <TableCell className="py-2 text-right">{actions(l)}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {/* Mobile : cartes */}
          <ul className="flex flex-col gap-2 md:hidden" aria-label={libelle}>
            {visibles.map((l) => (
              <li key={cle(l)} className={cn("flex items-start justify-between gap-3 rounded-xl border bg-card p-4", accentuer?.(l))}>
                <div className="min-w-0 flex-1">{carte(l)}</div>
                {actions && <div className="shrink-0">{actions(l)}</div>}
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span role="status">
              {filtrees.length > parPage
                ? `${courante * parPage + 1}–${Math.min((courante + 1) * parPage, filtrees.length)} sur ${filtrees.length}`
                : `${filtrees.length} élément${filtrees.length > 1 ? "s" : ""}`}
            </span>
            {pages > 1 && (
              <nav className="flex items-center gap-1" aria-label="Pagination">
                <Button variant="outline" size="icon-sm" disabled={courante === 0} onClick={() => setPage(courante - 1)} aria-label="Page précédente"><ChevronLeftIcon /></Button>
                <span className="chiffres px-2">Page {courante + 1} / {pages}</span>
                <Button variant="outline" size="icon-sm" disabled={courante + 1 >= pages} onClick={() => setPage(courante + 1)} aria-label="Page suivante"><ChevronRightIcon /></Button>
              </nav>
            )}
          </div>
        </>
      )}
    </div>
  )
}
