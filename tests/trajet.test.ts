import { expect, it } from 'vitest';
import { itineraire } from '../src/circulation/reseau';
import { Course } from '../src/courses/course';
import { DEPART } from '../src/monde/plan';
import { avancer, nouvelEtat } from '../src/moto/physique';
import { hasard } from '../src/outils';

/** Conducteur automatique : vise un point plus loin sur l'itinéraire et ralentit dans les virages. */
function conduire(graine: number, allure: number) {
  const c = new Course(hasard(graine));
  const e = nouvelEtat();
  expect(c.aborder(DEPART.x, DEPART.z)).toBe(true);
  c.proposer(c.offres[0]!);
  c.partir();
  const d = c.destination!, chemin = itineraire(e.x, e.z, d.x, d.z)!;
  let i = 0, chocs = 0;
  const dt = 1 / 120;
  for (let t = 0; t < 400 && c.etape === 'trajet'; t += dt) {
    while (i < chemin.length - 1 && Math.hypot(chemin[i]![0] - e.x, chemin[i]![1] - e.z) < 3.5 + e.vitesse * 0.35) i++;
    const [x, z] = chemin[i]!;
    let a = Math.atan2(-(x - e.x), -(z - e.z)) - e.cap;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    const reste = Math.hypot(d.x - e.x, d.z - e.z);
    const vise = reste < 9 ? 0 : Math.min(allure, Math.sqrt(2 * 2.2 * reste), 2.5 + 7 * Math.max(0, 1 - Math.abs(a) * 1.4) * (allure / 8));
    const dv = vise - e.vitesse;
    avancer(e, { gaz: vise > 0 ? Math.max(0, Math.min(1, dv)) : 0, frein: dv < -0.5 || (vise === 0 && e.vitesse > 0.05) ? 0.45 : 0, direction: Math.max(-1, Math.min(1, -a * 2.2)) }, dt);
    if (e.choc) chocs++;
    c.avancer(dt, e, e.choc);
  }
  return { nom: d.nom, etape: c.etape, chocs, metres: Math.round(c.metres), temps: Math.round(c.temps), prevu: c.prevu, ...c.bilan };
}

it('un conducteur calme arrive, à l’heure et sans secouer son client', () => {
  const l = [1, 2, 3, 4, 5, 6, 7, 8].map((g) => conduire(g, 9));
  
  for (const b of l) expect(b.etape, b.nom).toBe('depose');
  expect(l.filter((b) => b.aHeure).length).toBeGreaterThanOrEqual(6);
  expect(l.filter((b) => b.confort! >= 75).length).toBeGreaterThanOrEqual(6);
});
