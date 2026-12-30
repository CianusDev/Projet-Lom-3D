import { describe, expect, it } from 'vitest';
import { avancer, MOTO, nouvelEtat, type Commandes, type EtatMoto } from '../src/moto/physique';
import { marge, PAVES, RUE, SABLE, solEn, TERRE } from '../src/monde/plan';

const DT = 1 / 120;
const rien: Commandes = { gaz: 0, frein: 0, direction: 0 };
function rouler(e: EtatMoto, c: Partial<Commandes>, secondes: number, chaquePas?: () => void) {
  for (let i = 0; i < secondes / DT; i++) {
    avancer(e, { ...rien, ...c }, DT);
    chaquePas?.();
  }
}

describe('moto', () => {
  it('reste immobile sans commande', () => {
    const e = nouvelEtat();
    rouler(e, {}, 3);
    expect(e.vitesse).toBe(0);
    expect(e.z).toBe(88);
  });

  it('atteint une vitesse urbaine crédible en 5 s', () => {
    const e = nouvelEtat(0.3, 90);
    rouler(e, { gaz: 1 }, 5);
    expect(e.vitesse * 3.6).toBeGreaterThan(40);
    expect(e.vitesse * 3.6).toBeLessThan(70);
  });

  it('tourne et penche du côté demandé', () => {
    const droite = nouvelEtat(0, 90);
    droite.vitesse = 8;
    rouler(droite, { gaz: 0.5, direction: 1 }, 0.5);
    expect(droite.x).toBeGreaterThan(0);
    expect(droite.inclinaison).toBeLessThan(-0.2);
    const gauche = nouvelEtat(0, 90);
    gauche.vitesse = 8;
    rouler(gauche, { gaz: 0.5, direction: -1 }, 0.5);
    expect(gauche.x).toBeLessThan(0);
    expect(gauche.inclinaison).toBeGreaterThan(0.2);
  });

  it('freine plus long sur la terre que sur les pavés', () => {
    const distance = (z: number) => {
      const e = nouvelEtat(0, z);
      e.vitesse = 10;
      let arret = 0;
      rouler(e, { frein: 1 }, 5, () => { if (e.vitesse > 0) arret = z - e.z; });
      return arret;
    };
    expect(solEn(0, 25)).toBe(PAVES);
    expect(solEn(0, TERRE.zMax - 1)).toBe(SABLE);
    expect(distance(TERRE.zMax - 1)).toBeGreaterThan(distance(25) * 1.2);
  });

  it('recule quand on garde le frein à l’arrêt', () => {
    const e = nouvelEtat();
    rouler(e, { frein: 1 }, 2);
    expect(e.vitesse).toBeCloseTo(-MOTO.vitesseRecul, 1);
  });

  it('ne reste pas coincée contre une façade', () => {
    for (const cap of [Math.PI / 2, -Math.PI / 2, 1, -1, 2.5]) {
      const e = nouvelEtat(0, 45, cap);
      rouler(e, { gaz: 1 }, 6);
      expect(Math.abs(e.z - 45)).toBeGreaterThan(8);
    }
  });

  it('peut faire demi-tour au ralenti dans la largeur de la rue', () => {
    const e = nouvelEtat(5, 60);
    let chocs = 0;
    rouler(e, { gaz: 0.3, direction: -1 }, 1.2, () => { if (e.choc) chocs++; });
    for (let i = 0; i < 1200 && Math.abs(e.cap) < Math.PI; i++) {
      avancer(e, { ...rien, gaz: e.vitesse < 3 ? 0.4 : 0, direction: -1 }, DT);
      if (e.choc) chocs++;
    }
    expect(Math.abs(e.cap)).toBeGreaterThanOrEqual(Math.PI);
    expect(chocs).toBe(0);
  });

  it('ne traverse jamais un mur, même avec des commandes au hasard', () => {
    let g = 7;
    const r = () => (g = (g * 16807) % 2147483647) / 2147483647;
    const e = nouvelEtat();
    for (let i = 0; i < 400; i++) {
      rouler(e, { gaz: r(), frein: r() > 0.8 ? 1 : 0, direction: r() * 2 - 1 }, 0.5, () => {
        expect(marge(e.x, e.z)).toBeGreaterThan(0);
        expect(Number.isFinite(e.avant + e.arriere + e.inclinaison)).toBe(true);
      });
    }
    expect(Math.abs(e.x)).toBeLessThan(RUE.demiLargeur + 12);
  });

  it('tourne serré : 1,5 m de rayon au pas, moins de 13 m à 40 km/h', () => {
    const rayon = (v: number) => {
      const e = nouvelEtat(0, 45);
      e.vitesse = v;
      rouler(e, { gaz: 0.3, direction: 1 }, 0.6);
      return 1 / e.courbure;
    };
    expect(rayon(2)).toBeLessThan(1.7);
    expect(rayon(40 / 3.6)).toBeLessThan(13);
  });
});
