/** Étals du marché, inventés dans l'esprit des rues commerçantes. Emplacements : ETALS dans plan.ts. */
import * as THREE from 'three';
import { choisir, hasard, Lot } from '../outils';
import { materiauDecor } from './materiaux';
import { ETALS } from './plan';
import { ombres, type Troncons } from './troncons';

/** Distance au-delà de laquelle un étal passe en version simple, en mètres. */
const DETAIL = 18;

const TOILES: [number, number][] = [[0xc9321f, 0xf5efe0], [0x1d5fa8, 0xf2c230], [0x1f8a5a, 0xf5efe0], [0xe2791c, 0x2c5f94], [0xd64a86, 0xf7dc6a]];
const place = (x: number, y: number, z: number, e = 1) => new THREE.Matrix4().makeScale(e, e, e).setPosition(x, y, z);

function parasol(lot: Lot, [a, b]: [number, number]): void {
  lot.eclat = 0;
  lot.ajouter(new THREE.CylinderGeometry(0.022, 0.022, 2.5, 7), place(0.25, 1.25, -0.25), 0xb9b2a6);
  lot.ajouter(new THREE.CylinderGeometry(0.2, 0.24, 0.14, 10), place(0.25, 0.07, -0.25), 0x8f887c);
  // Huit pans de couleurs alternées, avec un rabat ; une faible lueur rend la toile translucide la nuit.
  lot.eclat = 0.35;
  for (let k = 0; k < 8; k++) {
    const a0 = (k / 8) * 2 * Math.PI, a1 = ((k + 1) / 8) * 2 * Math.PI;
    const p = (an: number, r: number, y: number) => [0.25 + Math.cos(an) * r, y, -0.25 + Math.sin(an) * r];
    const g = new THREE.BufferGeometry();
    const h = [0.25, 2.62, -0.25];
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      ...h, ...p(a1, 1.4, 2.14), ...p(a0, 1.4, 2.14),
      ...p(a0, 1.4, 2.14), ...p(a1, 1.4, 2.14), ...p(a0, 1.43, 1.98),
      ...p(a1, 1.4, 2.14), ...p(a1, 1.43, 1.98), ...p(a0, 1.43, 1.98),
    ], 3));
    g.computeVertexNormals();
    lot.ajouter(g, new THREE.Matrix4(), k % 2 ? a : b);
  }
}

function pyramide(lot: Lot, x: number, z: number, y: number, rayon: number, couleur: number, r: () => number): void {
  const c = new THREE.Color(couleur);
  for (const [n, d, h] of [[6, 1.9, 0], [3, 1, 1.45], [1, 0, 2.8]] as const) for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI + h;
    lot.ajouter(new THREE.SphereGeometry(rayon, 6, 4), place(x + Math.cos(a) * d * rayon, y + rayon * (0.9 + h), z + Math.sin(a) * d * rayon), c.clone().multiplyScalar(0.82 + r() * 0.3));
  }
}

function bassine(lot: Lot, x: number, y: number, z: number, couleur: number, contenu: number): void {
  lot.ajouter(new THREE.CylinderGeometry(0.27, 0.19, 0.17, 16, 1, true), place(x, y + 0.085, z), couleur);
  lot.ajouter(new THREE.TorusGeometry(0.27, 0.014, 5, 16).rotateX(Math.PI / 2), place(x, y + 0.17, z), 0xf4f1e8);
  lot.ajouter(new THREE.SphereGeometry(0.255, 14, 5, 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, 0.42, 1), place(x, y + 0.13, z), contenu);
}

