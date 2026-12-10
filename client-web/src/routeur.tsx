import { createBrowserRouter, Navigate, Outlet } from "react-router"
import { MapPinOffIcon } from "lucide-react"
import { EtatVide } from "@/components/etats"
import { ErreurApplication } from "@/components/erreur-application"
import { AppShell } from "@/components/layout/app-shell"
import { Button } from "@/components/ui/button"
import { RedirectionAccueil, RequireAuth } from "@/features/auth/garde"
import { PageConnexion } from "@/features/auth/page-connexion"
import { LiveProvider } from "@/features/live/live"

function Introuvable() {
  return (
    <div className="mx-auto max-w-xl py-10">
      <EtatVide icone={MapPinOffIcon} titre="Page introuvable" description="Cette adresse ne correspond à aucune page. Revenez à votre espace pour continuer." action={<Button asChild><a href="/">Revenir à mon espace</a></Button>} />
    </div>
  )
}

function Racine() {
  return (
    <LiveProvider>
      <Outlet />
    </LiveProvider>
  )
}

/** Chaque page est chargée à la demande : un patient ne télécharge ni les graphiques ni l'administration. */
export const routeur = createBrowserRouter([
  {
    element: <Racine />,
    errorElement: <ErreurApplication />,
    children: [
      { path: "/connexion", element: <PageConnexion /> },
      { path: "/inscription", lazy: () => import("@/features/auth/page-inscription").then((m) => ({ Component: m.PageInscription })) },
      { path: "/", element: <RedirectionAccueil /> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              {
                element: <RequireAuth roles={["PATIENT"]} />,
                children: [
                  { path: "/patient", lazy: () => import("@/features/patient/page-accueil").then((m) => ({ Component: m.PageAccueilPatient })) },
                  { path: "/patient/rendez-vous", lazy: () => import("@/features/patient/page-rendez-vous").then((m) => ({ Component: m.PageRendezVous })) },
                  { path: "/patient/rendez-vous/nouveau", lazy: () => import("@/features/patient/page-prise-rdv").then((m) => ({ Component: m.PagePriseRdv })) },
                  { path: "/patient/ordonnances", lazy: () => import("@/features/patient/page-ordonnances").then((m) => ({ Component: m.PageOrdonnances })) },
                  { path: "/patient/profil", lazy: () => import("@/features/patient/page-profil").then((m) => ({ Component: m.PageProfil })) },
                ],
              },
              {
                element: <RequireAuth roles={["MEDECIN"]} />,
                children: [
                  { path: "/medecin", lazy: () => import("@/features/medecin/page-vue-ensemble").then((m) => ({ Component: m.PageVueEnsemble })) },
                  { path: "/medecin/agenda", lazy: () => import("@/features/medecin/page-agenda").then((m) => ({ Component: m.PageAgenda })) },
                ],
              },
              {
                element: <RequireAuth roles={["MEDECIN", "ADMIN"]} />,
                children: [
                  { path: "/medecin/patients", lazy: () => import("@/features/medecin/page-patients").then((m) => ({ Component: m.PagePatients })) },
                  { path: "/medecin/patients/:id", lazy: () => import("@/features/medecin/page-dossier").then((m) => ({ Component: m.PageDossier })) },
                  { path: "/interventions", lazy: () => import("@/features/interventions/page-interventions").then((m) => ({ Component: m.PageInterventions })) },
                  { path: "/interventions/:ref", lazy: () => import("@/features/interventions/page-intervention").then((m) => ({ Component: m.PageIntervention })) },
                ],
              },
              {
                element: <RequireAuth roles={["MEDECIN", "ADMIN", "AMBULANCIER"]} />,
                children: [{ path: "/surveillance", lazy: () => import("@/features/surveillance/page-surveillance").then((m) => ({ Component: m.PageSurveillance })) }],
              },
              {
                element: <RequireAuth roles={["AMBULANCIER"]} />,
                children: [{ path: "/ambulancier", lazy: () => import("@/features/ambulancier/page-missions").then((m) => ({ Component: m.PageMissions })) }],
              },
              {
                element: <RequireAuth roles={["ADMIN"]} />,
                children: [
                  { path: "/admin", lazy: () => import("@/features/admin/page-tableau-admin").then((m) => ({ Component: m.PageTableauAdmin })) },
                  { path: "/admin/facturation", lazy: () => import("@/features/admin/page-facturation").then((m) => ({ Component: m.PageFacturation })) },
                  { path: "/admin/exercices", lazy: () => import("@/features/admin/page-exercices").then((m) => ({ Component: m.PageExercices })) },
                  { path: "/admin/scenarios", element: <Navigate to="/admin/exercices" replace /> },
                  { path: "/admin/continuite", lazy: () => import("@/features/admin/page-continuite").then((m) => ({ Component: m.PageContinuite })) },
                  { path: "/admin/resilience", element: <Navigate to="/admin/continuite" replace /> },
                ],
              },
              { path: "*", element: <Introuvable /> },
            ],
          },
        ],
      },
    ],
  },
])
