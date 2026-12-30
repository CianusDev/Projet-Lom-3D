import { expect, it } from 'vitest';
import { soleilA } from '../src/monde/soleil';

// Valeurs de référence : tableau « Soleil » du projet, 15 décembre à Lomé.
it('suit les horaires réels du soleil à Lomé en décembre', () => {
  const passage = (de: number, a: number) => {
    for (let h = de; h < a; h += 1 / 600) if (soleilA(h).hauteur > -0.833 !== soleilA(h + 1 / 600).hauteur > -0.833) return h;
    return NaN;
  };
  expect(Math.abs(passage(4, 8) - (5 + 57 / 60))).toBeLessThan(2 / 60);
  expect(Math.abs(passage(16, 20) - (17 + 43 / 60))).toBeLessThan(2 / 60);
  expect(soleilA(11 + 50 / 60).hauteur).toBeCloseTo(60.6, 0);
  const soir = soleilA(16);
  expect(soir.x).toBeLessThan(0); // à l'ouest
  expect(soir.z).toBeGreaterThan(0); // au sud
});
