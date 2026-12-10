"""
Génère docs/tests/SahaLink-soapui-project.xml : projet SoapUI (5.x) pour le service SOAP DossierAssurance.

- Interface chargée depuis le WSDL publié par la Gateway : {{GATEWAY}}/soap/dossier?wsdl
- Une requête d'exemple par opération + les cas de fautes métier.
- La Gateway exige un jeton : renseigner la propriété de projet « jeton »
  (obtenu par POST /api/auth/login, compte admin.facturation) ; chaque requête envoie
  l'en-tête Authorization: Bearer ${#Project#jeton}.

Usage : python docs/tests/generer_soapui.py [url_gateway]
"""
import sys
from pathlib import Path
from xml.sax.saxutils import escape

GATEWAY = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080"
NS = "http://sahalink.tn/dossier-assurance/v1"
ENDPOINT = f"{GATEWAY}/soap/dossier"


def enveloppe(operation, corps):
    return f"""<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:da="{NS}">
   <soapenv:Header/>
   <soapenv:Body>
      <da:{operation}Request>
{corps}
      </da:{operation}Request>
   </soapenv:Body>
</soapenv:Envelope>"""


APPELS = {
    "verifierDroitsCNAM": [
        ("Droits ouverts (222724007, 80 %)", "         <da:identifiantPatient>222724007</da:identifiantPatient>\n         <da:codeVignetteCNAM>?</da:codeVignetteCNAM>\n         <da:codeActe>CS</da:codeActe>"),
        ("Faute DroitsExpiresFault (214413492)", "         <da:identifiantPatient>214413492</da:identifiantPatient>\n         <da:codeVignetteCNAM>x</da:codeVignetteCNAM>\n         <da:codeActe>C</da:codeActe>"),
        ("Faute PatientInconnuFault", "         <da:identifiantPatient>999999999</da:identifiantPatient>\n         <da:codeVignetteCNAM>x</da:codeVignetteCNAM>\n         <da:codeActe>C</da:codeActe>"),
    ],
    "emettreFeuilleDeSoins": [
        ("Feuille CS + K 20", "         <da:identifiantPatient>222724007</da:identifiantPatient>\n         <da:matriculeMedecin>MED-20431</da:matriculeMedecin>\n         <da:actes>\n            <da:acte><da:lettreCle>CS</da:lettreCle><da:coefficient>1</da:coefficient></da:acte>\n            <da:acte><da:lettreCle>K</da:lettreCle><da:coefficient>20</da:coefficient></da:acte>\n         </da:actes>\n         <da:dateSoins>2026-12-10</da:dateSoins>"),
        ("Faute RequeteInvalideFault (matricule)", "         <da:identifiantPatient>222724007</da:identifiantPatient>\n         <da:matriculeMedecin>inconnu</da:matriculeMedecin>\n         <da:actes><da:acte><da:lettreCle>C</da:lettreCle><da:coefficient>1</da:coefficient></da:acte></da:actes>\n         <da:dateSoins>2026-12-10</da:dateSoins>"),
    ],
    "consulterHistorique": [
        ("Historique 2026 (172386110)", "         <da:identifiantPatient>172386110</da:identifiantPatient>\n         <da:dateDebut>2026-01-01</da:dateDebut>\n         <da:dateFin>2026-12-31</da:dateFin>"),
    ],
    "comparerPrisesEnCharge": [
        ("Comparer deux feuilles (renseigner les numéros)", "         <da:identifiantPatient>172386110</da:identifiantPatient>\n         <da:idPriseEnCharge1>?</da:idPriseEnCharge1>\n         <da:idPriseEnCharge2>?</da:idPriseEnCharge2>"),
    ],
    "consulterDossier": [
        ("Dossier 222724007 (donne le code de vignette)", "         <da:identifiantPatient>222724007</da:identifiantPatient>"),
    ],
    "verifierFeuilleDeSoins": [
        ("Vérifier une signature (renseigner)", "         <da:numeroFeuille>?</da:numeroFeuille>\n         <da:signature>?</da:signature>"),
    ],
}


def appel(nom, operation, corps):
    return f"""      <con:call name="{escape(nom)}">
        <con:settings>
          <con:setting id="com.eviware.soapui.impl.wsdl.WsdlRequest@request-headers">&lt;xml-fragment xmlns:con="http://eviware.com/soapui/config"&gt;
  &lt;con:entry key="Authorization" value="Bearer ${{#Project#jeton}}"/&gt;
&lt;/xml-fragment&gt;</con:setting>
        </con:settings>
        <con:encoding>UTF-8</con:encoding>
        <con:endpoint>{ENDPOINT}</con:endpoint>
        <con:request><![CDATA[{enveloppe(operation, corps)}]]></con:request>
        <con:credentials><con:authType>No Authorization</con:authType></con:credentials>
        <con:jmsConfig JMSDeliveryMode="PERSISTENT"/>
        <con:jmsPropertyConfig/>
        <con:wsaConfig mustUnderstand="NONE" version="200508" action="{NS}/{operation}"/>
        <con:wsrmConfig version="1.2"/>
      </con:call>"""


operations = "\n".join(f"""    <con:operation id="{op}" isOneWay="false" action="{NS}/{op}" name="{op}" bindingOperationName="{op}" type="Request-Response" inputName="" receivesAttachments="false" sendsAttachments="false" anonymous="optional">
      <con:settings/>
{chr(10).join(appel(nom, op, corps) for nom, corps in appels)}
    </con:operation>""" for op, appels in APPELS.items())

projet = f"""<?xml version="1.0" encoding="UTF-8"?>
<!-- SahaLink — projet SoapUI du service SOAP « Dossier patient et assurance CNAM » (données fictives). -->
<con:soapui-project id="sahalink-dossier-assurance" activeEnvironment="Default" name="SahaLink — Dossier &amp; assurance CNAM" resourceRoot="" soapui-version="5.7.2" abortOnError="false" runType="SEQUENTIAL" xmlns:con="http://eviware.com/soapui/config">
  <con:settings/>
  <con:interface xsi:type="con:WsdlInterface" id="DossierAssuranceBinding" wsaVersion="NONE" name="DossierAssuranceBinding" type="wsdl" bindingName="{{{NS}}}DossierAssuranceBinding" soapVersion="1_1" anonymous="optional" definition="{GATEWAY}/soap/dossier?wsdl" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
    <con:settings/>
    <con:endpoints>
      <con:endpoint>{ENDPOINT}</con:endpoint>
    </con:endpoints>
{operations}
  </con:interface>
  <con:properties>
    <con:property>
      <con:name>jeton</con:name>
      <con:value>coller ici le jeton renvoyé par POST /api/auth/login (admin.facturation)</con:value>
    </con:property>
  </con:properties>
  <con:wssContainer/>
  <con:oAuth2ProfileContainer/>
  <con:oAuth1ProfileContainer/>
</con:soapui-project>
"""

sortie = Path(__file__).with_name("SahaLink-soapui-project.xml")
sortie.write_text(projet, encoding="utf-8")
print(f"{sortie} : {sum(len(a) for a in APPELS.values())} requêtes, {len(APPELS)} opérations")
