/**
 * Qui se trouve où dans le quartier : marchandes derrière leur étal, clients, groupes, passants.
 * Aucune dépendance à three.js. Les emplacements sont inventés, calculés à partir du plan.
 */
import { DEPART, distancePlage, distancesSols, ETALS, marge, margeFacades, OBJETS, rivage, RUES, SORTES_OBJET, surRue, ZONE, type Rue } from '../monde/plan';
import { hasard } from '../outils';
import type { NomClip } from './donnees';
import { groupe, type NomModele } from './garderobe';

export interface Fixe {
  modele: NomModele;
  /** Graine de l'allure : deux numéros différents donnent deux personnes différentes. */
  tenue: number;
  x: number;
  z: number;
  cap: number;
  clip: NomClip;
  /** Les marchandes et clientes du marché rentrent le soir ; les autres veillent plus tard. */
  quand: 'marche' | 'rue';
  /** Cherche un zém : appelle quand la moto approche. */
  client?: boolean;
  assis?: boolean;
  /** Numéro du groupe qui cause ensemble : ils parlent, écoutent et rient chacun leur tour. */
  groupe?: number;
  /** Enfants qui se courent après, en rond autour de (x, z). */
  ronde?: { rayon: number; angle: number };
  /** Gestes propres à cette activité, joués tour à tour. */
  gestes?: readonly NomClip[];
}

/** Femme ou petite fille : leurs animations commencent par f ou p. */
const dame = (m: NomModele) => groupe(m) === 'f';

/** Boucle de trottoir : aller d'un côté de la rue, retour de l'autre. */
export interface Boucle { p: { x: number; z: number }[]; cumul: number[]; longueur: number; poids: number }

/** Cap (0 = vers -z) pour regarder dans la direction (dx, dz). */
export const capVers = (dx: number, dz: number) => Math.atan2(-dx, -dz);

const PAS = 1.5;
/** Écarts au bord de la chaussée essayés tour à tour : devant les étals, au bord, puis derrière. */
const ECARTS = [0.7, 0.35, 0.05, -0.3, 1.2, 2.2, -0.6, 3];
/** Espace à garder autour d'un passant. */
export const ESPACE = 0.32;

function longueur(r: Rue): number {
  let l = 0;
  for (let k = 1; k < r.p.length; k++) l += Math.hypot(r.p[k]![0] - r.p[k - 1]![0], r.p[k]![1] - r.p[k - 1]![1]);
  return l;
}

/** Morceaux de trottoir praticables d'un côté de la rue. */
function morceaux(r: Rue, sens: 1 | -1, l: number): { x: number; z: number }[][] {
  const sortie: { x: number; z: number }[][] = [[]];
  let e = ECARTS[0]!;
  for (let d = 1; d < l - 1; d += PAS) {
    const s = surRue(r, d)!;
    const en = (q: number) => ({ x: s.x - s.dz * sens * (r.demi + q), z: s.z + s.dx * sens * (r.demi + q) });
    // On garde l'écart précédent s'il convient, pour ne pas zigzaguer.
    const bon = [e, ...ECARTS].find((q) => {
      const p = en(q);
      return marge(p.x, p.z) > ESPACE + 0.1;
    });
    if (bon === undefined) {
      if (sortie.at(-1)!.length) sortie.push([]);
      continue;
    }
    e = bon;
    sortie.at(-1)!.push(en(e));
  }
  return sortie.filter((m) => m.length > 10);
}

/** Adoucit les angles, sans jamais entrer dans un obstacle. */
function lisser(p: { x: number; z: number }[]): void {
  for (let t = 0; t < 6; t++) for (let i = 0; i < p.length; i++) {
    const a = p[(i + p.length - 1) % p.length]!, b = p[i]!, c = p[(i + 1) % p.length]!;
    const x = (a.x + 2 * b.x + c.x) / 4, z = (a.z + 2 * b.z + c.z) / 4;
    if (marge(x, z) > ESPACE) { b.x = x; b.z = z; }
  }
}

