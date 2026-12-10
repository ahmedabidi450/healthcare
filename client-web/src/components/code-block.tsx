import { useState } from "react"
import { CheckIcon, CopyIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { joliXml } from "@/lib/soap"

/** Affiche un message échangé (enveloppe SOAP, corps JSON) avec copie. */
export function CodeBlock({ titre, contenu }: { titre: string; contenu: unknown }) {
  const [copie, setCopie] = useState(false)
  const texte = typeof contenu === "string" ? (contenu.trim().startsWith("<") ? joliXml(contenu) : contenu) : JSON.stringify(contenu, null, 2)
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(texte)
      setCopie(true)
      setTimeout(() => setCopie(false), 1500)
    } catch {
      /* presse-papiers indisponible */
    }
  }
  return (
    <figure className="overflow-hidden rounded-md border bg-[#0c1b33] text-[#dbe4f3]">
      <figcaption className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-xs text-[#a9b7cf]">
        <span>{titre}</span>
        <Button variant="ghost" size="icon-xs" className="text-[#a9b7cf] hover:bg-white/10 hover:text-white" onClick={copier} aria-label={`Copier : ${titre}`}>
          {copie ? <CheckIcon /> : <CopyIcon />}
        </Button>
      </figcaption>
      <pre className="max-h-80 overflow-auto p-3 text-xs leading-relaxed">
        <code>{texte}</code>
      </pre>
    </figure>
  )
}
