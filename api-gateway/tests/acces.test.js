import assert from 'node:assert/strict';
import { test } from 'node:test';
import { controlerAcces, estPublic } from '../src/acces.js';

const patient = { role: 'PATIENT', patientId: '172386110' };
const medecin = { role: 'MEDECIN', medecinId: 'M-01' };
const admin = { role: 'ADMIN' };
const ambulancier = { role: 'AMBULANCIER', ambulanceId: 'AMB-01' };

test('routes publiques : contrats, documentation, WSDL, santé', () => {
  assert.ok(estPublic('GET', '/contrats/telemetrie.proto'));
  assert.ok(estPublic('GET', '/docs/'));
  assert.ok(estPublic('GET', '/soap/dossier', { wsdl: '' }));
  assert.ok(estPublic('POST', '/api/auth/login'));
  assert.ok(!estPublic('POST', '/soap/dossier', {}));
  assert.ok(!estPublic('POST', '/graphql'));
  assert.ok(!estPublic('GET', '/flux/alertes'));
});

test('un patient n\'accède qu\'à son dossier et à ses rendez-vous', () => {
  assert.equal(controlerAcces(patient, 'GET', '/api/patients/172386110'), null);
  assert.equal(controlerAcces(patient, 'PUT', '/api/patients/172386110'), null);
  assert.equal(controlerAcces(patient, 'GET', '/api/patients/172386110/ordonnances'), null);
  assert.equal(controlerAcces(patient, 'POST', '/api/rendez-vous'), null);
  assert.equal(controlerAcces(patient, 'GET', '/api/creneaux'), null);
  assert.ok(controlerAcces(patient, 'GET', '/api/patients/222724007'));
  assert.ok(controlerAcces(patient, 'GET', '/api/patients/1723861100'));   // pas de préfixe trompeur
  assert.ok(controlerAcces(patient, 'POST', '/graphql'));
  assert.ok(controlerAcces(patient, 'POST', '/soap/dossier'));
  assert.ok(controlerAcces(patient, 'GET', '/flux/alertes'));
  assert.ok(controlerAcces(patient, 'GET', '/api/ambulances/missions'));
});

test('l\'ambulancier voit les missions et le flux d\'alertes, pas les dossiers', () => {
  assert.equal(controlerAcces(ambulancier, 'GET', '/api/ambulances/missions'), null);
  assert.equal(controlerAcces(ambulancier, 'PATCH', '/api/ambulances/missions/MIS-0001/statut'), null);
  assert.equal(controlerAcces(ambulancier, 'GET', '/flux/alertes'), null);
  assert.equal(controlerAcces(ambulancier, 'GET', '/flux/constantes'), null);
  assert.equal(controlerAcces(ambulancier, 'GET', '/api/orchestration/workflows'), null);
  assert.ok(controlerAcces(ambulancier, 'POST', '/api/orchestration/workflows'));
  assert.ok(controlerAcces(ambulancier, 'GET', '/api/patients/172386110'));
  assert.ok(controlerAcces(ambulancier, 'POST', '/soap/dossier'));
});

test('le médecin ne pilote ni les pannes ni les scénarios', () => {
  assert.equal(controlerAcces(medecin, 'POST', '/graphql'), null);
  assert.equal(controlerAcces(medecin, 'POST', '/api/orchestration/workflows/WF-1/cloture'), null);
  assert.ok(controlerAcces(medecin, 'PUT', '/api/orchestration/resilience/pannes/soap'));
  assert.ok(controlerAcces(medecin, 'POST', '/api/demo/scenarios'));
  assert.equal(controlerAcces(medecin, 'GET', '/api/orchestration/resilience'), null);
});

test('l\'administrateur ne valide pas les interventions médicales', () => {
  assert.equal(controlerAcces(admin, 'POST', '/soap/dossier'), null);
  assert.equal(controlerAcces(admin, 'PUT', '/api/orchestration/resilience/pannes/rest'), null);
  assert.ok(controlerAcces(admin, 'POST', '/api/orchestration/workflows/WF-1/cloture'));
});
