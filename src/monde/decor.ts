/** Étals du marché, inventés dans l'esprit des rues commerçantes. Emplacements : ETALS dans plan.ts. */
import * as THREE from 'three';
import { choisir, hasard, Lot } from '../outils';
import { materiauDecor } from './materiaux';
import { ETALS, SORTES_ETAL } from './plan';
import { ombres, type Troncons } from './troncons';

/** Distance au-delà de laquelle un étal passe en version simple, en mètres. */
const DETAIL = 14;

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

const VIVES = [0xc02f52, 0x1f5fa6, 0xe8a81f, 0x2b8a5c, 0x6c3490, 0xe06a25, 0xf0e2c4, 0x1c2f55, 0x25282c, 0xd96c9c, 0x8fc4d8];
/** Marchandises sans parasol : elles ont leur propre abri, ou aucun. */
const SANS_PARASOL = new Set([4, 8, 11, 13]);

/** Quelques masses de couleur, pour les étals vus de loin. */
const RESUME: number[][] = [[0xd3301e, 0xe9a51e, 0x4d8c2f], [0xe68a1c, 0x8fae2f, 0xb8862c], [0xc02f52, 0x1f5fa6, 0xf0e2c4], [0x2f79b8, 0xe9dcc0, 0xc7772e], [0x25282c, 0x8a5a3a, 0xe8e4d8], [0x7a2c3a, 0x25282c, 0xc98f3a], [0xa98d68, 0x6e4a30, 0x9a8f86], [0xd9a55a, 0xe3b878, 0xc98f48], [0xb5312a, 0xc9a13a, 0x7a8f3a], [0xffd21f, 0x123a7a, 0xffffff], [0xc3c9cc, 0xaab2b6, 0xd8dcdd], [0x4d6f9a, 0xd8cfc0, 0xb0525a], [0x2f79b8, 0xd8442f, 0xe8e6de], [0x25221f, 0x8a6a45, 0x35302c]];

