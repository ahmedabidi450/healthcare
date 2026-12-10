# dossier-assurance-soap — Dossier patient & facturation CNAM (SOAP)

Service 1 de SahaLink : système « legacy » institutionnel interfacé avec la CNAM (simulée).
**Node.js + module `soap` + PostgreSQL**, SOAP 1.1 document/literal.

| | |
|---|---|
| Port | `8081` (interne) — via la Gateway : `http://localhost:8080/soap/dossier` |
| Contrat | [`contrat/dossier-assurance.wsdl`](contrat/dossier-assurance.wsdl) + [`contrat/dossier-assurance.xsd`](contrat/dossier-assurance.xsd) |
| WSDL publié | `http://localhost:8080/soap/dossier?wsdl` (autonome : le XSD y est intégré au démarrage) |
| Base | PostgreSQL dédiée (`postgres-soap`) : assurés, nomenclature, feuilles de soins, lignes, séjours |

## Opérations

| Opération | Entrée | Sortie | Fautes |
|---|---|---|---|
| `verifierDroitsCNAM` | `identifiantPatient`, `codeVignetteCNAM`, `codeActe` | `droitsOuverts`, filière, ALD, `tauxRemboursement` (1 / 0,8 / 0,5), `dateFinValidite`, plafond restant, motif | PatientInconnu, DroitsExpires, RequeteInvalide |
| `emettreFeuilleDeSoins` | `identifiantPatient`, `matriculeMedecin`, actes (lettre-clé + coefficient), `dateSoins`, `referenceExterne` | `numeroFeuille`, lignes, `montantTotal`, `partCNAM`, `partPatient`, statut `CERTIFIEE`, signature HMAC | PatientInconnu, DroitsExpires, RequeteInvalide |
| `consulterHistorique` | `identifiantPatient`, période optionnelle | actes certifiés, diagnostics, séjours, total remboursé | PatientInconnu |
| `comparerPrisesEnCharge` | `identifiantPatient`, `idPriseEnCharge1`, `idPriseEnCharge2` | les deux garanties, écarts, la plus avantageuse | PatientInconnu, RequeteInvalide |
| `consulterDossier` *(extra)* | `identifiantPatient` | identité, CNAM, antécédents | PatientInconnu |
| `verifierFeuilleDeSoins` *(extra)* | `numeroFeuille`, `signature` | `signatureValide` | RequeteInvalide |

## Règles (simulées, valeurs fictives)

- Lettres-clés : C 45 DT, CS 60 DT, K 3 DT, B 0,35 DT, Z 2,5 DT, AMI 5 DT, FU 150 DT.
- Taux : **ALD / APCI 100 %**, filières publique et privée **80 %**, système de remboursement **50 %**.
- Hors ALD, la part CNAM est plafonnée par le plafond annuel restant.
- Droits expirés (`dateFinValidite` passée, ex. 214413492 et 147454565) → `DroitsExpiresFault` ; l'orchestrateur poursuit
  alors l'urgence avec la mention « couverture à régulariser ».

## Sécurité

- Service à service (orchestrateur) : en-tête **WS-Security UsernameToken** obligatoire (sinon HTTP 401).
- Client web : la Gateway vérifie le JWT (rôles ADMIN, MEDECIN) et transmet `X-User-Role` ; elle supprime cet en-tête s'il vient de l'extérieur.
- Feuilles de soins signées en **HMAC-SHA256** (`SOAP_SIGNING_KEY`), vérifiables par `verifierFeuilleDeSoins`.

## Développement local

```bash
docker run -d --name sahalink-pg-soap-dev -e POSTGRES_DB=dossier_assurance -e POSTGRES_USER=soap -e POSTGRES_PASSWORD="$POSTGRES_SOAP_PASSWORD" -p 55433:5432 postgres:17-alpine
export PGPASSWORD="$POSTGRES_SOAP_PASSWORD" SOAP_WS_PASSWORD SOAP_SIGNING_KEY   # valeurs de votre .env
npm install
npm start      # WSDL : http://localhost:8081/soap/dossier?wsdl
npm test       # 7 tests unitaires (règles CNAM) + 6 tests d'intégration avec un vrai client SOAP
```

Un projet SoapUI est fourni dans `docs/tests/`.
