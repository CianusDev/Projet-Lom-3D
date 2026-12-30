import { expect, it } from 'vitest';
import { activite, pointsDeMarche } from '../src/sonsRue';

it('anime la rue selon l’heure', () => {
  expect(activite(12, 0)).toMatchObject({ marche: 1, vendeur: 1, nuit: 0 });
  expect(activite(23.9, 0)).toMatchObject({ marche: 0, maquis: 0, vendeur: 0, nuit: 1 });
  expect(activite(0.1, 0).nuit).toBe(1); // pas de coupure à minuit
  expect(activite(12, 1).marche).toBeLessThan(0.5);
  expect(activite(12, 1).vendeur).toBe(0);
});

it('répartit quelques points sonores le long de la rue', () => {
  const p = pointsDeMarche();
  expect(p.length).toBeGreaterThan(3);
  expect(p.length).toBeLessThan(16);
});
