import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculerFeuille, comparer, droitsExpires, plafondRestant, signatureValide, signer, tauxRemboursement } from '../src/cnam.js';

test('taux : ALD 100 %, publique et privée 80 %, remboursement 50 %', () => {
  assert.equal(tauxRemboursement({ filiere: 'PUBLIQUE', ald: true }), 1);
  assert.equal(tauxRemboursement({ filiere: 'PUBLIQUE', ald: false }), 0.8);
  assert.equal(tauxRemboursement({ filiere: 'PRIVEE', ald: false }), 0.8);
  assert.equal(tauxRemboursement({ filiere: 'REMBOURSEMENT', ald: false }), 0.5);
});

test('calcul d\'une feuille multi-actes au millime', () => {
  const f = calculerFeuille({ filiere: 'REMBOURSEMENT', ald: false, plafondAnnuel: 650, plafondConsomme: 0 },
    [{ lettreCle: 'CS', coefficient: 1 }, { lettreCle: 'B', coefficient: 120 }]);
  assert.equal(f.montantTotal, 102);          // 60 + 0,35 x 120
  assert.equal(f.partCNAM, 51);
  assert.equal(f.partPatient, 51);
  assert.equal(f.lignes[1].cotation, 'B 120');
});

test('le plafond annuel limite la part CNAM hors ALD, pas en ALD', () => {
  const actes = [{ lettreCle: 'FU', coefficient: 1 }];
  const presqueEpuise = calculerFeuille({ filiere: 'PUBLIQUE', ald: false, plafondAnnuel: 650, plafondConsomme: 600 }, actes);
  assert.equal(presqueEpuise.partCNAM, 50);
  assert.equal(presqueEpuise.partPatient, 100);
  const ald = calculerFeuille({ filiere: 'PUBLIQUE', ald: true, plafondAnnuel: 1500, plafondConsomme: 1500 }, actes);
  assert.equal(ald.partCNAM, 150);
  assert.equal(plafondRestant({ ald: true }), -1);
  assert.equal(plafondRestant({ ald: false, plafondAnnuel: 650, plafondConsomme: 700 }), 0);
});

test('actes invalides rejetés', () => {
  const a = { filiere: 'PUBLIQUE', ald: false, plafondAnnuel: 650, plafondConsomme: 0 };
  assert.throws(() => calculerFeuille(a, []), /Au moins un acte/);
  assert.throws(() => calculerFeuille(a, [{ lettreCle: 'XX', coefficient: 1 }]), /Lettre-clé inconnue/);
  assert.throws(() => calculerFeuille(a, [{ lettreCle: 'C', coefficient: 0 }]), /Coefficient invalide/);
});

test('expiration des droits', () => {
  const ref = new Date('2026-12-10T12:00:00Z');
  assert.equal(droitsExpires('2026-06-30', ref), true);
  assert.equal(droitsExpires('2027-06-30', ref), false);
  assert.equal(droitsExpires('2026-12-10', ref), false);   // valable jusqu'à la fin du jour
});

test('comparaison de deux prises en charge', () => {
  const a = { numeroFeuille: 'FS-A', partCNAM: 40, partPatient: 10 };
  const b = { numeroFeuille: 'FS-B', partCNAM: 30, partPatient: 30 };
  assert.deepEqual(comparer(a, b), { ecartPartCNAM: 10, ecartPartPatient: 20, plusAvantageuse: 'FS-A' });
  assert.equal(comparer(a, { ...a, numeroFeuille: 'FS-C' }).plusAvantageuse, 'EQUIVALENTES');
});

test('signature HMAC : intègre et infalsifiable', () => {
  const f = { numero: 'FS-2026-000900', patientId: '172386110', matriculeMedecin: 'MED-20431', dateSoins: '2026-12-10', montantTotal: 60, partCNAM: 60 };
  const s = signer('cle', f);
  assert.ok(signatureValide('cle', f, s));
  assert.ok(!signatureValide('cle', { ...f, montantTotal: 61 }, s));
  assert.ok(!signatureValide('autre-cle', f, s));
  assert.ok(!signatureValide('cle', f, 'zz'));
});
