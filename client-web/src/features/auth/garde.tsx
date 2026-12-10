import { Navigate, Outlet, useLocation } from "react-router"
import { ShieldXIcon } from "lucide-react"
import { EtatVide } from "@/components/etats"
import { Button } from "@/components/ui/button"
import { ACCUEIL_ROLE, useAuth } from "@/features/auth/auth"
import type { Role } from "@/lib/types"

/** Route protégée : connexion requise, et rôle autorisé. */
export function RequireAuth({ roles }: { roles?: Role[] }) {
  const { utilisateur } = useAuth()
  const lieu = useLocation()
  if (!utilisateur) return <Navigate to="/connexion" replace state={{ depuis: lieu.pathname }} />
  if (roles && !roles.includes(utilisateur.role)) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <EtatVide
          icone={ShieldXIcon}
          titre="Cette page n'est pas accessible avec votre rôle"
          description="Votre compte n'a pas les droits nécessaires. Revenez à votre espace pour continuer."
          action={<Button asChild><a href={ACCUEIL_ROLE[utilisateur.role]}>Revenir à mon espace</a></Button>}
        />
      </div>
    )
  }
  return <Outlet />
}

export function RedirectionAccueil() {
  const { utilisateur } = useAuth()
  return <Navigate to={utilisateur ? ACCUEIL_ROLE[utilisateur.role] : "/connexion"} replace />
}
