import { Fragment } from "react"
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router"
import { ChevronDownIcon, LifeBuoyIcon, LogOutIcon, UserRoundIcon } from "lucide-react"
import { BanniereUrgence } from "@/components/layout/banniere-urgence"
import { filAriane, NAVIGATION, type Compteur } from "@/components/layout/navigation"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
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

/** Marque SahaLink : pictogramme plein, sans effet. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="6" fill="#176b87" />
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
        <SidebarGroup key={i} className="py-1">
          {g.titre && <SidebarGroupLabel className="text-[0.75rem] font-semibold text-sidebar-foreground/60">{g.titre}</SidebarGroupLabel>}
          <SidebarGroupContent>
            <SidebarMenu>
              {g.liens.map((l) => {
                const n = l.compteur ? compteurs[l.compteur] : 0
                return (
                  <SidebarMenuItem key={l.vers}>
                    <SidebarMenuButton asChild isActive={actif(l.vers, l.exact)} tooltip={l.libelle} className="h-9 rounded-md text-[0.9rem] data-active:font-semibold">
                      <NavLink to={l.vers} end={l.exact} onClick={() => isMobile && setOpenMobile(false)}>
                        <l.icone aria-hidden />
                        <span>{l.libelle}</span>
                      </NavLink>
                    </SidebarMenuButton>
                    {n > 0 && (
                      <SidebarMenuBadge className={cn("chiffres top-2 rounded-sm", l.compteur === "alertes" ? "bg-critique text-white" : "bg-[#d97706] text-white")}>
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

function BarreLaterale() {
  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="border-b border-sidebar-border py-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild className="hover:bg-transparent active:bg-transparent [&_svg]:size-8">
              <NavLink to="/">
                <Logo />
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="text-[1rem] font-bold text-white">SahaLink</span>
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
      <SidebarFooter className="border-t border-sidebar-border py-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Assistance : +216 71 100 200" className="h-auto py-1.5 text-sidebar-foreground/80 hover:text-white">
              <a href="tel:+21671100200">
                <LifeBuoyIcon aria-hidden />
                <span className="flex flex-col leading-tight">
                  <span className="text-[0.8125rem] font-semibold">Assistance</span>
                  <span className="chiffres text-xs text-sidebar-foreground/65">+216 71 100 200</span>
                </span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

function MenuProfil() {
  const u = useUtilisateur()
  const { deconnecter } = useAuth()
  const naviguer = useNavigate()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2.5 px-2" aria-label={`Profil de ${u.nom}`}>
          <Avatar className="size-8 rounded-md">
            <AvatarImage src={photoUtilisateur(u)} alt="" className="object-cover" />
            <AvatarFallback className="rounded-md bg-secondary text-xs font-semibold text-secondary-foreground">{initiales(u.nom)}</AvatarFallback>
          </Avatar>
          <span className="hidden min-w-0 flex-col text-left leading-tight lg:flex">
            <span className="max-w-44 truncate text-sm font-semibold">{u.nom}</span>
            <span className="max-w-44 truncate text-xs font-normal text-muted-foreground">{u.fonction ?? LIBELLE_ROLE[u.role]}</span>
          </span>
          <ChevronDownIcon className="hidden text-muted-foreground lg:block" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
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

function FilAriane() {
  const u = useUtilisateur()
  const lieu = useLocation()
  const miettes = filAriane(u.role, lieu.pathname)
  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap">
        {miettes.map((m, i) => (
          <Fragment key={m.libelle}>
            {i > 0 && <BreadcrumbSeparator className="hidden md:block" />}
            <BreadcrumbItem className={cn("min-w-0", i < miettes.length - 1 && "hidden md:inline-flex")}>
              {m.vers ? <BreadcrumbLink asChild><Link to={m.vers}>{m.libelle}</Link></BreadcrumbLink> : <BreadcrumbPage className="truncate font-semibold">{m.libelle}</BreadcrumbPage>}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

function IndicateurDirect() {
  const { etat } = useLive()
  const texte = etat === "connecte" ? "Données en direct" : etat === "connexion" ? "Connexion…" : "Reconnexion…"
  return (
    <span className="hidden items-center gap-2 text-xs font-medium text-muted-foreground xl:flex" role="status">
      <span className={cn("size-2 rounded-full", etat === "connecte" ? "bg-stable" : etat === "connexion" ? "bg-primary" : "bg-[#d97706]")} aria-hidden />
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

  return (
    <SidebarProvider defaultOpen={navigationOuverte()}>
      <a href="#contenu" className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Aller au contenu
      </a>
      <BarreLaterale />
      <SidebarInset className="min-w-0 bg-background">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b bg-card px-3 md:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="size-9 text-muted-foreground" aria-label="Afficher ou masquer la navigation" title="Afficher ou masquer la navigation (Ctrl+B)" />
            <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-5" />
            <FilAriane />
          </div>
          <div className="flex shrink-0 items-center gap-1.5 md:gap-3">
            {personnel && <IndicateurDirect />}
            {(u.role === "MEDECIN" || u.role === "ADMIN") && <RechercheGlobale />}
            {personnel && <CentreNotifications />}
            <Separator orientation="vertical" className="hidden data-[orientation=vertical]:h-6 sm:block" />
            <MenuProfil />
          </div>
        </header>
        <BanniereUrgence />
        <main id="contenu" tabIndex={-1} key={lieu.pathname} className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 py-5 outline-none md:px-6 md:py-6">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
