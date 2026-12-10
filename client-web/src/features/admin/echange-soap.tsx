import { useState } from "react"
import { ChevronDownIcon, CircleAlertIcon } from "lucide-react"
import { CodeBlock } from "@/components/code-block"
import { PastilleProtocole } from "@/components/protocol-rail"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { messageErreur } from "@/lib/api"
import { duree } from "@/lib/format"
import { FauteSoap } from "@/lib/soap"
import { cn } from "@/lib/utils"

/** Enveloppes SOAP réellement échangées, repliées par défaut. */
export function EchangeSoap({ operation, xmlRequete, xmlReponse, dureeMs }: { operation: string; xmlRequete: string; xmlReponse: string; dureeMs?: number }) {
  const [ouvert, setOuvert] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <Button variant="link" size="sm" className="h-auto self-start p-0" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>
        <ChevronDownIcon data-icon="inline-start" className={cn("transition-transform", ouvert && "rotate-180")} />
        {ouvert ? "Masquer" : "Voir"} l'échange SOAP
      </Button>
      {ouvert && (
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><PastilleProtocole protocole="SOAP" />{operation} · POST /soap/dossier via la Gateway{dureeMs != null ? ` · ${duree(dureeMs)}` : ""}</p>
          <div className="grid gap-2 xl:grid-cols-2">
            <CodeBlock titre="Requête (enveloppe SOAP)" contenu={xmlRequete} />
            <CodeBlock titre="Réponse" contenu={xmlReponse} />
          </div>
        </div>
      )}
    </div>
  )
}

const LIBELLE_FAUTE: Record<string, string> = {
  PatientInconnuFault: "Patient inconnu de la caisse",
  DroitsExpiresFault: "Droits CNAM expirés",
  RequeteInvalideFault: "Requête refusée par le service",
}

/** Faute SOAP métier (déclarée dans le WSDL) ou erreur technique. */
export function ErreurSoap({ erreur }: { erreur: unknown }) {
  const faute = erreur instanceof FauteSoap ? erreur : null
  return (
    <div className="flex flex-col gap-2">
      <Alert variant="destructive">
        <CircleAlertIcon />
        <AlertTitle>{faute ? LIBELLE_FAUTE[faute.faute] ?? faute.faute : "Appel impossible"}</AlertTitle>
        <AlertDescription>
          <p>{messageErreur(erreur)}</p>
          {faute && <p className="text-xs opacity-80">Faute SOAP : {faute.faute}</p>}
        </AlertDescription>
      </Alert>
      {faute && <EchangeSoap operation={faute.faute} xmlRequete={faute.xmlRequete} xmlReponse={faute.xmlReponse} />}
    </div>
  )
}
