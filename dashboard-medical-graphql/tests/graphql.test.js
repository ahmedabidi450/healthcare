/**
 * Tests d'intégration GraphQL contre le service démarré (GRAPHQL_URL, défaut http://localhost:4000/graphql).
 * Ignorés si le service n'est pas joignable.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createClient } from 'graphql-ws';
import WebSocket from 'ws';

const URL_GQL = process.env.GRAPHQL_URL || 'http://localhost:4000/graphql';
let disponible = true;
try {
  await fetch(URL_GQL.replace('/graphql', '/health'), { signal: AbortSignal.timeout(1500) });
} catch {
  disponible = false;
}

async function gql(query, variables, role = 'MEDECIN') {
  const r = await fetch(URL_GQL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-user-role': role, 'x-user-id': 'dr.test' }, body: JSON.stringify({ query, variables }) });
  return r.json();
}

describe('service GraphQL tableau de bord', { skip: !disponible && 'service GraphQL non démarré' }, () => {
  test('patient(id) : profil + constantes + alertes + traitement en une requête', async () => {
    const { data, errors } = await gql(`query ($id: ID!) { patient(id: $id) {
      id nom age service { code nom } medecinTraitant { nom } traitements { medicament dosage }
      derniereConstante { frequenceCardiaque spo2 } dernieresConstantes(limite: 5) { horodatage }
      niveauRisque alertesRecentes(limite: 3) { id } historiqueSoins(limite: 2) { type libelle } } }`, { id: '172386110' });
    assert.equal(errors, undefined);
    assert.equal(data.patient.id, '172386110');
    assert.equal(data.patient.service.code, 'CARDIOLOGIE');
    assert.ok(data.patient.traitements.length >= 1);
    assert.ok(data.patient.historiqueSoins.length >= 1);
    assert.ok(['INCONNU', 'FAIBLE', 'MOYEN', 'ELEVE'].includes(data.patient.niveauRisque));
  });

  test('patients(filtre) : service, pathologie, recherche', async () => {
    const { data } = await gql('{ pneumo: patients(filtre: { service: "PNEUMOLOGIE" }) { id service { code } } bpco: patients(filtre: { pathologie: "bpco" }) { id pathologies } tous: patients { id } }');
    assert.ok(data.pneumo.length >= 6 && data.pneumo.every((p) => p.service.code === 'PNEUMOLOGIE'));
    assert.ok(data.bpco.length >= 1 && data.bpco.every((p) => p.pathologies.some((x) => /bpco/i.test(x))));
    assert.equal(data.tous.length, 20);
  });

  test('historiqueSoins(patientId, depuis, limite)', async () => {
    const { data } = await gql('{ historiqueSoins(patientId: "172386110", depuis: "2026-01-01", limite: 3) { date type } }');
    assert.ok(data.historiqueSoins.length <= 3);
    assert.ok(data.historiqueSoins.every((s) => s.date >= '2026-01-01'));
  });

  test('fiche d\'intervention : création, mise à jour de statut, clôture', async () => {
    const { data: c, errors } = await gql(`mutation ($input: FicheInput!) { creerFicheIntervention(input: $input) { id statut decision couverture { statut } timeline { etape } patient { nom } } }`, {
      input: {
        correlationId: 'corr-test-gql', patientId: '134751389', niveauAlerte: 'CRITIQUE', typeAlerte: 'DESATURATION', scoreNews2: 8, decision: 'AMBULANCE',
        couverture: { statut: 'A_REGULARISER', motif: 'SOAP indisponible' },
        mission: { id: 'MIS-TEST', ambulance: 'NOUR 1', etaMinutes: 9, statut: 'ENGAGEE' },
        conduiteATenir: ['Oxygénothérapie'],
        timeline: [{ etape: 'Alerte reçue', protocole: 'gRPC', statut: 'SUCCES', horodatage: new Date().toISOString(), dureeMs: 3 }],
      },
    });
    assert.equal(errors, undefined);
    assert.match(c.creerFicheIntervention.id, /^FI-\d{4}$/);
    assert.equal(c.creerFicheIntervention.statut, 'OUVERTE');
    const id = c.creerFicheIntervention.id;

    const { data: m } = await gql('mutation ($id: ID!) { mettreAJourStatutFiche(id: $id, statut: CLOTUREE, details: { valideePar: "Dr. Test", numeroFeuilleSoins: "FS-2026-000999", etapes: [{ etape: "Feuille de soins", protocole: "SOAP", statut: "SUCCES", horodatage: "2026-12-10T10:00:00Z" }, { etape: "Clôture", protocole: "GraphQL", statut: "SUCCES", horodatage: "2026-12-10T10:00:01Z" }] }) { statut valideePar timeline { etape } } }', { id });
    assert.equal(m.mettreAJourStatutFiche.statut, 'CLOTUREE');
    assert.equal(m.mettreAJourStatutFiche.timeline.length, 3);

    const { errors: e2 } = await gql('mutation ($id: ID!) { mettreAJourStatutFiche(id: $id, statut: EN_COURS) { id } }', { id });
    assert.equal(e2[0].extensions.code, 'BAD_USER_INPUT');

    const { data: h } = await gql('{ historiqueSoins(patientId: "134751389", limite: 1) { type } }');
    assert.equal(h.historiqueSoins[0].type, 'INTERVENTION_URGENCE');
  });

  test('enregistrerConstantes calcule le NEWS2 ; réservé au personnel', async () => {
    const input = { patientId: '168468256', frequenceCardiaque: 118, spo2: 93, frequenceRespiratoire: 23, tensionSystolique: 105, tensionDiastolique: 70, temperature: 38.4 };
    const { data } = await gql('mutation ($input: ConstantesInput!) { enregistrerConstantes(input: $input) { scoreNews2 niveau source } }', { input });
    assert.equal(data.enregistrerConstantes.source, 'SAISIE');
    assert.equal(data.enregistrerConstantes.scoreNews2, 2 + 2 + 1 + 2 + 0 + 1);
    const { errors } = await gql('mutation ($input: ConstantesInput!) { enregistrerConstantes(input: $input) { scoreNews2 } }', { input }, 'PATIENT');
    assert.equal(errors[0].extensions.code, 'FORBIDDEN');
  });

  test('statistiques', async () => {
    const { data } = await gql('{ statistiques { totalPatients parNiveau { niveau total } parService { service total } } }');
    assert.equal(data.statistiques.totalPatients, 20);
    assert.equal(data.statistiques.parService.length, 3);
    assert.equal(data.statistiques.parNiveau.reduce((s, n) => s + n.total, 0), 20);
  });

  test('subscription ficheMiseAJour via graphql-ws', async () => {
    const client = createClient({ url: URL_GQL.replace('http', 'ws'), webSocketImpl: WebSocket, connectionParams: {} });
    const recue = new Promise((ok, ko) => {
      const fin = client.subscribe({ query: 'subscription { ficheMiseAJour { id patientId } }' }, {
        next: (v) => { ok(v.data.ficheMiseAJour); fin(); },
        error: ko,
        complete: () => {},
      });
    });
    await new Promise((r) => setTimeout(r, 300));
    await gql('mutation ($input: FicheInput!) { creerFicheIntervention(input: $input) { id } }', {
      input: { correlationId: 'corr-sub', patientId: '143061904', niveauAlerte: 'ALERTE', typeAlerte: 'TACHYCARDIE', scoreNews2: 5, decision: 'RDV_URGENCE', couverture: { statut: 'OUVERTE', tauxRemboursement: 0.5 } },
    });
    const fiche = await Promise.race([recue, new Promise((_, ko) => setTimeout(() => ko(new Error('aucun événement reçu')), 4000))]);
    assert.equal(fiche.patientId, '143061904');
    await client.dispose();
  });
});
