#!/usr/bin/env node
/**
 * Test de bout en bout du workflow d'urgence, uniquement à travers l'API Gateway (aucune dépendance).
 *
 *   node docs/tests/scenario-bout-en-bout.mjs [url_gateway] [patient]
 *   ex. node docs/tests/scenario-bout-en-bout.mjs http://localhost:8080 155765080
 *
 * 1. l'administration lance « détresse respiratoire » sur le capteur du patient (gRPC DeclencherScenario)
 * 2. on attend l'alerte CRITIQUE et le workflow automatique (gRPC -> triage -> SOAP -> REST -> GraphQL -> SSE)
 * 3. le médecin valide : feuille de soins SOAP puis fiche GraphQL clôturée
 * 4. on vérifie la mission REST, la fiche GraphQL et l'historique SOAP
 */
const GW = (process.argv[2] ?? 'http://localhost:8080').replace(/\/$/, '');
const PATIENT = process.argv[3] ?? '155765080';
// Mot de passe des comptes de démonstration : variable DEMO_PASSWORD, sinon lu dans le fichier .env du projet
if (!process.env.DEMO_PASSWORD) { try { process.loadEnvFile(new URL('../../.env', import.meta.url)); } catch { /* pas de .env */ } }
const MDP = process.env.DEMO_PASSWORD;
if (!MDP) { console.error('DEMO_PASSWORD manquant : définissez-le dans .env (node scripts/generer-env.mjs)'); process.exit(1); }

let echecs = 0;
const ok = (cond, message) => {
  console.log(`${cond ? '  ✔' : '  ✘'} ${message}`);
  if (!cond) echecs++;
  return cond;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function appel(jeton, chemin, { methode = 'GET', corps, texte, entetes = {} } = {}) {
  const r = await fetch(`${GW}${chemin}`, {
    method: methode,
    headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps ? { 'content-type': 'application/json' } : {}), ...entetes },
    body: corps ? JSON.stringify(corps) : texte,
  });
  const type = r.headers.get('content-type') ?? '';
  return { status: r.status, corps: type.includes('json') ? await r.json() : await r.text() };
}

async function connecter(identifiant) {
  const r = await appel(null, '/api/auth/login', { methode: 'POST', corps: { identifiant, motDePasse: MDP } });
  if (r.status !== 200) throw new Error(`Connexion ${identifiant} impossible (${r.status}) : ${JSON.stringify(r.corps)}`);
  return r.corps.jeton;
}

console.log(`Gateway ${GW} — patient ${PATIENT}\n`);
console.log('0. Plateforme');
const sante = await appel(null, '/api/gateway/sante');
ok(sante.corps.statut === 'OPERATIONNEL', `tous les services répondent (${sante.corps.services.map((s) => `${s.cle}:${s.statut}`).join(', ')})`);

const admin = await connecter('admin.facturation');
const medecin = await connecter('dr.saadaoui');

console.log('1. Scénario « détresse respiratoire » (gRPC DeclencherScenario)');
const avant = (await appel(medecin, `/api/orchestration/workflows?patientId=${PATIENT}`)).corps.map((w) => w.id);
const t0 = Date.now();
const sc = await appel(admin, '/api/demo/scenarios', { methode: 'POST', corps: { patientId: PATIENT, scenario: 'DETRESSE_RESPIRATOIRE', dureeSecondes: 40 } });
ok(sc.status === 202, `consigne transmise au capteur : ${sc.corps.message ?? JSON.stringify(sc.corps)}`);

console.log('2. Alerte critique et workflow automatique');
let wf;
for (let i = 0; i < 40 && !wf; i++) {
  await pause(1000);
  wf = (await appel(medecin, `/api/orchestration/workflows?patientId=${PATIENT}`)).corps
    .find((w) => !avant.includes(w.id) && w.statut !== 'EN_COURS');
}
if (!ok(!!wf, `workflow ${wf?.id ?? '—'} terminé ${((Date.now() - t0) / 1000).toFixed(1)} s après le lancement (montée progressive des constantes comprise)`)) process.exit(1);
const detail = (await appel(medecin, `/api/orchestration/workflows/${wf.id}`)).corps;
for (const e of detail.etapes) console.log(`     ${e.protocole.padEnd(8)} ${e.statut.padEnd(13)} ${String(e.dureeMs).padStart(5)} ms  ${e.detail.slice(0, 90)}`);
const duree = detail.etapes.reduce((s, e) => s + e.dureeMs, 0);
ok(duree < 2000, `alerte → notification en ${duree} ms (exigence < 2 s)`);
ok(['gRPC', 'Interne', 'SOAP', 'REST', 'GraphQL', 'SSE'].every((p) => detail.etapes.some((e) => e.protocole === p)), 'les 4 protocoles + triage + SSE sont enchaînés');
ok(detail.triage?.decision === 'AMBULANCE', `triage : ${detail.triage?.justification}`);
const etapeRest = detail.etapes.find((x) => x.protocole === 'REST');
ok(!!detail.mission?.id || etapeRest?.statut === 'AVERTISSEMENT', detail.mission ? `mission REST ${detail.mission.id} (${detail.mission.ambulance}, ${detail.mission.etaMinutes} min)` : `pas d'ambulance libre : ${etapeRest?.detail}`);
ok(!!detail.ficheId, `fiche GraphQL ${detail.ficheId}`);
ok(!!detail.correlationId, `correlationId ${detail.correlationId}`);

console.log('3. Validation médicale et clôture');
const cl = await appel(medecin, `/api/orchestration/workflows/${wf.id}/cloture`, { methode: 'POST', corps: { commentaire: 'Test de bout en bout' } });
ok(cl.status === 200 && cl.corps.statut === 'CLOTURE', `workflow ${cl.corps.statut}`);
ok(!!cl.corps.feuille?.numero || detail.couverture?.statut === 'A_REGULARISER', `feuille de soins ${cl.corps.feuille?.numero ?? 'à régulariser'} (${cl.corps.feuille ? `${cl.corps.feuille.montantTotal} DT, part CNAM ${cl.corps.feuille.partCNAM} DT` : ''})`);

console.log('4. Vérifications croisées dans chaque service');
if (detail.mission) {
  const mission = await appel(medecin, `/api/ambulances/missions/${detail.mission.id}`);
  ok(mission.corps.correlationId === detail.correlationId, 'REST : la mission porte le correlationId du workflow');
}
const fiche = await appel(medecin, '/graphql', { methode: 'POST', corps: { query: `{ ficheIntervention(id: "${detail.ficheId}") { statut numeroFeuilleSoins timeline { protocole } } }` } });
const f = fiche.corps.data?.ficheIntervention;
ok(f?.statut === 'CLOTUREE', `GraphQL : fiche ${f?.statut}, timeline de ${f?.timeline.length} étapes`);
if (cl.corps.feuille?.numero) {
  const histo = await appel(admin, '/soap/dossier', {
    methode: 'POST',
    entetes: { 'content-type': 'text/xml; charset=utf-8' },
    texte: `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:da="http://sahalink.tn/dossier-assurance/v1"><soap:Body><da:consulterHistoriqueRequest><da:identifiantPatient>${PATIENT}</da:identifiantPatient></da:consulterHistoriqueRequest></soap:Body></soap:Envelope>`,
  });
  ok(histo.corps.includes(cl.corps.feuille.numero), `SOAP : la feuille ${cl.corps.feuille.numero} figure dans l'historique certifié`);
}

console.log(echecs ? `\n${echecs} vérification(s) en échec` : '\nScénario de bout en bout réussi');
process.exit(echecs ? 1 : 0);
