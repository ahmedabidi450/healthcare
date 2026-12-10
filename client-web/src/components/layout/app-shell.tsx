import { NavLink, Outlet, useLocation, useNavigate } from "react-router"
import { ChevronsUpDownIcon, LogOutIcon, UserRoundIcon } from "lucide-react"
import { BanniereUrgence } from "@/components/layout/banniere-urgence"
import { NAVIGATION, titreSection, type Compteur } from "@/components/layout/navigation"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarRail, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar"
import { LIBELLE_ROLE, useAuth, useUtilisateur } from "@/features/auth/auth"
import { CentreNotifications } from "@/features/live/centre-notifications"
import { useLive } from "@/features/live/live"
import { RechercheGlobale } from "@/features/recherche/recherche-globale"
import { initiales } from "@/lib/format"
import { photoUtilisateur } from "@/lib/images"
import { cn } from "@/lib/utils"

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id="logo-degrade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22c3d6" />
          <stop offset="1" stopColor="#0e7490" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#logo-degrade)" />
      <path d="M5 17h5l2.5-6 4 12 3-9 1.8 3H27" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function useCompteurs(): Record<Compteur, number> {
  const { alertes, workflows } = useLive()
  return {
    alertes: alertes.filter((a) => a.niveau !== "INFO" && !a.acquittee).length,
    interventions: workflows.filter((w) => w.statut === "EN_ATTENTE_VALIDATION" || w.statut === "EN_ATTENTE_CNAM").length,
  }
}

function NavigationRole() {
  const u = useUtilisateur()
  const compteurs = useCompteurs()
  const lieu = useLocation()
  const { isMobile, setOpenMobile } = useSidebar()
  const actif = (vers: string, exact?: boolean) => (exact ? lieu.pathname === vers : lieu.pathname === vers || lieu.pathname.startsWith(`${vers}/`))
  return (
    <>
      {NAVIGATION[u.role].map((g, i) => (
        <SidebarGroup key={i}>
          {g.titre && <SidebarGroupLabel>{g.titre}</SidebarGroupLabel>}
          <SidebarGroupContent>
            <SidebarMenu>
              {g.liens.map((l) => {
                const n = l.compteur ? compteurs[l.compteur] : 0
                return (
                  <SidebarMenuItem key={l.vers}>
                    <SidebarMenuButton asChild isActive={actif(l.vers, l.exact)} tooltip={l.libelle} className="h-10 [&_svg]:size-[1.125rem] group-data-[collapsible=icon]:[&_svg]:size-4">
                      <NavLink to={l.vers} end={l.exact} onClick={() => isMobile && setOpenMobile(false)}>
                        <l.icone aria-hidden />
                        <span>{l.libelle}</span>
                      </NavLink>
                    </SidebarMenuButton>
                    {n > 0 && (
                      <SidebarMenuBadge className={cn("chiffres top-2.5 rounded-full", l.compteur === "alertes" ? "bg-critique text-white" : "bg-[#f5b544] text-[#3d2a00]")}>
                        {n > 99 ? "99+" : n}
                        <span className="sr-only">{l.compteur === "alertes" ? " alertes en attente" : " interventions à valider"}</span>
                      </SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </>
  )
}

function CarteUtilisateur() {
  const u = useUtilisateur()
  const { deconnecter } = useAuth()
  const naviguer = useNavigate()
  const { isMobile } = useSidebar()
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" tooltip={u.nom} className="data-[state=open]:bg-sidebar-accent">
              <Avatar className="size-8 rounded-lg">
                <AvatarImage src={photoUtilisateur(u)} alt="" className="object-cover" />
                <AvatarFallback className="rounded-lg bg-white/15 text-xs font-semibold text-white">{initiales(u.nom)}</AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-sm font-semibold text-white">{u.nom}</span>
                <span className="truncate text-xs text-sidebar-foreground/75">{u.fonction ?? LIBELLE_ROLE[u.role]}</span>
              </span>
              <ChevronsUpDownIcon className="ml-auto" aria-hidden />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side={isMobile ? "top" : "right"} align="end" className="w-60">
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
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

function BarreLaterale() {
  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="pt-4">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild className="hover:bg-transparent active:bg-transparent [&_svg]:size-8">
              <NavLink to="/">
                <Logo />
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="text-[1.05rem] font-bold tracking-tight text-white">SahaLink</span>
                  <span className="truncate text-xs text-sidebar-foreground/75">Hôpital Universitaire Nour</span>
                </span>
              </NavLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="pt-2">
        <NavigationRole />
      </SidebarContent>
      <SidebarFooter className="pb-4">
        <CarteUtilisateur />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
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

/** L'état replié ou déplié de la navigation est conservé d'une visite à l'autre. */
const navigationOuverte = () => {
  try {
    return !document.cookie.includes("sidebar_state=false")
  } catch {
    return true
  }
}

export function AppShell() {
  const u = useUtilisateur()
  const lieu = useLocation()
  const personnel = u.role !== "PATIENT"
  const titre = titreSection(u.role, lieu.pathname)

  return (
    <SidebarProvider defaultOpen={navigationOuverte()}>
      <a href="#contenu" className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Aller au contenu
      </a>
      <BarreLaterale />
      <SidebarInset className="min-w-0 bg-background">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-background/85 px-4 backdrop-blur-md md:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="-ml-1 size-9" aria-label="Afficher ou masquer la navigation" title="Afficher ou masquer la navigation (Ctrl+B)" />
            <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-5" />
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
      </SidebarInset>
    </SidebarProvider>
  )
}