/** Un étal tourné vers +z, environ 1,8 m de large. `sorte` suit SORTES_ETAL. */
function etal(sorte: number, simple = false): Lot {
  const lot = new Lot();
  const r = hasard(700 + sorte);
  const haut = 0.74, bois = 0x80583a;
  if (!SANS_PARASOL.has(sorte)) mat(lot);
  lot.eclat = 0.75;
  const table = (l = 1.75, p = 0.85, h = haut, c = bois) => {
    lot.boite(0, h - 0.03, 0.1, l, 0.05, p, c);
    if (simple) lot.boite(0, h / 2, 0.1, l * 0.96, h - 0.1, 0.05, 0x64432b);
    else for (const x of [-l / 2 + 0.07, l / 2 - 0.07]) for (const z of [0.1 - p / 2 + 0.06, 0.04 + p / 2]) lot.boite(x, h / 2 - 0.03, z, 0.06, h - 0.05, 0.06, 0x64432b, 0x8a6240);
  };
  const auSol = sorte === 3 || sorte === 4 || sorte === 11 || sorte === 13;
  if (!auSol && sorte !== 9) table();
  if (simple) {
    RESUME[sorte]!.forEach((c, i) => lot.boite(i * 0.56 - 0.56, (auSol ? 0 : haut) + 0.09, 0.1, 0.5, 0.18, 0.7, c));
    if (sorte === 2 || sorte === 5) lot.boite(0, 1.68, -0.42, 1.8, 0.95, 0.02, VIVES[sorte]!);
    return lot;
  }
  const bassines = [0x2f79b8, 0xd8442f, 0xe8e6de, 0x3a9a78];
  switch (sorte) {
    case 0:
      for (let i = 0; i < 5; i++) for (const z of [-0.12, 0.3]) pyramide(lot, -0.68 + i * 0.34, z, haut, 0.047, choisir(r, [0xd3301e, 0xe0451f, 0xb8412f, 0xe9a51e, 0x4d8c2f, 0x8a3a5a]), r);
      break;
    case 1:
      for (let i = 0; i < 4; i++) pyramide(lot, -0.62 + i * 0.41, 0.3, haut, 0.062, choisir(r, [0xe68a1c, 0x8fae2f, 0xe3b52a]), r);
      for (let i = 0; i < 6; i++) {
        const x = -0.7 + i * 0.28;
        lot.ajouter(new THREE.SphereGeometry(0.085, 9, 7).scale(1, 1.45, 1), place(x, haut + 0.12, -0.14), 0xb8862c);
        lot.ajouter(new THREE.ConeGeometry(0.07, 0.17, 6), place(x, haut + 0.31, -0.14), 0x4f7f35);
      }
      break;
    case 2:
      for (let i = 0; i < 5; i++) for (const z of [-0.12, 0.3]) for (let k = 0; k < 6; k++) lot.boite(-0.68 + i * 0.34 + (r() - 0.5) * 0.02, haut + 0.02 + k * 0.045, z, 0.29, 0.04, 0.34, choisir(r, VIVES));
      for (let i = 0; i < 6; i++) {
        const x = -0.78 + i * 0.31, c = choisir(r, VIVES), h = 0.5 + r() * 0.3;
        lot.boite(x, 2.02 - h / 2, -0.42, 0.24, h, 0.03, c);
        lot.boite(x, 1.93, -0.42, 0.31, 0.14, 0.035, c);
        lot.boite(x + 0.05, 1.12, -0.46, 0.27, 0.5, 0.03, choisir(r, VIVES));
      }
      lot.boite(0, 2.16, -0.42, 1.9, 0.03, 0.03, bois);
      for (const x of [-0.93, 0.93]) lot.boite(x, 1.08, -0.42, 0.04, 2.16, 0.04, bois);
      break;
    case 3:
      lot.boite(0, 0.012, 0.15, 1.8, 0.02, 1.15, 0xb79a5c);
      [0xe9dcc0, 0xc7772e, 0xf1ead6, 0x8b2f20, 0xa8b04a, 0xd9b45a].forEach((c, i) => bassine(lot, -0.6 + (i % 3) * 0.6, 0.02, i < 3 ? -0.08 : 0.45, choisir(r, bassines), c));
      break;
    case 4:
      // Chaussures par paires sur une bâche, bottes et sandales suspendues à un cadre.
      lot.boite(0, 0.012, 0.15, 1.8, 0.02, 1.2, 0x2f6fb5);
      for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) {
        const c = choisir(r, [0x25282c, 0x5a3420, 0xe8e4d8, 0xb3261e, 0x1f4f8a, 0x8a5a3a]);
        for (const d of [-0.045, 0.045]) lot.boite(-0.72 + i * 0.29 + d, 0.06, -0.3 + k * 0.29, 0.07, 0.08, 0.23, c);
      }
      break;
    case 5:
      for (let i = 0; i < 5; i++) lot.boite(-0.68 + i * 0.34, haut + 0.16, 0.12, 0.27, 0.3, 0.2, choisir(r, [0x7a2c3a, 0x25282c, 0xc98f3a, 0x8a5a3a, 0x1c2f55]));
      lot.boite(0, 2.16, -0.42, 1.9, 0.03, 0.03, bois);
      for (const x of [-0.93, 0.93]) lot.boite(x, 1.08, -0.42, 0.04, 2.16, 0.04, bois);
      for (let i = 0; i < 6; i++) for (const y of [1.72, 1.2]) {
        lot.boite(-0.76 + i * 0.3, y, -0.42, 0.25, 0.28, 0.12, choisir(r, [0x7a2c3a, 0x25282c, 0xc98f3a, 0xd96c9c, 0x2b8a5c, 0xb3261e]));
        lot.boite(-0.76 + i * 0.3, y + 0.24, -0.42, 0.13, 0.2, 0.02, 0x3a2a20);
      }
      break;
    case 6:
      // Poisson fumé sur plateaux, et un petit foyer.
      for (let i = 0; i < 3; i++) {
        lot.ajouter(new THREE.CylinderGeometry(0.27, 0.25, 0.04, 14), place(-0.56 + i * 0.56, haut + 0.02, 0.1), 0xb9bfc2);
        for (let k = 0; k < 9; k++) lot.ajouter(new THREE.SphereGeometry(0.05, 6, 4).scale(2.6, 0.8, 1), new THREE.Matrix4().makeRotationY(r() * 3).setPosition(-0.56 + i * 0.56 + (r() - 0.5) * 0.24, haut + 0.07 + r() * 0.05, 0.1 + (r() - 0.5) * 0.3), choisir(r, [0x6e4a30, 0x8a6240, 0xa98d68]));
      }
      break;
    case 7:
      // Baguettes et pains ronds sous vitrine.
      for (let i = 0; i < 9; i++) lot.ajouter(new THREE.SphereGeometry(0.05, 6, 4).scale(1, 0.9, 5), place(-0.7 + i * 0.1, haut + 0.06 + (i % 3) * 0.06, 0.1), choisir(r, [0xd9a55a, 0xe3b878, 0xc98f48]));
      lot.boite(0.5, haut + 0.24, 0.1, 0.66, 0.46, 0.6, 0xc9d6d8);
      for (let i = 0; i < 6; i++) lot.ajouter(new THREE.SphereGeometry(0.075, 7, 5), place(0.28 + (i % 3) * 0.2, haut + 0.52, i < 3 ? 0 : 0.2), 0xd9a55a);
      break;
    case 8:
      // Essence vendue en bouteilles et en dames-jeannes, sur une étagère.
      lot.boite(0, 1.25, -0.2, 1.75, 0.04, 0.4, bois);
      for (const x of [-0.85, 0.85]) lot.boite(x, 0.95, -0.35, 0.05, 1.9, 0.05, bois);
      for (const [y, z, n] of [[haut, 0.25, 8], [haut, -0.02, 8], [1.27, -0.2, 8]] as const) for (let i = 0; i < n; i++) {
        const c = choisir(r, [0xc9622a, 0xd9a13a, 0xb5312a, 0x9ab04a]), x = -0.74 + i * 0.21;
        lot.ajouter(new THREE.CylinderGeometry(0.045, 0.05, 0.24, 7), place(x, y + 0.12, z), c);
        lot.ajouter(new THREE.CylinderGeometry(0.016, 0.03, 0.1, 6), place(x, y + 0.29, z), c);
      }
      for (const x of [-0.5, 0.45]) {
        lot.ajouter(new THREE.SphereGeometry(0.21, 10, 7), place(x, 0.21, 0.72), 0xc9a13a);
        lot.ajouter(new THREE.CylinderGeometry(0.05, 0.07, 0.16, 7), place(x, 0.46, 0.72), 0xc9a13a);
      }
      break;
    case 9:
      // Guérite de transfert d'argent et de crédit.
      lot.boite(0, 0.5, 0.1, 0.95, 1, 0.6, 0xffd21f, 0xe0b010);
      lot.boite(0, 0.62, 0.41, 0.8, 0.42, 0.02, 0x123a7a);
      lot.boite(0, 1.02, 0.1, 1.1, 0.05, 0.75, 0xffffff);
      for (let i = 0; i < 4; i++) lot.boite(-0.34 + i * 0.22, 1.07, 0.15, 0.1, 0.05, 0.17, choisir(r, [0x25282c, 0xb3261e, 0xffffff]));
      break;
    case 10:
      for (let i = 0; i < 4; i++) for (let k = 0; k < 4 - (i % 2); k++) {
        const t = 0.21 - k * 0.035;
        lot.ajouter(new THREE.CylinderGeometry(t, t * 0.9, 0.2, 12), place(-0.62 + i * 0.41, haut + 0.1 + k * 0.2, 0.1), choisir(r, [0xc3c9cc, 0xaab2b6, 0xd8dcdd]));
      }
      for (let i = 0; i < 3; i++) lot.ajouter(new THREE.CylinderGeometry(0.34, 0.27, 0.34, 14), place(-0.6 + i * 0.62, 0.17, 0.78), choisir(r, [0xb7bdc0, 0x9ea6aa, 0x3a3f42]));
      break;
    case 11:
      // Friperie : un grand tas sur une bâche.
      lot.boite(0, 0.012, 0.15, 2, 0.02, 1.4, 0x9fb0b8);
      for (let i = 0; i < 46; i++) {
        const a = r() * 6.28, d = r() * 0.75;
        lot.ajouter(new THREE.SphereGeometry(0.15, 5, 3).scale(1.2, 0.45, 1), new THREE.Matrix4().makeRotationY(r() * 6).setPosition(Math.cos(a) * d, 0.06 + (0.75 - d) * 0.42, 0.15 + Math.sin(a) * d * 0.7), choisir(r, VIVES));
      }
      break;
    case 12:
      for (const x of [-0.45, 0.45]) {
        lot.boite(x, haut + 0.2, 0.1, 0.62, 0.36, 0.44, choisir(r, bassines));
        lot.boite(x, haut + 0.41, 0.1, 0.65, 0.07, 0.47, 0xf0eee6);
      }
      for (let i = 0; i < 7; i++) lot.ajouter(new THREE.CylinderGeometry(0.035, 0.04, 0.22, 7), place(-0.72 + i * 0.24, haut + 0.55, 0.1), choisir(r, [0xd6231c, 0xe8772a, 0x2b8a5c, 0x3a2015]));
      break;
    default:
      // Sacs de charbon et ignames.
      for (let i = 0; i < 4; i++) {
        lot.ajouter(new THREE.CylinderGeometry(0.2, 0.24, 0.8, 9), place(-0.66 + i * 0.44, 0.4, -0.25), i % 2 ? 0xc9bfa4 : 0x3f6a8a);
        lot.ajouter(new THREE.SphereGeometry(0.21, 8, 4), place(-0.66 + i * 0.44, 0.82, -0.25), 0x25221f);
      }
      for (let i = 0; i < 16; i++) lot.ajouter(new THREE.CylinderGeometry(0.05, 0.065, 0.5, 6).rotateZ(1.4), place(-0.45 + (i % 4) * 0.3, 0.06 + Math.floor(i / 8) * 0.1, 0.25 + (Math.floor(i / 4) % 2) * 0.35), 0x8a6a45);
  }
  if (!auSol) {
    lot.eclat = 0.4;
    lot.ajouter(new THREE.CylinderGeometry(0.17, 0.2, 0.42, 10), place(-0.35, 0.21, -0.62), choisir(r, [0x2e6fae, 0xc23a2b, 0x3b8f5a]));
    if (sorte % 2) lot.boite(0.72, 0.17, -0.6, 0.45, 0.32, 0.34, 0x9b6f45);
    else bassine(lot, 0.7, 0, -0.62, choisir(r, bassines), 0xb7a68c);
  }
  lot.eclat = 5;
  if (!SANS_PARASOL.has(sorte)) lot.ajouter(new THREE.SphereGeometry(0.055, 8, 6), place(0.25, 1.9, 0.05), 0xfff1d0);
  return lot;
}

