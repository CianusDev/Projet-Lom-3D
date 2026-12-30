/**
 * Plan du quartier du Grand Marché : rues, murs, sols, obstacles. Aucune dépendance à three.js,
 * pour que la physique puisse être testée sans navigateur.
 *
 * Repère : x = est, z = sud, y = haut, en mètres, origine au Grand Marché (6,1256 N ; 1,2254 E).
 * Réel : tracé des rues, contours des bâtiments, noms (OpenStreetMap, Google, Microsoft, ODbL).
 * Estimé : largeur des rues, revêtement quand il est inconnu, emplacement du mobilier.
 */
import donnees from '../assets/quartier.json';

export type Point = [number, number];
export interface Batiment { c: Point[]; nom?: string }
export type Revetement = 'pavés' | 'bitume' | 'terre';
export interface Rue { p: Point[]; nom?: string; demi: number; revetement: Revetement; service: boolean }

export const ZONE = donnees.zone;
export const BATIMENTS = donnees.batiments as Batiment[];
const DEMI_LARGEUR: Record<string, number> = { trunk: 6, secondary: 4.6, tertiary: 4.2, unclassified: 3.8, residential: 3, service: 2.4 };

export const RUES: Rue[] = (donnees.rues as { p: Point[]; nom?: string; type: string; surface?: string }[]).map((r) => {
  const grande = ['trunk', 'secondary', 'tertiary'].includes(r.type);
  const revetement: Revetement =
    r.surface === 'paved' ? (r.type === 'residential' || r.type === 'service' ? 'pavés' : 'bitume')
    : r.surface ? 'terre'
    : grande ? 'bitume' : 'terre'; // les photos du marché montrent un sol gris lisse
  return { p: r.p, nom: r.nom, demi: DEMI_LARGEUR[r.type] ?? 3, revetement, service: r.type === 'service' };
});

export const RALENTISSEURS: { x: number; z: number; dx: number; dz: number; demi: number }[] = [];
export const DOS_D_ANE = { demiLongueur: 0.9, hauteur: 0.09 } as const;

// --- Champs de distance, calculés une fois sur une grille ---------------------------------------

export const PAS_GRILLE = 0.5;
export const NX = Math.round((ZONE.x1 - ZONE.x0) / PAS_GRILLE) + 1;
export const NZ = Math.round((ZONE.z1 - ZONE.z0) / PAS_GRILLE) + 1;
const PORTEE = 9;

/** Distance au bâtiment le plus proche : négative à l'intérieur, plafonnée à PORTEE. */
export const champMurs = new Float32Array(NX * NZ).fill(PORTEE);
/** Distance libre avant un mur ou une clôture : positive là où l'on peut rouler. */
export const champLibre = new Float32Array(NX * NZ);
/** Distance signée aux bords des chaussées, positive dessus. */
export const champPaves = new Float32Array(NX * NZ).fill(-PORTEE);
export const champBitume = new Float32Array(NX * NZ).fill(-PORTEE);
const champCouloir = new Float32Array(NX * NZ).fill(-PORTEE);

function distanceSegment(x: number, z: number, a: Point, b: Point): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

export function dansPolygone(x: number, z: number, c: Point[]): boolean {
  let dedans = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const a = c[i]!, b = c[j]!;
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) dedans = !dedans;
  }
  return dedans;
}

function parcourir(x0: number, x1: number, z0: number, z1: number, f: (i: number, x: number, z: number) => void): void {
  const i0 = Math.max(0, Math.floor((x0 - ZONE.x0) / PAS_GRILLE)), i1 = Math.min(NX - 1, Math.ceil((x1 - ZONE.x0) / PAS_GRILLE));
  const j0 = Math.max(0, Math.floor((z0 - ZONE.z0) / PAS_GRILLE)), j1 = Math.min(NZ - 1, Math.ceil((z1 - ZONE.z0) / PAS_GRILLE));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * NX + i, ZONE.x0 + i * PAS_GRILLE, ZONE.z0 + j * PAS_GRILLE);
}

