/** Aspect de chaque bâtiment : hauteur, usage, couleurs. Tout est inventé, sauf le contour. */
import * as THREE from 'three';
import { choisir, hasard } from '../outils';
import { distancePlage, distancesSols, RUES, surRue, type Batiment, type Point } from './plan';
import donnees from '../assets/quartier.json';

export type Famille = 'boutiques' | 'galerie' | 'bureau' | 'entrepot' | 'maison' | 'chantier';
export interface Style {
  famille: Famille;
  mur: number; clair: number; sombre: number; volet: number;
  /** Couleur d'une marque, au rez-de-chaussée seulement. */
  marque: number | null;
  /** Bas du mur peint d'une autre couleur, très courant à Lomé. */
  plinthe: number | null;
  toit: number;
  /** Toit de tôle ondulée plutôt que dalle de béton. */
  tole: boolean;
  etages: number; rdc: number; niveau: number; h: number; aire: number;
}

export const BETON = 0xa8a196;
/** Crème, jaune et béton brut dominent, comme sur les photos du quartier. */
const MURS = [0xefe4c8, 0xefe4c8, 0xe9d49a, 0xe3cb7e, 0xdcbd62, 0xf0e9da, 0xeee9df, 0xd8cdb6, 0xd8cdb6, 0xbdb4a4, BETON, 0xd9a07c, 0xb5674c, 0xa9c4b4, 0xa3bccb, 0xc9b7d0, 0xe4b7a4, 0x9fb58a, 0xd6d9d2];
/** Commerces entièrement peints aux couleurs d'une marque inventée. */
const VIFS = [0xf2c21c, 0xd8402a, 0x1f8a55, 0x2a6fb8, 0xe8772a, 0xc23a78];
const VOLETS = [0x2f5d8c, 0x2e6b4f, 0x7d3b2a, 0x6d6f70, 0x9a5a2c, 0x3d6f7a, 0x8c9396, 0xb0482e, 0xe8e2d4, 0x24508a, 0x5b7f3a];
const PLINTHES = [0x7a3b2c, 0x4a6b8a, 0x5d7a5a, 0x8a6a45, 0x6a6a68, 0xa04a34, 0x3f5a50];
const TOLES = [0x8a4f38, 0x9c6247, 0x7d4a38, 0x8f6a55, 0x93989a, 0xa9adad, 0x858a8c, 0x3f6fb0, 0x5f8a6a, 0xb7b9b4];

export function aireDe(c: Point[]): number {
  return c.reduce((s, a, i) => s + a[0] * c[(i + 1) % c.length]![1] - c[(i + 1) % c.length]![0] * a[1], 0) / 2;
}
export const centreDe = (c: Point[]): Point => [c.reduce((t, p) => t + p[0], 0) / c.length, c.reduce((t, p) => t + p[1], 0) / c.length];

/** Grandes rues : les immeubles y sont plus hauts. */
const AXES = RUES.filter((r) => r.demi >= 4.2).flatMap((r) => {
  const p: Point[] = [];
  for (let d = 0; ; d += 8) {
    const s = surRue(r, d);
    if (!s) return p;
    p.push([s.x, s.z]);
  }
});

export function styleDe({ c }: Batiment, i: number): Style {
  const r = hasard(9000 + i);
  const aire = aireDe(c), [x, z] = centreDe(c);
  const axe = AXES.some((p) => Math.hypot(p[0] - x, p[1] - z) < 14 + Math.sqrt(aire) * 0.6);
  const commerces = (donnees.commerces as Point[]).filter((p) => Math.hypot(p[0] - x, p[1] - z) < 45).length;
  const marche = Math.hypot(x - 210, z + 47) < 190;
  const plage = distancePlage(x, z) > 0;
  const t = r();
  let famille: Famille = 'boutiques';
  if (plage) famille = 'maison';
  else if (aire > 450 && t < 0.4) famille = axe && t < 0.2 ? 'bureau' : 'entrepot';
  else if (aire > 220 && axe && t < 0.34) famille = 'bureau';
  else if (aire > 110 && t > 0.86) famille = 'galerie';
  else if (aire > 90 && t > 0.8) famille = 'chantier';
  else if (!marche && !axe && commerces < 3 && distancesSols(x, z).bitume < -8 && t < 0.62) famille = 'maison';

  const vif = famille === 'boutiques' && r() < 0.13;
  const marque = vif ? choisir(r, VIFS) : null;
  let mur = choisir(r, MURS);
  if (famille === 'chantier') mur = BETON;
  if (famille === 'galerie') mur = choisir(r, [0xf0e6cc, 0xe8c98a, 0xe6b58e, 0xf3eee2, 0xcfd8c4]);
  if (famille === 'bureau') mur = choisir(r, [0xe9e5da, 0xd9d3c4, 0xc7ccd0, 0xe8d9b4, 0xbfa58a]);
  let etages = aire < 50 ? 0 : aire < 110 ? choisir(r, [0, 0, 0, 1]) : choisir(r, axe ? [0, 1, 1, 2, 2, 3, 3] : [0, 0, 0, 1, 1, 2, 2]);
  if (famille === 'bureau') etages = choisir(r, [2, 3, 3, 4, 5, 6]);
  if (famille === 'entrepot') etages = 0;
  if (famille === 'galerie') etages = choisir(r, [1, 1, 2]);
  if (famille === 'maison') etages = aire > 90 && r() < 0.3 ? 1 : 0;
  if (famille === 'chantier') etages = choisir(r, [1, 2, 3]);
  const niveau = famille === 'bureau' ? 3.4 : famille === 'galerie' ? 3.6 : 3 + r() * 0.3;
  const rdc = famille === 'entrepot' ? 5.4 + r() * 1.8 : famille === 'maison' ? 3 + r() * 0.4 : famille === 'bureau' ? 4.4 : aire < 80 ? 3.2 + r() * 0.5 : 3.9 + r() * 0.5;
  const tole = famille === 'entrepot' || (famille !== 'bureau' && famille !== 'chantier' && (famille === 'galerie' || (etages === 0 ? aire < 90 || r() < 0.75 : r() < 0.25)));
  const couleur = new THREE.Color(mur);
  return {
    famille, mur, marque, etages, rdc, niveau, tole, aire, h: rdc + etages * niveau,
    clair: couleur.clone().lerp(new THREE.Color(0xffffff), 0.45).getHex(),
    sombre: couleur.clone().multiplyScalar(0.6).getHex(),
    volet: choisir(r, VOLETS),
    plinthe: famille !== 'bureau' && famille !== 'chantier' && r() < 0.42 ? choisir(r, PLINTHES) : null,
    toit: tole ? choisir(r, TOLES) : choisir(r, [0xa39c90, 0x968f84, 0xb0a898, 0x8c867c]),
  };
}
