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

/** Portion où les pavés ont disparu sous la terre. */
export const TERRE = { zMin: -68, zMax: -32 } as const;

export interface Cercle { x: number; z: number; r: number }

export const ARBRES: Cercle[] = [
  { x: 0, z: -PLACE.z, r: 0.55 },
  { x: 0, z: PLACE.z, r: 0.55 },
];

export const POTEAUX: Cercle[] = [];
for (let i = 0; i < 8; i++) {
  POTEAUX.push({ x: i % 2 ? 6.4 : -6.4, z: -87.5 + i * 25, r: 0.16 });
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

export const PAVES: Sol = { nom: 'pavés', adherence: 7.2, freinage: 7.5, resistance: 0.25, resistanceVitesse: 0 };
export const SABLE: Sol = { nom: 'terre', adherence: 4.4, freinage: 4.6, resistance: 1.1, resistanceVitesse: 0.06 };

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
  for (const o of ARBRES) m = Math.min(m, Math.hypot(x - o.x, z - o.z) - o.r);
  for (const o of POTEAUX) m = Math.min(m, Math.hypot(x - o.x, z - o.z) - o.r);
  return m;
}