function autour(a: Point, b: Point, m: number, f: (i: number, x: number, z: number) => void): void {
  parcourir(Math.min(a[0], b[0]) - m, Math.max(a[0], b[0]) + m, Math.min(a[1], b[1]) - m, Math.max(a[1], b[1]) + m, f);
}

function calculerChamps(): void {
  for (const { c } of BATIMENTS) {
    const xs = c.map((p) => p[0]), zs = c.map((p) => p[1]);
    const local = new Map<number, number>();
    c.forEach((a, k) => autour(a, c[(k + 1) % c.length]!, 5, (i, x, z) => {
      const d = distanceSegment(x, z, a, c[(k + 1) % c.length]!);
      if (d < (local.get(i) ?? 5)) local.set(i, d);
    }));
    parcourir(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), (i, x, z) => {
      if (dansPolygone(x, z, c)) local.set(i, -(local.get(i) ?? 5));
    });
    for (const [i, d] of local) if (d < champMurs[i]!) champMurs[i] = d;
  }
  for (const r of RUES) {
    const champ = r.revetement === 'pavés' ? champPaves : r.revetement === 'bitume' ? champBitume : null;
    for (let k = 1; k < r.p.length; k++) {
      const a = r.p[k - 1]!, b = r.p[k]!;
      autour(a, b, r.demi + PORTEE, (i, x, z) => {
        const d = distanceSegment(x, z, a, b);
        if (champ && r.demi - d > champ[i]!) champ[i] = r.demi - d;
        const couloir = r.demi + (r.service ? 1.6 : 3.4) - d;
        if (couloir > champCouloir[i]!) champCouloir[i] = couloir;
      });
    }
  }
  // Parvis de la cathédrale, laissé ouvert jusqu'à la rue Tokmaké (aménagement supposé).
  const [porte, rue]: [Point, Point] = [[101.3, 58], [95.9, 41]];
  autour(porte, rue, 13, (i, x, z) => (champCouloir[i] = Math.max(champCouloir[i]!, 13 - distanceSegment(x, z, porte, rue))));
  parcourir(ZONE.x0, ZONE.x1, ZONE.z0, ZONE.z1, (i, x, z) => {
    const mur = champMurs[i]!, couloir = champCouloir[i]!;
    // Le trottoir s'élargit jusqu'à une façade proche ; ailleurs une clôture ferme les cours.
    const ouvert = Math.max(couloir, Math.min(couloir + 5, 4.5 - mur));
    const bord = Math.min(x - ZONE.x0, ZONE.x1 - x, z - ZONE.z0, ZONE.z1 - z) - 4;
    champLibre[i] = Math.min(mur, ouvert, bord);
  });
}
calculerChamps();

export function lireChamp(champ: Float32Array, x: number, z: number): number {
  const u = Math.min(NX - 1.001, Math.max(0, (x - ZONE.x0) / PAS_GRILLE));
  const v = Math.min(NZ - 1.001, Math.max(0, (z - ZONE.z0) / PAS_GRILLE));
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * NX + i;
  return (champ[k]! * (1 - a) + champ[k + 1]! * a) * (1 - b) + (champ[k + NX]! * (1 - a) + champ[k + NX + 1]! * a) * b;
}

/** Distance libre jusqu'aux façades et clôtures, sans le mobilier de rue. */
export const margeFacades = (x: number, z: number) => lireChamp(champLibre, x, z);
const surChaussee = (x: number, z: number) => RUES.reduce((m, r) => {
  for (let k = 1; k < r.p.length; k++) m = Math.max(m, r.demi - distanceSegment(x, z, r.p[k - 1]!, r.p[k]!));
  return m;
}, -99);

// --- Mobilier de rue --------------------------------------------------------------------------

