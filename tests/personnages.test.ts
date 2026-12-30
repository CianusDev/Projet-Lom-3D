import { expect, it } from 'vitest';
import { ETALS, marge, margeFacades, RUES } from '../src/monde/plan';
import sommaire from '../src/personnages/donnees/personnages.json';
import { composer, groupe, MODELES, type NomModele } from '../src/personnages/garderobe';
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

it('place les gens fixes devant les murs, et quelqu’un à presque chaque étal', () => {
  for (const f of FIXES) expect(margeFacades(f.x, f.z)).toBeGreaterThan(-0.2);
  const tenus = ETALS.filter((e) => FIXES.some((f) => Math.hypot(f.x - e.x, f.z - e.z) < 1));
  expect(tenus.length).toBeGreaterThan(ETALS.length * 0.75);
  expect(FIXES.filter((f) => f.client).length).toBeGreaterThan(8);
});

it('garde des modèles légers et des animations complètes', () => {
  // Une personne : toutes ses pièces ensemble.
  const poids = (m: NomModele, k: number, loin: boolean) => composer(m, k).pieces.reduce((n, p) => {
    const l = sommaire.pieces[p.nom].lods;
    return n + l[l.length - (loin ? 1 : 2)]!.indices / 3;
  }, 0);
  for (const m of MODELES) for (let k = 0; k < 60; k++) {
    expect(poids(m, k, false)).toBeLessThan(5200);
    expect(poids(m, k, true)).toBeLessThan(1250);
  }
  const clips = sommaire.clips as Record<string, { vitesse: number }>;
  for (const f of FIXES) expect(clips[f.clip]).toBeDefined();
  expect(clips['h.marche']!.vitesse).toBeGreaterThan(1);
});

it('habille chacun différemment, et toujours pareil pour un même numéro', () => {
  for (const m of MODELES) {
    const vues = new Set(Array.from({ length: 200 }, (_, k) => JSON.stringify(composer(m, k + 1))));
    expect(vues.size).toBeGreaterThan(195);
    expect(composer(m, 42)).toEqual(composer(m, 42));
    for (let k = 0; k < 200; k++) for (const p of composer(m, k).pieces) {
      expect(sommaire.pieces[p.nom]).toBeDefined();
      expect(p.nom[0]).toBe(groupe(m));
    }
  }
});
