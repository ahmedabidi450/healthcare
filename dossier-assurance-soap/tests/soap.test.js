/**
 * Tests d'intégration SOAP : un vrai client (module soap) charge le WSDL + XSD publiés et appelle chaque opération.
 * Nécessite le service démarré (SOAP_URL, défaut http://localhost:8081) ; ignorés sinon.
 */
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import soap from 'soap';

// Identifiants WS-Security : variables d'environnement, sinon fichier .env du projet
if (!process.env.SOAP_WS_PASSWORD) { try { process.loadEnvFile(new URL('../../.env', import.meta.url)); } catch { /* pas de .env */ } }

const URL_SERVICE = process.env.SOAP_URL || 'http://localhost:8081';
let disponible = true;
try {
  await fetch(`${URL_SERVICE}/health`, { signal: AbortSignal.timeout(1500) });
} catch {
  disponible = false;
}

const securite = () => new soap.WSSecurity(process.env.SOAP_WS_USER || 'sahalink-orchestrateur', process.env.SOAP_WS_PASSWORD, { passwordType: 'PasswordText', hasTimeStamp: false });

/** Extrait le nom de la faute métier présente dans <detail>. */
const nomFaute = (e) => {
  const xml = e.body || '';
  return (xml.match(/<(?:\w+:)?(PatientInconnuFault|DroitsExpiresFault|RequeteInvalideFault)\b/) || [])[1];
};

describe('service SOAP DossierAssurance', { skip: !disponible && 'service SOAP non démarré' }, () => {
  let client;
  before(async () => {
    client = await soap.createClientAsync(`${URL_SERVICE}/soap/dossier?wsdl`, { endpoint: `${URL_SERVICE}/soap/dossier` });
    client.setSecurity(securite());
  });

  test('le WSDL expose les 6 opérations', () => {
    const ops = Object.keys(client.describe().DossierAssuranceService.DossierAssurancePort);
    for (const op of ['verifierDroitsCNAM', 'emettreFeuilleDeSoins', 'consulterHistorique', 'comparerPrisesEnCharge', 'consulterDossier', 'verifierFeuilleDeSoins']) {
      assert.ok(ops.includes(op), op);
    }
  });

  test('WS-Security obligatoire', async () => {
    const anonyme = await soap.createClientAsync(`${URL_SERVICE}/soap/dossier?wsdl`, { endpoint: `${URL_SERVICE}/soap/dossier` });
    await assert.rejects(anonyme.consulterDossierAsync({ identifiantPatient: '172386110' }), (e) => e.response?.status === 401);
  });

  test('verifierDroitsCNAM : taux 100 % (ALD), 80 %, 50 %, vignette erronée', async () => {
    const dossier = async (id) => (await client.consulterDossierAsync({ identifiantPatient: id }))[0];
    const droits = async (id, vignette) => (await client.verifierDroitsCNAMAsync({ identifiantPatient: id, codeVignetteCNAM: vignette, codeActe: 'CS' }))[0];

    const ald = await dossier('172386110');
    assert.equal(ald.affectionLongueDuree, true);
    assert.equal(Number((await droits('172386110', ald.codeVignetteCNAM)).tauxRemboursement), 1);

    const p2 = await dossier('222724007');                 // filière privée, hors ALD
    const r2 = await droits('222724007', p2.codeVignetteCNAM);
    assert.equal(r2.droitsOuverts, true);
    assert.equal(Number(r2.tauxRemboursement), 0.8);

    const p3 = await dossier('143061904');                 // système de remboursement
    assert.equal(Number((await droits('143061904', p3.codeVignetteCNAM)).tauxRemboursement), 0.5);

    const faux = await droits('222724007', 'CNAM-00-0000-0000');
    assert.equal(faux.droitsOuverts, false);
  });

  test('fautes nommées : PatientInconnuFault, DroitsExpiresFault, RequeteInvalideFault', async () => {
    await assert.rejects(client.verifierDroitsCNAMAsync({ identifiantPatient: '999999999', codeVignetteCNAM: 'x', codeActe: 'C' }), (e) => nomFaute(e) === 'PatientInconnuFault');
    // 214413492 : droits expirés le 30/06/2026 (seed)
    await assert.rejects(client.verifierDroitsCNAMAsync({ identifiantPatient: '214413492', codeVignetteCNAM: 'x', codeActe: 'C' }), (e) => nomFaute(e) === 'DroitsExpiresFault');
    await assert.rejects(client.emettreFeuilleDeSoinsAsync({
      identifiantPatient: '222724007', matriculeMedecin: 'pas-un-matricule', actes: { acte: [{ lettreCle: 'C', coefficient: 1 }] }, dateSoins: '2026-12-10',
    }), (e) => nomFaute(e) === 'RequeteInvalideFault');
  });

  test('emettreFeuilleDeSoins : feuille certifiée, montants, signature vérifiable, historique', async () => {
    const [f] = await client.emettreFeuilleDeSoinsAsync({
      identifiantPatient: '222724007', matriculeMedecin: 'MED-20431',
      actes: { acte: [{ lettreCle: 'CS', coefficient: 1 }, { lettreCle: 'K', coefficient: 20 }] },
      dateSoins: '2026-12-10', referenceExterne: 'corr-test-soap',
    });
    assert.match(f.numeroFeuille, /^FS-\d{4}-\d{6}$/);
    assert.equal(f.statut, 'CERTIFIEE');
    assert.equal(Number(f.montantTotal), 120);          // CS 60 + K 3 x 20
    assert.equal(Number(f.partCNAM) + Number(f.partPatient), 120);

    const [v] = await client.verifierFeuilleDeSoinsAsync({ numeroFeuille: f.numeroFeuille, signature: f.signature });
    assert.equal(v.signatureValide, true);
    const [falsifiee] = await client.verifierFeuilleDeSoinsAsync({ numeroFeuille: f.numeroFeuille, signature: '00'.repeat(32) });
    assert.equal(falsifiee.signatureValide, false);

    const [h] = await client.consulterHistoriqueAsync({ identifiantPatient: '222724007' });
    const actes = [].concat(h.actes.acte);
    assert.equal(actes[0].numeroFeuille, f.numeroFeuille);
    assert.ok(Number(h.totalPartCNAM) > 0);

    const [cmp] = await client.comparerPrisesEnChargeAsync({ identifiantPatient: '222724007', idPriseEnCharge1: actes[0].numeroFeuille, idPriseEnCharge2: actes[1].numeroFeuille });
    assert.ok(['EQUIVALENTES', actes[0].numeroFeuille, actes[1].numeroFeuille].includes(cmp.plusAvantageuse));
  });

  test('consulterHistorique filtré par période', async () => {
    const [h] = await client.consulterHistoriqueAsync({ identifiantPatient: '172386110', dateDebut: '2026-03-01', dateFin: '2026-03-31' });
    const sejours = [].concat(h.sejours?.sejour ?? []);
    assert.ok(sejours.some((s) => s.motif === 'Décompensation cardiaque'));
  });
});