export interface Cercle { x: number; z: number; r: number }
/** `angle` : rotation autour de y qui tourne la face +z vers la chaussée. */
export interface Oriente extends Cercle { angle: number }
export const POTEAUX: (Oriente & { rue: number })[] = [];
export const ARBRES: (Cercle & { taille: number })[] = [];
export const ETALS: (Oriente & { sorte: number })[] = [];
export const TROUS: (Cercle & { profondeur: number })[] = [];

const CASE = 4;
const cases = new Map<number, Cercle[]>();
const cle = (x: number, z: number) => Math.floor(x / CASE) * 4096 + Math.floor(z / CASE);
function poser(o: Cercle): void {
  const k = cle(o.x, o.z);
  cases.set(k, [...(cases.get(k) ?? []), o]);
}
function obstacleProche(x: number, z: number, m: number): number {
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    for (const o of cases.get(cle(x + i * CASE, z + j * CASE)) ?? []) m = Math.min(m, Math.hypot(x - o.x, z - o.z) - o.r);
  }
  return m;
}

/** Distance libre jusqu'au premier obstacle, mobilier compris. */
export const marge = (x: number, z: number) => obstacleProche(x, z, margeFacades(x, z));

/** Départ : rue du Grand Marché, devant le marché, vers l'est. */
export const DEPART = { x: 150, z: -56, cap: -1.09 };

/** Point, direction et normale à la distance `d` le long d'une rue. */
export function surRue(r: Rue, d: number): { x: number; z: number; dx: number; dz: number } | null {
  for (let k = 1; k < r.p.length; k++) {
    const a = r.p[k - 1]!, b = r.p[k]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= l) return { x: a[0] + ((b[0] - a[0]) * d) / l, z: a[1] + ((b[1] - a[1]) * d) / l, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l };
    d -= l;
  }
  return null;
}

function meubler(): void {
  let g = 20261230;
  const r = () => (g = (g * 48271) % 2147483647) / 2147483647;
  const MARCHE: Point = [210, -47];
  const libre = (x: number, z: number, rayon: number) =>
    margeFacades(x, z) > rayon && surChaussee(x, z) < -rayon + 0.25 && obstacleProche(x, z, 9) > rayon + 0.35 &&
    Math.hypot(x - DEPART.x, z - DEPART.z) > 5;

  RUES.forEach((rue, n) => {
    if (rue.service) return;
    for (const cote of [n % 2 ? 1 : -1]) for (let d = 9; ; d += 27) {
      const s = surRue(rue, d);
      if (!s) break;
      const x = s.x - s.dz * cote * (rue.demi + 0.7), z = s.z + s.dx * cote * (rue.demi + 0.7);
      if (!libre(x, z, 0.2)) continue;
      const p = { x, z, r: 0.16, angle: Math.atan2(s.dz * cote, -s.dx * cote), rue: n };
      POTEAUX.push(p);
      poser(p);
    }
  });
  RUES.forEach((rue) => {
    if (rue.service) return;
    for (const cote of [-1, 1]) for (let d = 17 + r() * 10; ; d += 26 + r() * 22) {
      const s = surRue(rue, d);
      if (!s) break;
      const e = rue.demi + 1.5;
      const x = s.x - s.dz * cote * e, z = s.z + s.dx * cote * e;
      const taille = 0.5 + r() * 0.18;
      if (r() < 0.55 || !libre(x, z, 0.75)) continue;
      const a = { x, z, r: 0.58 * taille, taille };
      ARBRES.push(a);
      poser(a);
    }
  });
  RUES.forEach((rue) => {
    for (const cote of [-1, 1]) for (let d = 3; ; d += 2.2) {
      const s = surRue(rue, d);
      if (!s) break;
      const e = rue.demi + 1.15 + r() * 0.3;
      const x = s.x - s.dz * cote * e, z = s.z + s.dx * cote * e;
      // Les étals se serrent autour du marché et se raréfient en s'éloignant.
      const densite = Math.max(0.05, 0.9 - Math.max(0, Math.hypot(x - MARCHE[0], (z - MARCHE[1]) * 1.4) - 70) / 95);
      if (r() > densite * 0.8 || !libre(x, z, 0.85)) continue;
      const o = { x, z, r: 0.85, angle: Math.atan2(s.dz * cote, -s.dx * cote), sorte: Math.floor(r() * 4) };
      ETALS.push(o);
      poser(o);
    }
  });
  RUES.forEach((rue) => {
    if (rue.revetement === 'bitume' && r() < 0.4) return;
    for (let d = 14 + r() * 20; ; d += 24 + r() * 30) {
      const s = surRue(rue, d);
      if (!s) break;
      const e = (r() - 0.5) * 2 * (rue.demi - 1.4);
      const t = { x: s.x - s.dz * e, z: s.z + s.dx * e, r: 0.55 + r() * 0.5, profondeur: 0.06 + r() * 0.05 };
      if (margeFacades(t.x, t.z) > 1.5 && Math.hypot(t.x - DEPART.x, t.z - DEPART.z) > 8) TROUS.push(t);
    }
  });
  for (const nom of ['Rue du Commerce', 'Rue Tokmaké']) {
    const rue = RUES.find((q) => q.nom === nom && (surRue(q, 60)?.x ?? 0) > 60)!;
    const s = surRue(rue, 60)!;
    RALENTISSEURS.push({ ...s, demi: rue.demi });
  }
}
meubler();

