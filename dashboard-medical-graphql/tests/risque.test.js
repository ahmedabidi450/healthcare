import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PubSub } from '../src/pubsub.js';
import { age, fusionnerConstantes, news2, niveauRisque, versConstante } from '../src/risque.js';

test('niveau de risque dérivé du NEWS2', () => {
  assert.equal(niveauRisque(null), 'INCONNU');
  assert.equal(niveauRisque({ scoreNews2: 2 }), 'FAIBLE');
  assert.equal(niveauRisque({ scoreNews2: 5 }), 'MOYEN');
  assert.equal(niveauRisque({ scoreNews2: 7 }), 'ELEVE');
  assert.equal(niveauRisque({ scoreNews2: 0, niveau: 'CRITIQUE' }), 'ELEVE'); // chute : seuil critique sans NEWS2 élevé
});

test('NEWS2 simplifié identique au service gRPC', () => {
  assert.equal(news2({ frequenceCardiaque: 75, spo2: 98, frequenceRespiratoire: 16, tensionSystolique: 120, temperature: 37 }), 0);
  assert.equal(news2({ frequenceCardiaque: 150, spo2: 85, frequenceRespiratoire: 28, tensionSystolique: 85, temperature: 39.5, conscience: 'V' }), 17);
});

test('conversion d\'une mesure gRPC en constante GraphQL', () => {
  const c = versConstante({ horodatage: '2026-12-10T10:00:00Z', frequenceCardiaque: 80, spo2: 97, frequenceRespiratoire: 16, tensionSystolique: 120, tensionDiastolique: 80, temperature: 36.849998, conscience: '', chute: false, scoreNews2: 0, niveau: 'NIVEAU_INCONNU' });
  assert.equal(c.temperature, 36.8);
  assert.equal(c.conscience, 'A');
  assert.equal(c.niveau, null);
  assert.equal(c.source, 'CAPTEUR');
});

test('âge calculé à la date anniversaire', () => {
  assert.equal(age('1985-06-17', new Date('2026-06-16T12:00:00Z')), 40);
  assert.equal(age('1985-06-17', new Date('2026-06-17T12:00:00Z')), 41);
});

test('fusion capteur + saisies triée et limitée', () => {
  const capteur = [{ horodatage: '2026-12-10T10:00:01Z' }, { horodatage: '2026-12-10T10:00:03Z' }];
  const saisies = [{ horodatage: '2026-12-10T10:00:02Z', source: 'SAISIE' }];
  const r = fusionnerConstantes(capteur, saisies, 2);
  assert.deepEqual(r.map((x) => x.horodatage), ['2026-12-10T10:00:02Z', '2026-12-10T10:00:03Z']);
});

test('PubSub : itérateur filtré et désabonnement', async () => {
  const ps = new PubSub();
  const it = ps.iterateur('A', (v) => v.niveau === 'CRITIQUE');
  ps.publier('A', { niveau: 'INFO' });
  ps.publier('A', { niveau: 'CRITIQUE', id: 1 });
  assert.deepEqual(await it.next(), { value: { niveau: 'CRITIQUE', id: 1 }, done: false });
  const attente = it.next();
  ps.publier('A', { niveau: 'CRITIQUE', id: 2 });
  assert.equal((await attente).value.id, 2);
  await it.return();
  assert.equal(ps.nombreAbonnes('A'), 0);
  assert.equal((await it.next()).done, true);
});
