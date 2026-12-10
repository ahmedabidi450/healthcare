import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actesFactures, news2, trier } from '../src/triage.js';

const mesure = (o = {}) => ({ frequenceCardiaque: 75, spo2: 98, frequenceRespiratoire: 16, tensionSystolique: 120, temperature: 37, conscience: 'A', ...o });

test('NEWS2 : patient normal à 0, échelle 2 pour la BPCO', () => {
  assert.equal(news2(mesure()).score, 0);
  assert.equal(news2(mesure({ spo2: 89 })).detail.spo2, 3);
  assert.equal(news2(mesure({ spo2: 89 }), { echelle2: true }).detail.spo2, 0);
});

test('risque élevé (NEWS2 ≥ 7) : ambulance en P1', () => {
  const t = trier({ niveau: 'CRITIQUE', type: 'DESATURATION', scoreNews2: 8 }, [mesure({ spo2: 84, frequenceRespiratoire: 33, frequenceCardiaque: 122 })]);
  assert.equal(t.niveauRisque, 'ELEVE');
  assert.equal(t.decision, 'AMBULANCE');
  assert.equal(t.priorite, 'P1');
  assert.ok(t.conduiteATenir[0].includes('Oxygénothérapie'));
});

test('risque moyen (NEWS2 5–6) : rendez-vous d\'urgence', () => {
  const m = mesure({ frequenceCardiaque: 125, frequenceRespiratoire: 22, spo2: 95 }); // FC 2 + FR 2 + SpO2 1 = 5
  assert.equal(news2(m).score, 5);
  const t = trier({ niveau: 'ALERTE', type: 'TACHYCARDIE', scoreNews2: 5 }, [m]);
  assert.equal(t.decision, 'RDV_URGENCE');
  assert.equal(t.priorite, 'P2');
});

test('une alerte CRITIQUE avec un NEWS2 bas reste au moins un risque moyen', () => {
  const t = trier({ niveau: 'CRITIQUE', type: 'TACHYCARDIE', scoreNews2: 3 }, [mesure({ frequenceCardiaque: 135 })]);
  assert.equal(t.niveauRisque, 'MOYEN');
  assert.equal(t.decision, 'RDV_URGENCE');
});

test('événement majeur (chute) : ambulance même avec un NEWS2 faible', () => {
  const t = trier({ niveau: 'CRITIQUE', type: 'CHUTE', scoreNews2: 0 }, [mesure()]);
  assert.equal(t.decision, 'AMBULANCE');
  assert.equal(t.priorite, 'P2');
  assert.match(t.justification, /quel que soit le score/);
});

test('le pire score récent l\'emporte sur une dernière mesure rassurante', () => {
  const t = trier({ niveau: 'CRITIQUE', type: 'DESATURATION', scoreNews2: 0 }, [mesure({ spo2: 84, frequenceRespiratoire: 32 }), mesure()]);
  assert.ok(t.score >= 6);
});

test('déclenchement manuel sur patient stable : surveillance', () => {
  const t = trier({ niveau: 'INFO', type: 'DECLENCHEMENT_MANUEL', scoreNews2: 0 }, [mesure()]);
  assert.equal(t.decision, 'SURVEILLANCE');
});

test('actes facturés à la clôture', () => {
  assert.deepEqual(actesFactures('AMBULANCE').map((a) => a.lettreCle), ['FU', 'K']);
  assert.deepEqual(actesFactures('RDV_URGENCE').map((a) => a.lettreCle), ['CS']);
});
