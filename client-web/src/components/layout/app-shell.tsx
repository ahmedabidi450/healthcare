import { useState } from "react"
import { NavLink, Outlet, useNavigate } from "react-router"
import { BellOffIcon, BellRingIcon, LogOutIcon, MenuIcon } from "lucide-react"
import { BanniereUrgence } from "@/components/layout/banniere-urgence"
import { NAVIGATION } from "@/components/layout/navigation"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { LIBELLE_ROLE, useUtilisateur, useAuth } from "@/features/auth/auth"
import { useLive } from "@/features/live/live"
import { initiales } from "@/lib/format"
import { cn } from "@/lib/utils"

function Marque() {
  return (
    <div className="flex items-center gap-2.5 px-2">
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#1d5bd6" />
        <path d="M5 17h5l2.5-6 4 12 3-9 1.8 3H27" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="flex flex-col leading-tight">
        <span className="text-[1.05rem] font-bold text-white">SahaLink</span>
        <span className="text-[0.7rem] text-sidebar-foreground/80">Hôpital Universitaire Nour</span>
      </div>
    </div>
  )
}

function NavigationRole({ surNavigation }: { surNavigation?: () => void }) {
  const u = useUtilisateur()
  return (
    <nav aria-label="Navigation principale" className="flex flex-col gap-5">
      {NAVIGATION[u.role].map((g, i) => (
        <div key={i} className="flex flex-col gap-1">
          {g.titre && <p className="px-3 pb-1 text-xs font-semibold text-sidebar-foreground/60">{g.titre}</p>}
          {g.liens.map((l) => (
            <NavLink
              key={l.vers}
              to={l.vers}
              end={l.exact}
              onClick={surNavigation}
              className={({ isActive }) => cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground outline-none transition-colors hover:bg-sidebar-accent hover:text-white focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                isActive && "bg-sidebar-accent font-semibold text-white shadow-[inset_3px_0_0_#7aa7ff]",
              )}
            >
              <l.icone className="size-4.5 shrink-0" aria-hidden />
              {l.libelle}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}

function PiedSidebar() {
  return (
    <p className="rounded-md border border-sidebar-border px-3 py-2 text-xs leading-snug text-sidebar-foreground/80">
      Données fictives — démonstration pédagogique. Aucune donnée de santé réelle.
    </p>
  )
}

function IndicateurLive() {
  const u = useUtilisateur()
  const { etat, son, basculerSon } = useLive()
  if (u.role === "PATIENT") return null
  const libelle = etat === "connecte" ? "Flux temps réel connecté" : etat === "connexion" ? "Connexion au flux…" : "Flux interrompu, reconnexion…"
  return (
    <div className="flex items-center gap-1">
      <span className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-muted-foreground" role="status">
        <span className={cn("size-2 rounded-full", etat === "connecte" ? "bg-stable" : etat === "connexion" ? "bg-primary" : "bg-alerte")} aria-hidden />
        <span className="hidden sm:inline">{libelle}</span>
      </span>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon-sm" onClick={basculerSon} aria-pressed={son} aria-label={son ? "Couper le signal sonore des urgences" : "Activer le signal sonore des urgences"}>
            {son ? <BellRingIcon /> : <BellOffIcon />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{son ? "Signal sonore activé" : "Signal sonore coupé"}</TooltipContent>
      </Tooltip>
    </div>
  )
}

function MenuUtilisateur() {
  const u = useUtilisateur()
  const { deconnecter } = useAuth()
  const naviguer = useNavigate()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-auto gap-2 px-2 py-1">
          <Avatar className="size-8">
            <AvatarFallback className="bg-secondary text-xs font-semibold text-secondary-foreground">{initiales(u.nom)}</AvatarFallback>
          </Avatar>
          <span className="hidden flex-col items-start leading-tight md:flex">
            <span className="text-sm font-semibold">{u.nom}</span>
            <span className="text-xs text-muted-foreground">{LIBELLE_ROLE[u.role]}</span>
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="flex flex-col">
          <span>{u.nom}</span>
          <span className="text-xs font-normal text-muted-foreground">{LIBELLE_ROLE[u.role]} · {u.identifiant}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={async () => { await deconnecter(); naviguer("/connexion") }}>
            <LogOutIcon />
            Se déconnecter
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppShell() {
  const [menuOuvert, setMenuOuvert] = useState(false)
  return (
    <div className="flex min-h-svh">
      <a href="#contenu" className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Aller au contenu
      </a>
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col justify-between gap-6 bg-sidebar px-3 py-5 lg:flex">
        <div className="flex flex-col gap-8">
          <Marque />
          <NavigationRole />
        </div>
        <PiedSidebar />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b bg-card/95 px-4 backdrop-blur md:px-6">
          <div className="flex items-center gap-2">
            <Sheet open={menuOuvert} onOpenChange={setMenuOuvert}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Ouvrir le menu">
                  <MenuIcon />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 border-sidebar-border bg-sidebar p-4">
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <SheetDescription className="sr-only">Navigation de SahaLink</SheetDescription>
                <div className="flex h-full flex-col justify-between gap-6 pt-2">
                  <div className="flex flex-col gap-8">
                    <Marque />
                    <NavigationRole surNavigation={() => setMenuOuvert(false)} />
                  </div>
                  <PiedSidebar />
                </div>
              </SheetContent>
            </Sheet>
            <span className="text-sm text-muted-foreground lg:hidden">SahaLink</span>
          </div>
          <div className="flex items-center gap-2">
            <IndicateurLive />
            <MenuUtilisateur />
          </div>
        </header>
        <BanniereUrgence />
        <main id="contenu" tabIndex={-1} className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 px-4 py-6 outline-none md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