/** Un étal tourné vers +z, environ 1,8 m de large. */
function etal(sorte: number, simple = false): Lot {
  const lot = new Lot();
  const r = hasard(700 + sorte);
  parasol(lot, TOILES[sorte % TOILES.length]!);
  lot.eclat = 0.75;
  const haut = 0.74;
  const bois = 0x80583a;
  if (sorte !== 3) {
    lot.boite(0, haut - 0.03, 0.1, 1.75, 0.05, 0.85, bois);
    for (const x of [-0.8, 0.8]) for (const z of [-0.26, 0.46]) lot.boite(x, haut / 2 - 0.03, z, 0.06, haut - 0.05, 0.06, 0x64432b, 0x8a6240);
    lot.boite(0, 0.25, 0.1, 1.6, 0.03, 0.06, 0x64432b);
  }
  if (simple) {
    // De loin, la marchandise se résume à quelques masses de couleur.
    const teintes = [[0xd3301e, 0xe9a51e], [0xe68a1c, 0x8fae2f], [0xc02f52, 0x1f5fa6], [0x2f79b8, 0xe9dcc0]][sorte]!;
    teintes.forEach((c, i) => lot.boite(i * 0.8 - 0.4, (sorte === 3 ? 0 : haut) + 0.09, 0.1, 0.72, 0.18, 0.7, c));
    if (sorte === 2) lot.boite(0, 1.68, -0.42, 1.8, 0.95, 0.02, 0xe8a81f);
    return lot;
  }
  if (sorte === 0) {
    // Tomates, piments, oignons.
    for (let i = 0; i < 5; i++) for (const z of [-0.12, 0.3]) pyramide(lot, -0.68 + i * 0.34, z, haut, 0.047, choisir(r, [0xd3301e, 0xe0451f, 0xb8412f, 0xe9a51e, 0x4d8c2f]), r);
  } else if (sorte === 1) {
    // Oranges, mangues, ananas.
    for (let i = 0; i < 4; i++) pyramide(lot, -0.62 + i * 0.41, 0.3, haut, 0.062, choisir(r, [0xe68a1c, 0x8fae2f, 0xe3b52a]), r);
    for (let i = 0; i < 6; i++) {
      const x = -0.7 + i * 0.28;
      lot.ajouter(new THREE.SphereGeometry(0.085, 9, 7).scale(1, 1.45, 1), place(x, haut + 0.12, -0.14), 0xb8862c);
      lot.ajouter(new THREE.ConeGeometry(0.07, 0.17, 6), place(x, haut + 0.31, -0.14), 0x4f7f35);
    }
  } else if (sorte === 2) {
    // Pagnes pliés en piles.
    const motifs = [0xc02f52, 0x1f5fa6, 0xe8a81f, 0x2b8a5c, 0x6c3490, 0xe06a25, 0xf0e2c4, 0x1c2f55];
    for (let i = 0; i < 5; i++) for (const z of [-0.12, 0.3]) for (let k = 0; k < 6; k++) {
      lot.boite(-0.68 + i * 0.34 + (r() - 0.5) * 0.02, haut + 0.02 + k * 0.045, z, 0.29, 0.04, 0.34, choisir(r, motifs));
    }
    for (let i = 0; i < 5; i++) lot.boite(-0.72 + i * 0.36, 1.68, -0.42, 0.33, 0.95, 0.015, choisir(r, motifs));
    lot.boite(0, 2.16, -0.42, 1.9, 0.03, 0.03, bois);
    for (const x of [-0.93, 0.93]) lot.boite(x, 1.08, -0.42, 0.04, 2.16, 0.04, bois);
  } else {
    // Bassines posées au sol sur une natte.
    lot.boite(0, 0.012, 0.15, 1.8, 0.02, 1.15, 0xb79a5c);
    const contenus = [0xe9dcc0, 0xc7772e, 0xf1ead6, 0x8b2f20, 0xa8b04a, 0xd9b45a];
    for (let i = 0; i < 6; i++) bassine(lot, -0.6 + (i % 3) * 0.6, 0.02, i < 3 ? -0.08 : 0.45, choisir(r, [0x2f79b8, 0xd8442f, 0xe8e6de, 0x3a9a78]), contenus[i]!);
  }
  // Tabouret, seau ou caisse, et lampe suspendue sous le parasol.
  lot.eclat = 0.4;
  lot.ajouter(new THREE.CylinderGeometry(0.17, 0.2, 0.42, 10), place(-0.35, 0.21, -0.62), choisir(r, [0x2e6fae, 0xc23a2b, 0x3b8f5a]));
  lot.boite(0.72, 0.17, -0.6, 0.45, 0.32, 0.34, 0x9b6f45);
  lot.eclat = 5;
  lot.ajouter(new THREE.SphereGeometry(0.055, 8, 6), place(0.25, 1.9, 0.05), 0xfff1d0);
  return lot;
}

export function creerDecor(troncons: Troncons): void {
  const materiau = materiauDecor({ side: THREE.DoubleSide });
  for (let s = 0; s < 4; s++) {
    const ici = ETALS.filter((e) => e.sorte === s);
    const pose = (e: { x: number; z: number; angle: number }) => new THREE.Matrix4().makeRotationY(e.angle).setPosition(e.x, 0, e.z);
    troncons.instances(ici, etal(s).geometrie(), materiau, pose, ombres, 0, DETAIL);
    troncons.instances(ici, etal(s, true).geometrie(), materiau, pose, ombres, DETAIL);
  }
}
