import { describe, expect, it } from 'vitest';
import { ARETES, itineraire, NOEUDS, sorties, VOIES } from '../src/circulation/reseau';
import { GABARITS, Trafic, type Disque } from '../src/circulation/trafic';
import { DEPART, marge } from '../src/monde/plan';
import { hasard } from '../src/outils';

const cache = () => false;

describe('réseau', () => {
  it('relie les rues aux carrefours', () => {
    expect(ARETES.length).toBeGreaterThan(30);
    expect(NOEUDS.filter((n) => n.aretes.length > 2).length).toBeGreaterThan(12);
  });

  it('garde les voies hors des murs et du mobilier', () => {
    for (const v of VOIES) for (const [x, z] of v.trace.p) expect(marge(x, z)).toBeGreaterThan(v.voitures ? 0.9 : 0.35);
  });

  it('laisse toujours une suite aux deux-roues, sauf au bout d’un sens unique', () => {
    for (const v of VOIES) if (v.noeud.aretes.every((a) => a.retour)) expect(sorties(v, false).length).toBeGreaterThan(0);
  });

  it('trouve un chemin du marché à la cathédrale', () => {
    const p = itineraire(DEPART.x, DEPART.z, 98, 50)!;
    let l = 0;
    for (let i = 1; i < p.length; i++) l += Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]);
    expect(l).toBeGreaterThan(110);
    expect(l).toBeLessThan(400);
  });
});

/** Fait vivre la circulation autour du départ. */
function simuler(secondes: number, obstacles: Disque[], chaque: (t: Trafic, s: number) => void, nombre = 26): Trafic {
  const t = new Trafic(hasard(5));
  for (let s = 0; s < secondes; s += 1 / 30) {
    t.avancer(1 / 30, nombre, DEPART, obstacles, cache);
    chaque(t, s);
  }
  return t;
}

describe('circulation', () => {
  it('roule sans embouteillage définitif ni accident', () => {
    let vitesse = 0, n = 0, chocs = 0, bloques = 0;
    simuler(240, [], (t) => {
      for (const v of t.vehicules) {
        vitesse += v.vitesse;
        n++;
        if (v.attente > 10) bloques++;
        expect(Number.isFinite(v.x + v.z + v.cap)).toBe(true);
        for (const o of t.vehicules) if (o.rang > v.rang && v.disques.some((a) => o.disques.some((b) => Math.hypot(a.x - b.x, a.z - b.z) < a.r + b.r - 0.25))) chocs++;
      }
    });
    console.log({ moyenne: vitesse / n, bloques: bloques / n, chocs: chocs / n });
    expect(vitesse / n).toBeGreaterThan(2);
    expect(bloques / n).toBeLessThan(0.05);
    expect(chocs / n).toBeLessThan(0.02);
  });

  it('s’arrête ou contourne une personne au milieu de la rue', () => {
    const gens: Disque = { x: DEPART.x, z: DEPART.z, r: 0.3, vx: 0, vz: 0, masse: 75 };
    let touches = 0, n = 0;
    simuler(180, [gens], (t) => {
      for (const v of t.vehicules) for (const d of v.disques) {
        if (Math.hypot(d.x - gens.x, d.z - gens.z) < 12) n++;
        if (Math.hypot(d.x - gens.x, d.z - gens.z) < d.r + gens.r - 0.12) touches++;
      }
    });
    console.log({ passages: n, touches });
    expect(n).toBeGreaterThan(200);
    expect(touches).toBe(0);
  });

  it('a des gabarits cohérents', () => {
    for (const g of Object.values(GABARITS)) expect(g.longueur).toBeGreaterThan(g.largeur);
  });
});
