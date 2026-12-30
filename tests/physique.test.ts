import { describe, expect, it } from 'vitest';
import { avancer, MOTO, nouvelEtat, type Commandes, type EtatMoto } from '../src/moto/physique';
import { BITUME, DEPART, distanceMer, ETALS, marge, margeFacades, RUES, SABLE, solEn, surRue, ZONE, type Rue } from '../src/monde/plan';

const DT = 1 / 120;
const rien: Commandes = { gaz: 0, frein: 0, direction: 0 };
function rouler(e: EtatMoto, c: Partial<Commandes>, secondes: number, chaquePas?: () => void) {
  for (let i = 0; i < secondes / DT; i++) {
    avancer(e, { ...rien, ...c }, DT);
    chaquePas?.();
  }
}

/** Moto posée dans l'axe d'une rue, à `d` mètres de son début. */
function poser(rue: Rue, d: number, tour = 0): EtatMoto {
  const s = surRue(rue, d)!;
  return nouvelEtat(s.x, s.z, Math.atan2(-s.dx, -s.dz) + tour);
}
/** Écart vers la droite par rapport à la direction de départ. */
const aDroite = (e: EtatMoto) => (e.x - DEPART.x) * Math.cos(DEPART.cap) - (e.z - DEPART.z) * Math.sin(DEPART.cap);
const parcouru = (e: EtatMoto, d: { x: number; z: number }) => Math.hypot(e.x - d.x, e.z - d.z);

function distanceArret(e: EtatMoto, mouille = 0): number {
  const depart = { x: e.x, z: e.z };
  Object.assign(e, { vitesse: 7, mouille });
  let arret = 0;
  rouler(e, { frein: 1 }, 4, () => { if (e.vitesse > 0) arret = parcouru(e, depart); });
  return arret;
}

describe('moto', () => {
  it('reste immobile sans commande', () => {
    const e = nouvelEtat();
    rouler(e, {}, 3);
    expect(e.vitesse).toBe(0);
    expect(e.z).toBe(DEPART.z);
  });

  it('atteint une vitesse urbaine crédible en 5 s', () => {
    const e = nouvelEtat();
    rouler(e, { gaz: 1 }, 5);
    expect(e.vitesse * 3.6).toBeGreaterThan(40);
    expect(e.vitesse * 3.6).toBeLessThan(70);
  });

  it('tourne et penche du côté demandé', () => {
    const droite = nouvelEtat();
    droite.vitesse = 8;
    rouler(droite, { gaz: 0.5, direction: 1 }, 0.5);
    expect(aDroite(droite)).toBeGreaterThan(0);
    expect(droite.inclinaison).toBeLessThan(-0.2);
    const gauche = nouvelEtat();
    gauche.vitesse = 8;
    rouler(gauche, { gaz: 0.5, direction: -1 }, 0.5);
    expect(aDroite(gauche)).toBeLessThan(0);
    expect(gauche.inclinaison).toBeGreaterThan(0.2);
  });

  it('freine plus long sur la terre que sur les pavés', () => {
    const piste = RUES.find((r) => r.revetement === 'terre' && !r.service && surRue(r, 40))!;
    const terre = poser(piste, 20);
    expect(solEn(DEPART.x, DEPART.z)).toBe(BITUME);
    expect(solEn(terre.x, terre.z)).toBe(SABLE);
    expect(distanceArret(terre)).toBeGreaterThan(distanceArret(nouvelEtat()) * 1.2);
  });

  it('recule quand on garde le frein à l’arrêt', () => {
    const e = nouvelEtat();
    rouler(e, { frein: 1 }, 2);
    expect(e.vitesse).toBeCloseTo(-MOTO.vitesseRecul, 1);
  });

  it('ressort de n’importe où : façades, étals, poteaux', { timeout: 20000 }, () => {
    for (const [n, rue] of RUES.entries()) for (const tour of rue.service || n % 4 ? [] : [Math.PI / 2, -Math.PI / 2, 1, -1]) {
      if (!surRue(rue, 12) || marge(surRue(rue, 12)!.x, surRue(rue, 12)!.z) < 0.6) continue;
      const e = poser(rue, 12, tour);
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
      expect(Math.max(...sorties), `${rue.nom ?? 'rue'} n° ${n}, x=${x}, z=${z0}, tour=${tour}`).toBeGreaterThan(3);
    }
  });

  it('peut faire demi-tour au ralenti dans la largeur de la rue', () => {
    const e = nouvelEtat();
    let chocs = 0;
    rouler(e, { gaz: 0.3, direction: -1 }, 1.2, () => { if (e.choc) chocs++; });
    for (let i = 0; i < 1200 && Math.abs(e.cap - DEPART.cap) < Math.PI; i++) {
      avancer(e, { ...rien, gaz: e.vitesse < 3 ? 0.4 : 0, direction: -1 }, DT);
      if (e.choc) chocs++;
    }
    expect(Math.abs(e.cap - DEPART.cap)).toBeGreaterThanOrEqual(Math.PI);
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
    expect(e.x > ZONE.x0 && e.x < ZONE.x1 && e.z > ZONE.z0 && e.z < ZONE.z1).toBe(true);
  });

  it('tourne serré : 1,5 m de rayon au pas, moins de 13 m à 40 km/h', () => {
    const rayon = (v: number) => {
      const e = nouvelEtat();
      e.vitesse = v;
      rouler(e, { gaz: 0.3, direction: 1 }, 0.6);
      return 1 / e.courbure;
    };
    expect(rayon(2)).toBeLessThan(1.7);
    expect(rayon(40 / 3.6)).toBeLessThan(13);
  });

  it('freine plus long sous la pluie', () => {
    expect(distanceArret(nouvelEtat(), 1)).toBeGreaterThan(distanceArret(nouvelEtat()) * 1.3);
  });

  it('laisse rouler sur la plage, mais pas dans la mer', () => {
    expect(margeFacades(0, 380)).toBeGreaterThan(3);
    expect(distanceMer(0, 460)).toBeLessThan(0);
    expect(margeFacades(0, 460)).toBeLessThan(0);
  });

  it('laisse le départ et toutes les rues praticables', () => {
    expect(marge(DEPART.x, DEPART.z)).toBeGreaterThan(2);
    expect(ETALS.length).toBeGreaterThan(100);
    for (const rue of RUES) for (let d = 0; ; d += 1) {
      const s = surRue(rue, d);
      if (!s) break;
      if (Math.min(s.x - ZONE.x0, ZONE.x1 - s.x, s.z - ZONE.z0, ZONE.z1 - s.z) < 6) continue;
      expect(margeFacades(s.x, s.z), `${rue.nom ?? 'rue'} en ${s.x.toFixed()}, ${s.z.toFixed()}`).toBeGreaterThan(MOTO.rayonChoc);
      expect(marge(s.x, s.z)).toBeGreaterThan(MOTO.rayonChoc);
    }
  });
});
