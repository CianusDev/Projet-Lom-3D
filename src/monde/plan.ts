/**
 * Plan de la rue : dimensions, sols, obstacles. Aucune dépendance à three.js,
 * pour que la physique puisse être testée sans navigateur.
 *
 * Repère : x = est, z = sud, y = haut, en mètres (le même que telecharger_lome.py).
 * La rue suit l'axe z. Une petite place à chaque bout permet de faire demi-tour.
 */
export const RUE = {
  demiLongueur: 100,
  /** Moitié de l'espace libre entre les façades. */
  demiLargeur: 7.5,
  /** Moitié de la chaussée pavée ; le reste est du sable. */
  demiChaussee: 4,
} as const;

export const PLACE = { rayon: 17, z: 110 } as const;

/** Le décor est découpé en tronçons, pour ne dessiner que ceux qui sont visibles. */
export const NB_ZONES = 6;
export const zoneDe = (z: number) => Math.min(NB_ZONES - 1, Math.max(0, Math.floor(((z + 130) / 260) * NB_ZONES)));

/** Portion où les pavés ont disparu sous la terre. */
export const TERRE = { zMin: -68, zMax: -32 } as const;

export interface Cercle { x: number; z: number; r: number }

/** Deux grands arbres sur les places, de plus petits le long de la rue. `taille` = 1 pour un grand. */
export const ARBRES: (Cercle & { taille: number })[] = [
  { x: 0, z: -PLACE.z, taille: 1 },
  { x: 0, z: PLACE.z, taille: 1 },
  { x: 6.2, z: 76, taille: 0.6 },
  { x: -6.2, z: 48, taille: 0.55 },
  { x: 6.2, z: 18, taille: 0.62 },
  { x: -6.2, z: -12, taille: 0.58 },
  { x: 6.2, z: -42, taille: 0.55 },
  { x: -6.2, z: -72, taille: 0.62 },
].map((a) => ({ ...a, r: 0.58 * a.taille }));

export const POTEAUX: Cercle[] = [];
for (let i = 0; i < 8; i++) {
  POTEAUX.push({ x: i % 2 ? 6.4 : -6.4, z: -87.5 + i * 25, r: 0.16 });
}

/** Étals : `angle` oriente la face de vente, `sorte` choisit la marchandise. */
export const ETALS: (Cercle & { angle: number; sorte: number })[] = [];
{
  const libre = (x: number, z: number) =>
    [...POTEAUX, ...ARBRES].every((o) => Math.hypot(o.x - x, o.z - z) > 2.4 + o.r);
  let n = 0;
  for (const cote of [-1, 1]) {
    // Les étals vont par petits groupes, avec des passages entre eux.
    for (let z = -84 + (cote > 0 ? 6 : 0); z < 80; z += (n % 3 === 2 ? 11 : 3.1)) {
      if (libre(cote * 6.4, z)) ETALS.push({ x: cote * 6.4, z, r: 0.85, angle: (-cote * Math.PI) / 2, sorte: (n * 7 + (cote > 0 ? 2 : 0)) % 4 });
      n++;
    }
  }
  for (const bout of [-1, 1]) for (const d of [70, 82, 94, 150, 210, 266, 278, 290]) {
    const a = (d * Math.PI) / 180;
    const x = Math.sin(a) * 15;
    const dz = -bout * Math.cos(a) * 15;
    ETALS.push({ x, z: bout * PLACE.z + dz, r: 0.85, angle: Math.atan2(-x, -dz), sorte: n++ % 4 });
  }
}

/** Nids-de-poule : rayon et profondeur. */
export const TROUS: (Cercle & { profondeur: number })[] = [
  { x: -1.8, z: 72, r: 0.75, profondeur: 0.09 },
  { x: 2.1, z: 55, r: 0.6, profondeur: 0.07 },
  { x: 1.2, z: 8, r: 0.95, profondeur: 0.11 },
  { x: -2.6, z: 1, r: 0.6, profondeur: 0.08 },
  { x: 2.4, z: -21, r: 0.8, profondeur: 0.09 },
  { x: -1.0, z: -44, r: 1.1, profondeur: 0.12 },
  { x: 1.9, z: -56, r: 0.9, profondeur: 0.1 },
  { x: -2.2, z: -80, r: 0.7, profondeur: 0.08 },
];

/** Ralentisseurs : bosse en cosinus sur toute la chaussée. */
export const RALENTISSEURS = [{ z: 34, demiLongueur: 0.9, hauteur: 0.09 }] as const;

export interface Sol {
  nom: 'pavés' | 'terre';
  /** Accélération latérale maximale en virage, m/s². */
  adherence: number;
  /** Décélération maximale au freinage, m/s². */
  freinage: number;
  /** Frein constant, m/s², et part proportionnelle à la vitesse, 1/s. */
  resistance: number;
  resistanceVitesse: number;
}

export const PAVES: Sol = { nom: 'pavés', adherence: 10.5, freinage: 7.5, resistance: 0.25, resistanceVitesse: 0 };
export const SABLE: Sol = { nom: 'terre', adherence: 7, freinage: 4.6, resistance: 1.1, resistanceVitesse: 0.06 };

export function solEn(x: number, z: number): Sol {
  if (Math.abs(x) > RUE.demiChaussee || Math.abs(z) > RUE.demiLongueur - 3) return SABLE;
  return z > TERRE.zMin && z < TERRE.zMax ? SABLE : PAVES;
}

export function hauteurEn(x: number, z: number): number {
  let h = solEn(x, z) === SABLE
    ? 0.011 * (Math.sin(3.9 * z + 1.7 * x) + 0.7 * Math.sin(6.7 * z - 2.9 * x + 1))
    : 0.0025 * Math.sin(9 * z) * Math.sin(7 * x + 0.5);
  for (const t of TROUS) {
    const d2 = ((x - t.x) ** 2 + (z - t.z) ** 2) / (t.r * t.r);
    if (d2 < 1) h -= t.profondeur * (1 - d2 * d2);
  }
  if (Math.abs(x) < RUE.demiChaussee) {
    for (const b of RALENTISSEURS) {
      const d = Math.abs(z - b.z) / b.demiLongueur;
      if (d < 1) h += b.hauteur * 0.5 * (1 + Math.cos(Math.PI * d));
    }
  }
  return h;
}

/** Distance libre jusqu'aux façades : positive à l'intérieur, négative dans un mur. */
export function margeFacades(x: number, z: number): number {
  const rue = Math.min(RUE.demiLargeur - Math.abs(x), PLACE.z - Math.abs(z));
  const place = PLACE.rayon - Math.hypot(x, Math.abs(z) - PLACE.z);
  return Math.max(rue, place);
}

/** Distance libre jusqu'au premier obstacle, façades comprises. */
export function marge(x: number, z: number): number {
  let m = margeFacades(x, z);
  for (const liste of [ARBRES, POTEAUX, ETALS]) for (const o of liste) m = Math.min(m, Math.hypot(x - o.x, z - o.z) - o.r);
  return m;
}