// --- Sols ---------------------------------------------------------------------------------------

export interface Sol {
  nom: Revetement;
  /** Accélération latérale maximale en virage, m/s². */
  adherence: number;
  /** Décélération maximale au freinage, m/s². */
  freinage: number;
  /** Frein constant, m/s², et part proportionnelle à la vitesse, 1/s. */
  resistance: number;
  resistanceVitesse: number;
}

export const PAVES: Sol = { nom: 'pavés', adherence: 10.5, freinage: 7.5, resistance: 0.25, resistanceVitesse: 0 };
export const BITUME: Sol = { nom: 'bitume', adherence: 11, freinage: 8, resistance: 0.2, resistanceVitesse: 0 };
export const SABLE: Sol = { nom: 'terre', adherence: 7, freinage: 4.6, resistance: 1.1, resistanceVitesse: 0.06 };

export function solEn(x: number, z: number): Sol {
  const p = lireChamp(champPaves, x, z), b = lireChamp(champBitume, x, z);
  if (Math.max(p, b) < 0) return SABLE;
  return b > p ? BITUME : PAVES;
}

export function hauteurEn(x: number, z: number): number {
  const sol = solEn(x, z);
  let h = sol === SABLE
    ? 0.011 * (Math.sin(3.9 * z + 1.7 * x) + 0.7 * Math.sin(6.7 * z - 2.9 * x + 1))
    : sol === PAVES ? 0.0025 * Math.sin(9 * z) * Math.sin(7 * x + 0.5) : 0.0012 * Math.sin(5 * z + 3 * x);
  for (const t of TROUS) {
    const d2 = ((x - t.x) ** 2 + (z - t.z) ** 2) / (t.r * t.r);
    if (d2 < 1) h -= t.profondeur * (1 - d2 * d2);
  }
  for (const b of RALENTISSEURS) {
    const long = Math.abs((x - b.x) * b.dx + (z - b.z) * b.dz) / DOS_D_ANE.demiLongueur;
    const travers = Math.abs((x - b.x) * b.dz - (z - b.z) * b.dx);
    if (long < 1 && travers < b.demi) h += DOS_D_ANE.hauteur * 0.5 * (1 + Math.cos(Math.PI * long));
  }
  return h;
}

/** Nom de la rue la plus proche, ou null loin de toute rue nommée. */
export function rueEn(x: number, z: number): string | null {
  let nom: string | null = null, m = 12;
  for (const r of RUES) {
    if (!r.nom) continue;
    for (let k = 1; k < r.p.length; k++) {
      const d = distanceSegment(x, z, r.p[k - 1]!, r.p[k]!);
      if (d < m) {
        m = d;
        nom = r.nom;
      }
    }
  }
  return nom;
}
