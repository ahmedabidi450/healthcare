import { useState } from "react"
import { NavLink, Outlet, useLocation, useNavigate } from "react-router"
import { ChevronsUpDownIcon, LogOutIcon, MenuIcon, UserRoundIcon } from "lucide-react"
import { BanniereUrgence } from "@/components/layout/banniere-urgence"
import { NAVIGATION, titreSection, type Compteur } from "@/components/layout/navigation"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { LIBELLE_ROLE, useAuth, useUtilisateur } from "@/features/auth/auth"
import { CentreNotifications } from "@/features/live/centre-notifications"
import { useLive } from "@/features/live/live"
import { RechercheGlobale } from "@/features/recherche/recherche-globale"
import { initiales } from "@/lib/format"
import { cn } from "@/lib/utils"

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="#1d5bd6" />
      <path d="M5 17h5l2.5-6 4 12 3-9 1.8 3H27" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Etablissement() {
  return (
    <div className="flex items-center gap-3 px-2">
      <Logo />
      <div className="flex min-w-0 flex-col leading-tight">
        <span className="text-[1.05rem] font-bold tracking-tight text-white">SahaLink</span>
        <span className="truncate text-xs text-sidebar-foreground/75">Hôpital Universitaire Nour</span>
      </div>
    </div>
  )
}

function useCompteurs(): Record<Compteur, number> {
  const { alertes, workflows } = useLive()
  return {
    alertes: alertes.filter((a) => a.niveau !== "INFO" && !a.acquittee).length,
    interventions: workflows.filter((w) => w.statut === "EN_ATTENTE_VALIDATION" || w.statut === "EN_ATTENTE_CNAM").length,
  }
}

function NavigationRole({ surNavigation }: { surNavigation?: () => void }) {
  const u = useUtilisateur()
  const compteurs = useCompteurs()
  return (
    <nav aria-label="Navigation principale" className="flex flex-col gap-6">
      {NAVIGATION[u.role].map((g, i) => (
        <div key={i} className="flex flex-col gap-0.5">
          {g.titre && <p className="px-3 pb-1.5 text-[0.7rem] font-semibold tracking-wide text-sidebar-foreground/55">{g.titre}</p>}
          {g.liens.map((l) => {
            const n = l.compteur ? compteurs[l.compteur] : 0
            return (
              <NavLink
                key={l.vers}
                to={l.vers}
                end={l.exact}
                onClick={surNavigation}
                className={({ isActive }) => cn(
                  "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground outline-none transition-colors duration-150 hover:bg-sidebar-accent hover:text-white focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                  isActive && "bg-sidebar-accent font-semibold text-white",
                )}
              >
                {({ isActive }) => (
                  <>
                    <l.icone className={cn("size-[1.125rem] shrink-0 transition-colors", isActive ? "text-[#8fb4ff]" : "text-sidebar-foreground/70 group-hover:text-white")} aria-hidden />
                    <span className="flex-1">{l.libelle}</span>
                    {n > 0 && (
                      <span className={cn("chiffres min-w-5 rounded-full px-1.5 text-center text-[0.7rem] leading-5 font-semibold", l.compteur === "alertes" ? "bg-critique text-white" : "bg-[#f5b544] text-[#3d2a00]")}>
                        {n > 99 ? "99+" : n}
                        <span className="sr-only">{l.compteur === "alertes" ? " alertes en attente" : " interventions à valider"}</span>
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

function CarteUtilisateur() {
  const u = useUtilisateur()
  const { deconnecter } = useAuth()
  const naviguer = useNavigate()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex w-full items-center gap-3 rounded-lg p-2 text-left outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring">
          <Avatar className="size-9">
            <AvatarFallback className="bg-[#23406f] text-xs font-semibold text-white">{initiales(u.nom)}</AvatarFallback>
          </Avatar>
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate text-sm font-semibold text-white">{u.nom}</span>
            <span className="truncate text-xs text-sidebar-foreground/75">{u.fonction ?? LIBELLE_ROLE[u.role]}</span>
          </span>
          <ChevronsUpDownIcon className="size-4 text-sidebar-foreground/60" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-60">
        <DropdownMenuLabel className="flex flex-col">
          <span>{u.nom}</span>
          <span className="text-xs font-normal text-muted-foreground">{u.fonction ?? LIBELLE_ROLE[u.role]}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {u.role === "PATIENT" && (
            <DropdownMenuItem onSelect={() => naviguer("/patient/profil")}><UserRoundIcon />Mon profil</DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={async () => { await deconnecter(); naviguer("/connexion") }}>
            <LogOutIcon />
            Se déconnecter
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ContenuSidebar({ surNavigation }: { surNavigation?: () => void }) {
  return (
    <div className="flex h-full flex-col justify-between gap-6">
      <div className="flex flex-col gap-8">
        <Etablissement />
        <NavigationRole surNavigation={surNavigation} />
      </div>
      <CarteUtilisateur />
    </div>
  )
}

function IndicateurDirect() {
  const { etat } = useLive()
  const texte = etat === "connecte" ? "En direct" : etat === "connexion" ? "Connexion…" : "Reconnexion…"
  return (
    <span className="hidden items-center gap-2 rounded-full border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground md:flex" role="status">
      <span className="relative flex size-2">
        {etat === "connecte" && <span className="absolute inline-flex size-full animate-ping rounded-full bg-stable opacity-60 motion-reduce:hidden" />}
        <span className={cn("relative inline-flex size-2 rounded-full", etat === "connecte" ? "bg-stable" : etat === "connexion" ? "bg-primary" : "bg-alerte")} />
      </span>
      {texte}
    </span>
  )
}

export function AppShell() {
  const [menuOuvert, setMenuOuvert] = useState(false)
  const u = useUtilisateur()
  const lieu = useLocation()
  const personnel = u.role !== "PATIENT"
  const titre = titreSection(u.role, lieu.pathname)

  return (
    <div className="flex min-h-svh">
      <a href="#contenu" className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Aller au contenu
      </a>
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 bg-sidebar px-3 py-5 lg:block">
        <ContenuSidebar />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-background/90 px-4 backdrop-blur-md md:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <Sheet open={menuOuvert} onOpenChange={setMenuOuvert}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Ouvrir le menu">
                  <MenuIcon />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 border-sidebar-border bg-sidebar p-4">
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <SheetDescription className="sr-only">Navigation de SahaLink</SheetDescription>
                <ContenuSidebar surNavigation={() => setMenuOuvert(false)} />
              </SheetContent>
            </Sheet>
            <p className="truncate text-sm font-medium text-muted-foreground">{titre}</p>
          </div>
          <div className="flex items-center gap-2">
            {personnel && <IndicateurDirect />}
            {(u.role === "MEDECIN" || u.role === "ADMIN") && <RechercheGlobale />}
            {personnel && <CentreNotifications />}
          </div>
        </header>
        <BanniereUrgence />
        <main id="contenu" tabIndex={-1} key={lieu.pathname} className="apparition mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-6 px-4 py-6 outline-none md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
