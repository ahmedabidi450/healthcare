/**
 * Tests d'intégration de l'API REST contre une vraie base PostgreSQL (DATABASE_URL).
 * Ignorés si la base n'est pas joignable.
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { creerApp } from '../src/app.js';
import { initialiser, pool } from '../src/db.js';

let base;
let disponible = true;
try {
  await pool.query('SELECT 1');
} catch {
  disponible = false;
}

const appel = async (methode, chemin, { corps, role, patientId } = {}) => {
  const headers = { 'content-type': 'application/json' };
  if (role) headers['x-user-role'] = role;
  if (patientId) headers['x-patient-id'] = patientId;
  const r = await fetch(`${base}${chemin}`, { method: methode, headers, body: corps ? JSON.stringify(corps) : undefined });
  return { status: r.status, corps: r.status === 204 ? null : await r.json(), location: r.headers.get('location') };
};

describe('API REST portail patient', { skip: !disponible && 'PostgreSQL indisponible' }, () => {
  let serveur;
  before(async () => {
    await initialiser({ tentatives: 1 });
    serveur = creerApp().listen(0);
    base = `http://127.0.0.1:${serveur.address().port}`;
  });
  after(async () => {
    serveur?.close();
    await pool.end();
  });

  test('profil : lecture, mise à jour validée, accès refusé à un autre patient', async () => {
    const lu = await appel('GET', '/api/patients/222724007', { role: 'PATIENT', patientId: '222724007' });
    assert.equal(lu.status, 200);
    assert.match(lu.corps.dateNaissance, /^\d{4}-\d{2}-\d{2}$/);

    const invalide = await appel('PUT', '/api/patients/222724007', { role: 'PATIENT', patientId: '222724007', corps: { telephone: '123' } });
    assert.equal(invalide.status, 400);
    assert.ok(invalide.corps.erreur.details.some((d) => d.champ === 'telephone'));

    const maj = await appel('PUT', '/api/patients/222724007', {
      role: 'PATIENT', patientId: '222724007',
      corps: { telephone: '+216 55 000 111', email: 'nouvel.email@exemple.tn', adresse: 'Rue de test 12, Tunis', contactUrgence: { nom: 'Contact Test', telephone: '+216 22 333 444' } },
    });
    assert.equal(maj.status, 200);
    assert.equal(maj.corps.email, 'nouvel.email@exemple.tn');

    assert.equal((await appel('GET', '/api/patients/143061904', { role: 'PATIENT', patientId: '222724007' })).status, 403);
    assert.equal((await appel('GET', '/api/patients', { role: 'PATIENT', patientId: '222724007' })).status, 403);
    assert.equal((await appel('GET', '/api/patients/999999999')).status, 404);
  });

  test('ordonnances paginées', async () => {
    const r = await appel('GET', '/api/patients/172386110/ordonnances?taille=1');
    assert.equal(r.status, 200);
    assert.equal(r.corps.contenu.length, 1);
    assert.ok(r.corps.totalElements >= 2);
  });

  test('rendez-vous : création 201, double réservation 409, modification, annulation 204', async () => {
    const { corps: libres } = await appel('GET', '/api/creneaux?medecinId=M-03&taille=2');
    assert.equal(libres.contenu.length, 2);
    const [c1, c2] = libres.contenu;

    const cree = await appel('POST', '/api/rendez-vous', { role: 'PATIENT', patientId: '193399801', corps: { medecinId: 'M-03', debut: c1.debut, motif: 'Test' } });
    assert.equal(cree.status, 201);
    assert.equal(cree.location, `/api/rendez-vous/${cree.corps.id}`);
    assert.equal(cree.corps.patientId, '193399801');

    const doublon = await appel('POST', '/api/rendez-vous', { role: 'PATIENT', patientId: '243737698', corps: { medecinId: 'M-03', debut: c1.debut } });
    assert.equal(doublon.status, 409);
    assert.equal(doublon.corps.erreur.code, 'CRENEAU_PRIS');

    const horsPlage = await appel('POST', '/api/rendez-vous', { role: 'PATIENT', patientId: '193399801', corps: { medecinId: 'M-03', debut: '2030-01-01T03:17:00Z' } });
    assert.equal(horsPlage.status, 400);

    // un autre patient ne voit pas ce rendez-vous
    assert.equal((await appel('GET', `/api/rendez-vous/${cree.corps.id}`, { role: 'PATIENT', patientId: '243737698' })).status, 404);

    const modifie = await appel('PUT', `/api/rendez-vous/${cree.corps.id}`, { role: 'PATIENT', patientId: '193399801', corps: { debut: c2.debut } });
    assert.equal(modifie.status, 200);
    assert.equal(new Date(modifie.corps.debut).toISOString(), new Date(c2.debut).toISOString());

    assert.equal((await appel('DELETE', `/api/rendez-vous/${cree.corps.id}`, { role: 'PATIENT', patientId: '193399801' })).status, 204);
    assert.equal((await appel('DELETE', `/api/rendez-vous/${cree.corps.id}`, { role: 'PATIENT', patientId: '193399801' })).status, 409);

    // le créneau libéré est de nouveau réservable
    const reprise = await appel('POST', '/api/rendez-vous', { corps: { patientId: '243737698', medecinId: 'M-03', debut: c2.debut } });
    assert.equal(reprise.status, 201);
  });

  test('rendez-vous d\'urgence réservé par l\'orchestrateur', async () => {
    const r = await appel('POST', '/api/rendez-vous/urgence', { corps: { patientId: '235427183', motif: 'DESATURATION', scoreNews2: 6, correlationId: 'test-corr-1' } });
    assert.equal(r.status, 201);
    assert.equal(r.corps.urgence, true);
    assert.equal(r.corps.correlationId, 'test-corr-1');
    assert.ok(new Date(r.corps.debut) - Date.now() < 49 * 3600e3);
    assert.equal((await appel('POST', '/api/rendez-vous/urgence', { role: 'PATIENT', patientId: '235427183', corps: { patientId: '235427183', motif: 'x' } })).status, 403);
  });

  test('missions ambulance : engagement, idempotence, transitions, libération', async () => {
    const m = await appel('POST', '/api/ambulances/missions', { corps: { patientId: '206102977', motif: 'CHUTE', priorite: 'P1', correlationId: 'test-corr-2' } });
    assert.equal(m.status, 201);
    assert.equal(m.corps.statut, 'ENGAGEE');
    assert.ok(m.corps.etaMinutes >= 3);

    const encore = await appel('POST', '/api/ambulances/missions', { corps: { patientId: '206102977', motif: 'CHUTE' } });
    assert.equal(encore.status, 200);
    assert.equal(encore.corps.id, m.corps.id);

    const saut = await appel('PATCH', `/api/ambulances/missions/${m.corps.id}/statut`, { corps: { statut: 'TRANSPORT' } });
    assert.equal(saut.status, 409);
    for (const statut of ['SUR_PLACE', 'TRANSPORT', 'ARRIVEE_HOPITAL', 'CLOTUREE']) {
      const r = await appel('PATCH', `/api/ambulances/missions/${m.corps.id}/statut`, { role: 'AMBULANCIER', corps: { statut } });
      assert.equal(r.status, 200, statut);
    }
    const fin = await appel('GET', `/api/ambulances/missions/${m.corps.id}`, { role: 'MEDECIN' });
    assert.equal(fin.corps.journal.length, 5);
    const flotte = await appel('GET', '/api/ambulances', { role: 'MEDECIN' });
    assert.equal(flotte.corps.find((a) => a.id === m.corps.ambulanceId).statut, 'DISPONIBLE');
    assert.equal((await appel('GET', '/api/ambulances', { role: 'PATIENT', patientId: '172386110' })).status, 403);
  });
});
