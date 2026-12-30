import { describe, expect, it } from 'vitest';
import { Trafic, type Disque } from '../src/circulation/trafic';
import { Joueur } from '../src/joueur/joueur';
import { PIETON, vitessePieton } from '../src/joueur/pieton';
import { DEPART, marge } from '../src/monde/plan';
import { hasard } from '../src/outils';

const DT = 1 / 120;
const rien = { gaz: 0, frein: 0, direction: 0 };
const fixe = { x: 0, y: 0, courir: false };
function vivre(j: Joueur, s: number, moto = rien, pied = fixe, vue = 0, disques: Disque[] = [], chaque?: () => void) {
  for (let i = 0; i < s / DT; i++) {
    j.avancer(DT, moto, pied, vue, disques);
    chaque?.();
  }
}
function aPied(): Joueur {
  const j = new Joueur();
  j.agir();
  vivre(j, 2);
  return j;
}

describe('à pied', () => {
  it('descend à gauche de la moto', () => {
    const j = aPied();
    expect(j.mode).toBe('pied');
    const cote = (j.pieton.x - DEPART.x) * Math.cos(DEPART.cap) - (j.pieton.z - DEPART.z) * Math.sin(DEPART.cap);
    expect(cote).toBeLessThan(-0.6);
    expect(j.distanceMoto).toBeLessThan(1);
  });

  it('freine avant de descendre en roulant', () => {
    const j = new Joueur();
    vivre(j, 3, { ...rien, gaz: 1 });
    expect(j.vitesse).toBeGreaterThan(8);
    j.agir();
    vivre(j, 0.2);
    expect(j.mode).toBe('arret');
    vivre(j, 5);
    expect(j.mode).toBe('pied');
  });

  it('marche vers là où regarde la caméra, puis court plus vite', () => {
    const j = aPied();
    const { x, z } = j.pieton;
    vivre(j, 1.5, rien, { x: 0, y: 1, courir: false }, DEPART.cap);
    const dx = j.pieton.x - x, dz = j.pieton.z - z;
    expect(dx * -Math.sin(DEPART.cap) + dz * -Math.cos(DEPART.cap)).toBeGreaterThan(2);
    expect(vitessePieton(j.pieton)).toBeCloseTo(PIETON.marche, 1);
    vivre(j, 1, rien, { x: 0, y: 1, courir: true }, DEPART.cap);
    expect(vitessePieton(j.pieton)).toBeCloseTo(PIETON.course, 1);
  });

  it('ne traverse aucun mur ni étal, même au hasard', () => {
    const j = aPied();
    const r = hasard(3);
    for (let i = 0; i < 300; i++) vivre(j, 0.7, rien, { x: r() * 2 - 1, y: r() * 2 - 1, courir: r() > 0.3 }, r() * 6, [], () => {
      expect(marge(j.pieton.x, j.pieton.z)).toBeGreaterThan(0.1);
    });
  });

  it('remonte sur la moto depuis n’importe quel côté', () => {
    for (let k = 0; k < 8; k++) {
      const j = aPied();
      const a = (k / 8) * 2 * Math.PI;
      j.pieton.x = j.moto.x + Math.sin(a) * 1.8;
      j.pieton.z = j.moto.z + Math.cos(a) * 1.8;
      expect(j.agir()).toBe(true);
      vivre(j, 6);
      expect(j.mode, `côté ${k}`).toBe('moto');
    }
  });

  it('ne prend pas une moto trop loin', () => {
    const j = aPied();
    j.pieton.x += 6;
    expect(j.agir()).toBe(false);
    expect(j.mode).toBe('pied');
  });
});

describe('chocs', () => {
  it('une voiture arrête la moto sans qu’elle la traverse', () => {
    const j = new Joueur();
    const fx = -Math.sin(DEPART.cap), fz = -Math.cos(DEPART.cap);
    const o: Disque = { x: DEPART.x + fx * 15, z: DEPART.z + fz * 15, r: 0.86, vx: 0, vz: 0, masse: 1200, de: {} as never };
    let choc = 0;
    vivre(j, 4, { ...rien, gaz: 1 }, fixe, 0, [o], () => (choc = Math.max(choc, j.chocs[0]?.force ?? 0)));
    expect(choc).toBeGreaterThan(5);
    expect(Math.hypot(j.moto.x - o.x, j.moto.z - o.z)).toBeGreaterThan(0.9);
  });

  it('reste hors des murs en roulant n’importe comment dans la circulation', () => {
    const j = new Joueur(), t = new Trafic(hasard(9)), r = hasard(4);
    let c = { ...rien };
    for (let i = 0; i < 120 * 120; i++) {
      if (i % 80 === 0) c = { gaz: r(), frein: r() > 0.85 ? 1 : 0, direction: r() * 2 - 1 };
      if (i % 4 === 0) t.avancer(1 / 30, 26, j, j.obstacles(), () => false);
      j.avancer(DT, c, fixe, 0, t.vehicules.flatMap((v) => v.disques));
      for (const k of j.chocs) t.heurter(k.disque.de!, k.nx, k.nz);
      expect(marge(j.moto.x, j.moto.z)).toBeGreaterThan(0);
      expect(Number.isFinite(j.moto.vitesse + j.moto.cap)).toBe(true);
    }
  });
});
