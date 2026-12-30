import { describe, expect, it } from 'vitest';
import { Course, francs, LIEUX, prixJuste } from '../src/courses/course';
import { DEPART, margeFacades } from '../src/monde/plan';
import { hasard } from '../src/outils';

const calme = { x: 0, z: 0, vitesse: 5, acceleration: 0, vAvant: 0, vArriere: 0, inclinaison: 0 };
function acceptee(graine: number): Course {
  const c = new Course(hasard(graine));
  expect(c.aborder(DEPART.x, DEPART.z)).toBe(true);
  expect(c.proposer(c.offres[0]!)).toBe(true);
  c.partir();
  return c;
}

describe('courses', () => {
  it('propose des lieux nommés où une moto peut s’arrêter', () => {
    expect(LIEUX.length).toBeGreaterThan(10);
    for (const l of LIEUX) expect(margeFacades(l.x, l.z), l.nom).toBeGreaterThan(0.5);
  });

  it('accepte toujours le prix juste, jamais un prix absurde', () => {
    for (let g = 1; g < 40; g++) {
      acceptee(g);
      const c = new Course(hasard(g));
      c.aborder(DEPART.x, DEPART.z);
      expect(c.proposer(9000)).toBe(false);
      expect(c.contre).toBeGreaterThan(0);
      expect(c.proposer(c.contre!)).toBe(true);
    }
  });

  it('le client part si l’on insiste', () => {
    const c = new Course(hasard(2));
    c.aborder(DEPART.x, DEPART.z);
    c.proposer(9000);
    c.proposer(8000);
    expect(c.etape).toBe('libre');
  });

  it('paie le prix et un pourboire pour une course douce et rapide', () => {
    const c = acceptee(3);
    for (let i = 0; i < 300; i++) c.avancer(1 / 30, calme, 0);
    expect(c.confort).toBe(100);
    c.avancer(1 / 30, { ...calme, ...c.destination!, vitesse: 0 }, 0);
    expect(c.etape).toBe('depose');
    expect(c.bilan!.etoiles).toBe(5);
    expect(c.bilan!.gagne).toBeGreaterThan(c.prix);
  });

  it('paie moins après une course brutale et en retard', () => {
    const c = acceptee(3);
    for (let i = 0; i < 6; i++) c.avancer(60, calme, 6);
    c.avancer(1 / 30, { ...calme, ...c.destination!, vitesse: 0 }, 0);
    expect(c.bilan!.gagne).toBeLessThanOrEqual(c.prix);
    expect(c.bilan!.pourboire).toBe(0);
    expect(c.bilan!.etoiles).toBe(1);
  });

  it('ne dépose pas en roulant devant la destination', () => {
    const c = acceptee(5);
    c.avancer(1 / 30, { ...calme, ...c.destination!, vitesse: 5 }, 0);
    expect(c.etape).toBe('trajet');
  });

  it('écrit les prix en francs', () => {
    expect(francs(12500)).toBe('12\u202f500 F');
    expect(prixJuste(600)).toBe(350);
  });
});
