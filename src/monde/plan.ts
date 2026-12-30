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
const DEMI_LARGEUR: Record<string, number> = { trunk: 5, secondary: 4.6, tertiary: 4.2, unclassified: 3.8, residential: 3, service: 2.4 };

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

// --- Distances, calculées à la demande ----------------------------------------------------------

const PORTEE = 9;
const MAILLE = 16;
const COLONNES = Math.ceil((ZONE.x1 - ZONE.x0) / MAILLE) + 4;
const RANGEES = Math.ceil((ZONE.z1 - ZONE.z0) / MAILLE) + 4;
const maille = (x: number, z: number) =>
  Math.min(RANGEES - 1, Math.max(0, Math.floor((z - ZONE.z0) / MAILLE) + 2)) * COLONNES + Math.min(COLONNES - 1, Math.max(0, Math.floor((x - ZONE.x0) / MAILLE) + 2));

/** Range un objet dans toutes les cases que touche sa boîte, élargie de `m`. */
function ranger<T>(grille: (T[] | undefined)[], x0: number, x1: number, z0: number, z1: number, m: number, objet: T): void {
  for (let z = z0 - m; ; z = Math.min(z + MAILLE, z1 + m)) {
    for (let x = x0 - m; ; x = Math.min(x + MAILLE, x1 + m)) {
      const k = maille(x, z), l = (grille[k] ??= []);
      if (l.at(-1) !== objet) l.push(objet);
      if (x >= x1 + m) break;
    }
    if (z >= z1 + m) break;
  }
}

interface Segment { ax: number; az: number; bx: number; bz: number; rue: number }
const batimentsPres: (Batiment[] | undefined)[] = [];
const segmentsPres: (Segment[] | undefined)[] = [];
for (const b of BATIMENTS) {
  const xs = b.c.map((p) => p[0]), zs = b.c.map((p) => p[1]);
  ranger(batimentsPres, Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), PORTEE, b);
}
RUES.forEach((r, rue) => {
  for (let k = 1; k < r.p.length; k++) {
    const [ax, az] = r.p[k - 1]!, [bx, bz] = r.p[k]!;
    ranger(segmentsPres, Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz), r.demi + PORTEE, { ax, az, bx, bz, rue });
  }
});

function distanceSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

export function dansPolygone(x: number, z: number, c: Point[]): boolean {
  let dedans = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const a = c[i]!, b = c[j]!;
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) dedans = !dedans;
  }
  return dedans;
}

/** Distance au bâtiment le plus proche : négative à l'intérieur, plafonnée à 9 m. */
export function distanceMurs(x: number, z: number): number {
  let m = PORTEE;
  for (const { c } of batimentsPres[maille(x, z)] ?? []) {
    let d = PORTEE;
    for (let i = 0, j = c.length - 1; i < c.length; j = i++) d = Math.min(d, distanceSegment(x, z, c[j]![0], c[j]![1], c[i]![0], c[i]![1]));
    if (dansPolygone(x, z, c)) d = -d;
    if (d < m) m = d;
  }
  return m;
}

/** Ligne brisée z = f(x), points triés par x. */
const ligne = (p: Point[]) => (x: number) => {
  let i = 1;
  while (i < p.length - 1 && p[i]![0] < x) i++;
  const a = p[i - 1]!, b = p[i]!;
  return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
};
/** Rivage : le boulevard est réel, la largeur de la plage (120 à 150 m) est estimée. */
export const rivage = ligne([[-500, 598], [-350, 535], [-200, 497], [-50, 452], [100, 392], [250, 322], [400, 250], [500, 200]]);
/** Bord sud du boulevard de la République, où commence le sable. */
export const bordPlage = ligne([[-500, 464], [-360, 403], [-300, 380], [-200, 372], [-90, 341], [100, 261], [240, 197], [500, 72]]);
export const PENTE = 0.91; // la côte est oblique : on ramène l'écart en z à une vraie distance
/** Distance à la mer, positive sur la terre. */
export const distanceMer = (x: number, z: number) => (rivage(x) - z) * PENTE;
/** Distance depuis le haut de la plage, positive sur le sable. */
export const distancePlage = (x: number, z: number) => (z - bordPlage(x)) * PENTE;