/** Bâche tendue sur quatre piquets. */
function bache(): Lot {
  const lot = new Lot();
  lot.eclat = 0.2;
  const g = new THREE.PlaneGeometry(2.7, 2.3, 4, 3).rotateX(-Math.PI / 2), p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 1.35, v = p.getZ(i) / 1.15;
    p.setY(i, 2.25 - v * 0.16 - 0.17 * (1 - u * u) * (1 - v * v));
  }
  g.computeVertexNormals();
  lot.ajouter(g, new THREE.Matrix4(), 0xffffff);
  lot.eclat = 0;
  for (const x of [-1.3, 1.3]) for (const z of [-1.1, 1.1]) lot.boite(x, 1.12, z, 0.05, 2.25, 0.05, 0x9a7a58);
  return lot;
}
const TOILES_TENDUES = [0x3f78b5, 0x3f78b5, 0x4a8f6a, 0xd8d0ba, 0xc9762f, 0xa8b8bc, 0x9a4a3c];

export function creerDecor(troncons: Troncons): void {
  const materiau = materiauDecor({ side: THREE.DoubleSide });
  const abri = (e: { x: number; z: number; sorte: number }) => SANS_PARASOL.has(e.sorte) ? (e.sorte === 8 || Math.sin(e.x * 7) > 0 ? 'bache' : 'rien') : Math.sin(e.x * 13 + e.z) > 0.72 ? 'bache' : 'parasol';
  const teinter = (liste: number[]) => (m: THREE.InstancedMesh, ici: { x: number; z: number }[]) => {
    ici.forEach((e, i) => {
      const t = hasard(Math.floor(e.x * 53 + e.z * 97) + 99999);
      m.setColorAt(i, new THREE.Color(choisir(t, liste)).multiplyScalar(0.84 + t() * 0.16));
    });
    ombres(m);
  };
  troncons.instances(ETALS.filter((e) => abri(e) === 'parasol'), toile().geometrie(), materiau, (e) => {
    const t = hasard(Math.floor(e.x * 31 + e.z * 17) + 99999);
    const c = Math.cos(e.angle), n = Math.sin(e.angle), haut = 1.98 + t() * 0.3, k = 0.88 + t() * 0.26;
    return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((t() - 0.5) * 0.18, t() * 6.3, (t() - 0.5) * 0.18)).scale(new THREE.Vector3(k, 0.85 + t() * 0.4, k))
      .setPosition(e.x + 0.25 * c - 0.25 * n, haut, e.z - 0.25 * n - 0.25 * c);
  }, teinter(TOILES));
  const pose = (e: { x: number; z: number; angle: number }) => new THREE.Matrix4().makeRotationY(e.angle).setPosition(e.x, 0, e.z);
  troncons.instances(ETALS.filter((e) => abri(e) === 'bache'), bache().geometrie(), materiau, pose, teinter(TOILES_TENDUES));
  SORTES_ETAL.forEach((_, s) => {
    const ici = ETALS.filter((e) => e.sorte === s);
    troncons.instances(ici, etal(s).geometrie(), materiau, pose, ombres, 0, DETAIL);
  });
  // De loin, tous les étals d'un morceau ne font qu'un.
  const simples = SORTES_ETAL.map((_, s) => etal(s, true).geometrie());
  troncons.fondre(ETALS, (e) => simples[e.sorte]!, materiau, pose, DETAIL);
}
