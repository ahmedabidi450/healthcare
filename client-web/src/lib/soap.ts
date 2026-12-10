/**
 * Client SOAP du navigateur : construit de vraies enveloppes SOAP 1.1 (document/literal) envoyées à
 * POST /soap/dossier via la Gateway, et lit la réponse XML (y compris les fautes métier du WSDL).
 */
import { ApiError, requete } from "@/lib/api"

const NS = "http://sahalink.tn/dossier-assurance/v1"
const NS_SOAP = "http://schemas.xmlsoap.org/soap/envelope/"

type ValeurXml = string | number | boolean | null | undefined | ValeurXml[] | { [cle: string]: ValeurXml }

const echapper = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

function versXml(nom: string, v: ValeurXml, retrait: string): string {
  if (v === undefined || v === null || v === "") return ""
  if (Array.isArray(v)) return v.map((x) => versXml(nom, x, retrait)).join("")
  if (typeof v === "object") {
    const enfants = Object.entries(v).map(([k, x]) => versXml(k, x, `${retrait}  `)).join("")
    return `${retrait}<da:${nom}>\n${enfants}${retrait}</da:${nom}>\n`
  }
  return `${retrait}<da:${nom}>${echapper(String(v))}</da:${nom}>\n`
}

export function enveloppe(operation: string, champs: Record<string, ValeurXml>) {
  const corps = Object.entries(champs).map(([k, v]) => versXml(k, v, "      ")).join("")
  return `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="${NS_SOAP}" xmlns:da="${NS}">
  <soap:Body>
    <da:${operation}Request>
${corps}    </da:${operation}Request>
  </soap:Body>
</soap:Envelope>`
}

/** Convertit un élément XML en objet JS (éléments répétés -> tableaux). */
function versObjet(el: Element): unknown {
  const enfants = Array.from(el.children)
  if (!enfants.length) return el.textContent ?? ""
  const o: Record<string, unknown> = {}
  for (const c of enfants) {
    const v = versObjet(c)
    const k = c.localName
    if (k in o) o[k] = ([] as unknown[]).concat(o[k], v)
    else o[k] = v
  }
  return o
}

export class FauteSoap extends Error {
  faute: string
  detail: Record<string, string>
  xmlRequete: string
  xmlReponse: string
  constructor(faute: string, message: string, detail: Record<string, string>, xmlRequete: string, xmlReponse: string) {
    super(message)
    this.faute = faute
    this.detail = detail
    this.xmlRequete = xmlRequete
    this.xmlReponse = xmlReponse
  }
}

export interface ResultatSoap<T> {
  resultat: T
  xmlRequete: string
  xmlReponse: string
  dureeMs: number
}

export async function appelSoap<T>(operation: string, champs: Record<string, ValeurXml>): Promise<ResultatSoap<T>> {
  const xmlRequete = enveloppe(operation, champs)
  const t0 = performance.now()
  const xmlReponse = await requete<string>("/soap/dossier", {
    methode: "POST",
    texte: xmlRequete,
    brut: true,
    entetes: { "content-type": "text/xml; charset=utf-8", SOAPAction: `"${NS}/${operation}"` },
  })
  const dureeMs = Math.round(performance.now() - t0)
  const doc = new DOMParser().parseFromString(xmlReponse, "application/xml")
  const fault = doc.getElementsByTagNameNS(NS_SOAP, "Fault")[0]
  if (fault) {
    const detailEl = fault.getElementsByTagName("detail")[0]?.firstElementChild
    const message = fault.getElementsByTagName("faultstring")[0]?.textContent ?? "Faute SOAP"
    const detail = detailEl ? (versObjet(detailEl) as Record<string, string>) : {}
    throw new FauteSoap(detailEl?.localName ?? "Fault", detail.message ?? message, detail, xmlRequete, xmlReponse)
  }
  const reponse = doc.getElementsByTagNameNS(NS, `${operation}Response`)[0]
  if (!reponse) throw new ApiError(502, "SOAP_INVALIDE", "Réponse SOAP inattendue")
  return { resultat: versObjet(reponse) as T, xmlRequete, xmlReponse, dureeMs }
}

/** Liste depuis un champ XML qui peut contenir 0, 1 ou n éléments. */
export const listeXml = <T,>(v: T | T[] | undefined | ""): T[] => (v === undefined || v === "" ? [] : Array.isArray(v) ? v : [v])

/** Mise en forme lisible d'un document XML (indentation). */
export function joliXml(xml: string) {
  const sansDecl = xml.replace(/>\s*</g, "><").trim()
  let niveau = 0
  return sansDecl
    .replace(/(>)(<)(\/*)/g, "$1\n$2$3")
    .split("\n")
    .map((ligne) => {
      if (/^<\/\w/.test(ligne)) niveau = Math.max(0, niveau - 1)
      const sortie = `${"  ".repeat(niveau)}${ligne}`
      if (/^<\w[^>]*[^/]>.*$/.test(ligne) && !/<\/.+>$/.test(ligne) && !ligne.startsWith("<?")) niveau++
      return sortie
    })
    .join("\n")
}