// Parvis de la cathédrale, laissé ouvert jusqu'à la rue Tokmaké (aménagement supposé).
const PARVIS: [number, number, number, number] = [101.3, 58, 95.9, 41];

/** Écarts signés aux bords des chaussées, positifs dessus. L'objet est réutilisé à chaque appel. */
const sols = { paves: -PORTEE, bitume: -PORTEE, terre: -PORTEE, couloir: -PORTEE };
export function distancesSols(x: number, z: number): Readonly<typeof sols> {
  sols.paves = sols.bitume = sols.terre = sols.couloir = -PORTEE;
  for (const s of segmentsPres[maille(x, z)] ?? []) {
    const r = RUES[s.rue]!;
    const d = r.demi - distanceSegment(x, z, s.ax, s.az, s.bx, s.bz);
    if (r.revetement === 'pavés') sols.paves = Math.max(sols.paves, d);
    else if (r.revetement === 'bitume') sols.bitume = Math.max(sols.bitume, d);
    else sols.terre = Math.max(sols.terre, d);
    sols.couloir = Math.max(sols.couloir, d + (r.service ? 1.6 : 3.4));
  }
  if (Math.abs(x - 98) < 24 && Math.abs(z - 50) < 26) sols.couloir = Math.max(sols.couloir, 13 - distanceSegment(x, z, ...PARVIS));
  return sols;
}
const surChaussee = (x: number, z: number) => {
  const s = distancesSols(x, z);
  return Math.max(s.paves, s.bitume, s.terre);
};

/** Distance libre jusqu'aux façades et clôtures, sans le mobilier de rue. Positive là où l'on peut rouler. */
export function margeFacades(x: number, z: number, mur = distanceMurs(x, z)): number {
  const couloir = Math.max(distancesSols(x, z).couloir, Math.min(PORTEE, distancePlage(x, z) + 4));
  // Le trottoir s'élargit jusqu'à une façade proche ; ailleurs une clôture ferme les cours.
  const ouvert = Math.max(couloir, Math.min(couloir + 5, 4.5 - mur));
  const bord = Math.min(x - ZONE.x0, ZONE.x1 - x, z - ZONE.z0, ZONE.z1 - z) - 4;
  // On peut rouler dans l'eau jusqu'aux chevilles.
  return Math.min(mur, ouvert, bord, distanceMer(x, z) + 2.5);
}

// --- Mobilier de rue --------------------------------------------------------------------------

export interface Cercle { x: number; z: number; r: number }
/** `angle` : rotation autour de y qui tourne la face +z vers la chaussée. */
export interface Oriente extends Cercle { angle: number }
export const POTEAUX: (Oriente & { rue: number })[] = [];
export const ARBRES: (Cercle & { taille: number; sorte: 'manguier' | 'cocotier' })[] = [];
export const ETALS: (Oriente & { sorte: number })[] = [];
/** Marchandise de chaque étal ; l'indice est ETALS[i].sorte. */
export const SORTES_ETAL = ['legumes', 'fruits', 'vetements', 'epices', 'chaussures', 'sacs', 'poisson', 'pain', 'essence', 'telephone', 'marmites', 'friperie', 'boissons', 'charbon'] as const;
/** Objets posés au bord des rues et sur la plage ; l'indice est OBJETS[i].sorte. */
export const SORTES_OBJET = ['moto', 'charrette', 'pneus', 'sable', 'futs', 'banc', 'chevalet', 'ordures', 'bidons', 'parpaings', 'pirogue', 'paillote', 'affiche', 'kiosque', 'terrasse', 'linge', 'couture', 'bois', 'bassines'] as const;
export const OBJETS: (Oriente & { sorte: number })[] = [];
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