export const BOUCLES: Boucle[] = [];
export const FIXES: Fixe[] = [];
/** Position des tabourets, sous les personnes assises. */
export const TABOURETS: { x: number; z: number; cap: number }[] = [];

function boucler(p: { x: number; z: number }[], sautMax: number): boolean {
  lisser(p);
  const cumul = [0];
  p.forEach((q, i) => {
    const s = p[(i + 1) % p.length]!;
    cumul.push(cumul[i]! + Math.hypot(s.x - q.x, s.z - q.z));
  });
  if (p.some((_, i) => cumul[i + 1]! - cumul[i]! > sautMax)) return false;
  // Traverser la rue ne doit pas couper un coin de mur.
  if (p.some((q, i) => {
    const c = p[(i + 1) % p.length]!;
    for (let t = 0.1; t < 1; t += 0.1) if (margeFacades(q.x + (c.x - q.x) * t, q.z + (c.z - q.z) * t) < 0.1) return true;
    return false;
  })) return false;
  // Il y a plus de monde près des étals.
  const etals = ETALS.filter((e) => p.some((q) => Math.hypot(q.x - e.x, q.z - e.z) < 6)).length;
  BOUCLES.push({ p, cumul, longueur: cumul[p.length]!, poids: cumul[p.length]! * 0.3 + etals * 9 });
  return true;
}

function tracer(): void {
  for (const r of RUES) {
    const l = longueur(r);
    const a = morceaux(r, 1, l), b = morceaux(r, -1, l);
    // Les deux trottoirs sont libres d'un bout à l'autre : on traverse aux extrémités.
    if (a.length === 1 && b.length === 1 && boucler([...a[0]!, ...[...b[0]!].reverse()], 2 * r.demi + 8)) continue;
    // Sinon, un aller-retour sur chaque morceau.
    for (const m of [...a, ...b]) boucler([...m, ...m.slice(1, -1).reverse()].map((q) => ({ ...q })), 6);
  }
  // Promeneurs de la plage : aller au bord de l'eau, retour plus haut sur le sable.
  for (let x = ZONE.x0 + 20; x < ZONE.x1 - 80; x += 75) {
    const bas = [], haut = [];
    for (let u = 0; u <= 62; u += PAS) {
      bas.push({ x: x + u, z: rivage(x + u) - 7 - Math.sin(u * 0.13) * 2 });
      haut.push({ x: x + u, z: rivage(x + u) - 24 - Math.sin(u * 0.09 + x) * 5 });
    }
    const p = [...bas, ...haut.reverse()];
    if (p.every((q) => marge(q.x, q.z) > ESPACE)) boucler(p, 30);
  }
}

/** Point et direction à la distance `d` sur une boucle. */
export function surBoucle(b: Boucle, d: number): { x: number; z: number; cap: number } {
  const e = ((d % b.longueur) + b.longueur) % b.longueur;
  let i = 0, j = b.p.length;
  while (j - i > 1) {
    const m = (i + j) >> 1;
    if (b.cumul[m]! <= e) i = m; else j = m;
  }
  const a = b.p[i]!, c = b.p[(i + 1) % b.p.length]!;
  const t = (e - b.cumul[i]!) / Math.max(1e-6, b.cumul[i + 1]! - b.cumul[i]!);
  return { x: a.x + (c.x - a.x) * t, z: a.z + (c.z - a.z) * t, cap: capVers(c.x - a.x, c.z - a.z) };
}

/** Range des points par case, pour trouver les voisins sans parcourir tout le quartier. */
class Cases<X extends { x: number; z: number }> {
  private readonly m = new Map<number, X[]>();
  constructor(private readonly cote: number) {}
  private cle(i: number, k: number): number {
    return (i + 32768) * 65536 + k + 32768;
  }
  ajouter(p: X): void {
    const c = this.cle(Math.floor(p.x / this.cote), Math.floor(p.z / this.cote));
    const l = this.m.get(c);
    if (l) l.push(p); else this.m.set(c, [p]);
  }
  /** Vrai si `f` l'est pour un point des neuf cases voisines. */
  un(x: number, z: number, f: (p: X) => boolean): boolean {
    const i = Math.floor(x / this.cote), k = Math.floor(z / this.cote);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (this.m.get(this.cle(i + a, k + b))?.some(f)) return true;
    return false;
  }
}

