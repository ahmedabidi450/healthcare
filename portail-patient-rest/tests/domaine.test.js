import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ambulanceLaPlusProche, debutUrgence, distanceKm, etaMinutes, joursOuvres, pageDe, pagination, plages, transitionMissionValide,
} from '../src/domaine.js';

// Mercredi 9 décembre 2026, 10:00 à Tunis
const MERCREDI = Date.parse('2026-12-09T09:00:00Z');

test('les jours ouvrés excluent le week-end', () => {
  const jours = joursOuvres(14, MERCREDI);
  assert.equal(jours.length, 10);
  assert.equal(jours[0], '2026-12-09');
  assert.ok(!jours.includes('2026-12-12') && !jours.includes('2026-12-13'));
});

test('les plages sont générées à l\'heure de Tunis', () => {
  const p = plages({ heures: ['08:30', '14:00'], dureeMinutes: 30, horizon: 1 }, MERCREDI);
  assert.equal(p.length, 2);
  assert.equal(p[0].debut.toISOString(), '2026-12-09T07:30:00.000Z');
  assert.equal(p[0].fin.getTime() - p[0].debut.getTime(), 30 * 60e3);
});

test('le créneau d\'urgence démarre au quart d\'heure, au moins 15 min plus tard', () => {
  const d = debutUrgence(Date.parse('2026-12-09T09:07:00Z'));
  assert.equal(d.toISOString(), '2026-12-09T09:30:00.000Z');
});

test('distance et temps d\'arrivée', () => {
  const tunis = { lat: 36.8065, lng: 10.1815 };
  const goulette = { lat: 36.8183, lng: 10.305 };
  const km = distanceKm(tunis, goulette);
  assert.ok(km > 10 && km < 12, `distance ${km}`);
  assert.equal(distanceKm(tunis, tunis), 0);
  assert.equal(etaMinutes(0), 3);
  assert.equal(etaMinutes(15), 22);
});

test('l\'ambulance choisie est la plus proche parmi les disponibles', () => {
  const flotte = [
    { id: 'A', statut: 'DISPONIBLE', lat: 36.9, lng: 10.3 },
    { id: 'B', statut: 'EN_MISSION', lat: 36.8, lng: 10.18 },
    { id: 'C', statut: 'DISPONIBLE', lat: 36.81, lng: 10.2 },
  ];
  assert.equal(ambulanceLaPlusProche(flotte, { lat: 36.8, lng: 10.18 }).ambulance.id, 'C');
  assert.equal(ambulanceLaPlusProche(flotte.map((a) => ({ ...a, statut: 'EN_MISSION' })), { lat: 0, lng: 0 }), null);
});

test('les missions n\'avancent que vers l\'avant', () => {
  assert.ok(transitionMissionValide('ENGAGEE', 'SUR_PLACE'));
  assert.ok(transitionMissionValide('SUR_PLACE', 'TRANSPORT'));
  assert.ok(transitionMissionValide('ENGAGEE', 'CLOTUREE'));
  assert.ok(!transitionMissionValide('ENGAGEE', 'TRANSPORT'));
  assert.ok(!transitionMissionValide('TRANSPORT', 'SUR_PLACE'));
  assert.ok(!transitionMissionValide('CLOTUREE', 'CLOTUREE'));
});

test('pagination bornée', () => {
  assert.deepEqual(pagination({}), { page: 0, taille: 20, offset: 0 });
  assert.deepEqual(pagination({ page: '2', taille: '500' }), { page: 2, taille: 100, offset: 200 });
  assert.deepEqual(pagination({ page: '-3', taille: 'x' }), { page: 0, taille: 20, offset: 0 });
  assert.deepEqual(pageDe([1, 2], 41, { page: 0, taille: 20 }), { contenu: [1, 2], page: 0, taille: 20, totalElements: 41, totalPages: 3 });
});

test('simulation des missions : délais accélérés, bornés à 8 s minimum', async () => {
  process.env.SIMULATION_ACCELERATION = '10';
  const { delaiEtape } = await import('../src/simulation.js');
  assert.equal(delaiEtape('ENGAGEE', 6), 36);        // 6 min de trajet -> 36 s
  assert.equal(delaiEtape('ARRIVEE_HOPITAL', 0), 30);
  assert.equal(delaiEtape('ENGAGEE', 0), 8);
  assert.equal(delaiEtape('CLOTUREE', 5), Infinity);
});