const COMMERCES = donnees.commerces as Point[];
const voisins = (liste: Point[], x: number, z: number, d: number) => liste.reduce((n, p) => n + (Math.hypot(p[0] - x, p[1] - z) < d ? 1 : 0), 0);

function meubler(): void {
  let g = 20261230;
  const r = () => (g = (g * 48271) % 2147483647) / 2147483647;
  const parmi = <T,>(l: readonly T[]): T => l[Math.floor(r() * l.length)]!;
  const MARCHE: Point = [210, -47];
  const versMarche = (x: number, z: number) => Math.hypot(x - MARCHE[0], (z - MARCHE[1]) * 1.4);
  const libre = (x: number, z: number, rayon: number, ecart = 0.35) =>
    surChaussee(x, z) < -rayon + 0.25 && margeFacades(x, z) > rayon && obstacleProche(x, z, 9) > rayon + ecart &&
    Math.hypot(x - DEPART.x, z - DEPART.z) > 5;
  const etal = SORTES_ETAL.reduce((o, n, i) => ({ ...o, [n]: i }), {} as Record<(typeof SORTES_ETAL)[number], number>);
  const objet = SORTES_OBJET.reduce((o, n, i) => ({ ...o, [n]: i }), {} as Record<(typeof SORTES_OBJET)[number], number>);
  const trunk = (rue: Rue) => rue.demi === DEMI_LARGEUR.trunk;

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
    const mer = trunk(rue);
    for (const cote of [-1, 1]) for (let d = mer ? 4 : 17 + r() * 10; ; d += mer ? 11 + r() * 5 : 26 + r() * 22) {
      const s = surRue(rue, d);
      if (!s) break;
      const e = rue.demi + (mer ? 1.1 : 1.5);
      const x = s.x - s.dz * cote * e, z = s.z + s.dx * cote * e;
      const taille = mer ? 0.75 + r() * 0.45 : 0.42 + r() * 0.28;
      const rayon = mer ? 0.26 : 0.58 * taille;
      // La rue Kokéti est connue pour ses arbres plantés.
      const rare = mer ? 0.15 : rue.nom === 'Rue Kokéti' ? 0.1 : 0.55;
      if (r() < rare || !libre(x, z, mer ? 0.3 : 0.75)) continue;
      const a = { x, z, r: rayon, taille, sorte: mer ? 'cocotier' as const : 'manguier' as const };
      ARBRES.push(a);
      poser(a);
    }
  });
  RUES.forEach((rue) => {
    if (trunk(rue)) return;
    // Les marchands d'une même marchandise se regroupent par endroits.
    let famille = 0, reste = 0;
    for (const cote of [-1, 1]) for (let d = 3; ; d += 2.2) {
      const s = surRue(rue, d);
      if (!s) break;
      const e = rue.demi + 1.15 + r() * 0.3;
      const x = s.x - s.dz * cote * e, z = s.z + s.dx * cote * e;
      // Les étals se serrent autour du marché ; ailleurs ils suivent les commerces connus.
      const proche = versMarche(x, z);
      const densite = Math.max(0.025 + 0.02 * Math.min(6, voisins(COMMERCES, x, z, 35)), 0.9 - Math.max(0, proche - 80) / 120);
      if (r() > densite * 0.8 || !libre(x, z, 0.85)) continue;
      if (reste-- <= 0) {
        reste = proche < 170 ? Math.floor(r() * 4) : 0;
        famille = proche < 170
          ? parmi([etal.legumes, etal.legumes, etal.fruits, etal.vetements, etal.vetements, etal.epices, etal.chaussures, etal.sacs, etal.poisson, etal.marmites, etal.friperie, etal.friperie, etal.boissons, etal.pain])
          : parmi([etal.essence, etal.essence, etal.telephone, etal.telephone, etal.pain, etal.boissons, etal.fruits, etal.charbon, etal.poisson, etal.legumes]);
      }
      const o = { x, z, r: 0.85, angle: Math.atan2(s.dz * cote, -s.dx * cote) + (r() - 0.5) * 0.22, sorte: famille };
      ETALS.push(o);
      poser(o);
    }
  });
  const ajouter = (sorte: number, x: number, z: number, rayon: number, angle: number) => {
    const o = { x, z, r: rayon, angle, sorte };
    OBJETS.push(o);
    poser(o);
  };
  RUES.forEach((rue) => {
    if (trunk(rue)) return;
    for (const cote of [-1, 1]) for (let d = 5 + r() * 6; ; d += 5 + r() * 9) {
      const s = surRue(rue, d);
      if (!s) break;
      const e = rue.demi + 0.9 + r() * 1.9;
      const x = s.x - s.dz * cote * e, z = s.z + s.dx * cote * e;
      const face = Math.atan2(s.dz * cote, -s.dx * cote);
      const sorte = parmi([objet.moto, objet.moto, objet.moto, objet.charrette, objet.pneus, objet.sable, objet.futs, objet.banc, objet.banc, objet.chevalet, objet.chevalet, objet.ordures, objet.bidons, objet.parpaings]);
      const rayon = [0.75, 0.9, 0.5, 1.1, 0.55, 0.8, 0.45, 0.8, 0.4, 0.8][sorte]!;
      if (r() < 0.3 || !libre(x, z, rayon, 0.5)) continue;
      ajouter(sorte, x, z, rayon, face + (sorte === objet.moto ? 0.4 + r() * 0.5 : (r() - 0.5) * 0.5));
      // Les motos se garent souvent à plusieurs.
      if (sorte === objet.moto) for (let k = 1; k < 4 && r() < 0.6; k++) {
        const mx = x + s.dx * k * 0.95, mz = z + s.dz * k * 0.95;
        if (surChaussee(mx, mz) < -0.3 && margeFacades(mx, mz) > 0.7) ajouter(objet.moto, mx, mz, 0.6, OBJETS.at(-1)!.angle + (r() - 0.5) * 0.2);
      }
    }
    // Grands panneaux publicitaires, le long des avenues seulement.
    if (rue.demi >= 4.2) for (let d = 30 + r() * 60; ; d += 90 + r() * 90) {
      const s = surRue(rue, d);
      if (!s) break;
      const cote = r() < 0.5 ? 1 : -1, e = rue.demi + 2.4;
      const x = s.x - s.dz * cote * e, z = s.z + s.dx * cote * e;
      if (libre(x, z, 0.4, 0.8)) ajouter(objet.affiche, x, z, 0.3, Math.atan2(-s.dx, -s.dz) + 0.35 * cote);
    }
  });
  // Plage : cocotiers en haut du sable, paillotes, pirogues tirées au sec.
  for (let k = 0; k < 900; k++) {
    const x = ZONE.x0 + 8 + r() * (ZONE.x1 - ZONE.x0 - 16), haut = bordPlage(x), bas = rivage(x);
    const t = r(), z = haut + (bas - haut) * t;
    if (t < 0.6 && r() < 0.42) {
      if (!libre(x, z, 0.4, 3.2)) continue;
      const a = { x, z, r: 0.26, taille: 0.7 + r() * 0.5, sorte: 'cocotier' as const };
      ARBRES.push(a);
      poser(a);
    } else if (t > 0.1 && t < 0.5 && r() < 0.12) {
      if (libre(x, z, 2.6, 2)) ajouter(objet.paillote, x, z, 1.9, Math.PI * r() * 2);
    } else if (t > 0.72 && t < 0.92 && r() < 0.3) {
      if (libre(x, z, 2.4, 2)) ajouter(objet.pirogue, x, z, 1.2, 0.42 + (r() - 0.5) * 0.5);
    }
  }
  // La vie loin du marché : kiosques, buvettes, lessive, couturiers. Le marché, lui, est déjà plein.
  RUES.forEach((rue) => {
    for (const cote of [-1, 1]) for (let d = 4 + r() * 5; ; d += 3 + r() * 5) {
      const s = surRue(rue, d);
      if (!s) break;
      const calme = rue.demi < 4.2 && !trunk(rue);
      const sorte = trunk(rue)
        ? parmi([objet.terrasse, objet.kiosque, objet.banc, objet.moto])
        : parmi(calme
          ? [objet.terrasse, objet.terrasse, objet.kiosque, objet.linge, objet.linge, objet.couture, objet.bois, objet.bassines, objet.bassines, objet.banc]
          : [objet.terrasse, objet.terrasse, objet.kiosque, objet.kiosque, objet.couture, objet.banc, objet.moto]);
      const rayon = sorte === objet.kiosque ? 1.25 : sorte === objet.terrasse ? 1.3 : sorte === objet.linge ? 0.5 : sorte === objet.moto ? 0.75 : 0.8;
      const e = rue.demi + rayon + 0.1 + r() * (trunk(rue) ? 2.5 : 1.2);
      const x = s.x - s.dz * cote * e, z = s.z + s.dx * cote * e;
      if (versMarche(x, z) < 110 || r() < (trunk(rue) ? 0.65 : 0.25) || !libre(x, z, rayon, 0.6)) continue;
      ajouter(sorte, x, z, rayon, Math.atan2(s.dz * cote, -s.dx * cote) + (r() - 0.5) * (sorte === objet.kiosque ? 0.06 : 0.35));
    }
  });
  RUES.forEach((rue) => {
    if (trunk(rue) || (rue.revetement === 'bitume' && r() < 0.4)) return;
    for (let d = 14 + r() * 20; ; d += 24 + r() * 30) {
      const s = surRue(rue, d);
      if (!s) break;
      const e = (r() - 0.5) * 2 * (rue.demi - 1.4);
      const t = { x: s.x - s.dz * e, z: s.z + s.dx * e, r: 0.55 + r() * 0.5, profondeur: 0.06 + r() * 0.05 };
      if (margeFacades(t.x, t.z) > 1.5 && Math.hypot(t.x - DEPART.x, t.z - DEPART.z) > 8) {
        TROUS.push(t);
        ranger(trousPres, t.x, t.x, t.z, t.z, t.r, t);
      }
    }
  });
  for (const nom of ['Rue du Commerce', 'Rue Tokmaké', 'Rue du Lac Togo', 'Rue Kokéti', 'Avenue de la Libération']) {
    const rue = RUES.find((q) => q.nom === nom && surRue(q, 60));
    if (rue) RALENTISSEURS.push({ ...surRue(rue, 60)!, demi: rue.demi });
  }
}
const trousPres: ((typeof TROUS)[number][] | undefined)[] = [];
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
  const { paves: p, bitume: b } = distancesSols(x, z);
  if (Math.max(p, b) < 0) return SABLE;
  return b > p ? BITUME : PAVES;
}

export function hauteurEn(x: number, z: number): number {
  const sol = solEn(x, z);
  let h = sol === SABLE
    ? 0.011 * (Math.sin(3.9 * z + 1.7 * x) + 0.7 * Math.sin(6.7 * z - 2.9 * x + 1))
    : sol === PAVES ? 0.0025 * Math.sin(9 * z) * Math.sin(7 * x + 0.5) : 0.0012 * Math.sin(5 * z + 3 * x);
  for (const t of trousPres[maille(x, z)] ?? []) {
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
  let nom: string | null = null, m = 13;
  for (const s of segmentsPres[maille(x, z)] ?? []) {
    const r = RUES[s.rue]!;
    if (!r.nom) continue;
    const d = distanceSegment(x, z, s.ax, s.az, s.bx, s.bz);
    if (d < m) {
      m = d;
      nom = r.nom;
    }
  }
  return nom ?? (distancePlage(x, z) > 6 ? 'Plage de Lomé' : null);
}