function installer(): void {
  const r = hasard(228);
  const graine = () => 1 + Math.floor(r() * 1e6);
  const parmi = <X>(...l: X[]): X => l[Math.floor(r() * l.length)]!;
  const places = new Cases<Fixe>(1);
  const poser = (f: Omit<Fixe, 'tenue'>) => {
    const complet = { ...f, tenue: graine() };
    FIXES.push(complet);
    places.ajouter(complet);
  };
  const libre = (x: number, z: number, m = 0.35) => marge(x, z) > m && !places.un(x, z, (f) => Math.hypot(f.x - x, f.z - z) < 0.7);

  for (const e of ETALS) {
    const s = Math.sin(e.angle), c = Math.cos(e.angle);
    // Repère de l'étal : u le long de la table, v vers la rue.
    const en = (u: number, v: number) => ({ x: e.x + c * u + s * v, z: e.z - s * u + c * v });
    const versRue = capVers(s, c);
    if (r() > 0.86) continue;
    // Le marché est surtout tenu par des femmes ; quelques hommes vendent aussi.
    const homme = r() < 0.13, t = r(), assis = !homme && t > 0.78;
    const p = en(-0.35, assis ? -0.82 : -0.74);
    const g = homme ? 'h' : 'f';
    poser({
      modele: homme ? parmi('homme', 'casquette', 'homme') : r() < 0.88 ? 'marchande' : 'aieule', ...p, cap: versRue, quand: 'marche', assis,
      clip: assis ? 'f.assis' : t < 0.55 ? `${g}.vend` : t < 0.68 ? `${g}.parle` : `${g}.attente`,
    });
    if (assis) TABOURETS.push({ ...p, cap: versRue });
    if (r() < 0.42) {
      const q = en(-0.25 + r() * 0.5, 0.98);
      const modele = parmi<NomModele>('jeune', 'dame', 'mere', 'homme', 'dame', 'casquette', 'boubou', 'ancien', 'aieule');
      if (libre(q.x, q.z, -0.35)) poser({ modele, ...q, cap: versRue + Math.PI, quand: 'marche', clip: `${dame(modele) ? 'f' : 'h'}.${parmi('parle', 'discute', 'attente')}` });
    }
    // Un enfant de la marchande reste parfois près de l'étal.
    if (!homme && r() < 0.1) {
      const q = en(0.75, -0.8), modele = parmi<NomModele>('garcon', 'fille');
      if (margeFacades(q.x, q.z) > 0.1 && libre(q.x, q.z, -0.35)) poser({ modele, ...q, cap: versRue + 0.5, quand: 'marche', clip: `${modele === 'garcon' ? 'g' : 'p'}.attente` });
    }
  }

  // Clients qui attendent un zém au bord de la rue.
  RUES.forEach((rue) => {
    if (rue.service) return;
    for (let d = 16 + r() * 20; ; d += 42 + r() * 30) {
      const s = surRue(rue, d);
      if (!s) break;
      const c = r() < 0.5 ? 1 : -1;
      const x = s.x - s.dz * c * (rue.demi + 0.25), z = s.z + s.dx * c * (rue.demi + 0.25);
      if (!libre(x, z) || Math.hypot(x - DEPART.x, z - DEPART.z) < 6) continue;
      const modele = parmi<NomModele>('homme', 'jeune', 'casquette', 'dame', 'boubou', 'cadre', 'mere', 'jeune', 'ancien');
      poser({ modele, x, z, cap: capVers(s.dz * c, -s.dx * c), clip: dame(modele) ? 'f.attente' : 'h.attente', quand: 'rue', client: true });
    }
  });

  // Petits groupes : sur le parvis de la cathédrale et le long des rues.
  let numero = 0;
  const groupeEn = (x: number, z: number, n: number) => {
    const a0 = r() * 6.28;
    const milieu = r();
    numero++;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * 2 * Math.PI, ray = n > 3 ? 0.9 : 0.72, gx = x + Math.sin(a) * ray, gz = z + Math.cos(a) * ray;
      if (!libre(gx, gz)) continue;
      const modele = milieu < 0.2 ? parmi<NomModele>('boubou', 'ancien', 'boubou')
        : milieu < 0.4 ? parmi<NomModele>('dame', 'aieule', 'mere', 'dame')
        : milieu < 0.6 ? parmi<NomModele>('conducteur', 'conducteur', 'homme')
        : parmi<NomModele>('homme', 'jeune', 'casquette', 'jeune', 'cadre', 'dame');
      poser({ modele, x: gx, z: gz, cap: a, clip: `${dame(modele) ? 'f' : 'h'}.ecoute`, quand: 'rue', groupe: numero });
    }
  };
  const ronde = (x: number, z: number) => {
    const n = 2 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const modele = parmi<NomModele>('garcon', 'fille', 'garcon', 'ecolier');
      poser({ modele, x, z, cap: 0, clip: groupe(modele) === 'g' ? 'g.court' : 'p.court', quand: 'rue', ronde: { rayon: 1.25, angle: i * 1.15 } });
    }
  };
  groupeEn(98, 50, 4);
  groupeEn(94.5, 46, 3);
  const chaussees = new Cases<{ x: number; z: number; demi: number }>(9);
  const longueurs = RUES.map(longueur);
  for (const q of RUES) for (let d = 0; ; d += 3) {
    const s = surRue(q, d);
    if (!s) break;
    chaussees.ajouter({ x: s.x, z: s.z, demi: q.demi });
  }
  const total = longueurs.reduce((a, b) => a + b, 0);
  const voulus = Math.round(total / 90);
  for (let k = 0, n = 0; k < voulus * 30 && n < voulus; k++) {
    let t = r() * total;
    const i = Math.max(0, longueurs.findIndex((l) => (t -= l) <= 0));
    const rue = RUES[i]!, s = surRue(rue, r() * longueurs[i]!);
    if (!s) continue;
    const cote = (r() < 0.5 ? 1 : -1) * (rue.demi + 1.5 + r() * 3);
    const x = s.x - s.dz * cote, z = s.z + s.dx * cote;
    const m = marge(x, z);
    if (m < 1.1 || chaussees.un(x, z, (p) => Math.hypot(p.x - x, p.z - z) < p.demi + 1.2)) continue;
    if (places.un(x, z, () => true)) continue;
    if (m > 1.75 && r() < 0.35) ronde(x, z); else groupeEn(x, z, 2 + Math.floor(r() * 2.4));
    n++;
  }

  // Sur le sable : familles, amis, enfants qui jouent près de l'eau.
  for (let x = ZONE.x0 + 14; x < ZONE.x1 - 14; x += 9 + r() * 12) {
    const z = rivage(x) - 8 - r() * 45;
    if (marge(x, z) < 1.7 || distancePlage(x, z) < 6 || places.un(x, z, () => true)) continue;
    if (r() < 0.4) ronde(x, z); else groupeEn(x, z, 2 + Math.floor(r() * 3));
  }

  // Gens liés au décor : bancs, terrasses, kiosques, motos garées, pirogues.
  const HOMMES: NomModele[] = ['homme', 'homme', 'casquette', 'boubou', 'ancien', 'cadre', 'conducteur'], FEMMES: NomModele[] = ['dame', 'jeune', 'mere', 'aieule', 'dame'];
  const ASSIS = { h: ['h.assis', 'h.assis', 'h.assisRegarde'], f: ['f.assis', 'f.assis', 'f.assiseRegarde'] } as const;
  const asseoir = (p: { x: number; z: number }, cap: number, femme: number) => {
    const g = r() < femme ? 'f' : 'h';
    poser({ modele: parmi(...(g === 'f' ? FEMMES : HOMMES)), ...p, cap, clip: `${g}.assis`, quand: 'rue', assis: true, gestes: ASSIS[g] });
  };
  const debout = (p: { x: number; z: number }, cap: number, femme: number, espace = 0.3, travail = false) => {
    if (!libre(p.x, p.z, espace)) return;
    const g = r() < femme ? 'f' : 'h';
    poser({ modele: parmi(...(g === 'f' ? FEMMES : HOMMES)), ...p, cap, clip: travail ? (g === 'f' ? 'f.accroupie' : 'h.accroupi') : `${g}.attente`, quand: 'rue', ...(travail ? { gestes: g === 'f' ? ['f.accroupie'] : ['h.accroupi'] } : {}) });
  };
  for (const o of OBJETS) {
    const s = Math.sin(o.angle), c = Math.cos(o.angle);
    // Repère de l'objet : v vers la rue.
    const en = (u: number, v: number) => ({ x: o.x + c * u + s * v, z: o.z - s * u + c * v });
    const versRue = capVers(s, c), nom = SORTES_OBJET[o.sorte];
    if (nom === 'banc') {
      for (const u of [-0.45, 0.4]) if (r() < 0.42) asseoir(en(u, 0), versRue + (r() - 0.5) * 0.5, 0.4);
    } else if (nom === 'terrasse' || nom === 'paillote') {
      const [rayon, a0] = nom === 'terrasse' ? [0.95, 0.35] : [1.1, 0.4];
      if (r() < 0.2) continue;
      for (let k = 0; k < 4; k++) if (r() < 0.55) {
        const a = k * 1.571 + a0;
        asseoir(en(Math.sin(a) * rayon, Math.cos(a) * rayon), o.angle + a, 0.3);
      }
    } else if (nom === 'kiosque') {
      if (r() < 0.55) debout(en(-0.3 + r() * 0.6, 1.65), versRue + Math.PI, 0.5);
    } else if (nom === 'couture') {
      if (r() < 0.8) asseoir(en(0, -0.45), versRue, 0.45);
    } else if (nom === 'bois' || nom === 'bassines' || nom === 'linge') {
      const p = en((r() - 0.5) * 0.9, r() < 0.5 ? 1.05 : -1.05);
      if (r() < 0.65) debout(p, capVers(o.x - p.x, o.z - p.z), 0.92, 0.12, nom !== 'linge');
    } else if (nom === 'moto') {
      if (r() < 0.2) debout(en((r() < 0.5 ? -1 : 1) * 0.95, 0.1), versRue + (r() - 0.5), 0.12, 0.08);
    } else if (nom === 'pirogue') {
      for (const u of [-1.6, 1.6]) for (const v of [-1.8, 1.2]) if (r() < 0.4) {
        const p = en(u, v + r());
        debout(p, capVers(o.x - p.x, o.z - p.z) + (r() - 0.5) * 0.6, 0.12, 0.12, r() < 0.4);
      }
    }
  }
  // Voisins sur le pas de leur porte, le long des maisons.
  RUES.forEach((rue) => {
    if (rue.demi > 6) return;
    for (const cote of [-1, 1]) for (let d = 6 + r() * 14; ; d += 15 + r() * 24) {
      const s = surRue(rue, d);
      if (!s) break;
      const nx = -s.dz * cote, nz = s.dx * cote;
      let e = rue.demi + 0.5;
      while (e < rue.demi + 8 && margeFacades(s.x + nx * (e + 0.3), s.z + nz * (e + 0.3)) > 0.42) e += 0.25;
      const x = s.x + nx * e, z = s.z + nz * e, sol = distancesSols(x, z);
      if (Math.max(sol.bitume, sol.paves, sol.terre) > -0.3 || distancePlage(x, z) > 0) continue;
      debout({ x, z }, capVers(-nx, -nz) + (r() - 0.5) * 0.9, 0.5, 0.4);
    }
  });
}

tracer();
installer();
