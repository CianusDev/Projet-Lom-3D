import { describe, expect, it } from 'vitest';
import { avancer, MOTO, nouvelEtat, type Commandes, type EtatMoto } from '../src/moto/physique';
import { ETALS, marge, PAVES, RUE, SABLE, solEn, TERRE } from '../src/monde/plan';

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

  it('ressort de n’importe où : façades, étals, poteaux', () => {
    for (let z = -80; z <= 80; z += 8) for (const cap of [Math.PI / 2, -Math.PI / 2, 1, -1, 2.5]) {
      const e = nouvelEtat(0, z, cap);
      rouler(e, { gaz: 1 }, 3);
      // Coincé, un joueur recule puis repart ; au moins une des manœuvres simples doit suffire.
      const { x, z: z0 } = e;
      const sorties = [-1, 0, 1].flatMap((recul) => [-1, 0, 1].map((depart) => {
        const f = structuredClone(e);
        rouler(f, { frein: 1, direction: recul }, 2.5);
        rouler(f, { gaz: 1, direction: depart }, 1);
        rouler(f, { gaz: 1 }, 1.5);
        return Math.hypot(f.x - x, f.z - z0);
      }));
      expect(Math.max(...sorties), `départ z=${z}, cap=${cap}`).toBeGreaterThan(5);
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

  it('freine plus long sous la pluie', () => {
    const distance = (mouille: number) => {
      const e = nouvelEtat(0, 25);
      Object.assign(e, { vitesse: 10, mouille });
      let arret = 0;
      rouler(e, { frein: 1 }, 5, () => { if (e.vitesse > 0) arret = 25 - e.z; });
      return arret;
    };
    expect(distance(1)).toBeGreaterThan(distance(0) * 1.3);
  });

  it('laisse la chaussée et le départ libres d’étals', () => {
    for (const o of ETALS) if (Math.abs(o.z) < 94) expect(Math.abs(o.x) - o.r).toBeGreaterThan(5);
    expect(marge(1.8, 88)).toBeGreaterThan(2);
    for (let z = -95; z < 95; z++) expect(marge(0, z)).toBeGreaterThan(4);
  });
});
