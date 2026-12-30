/** Étals du marché, inventés dans l'esprit des rues commerçantes. Emplacements : ETALS dans plan.ts. */
import * as THREE from 'three';
import { choisir, hasard, Lot } from '../outils';
import { materiauDecor } from './materiaux';
import { ETALS } from './plan';
import { ombres, type Troncons } from './troncons';

/** Distance au-delà de laquelle un étal passe en version simple, en mètres. */
const DETAIL = 18;

/** Toiles délavées par le soleil, d'après une photo du marché : beaucoup de crème, un peu de couleur. */
const TOILES = [0xe9e2cf, 0xe9e2cf, 0xddd3b8, 0xf1eee6, 0xcfc4a6, 0xb9d0d6, 0x9dbccb, 0xe3a79c, 0xe08a5e, 0xc9473c, 0x7f8790, 0xa98d68];
const place = (x: number, y: number, z: number, e = 1) => new THREE.Matrix4().makeScale(e, e, e).setPosition(x, y, z);

/** Toile à part, pour que chaque parasol ait sa couleur. Une faible lueur la rend translucide la nuit. */
function toile(): Lot {
  const lot = new Lot();
  lot.eclat = 0.2;
  const R = 1.62;
  for (let k = 0; k < 8; k++) {
    const a0 = (k / 8) * 2 * Math.PI, a1 = ((k + 1) / 8) * 2 * Math.PI, am = (a0 + a1) / 2;
    const p = (an: number, r: number, y: number) => [Math.cos(an) * r, y, Math.sin(an) * r];
    // La toile se creuse entre les baleines et le bord pend.
    const h = [0, 0.56, 0], i0 = p(a0, R * 0.55, 0.36), i1 = p(a1, R * 0.55, 0.36), b0 = p(a0, R, 0), b1 = p(a1, R, 0), bm = p(am, R * 0.9, -0.03);
    const c0 = p(a0, R + 0.02, -0.12), c1 = p(a1, R + 0.02, -0.12), cm = p(am, R * 0.91, -0.19);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      h, i1, i0, i0, i1, bm, i0, bm, b0, i1, b1, bm, b0, bm, c0, bm, cm, c0, bm, b1, cm, b1, c1, cm,
    ].flat(), 3));
    g.computeVertexNormals();
    lot.ajouter(g, new THREE.Matrix4(), k % 4 === 0 ? 0xd9d2c6 : k % 2 ? 0xffffff : 0xf1ece2);
  }
  return lot;
}

function mat(lot: Lot): void {
  lot.eclat = 0;
  lot.ajouter(new THREE.CylinderGeometry(0.022, 0.026, 2.75, 6), place(0.25, 1.37, -0.25), 0x8d7a62);
  // Un vieux pneu lesté tient le pied.
  lot.ajouter(new THREE.TorusGeometry(0.24, 0.085, 6, 12).rotateX(Math.PI / 2), place(0.25, 0.09, -0.25), 0x2a2826);
  lot.ajouter(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 8), place(0.25, 0.06, -0.25), 0x8f887c);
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
  mat(lot);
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
    // Vêtements pendus sur deux rangs.
    for (let i = 0; i < 6; i++) {
      const x = -0.78 + i * 0.31, c = choisir(r, [...motifs, 0xf4f1ea, 0xf4f1ea, 0x25282c]), h = 0.5 + r() * 0.3;
      lot.boite(x, 2.02 - h / 2, -0.42, 0.24, h, 0.03, c);
      lot.boite(x, 1.93, -0.42, 0.31, 0.14, 0.035, c);
      lot.boite(x + 0.05, 1.12, -0.46, 0.27, 0.5, 0.03, choisir(r, motifs));
    }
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
  const t = hasard(77);
  troncons.instances(ETALS, toile().geometrie(), materiau, (e) => {
    const c = Math.cos(e.angle), n = Math.sin(e.angle), haut = 2.05 + t() * 0.22;
    return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((t() - 0.5) * 0.16, t() * 6.3, (t() - 0.5) * 0.16))
      .setPosition(e.x + 0.25 * c - 0.25 * n, haut, e.z - 0.25 * n - 0.25 * c);
  }, (m, ici) => {
    ici.forEach((_, i) => m.setColorAt(i, new THREE.Color(choisir(t, TOILES)).multiplyScalar(0.86 + t() * 0.14)));
    ombres(m);
  });
  for (let s = 0; s < 4; s++) {
    const ici = ETALS.filter((e) => e.sorte === s);
    const pose = (e: { x: number; z: number; angle: number }) => new THREE.Matrix4().makeRotationY(e.angle).setPosition(e.x, 0, e.z);
    troncons.instances(ici, etal(s).geometrie(), materiau, pose, ombres, 0, DETAIL);
    troncons.instances(ici, etal(s, true).geometrie(), materiau, pose, ombres, DETAIL);
  }
}
