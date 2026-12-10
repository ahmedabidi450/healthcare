"""
Génère keycloak/realm-sahalink.json à partir des comptes de démonstration du seed.

- 4 rôles de realm : PATIENT, MEDECIN, ADMIN, AMBULANCIER
- client public « sahalink-web » (Direct Access Grant : la Gateway échange identifiant/mot de passe contre un jeton,
  ce qui permet une page de connexion intégrée au client web)
- client confidentiel « sahalink-gateway » (compte de service) : la Gateway crée les comptes des patients inscrits en ligne
- le mot de passe des comptes est lu par Keycloak dans la variable d'environnement DEMO_PASSWORD à l'import

Usage : python keycloak/generer_realm.py
"""
import json
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
seed = json.loads((RACINE / "seed" / "donnees-demo.json").read_text(encoding="utf-8"))
ROLES = ["PATIENT", "MEDECIN", "ADMIN", "AMBULANCIER"]


def utilisateur(c):
    # Keycloak refuse certains caractères dans les noms (parenthèses...) : on ne garde que « Prénom Nom »
    nom = c["nom"].replace("Dr. ", "").split(" (")[0]
    prenom, _, famille = nom.partition(" ")
    return {
        "username": c["identifiant"],
        "enabled": True,
        "emailVerified": True,
        "firstName": prenom,
        "lastName": famille or prenom,
        "email": f"{c['identifiant']}@hopital-nour.exemple.tn",
        "credentials": [{"type": "password", "value": "${DEMO_PASSWORD}", "temporary": False}],
        "realmRoles": [c["role"]],
        "requiredActions": [],
    }


realm = {
    "realm": "sahalink",
    "displayName": "SahaLink — Hôpital Universitaire Nour",
    "enabled": True,
    "sslRequired": "none",
    "registrationAllowed": False,
    "loginWithEmailAllowed": False,
    "bruteForceProtected": True,
    "failureFactor": 10,
    "accessTokenLifespan": 3600,
    "ssoSessionIdleTimeout": 28800,
    "ssoSessionMaxLifespan": 36000,
    "internationalizationEnabled": True,
    "supportedLocales": ["fr"],
    "defaultLocale": "fr",
    "roles": {"realm": [{"name": r, "description": f"Rôle {r.lower()} SahaLink"} for r in ROLES]},
    "clients": [{
        "clientId": "sahalink-web",
        "name": "SahaLink — client web (via la Gateway)",
        "enabled": True,
        "publicClient": True,
        "standardFlowEnabled": False,
        "implicitFlowEnabled": False,
        "directAccessGrantsEnabled": True,
        "serviceAccountsEnabled": False,
        "protocol": "openid-connect",
        "fullScopeAllowed": True,
        "attributes": {"access.token.lifespan": "3600"},
    }, {
        # Compte de service de la Gateway : crée les comptes des patients qui s'inscrivent en ligne.
        # Droits limités à la gestion des utilisateurs du realm (moindre privilège).
        "clientId": "sahalink-gateway",
        "name": "SahaLink — Gateway (inscription des patients)",
        "enabled": True,
        "publicClient": False,
        "clientAuthenticatorType": "client-secret",
        "secret": "${KEYCLOAK_GATEWAY_SECRET}",
        "standardFlowEnabled": False,
        "implicitFlowEnabled": False,
        "directAccessGrantsEnabled": False,
        "serviceAccountsEnabled": True,
        "protocol": "openid-connect",
    }],
    "users": [utilisateur(c) for c in seed["comptes"]] + [{
        "username": "service-account-sahalink-gateway",
        "enabled": True,
        "serviceAccountClientId": "sahalink-gateway",
        "clientRoles": {"realm-management": ["manage-users", "view-users", "view-realm"]},
    }],
}

sortie = RACINE / "keycloak" / "realm-sahalink.json"
sortie.write_text(json.dumps(realm, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"{sortie} : {len(realm['users'])} comptes, rôles {', '.join(ROLES)}")
