import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CircuitOuvertErreur, Disjoncteur, ErreurMetier } from '../src/resilience.js';

const panne = () => Promise.reject(new Error('ECONNREFUSED'));

test('nouvelles tentatives avant de déclarer un échec', async () => {
  let n = 0;
  const d = new Disjoncteur('soap', { seuil: 3, tentatives: 2, attenteInitialeMs: 1 });
  const r = await d.executer(async () => { n++; if (n < 3) throw new Error('timeout'); return 'ok'; });
  assert.equal(r, 'ok');
  assert.equal(n, 3);
  assert.equal(d.stats.nouvellesTentatives, 2);
  assert.equal(d.etat, 'FERME');
});

test('le circuit s\'ouvre après le seuil puis rejette sans appeler', async () => {
  let t = 0;
  const d = new Disjoncteur('rest', { seuil: 2, tentatives: 0, delaiMs: 1000, horloge: () => t });
  await assert.rejects(d.executer(panne));
  assert.equal(d.etat, 'FERME');
  await assert.rejects(d.executer(panne));
  assert.equal(d.etat, 'OUVERT');
  let appele = false;
  await assert.rejects(d.executer(async () => { appele = true; }), CircuitOuvertErreur);
  assert.equal(appele, false);
  assert.equal(d.stats.rejets, 1);
});

test('demi-ouvert : un succès referme le circuit et déclenche le rejeu', async () => {
  let t = 0;
  let fermetures = 0;
  const d = new Disjoncteur('graphql', { seuil: 1, tentatives: 0, delaiMs: 1000, horloge: () => t, surFermeture: () => fermetures++ });
  await assert.rejects(d.executer(panne));
  t = 1500;
  assert.equal(await d.executer(async () => 42), 42);
  assert.equal(d.etat, 'FERME');
  assert.equal(fermetures, 1);
});

test('demi-ouvert : un échec rouvre immédiatement', async () => {
  let t = 0;
  const d = new Disjoncteur('soap', { seuil: 1, tentatives: 2, delaiMs: 1000, attenteInitialeMs: 1, horloge: () => t });
  await assert.rejects(d.executer(panne));
  t = 1500;
  let essais = 0;
  await assert.rejects(d.executer(() => { essais++; return panne(); }));
  assert.equal(essais, 1);              // pas de nouvelle tentative en demi-ouvert
  assert.equal(d.etat, 'OUVERT');
});

test('une erreur métier n\'est ni retentée ni comptée comme panne', async () => {
  let n = 0;
  const d = new Disjoncteur('soap', { seuil: 1, tentatives: 2, attenteInitialeMs: 1 });
  await assert.rejects(d.executer(async () => { n++; throw new ErreurMetier('DroitsExpiresFault'); }), (e) => e.metier);
  assert.equal(n, 1);
  assert.equal(d.etat, 'FERME');
});

test('panne simulée depuis l\'interface', async () => {
  const d = new Disjoncteur('rest', { seuil: 1, tentatives: 0 });
  d.panneSimulee = true;
  await assert.rejects(d.executer(async () => 1), /panne simulée/);
  assert.equal(d.etatPublic().etat, 'OUVERT');
});
