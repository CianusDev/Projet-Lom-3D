import { describe, expect, it } from 'vitest';
import { avancerMoteur, MOTEUR, nouveauMoteur } from '../src/moto/moteur';
import { poids } from '../src/son';

const DT = 1 / 120;

describe('moteur', () => {
  it('tient le ralenti à l’arrêt', () => {
    const m = nouveauMoteur();
    for (let i = 0; i < 240; i++) avancerMoteur(m, 0, 0, DT);
    expect(m.regime).toBeCloseTo(MOTEUR.ralenti, 0);
  });

  it('monte les rapports un par un puis les redescend, sans hésiter', () => {
    for (const gaz of [0.3, 1]) {
      const m = nouveauMoteur();
      const suite = [0];
      const noter = () => { if (m.rapport !== suite.at(-1)) suite.push(m.rapport); };
      for (let v = 0; v < 19; v += 0.02) { avancerMoteur(m, v, gaz, DT); noter(); }
      expect(suite).toEqual([0, 1, 2, 3]);
      for (let v = 19; v > 0; v -= 0.03) { avancerMoteur(m, v, 0, DT); noter(); }
      expect(suite).toEqual([0, 1, 2, 3, 2, 1, 0]);
    }
  });

  it('garde un rapport stable à vitesse constante, à tout régime', () => {
    for (let v = 1; v < 20; v += 0.5) for (const gaz of [0, 0.5, 1]) {
      const m = nouveauMoteur();
      for (let i = 0; i < 240; i++) avancerMoteur(m, v, gaz, DT);
      const r = m.rapport;
      for (let i = 0; i < 240; i++) { avancerMoteur(m, v, gaz, DT); expect(m.rapport).toBe(r); }
    }
  });

  it('mélange les boucles sonores sans trou de volume', () => {
    for (let r = 1000; r < 8500; r += 100) expect(poids(r, 0) + poids(r, 1) + poids(r, 2)).toBeCloseTo(1);
  });
});
