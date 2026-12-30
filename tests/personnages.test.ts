import { expect, it } from 'vitest';
import { ETALS, marge, margeFacades, RUES } from '../src/monde/plan';
import sommaire from '../src/personnages/donnees/personnages.json';
import { BOUCLES, FIXES, surBoucle } from '../src/personnages/peuplement';

it('fait marcher les passants hors des murs et du mobilier', () => {
  expect(BOUCLES.length).toBeGreaterThan(RUES.length / 3);
  let genes = 0, total = 0;
  for (const b of BOUCLES) for (let d = 0; d < b.longueur; d += 0.5) {
    const p = surBoucle(b, d);
    total++;
    if (marge(p.x, p.z) < 0) genes++;
    expect(margeFacades(p.x, p.z)).toBeGreaterThan(-0.15);
  }
  // Un coin de parasol frôlé reste possible, pas davantage.
  expect(genes / total).toBeLessThan(0.02);
});

it('place les gens fixes devant les murs, et des marchandes aux étals', () => {
  for (const f of FIXES) expect(margeFacades(f.x, f.z)).toBeGreaterThan(-0.2);
  expect(FIXES.filter((f) => f.modele === 'marchande').length).toBeGreaterThan(ETALS.length * 0.7);
  expect(FIXES.filter((f) => f.client).length).toBeGreaterThan(8);
});

it('garde des modèles légers et des animations complètes', () => {
  for (const m of Object.values(sommaire.modeles)) {
    expect(m.lods[0]!.indices / 3).toBeLessThan(5300);
    expect(m.lods[1]!.indices / 3).toBeLessThan(1500);
  }
  const clips = sommaire.clips as Record<string, { vitesse: number }>;
  for (const f of FIXES) expect(clips[f.clip]).toBeDefined();
  expect(clips['h.marche']!.vitesse).toBeGreaterThan(1);
});
