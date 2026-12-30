/**
 * Qui se trouve où dans le quartier : marchandes derrière leur étal, clients, groupes, passants.
 * Aucune dépendance à three.js. Les emplacements sont inventés, calculés à partir du plan.
 */
import { DEPART, ETALS, marge, margeFacades, RUES, surRue, ZONE, type Rue } from '../monde/plan';
import { hasard } from '../outils';
import type { NomClip, NomModele } from './donnees';

export interface Fixe {
  modele: NomModele;
  /** Rang parmi les tenues du modèle. */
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
}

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

function installer(): void {
  const r = hasard(228);
  const rang = () => Math.floor(r() * 12);
  const libre = (x: number, z: number, m = 0.35) => marge(x, z) > m && FIXES.every((f) => Math.hypot(f.x - x, f.z - z) > 0.7);

  for (const e of ETALS) {
    const s = Math.sin(e.angle), c = Math.cos(e.angle);
    // Repère de l'étal : u le long de la table, v vers la rue.
    const en = (u: number, v: number) => ({ x: e.x + c * u + s * v, z: e.z - s * u + c * v });
    const versRue = capVers(s, c);
    if (r() < 0.86) {
      const t = r();
      const assis = t > 0.78;
      const p = en(-0.35, assis ? -0.82 : -0.74);
      FIXES.push({ modele: 'marchande', tenue: rang(), ...p, cap: versRue, quand: 'marche', assis, clip: assis ? 'f.assis' : t < 0.55 ? 'f.vend' : t < 0.68 ? 'f.parle' : 'f.attente' });
      if (assis) TABOURETS.push({ ...p, cap: versRue });
      if (r() < 0.3) {
        const q = en(-0.25 + r() * 0.5, 0.98);
        const modele = (['jeune', 'homme', 'mere', 'casquette', 'boubou'] as const)[Math.floor(r() * 5)]!;
        const f = modele === 'jeune' || modele === 'mere';
        if (libre(q.x, q.z, -0.35)) FIXES.push({ modele, tenue: rang(), ...q, cap: versRue + Math.PI, quand: 'marche', clip: f ? (r() < 0.5 ? 'f.parle' : 'f.attente') : r() < 0.5 ? 'h.parle' : 'h.attente' });
      }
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
      const modele = (['homme', 'jeune', 'casquette', 'mere', 'boubou'] as const)[Math.floor(r() * 5)]!;
      FIXES.push({ modele, tenue: rang(), x, z, cap: capVers(s.dz * c, -s.dx * c), clip: modele === 'jeune' || modele === 'mere' ? 'f.attente' : 'h.attente', quand: 'rue', client: true });
    }
  });

  // Petits groupes qui causent : sur le parvis de la cathédrale et au hasard des rues.
  const groupe = (x: number, z: number, n: number) => {
    const a0 = r() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * 2 * Math.PI, gx = x + Math.sin(a) * 0.75, gz = z + Math.cos(a) * 0.75;
      if (!libre(gx, gz)) continue;
      const modele = (['homme', 'boubou', 'jeune', 'homme', 'mere'] as const)[Math.floor(r() * 5)]!;
      const g = modele === 'jeune' || modele === 'mere' ? 'f' : 'h';
      FIXES.push({ modele, tenue: rang(), x: gx, z: gz, cap: a, clip: i % 2 ? `${g}.attente` : `${g}.parle`, quand: 'rue' });
    }
  };
  groupe(98, 50, 4);
  groupe(94.5, 46, 3);
  for (let k = 0, n = 0; k < 900 && n < 16; k++) {
    const x = ZONE.x0 + r() * (ZONE.x1 - ZONE.x0), z = ZONE.z0 + r() * (ZONE.z1 - ZONE.z0);
    const m = marge(x, z);
    if (m < 1.1 || m > 2.4 || RUES.some((q) => { for (let d = 0; ; d += 4) { const s = surRue(q, d); if (!s) return false; if (Math.hypot(s.x - x, s.z - z) < q.demi + 1.2) return true; } })) continue;
    groupe(x, z, 2 + Math.floor(r() * 2));
    n++;
  }
}

tracer();
installer();
