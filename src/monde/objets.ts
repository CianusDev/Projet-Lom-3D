/** Objets posés au bord des rues et sur la plage. Emplacements inventés : OBJETS dans plan.ts. */
import * as THREE from 'three';
import { choisir, hasard, Lot } from '../outils';
import { nouveauxLots, panneau, enseigne, placer } from './facades';
import { materiauDecor } from './materiaux';
import { OBJETS, SORTES_OBJET } from './plan';
import { ombres, parMorceau, type Troncons } from './troncons';
import { textureEnseignes } from './textures';

const en = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
const cyl = (r1: number, r2: number, h: number, n = 9) => new THREE.CylinderGeometry(r1, r2, h, n);

/** Moto garée sur sa béquille, avant vers +z ; silhouette des petites 125 vues à Lomé. */
function moto(c: number): Lot {
  const l = new Lot();
  l.matrice.makeRotationZ(0.13);
  const roue = (z: number) => {
    l.ajouter(new THREE.TorusGeometry(0.25, 0.052, 6, 16).rotateY(Math.PI / 2), en(0, 0.3, z), 0x1c1b1a);
    l.ajouter(cyl(0.055, 0.055, 0.12, 8).rotateZ(Math.PI / 2), en(0, 0.3, z), 0x9a9fa2);
    for (let k = 0; k < 3; k++) l.boite(0, 0.3, z, 0.02, 0.48, 0.03, 0x8d9295, 0x8d9295, (k * Math.PI) / 3);
  };
  roue(0.63);
  roue(-0.63);
  l.ajouter(new THREE.TorusGeometry(0.31, 0.05, 4, 8, 1.7).rotateY(-Math.PI / 2), en(0, 0.31, 0.63), 0xb9bfc2);
  l.ajouter(new THREE.TorusGeometry(0.31, 0.055, 4, 8, 1.9).rotateY(Math.PI / 2), en(0, 0.33, -0.63), c);
  for (const x of [-0.09, 0.09]) {
    l.boite(x, 0.63, 0.53, 0.035, 0.72, 0.035, 0xb9bfc2, 0x8d9295, -0.3);
    l.boite(x * 1.1, 0.48, -0.55, 0.04, 0.36, 0.05, 0xb9bfc2, 0x55585a, 0.25);
  }
  l.ajouter(new THREE.SphereGeometry(0.2, 10, 7).scale(0.72, 0.66, 1.35), en(0, 0.86, 0.17), c);
  l.boite(0, 0.84, -0.38, 0.25, 0.1, 0.72, 0x1f1d1c);
  l.boite(0, 0.62, -0.25, 0.22, 0.2, 0.3, c);
  l.boite(0, 0.42, 0.06, 0.24, 0.3, 0.3, 0x6f7477, 0x3a3c3d);
  l.boite(0, 0.6, 0.12, 0.17, 0.2, 0.2, 0x8d9295);
  l.boite(0, 0.55, 0.05, 0.05, 0.05, 1, 0x25282a, 0x25282a, -0.2);
  l.ajouter(cyl(0.045, 0.055, 0.72, 8).rotateX(Math.PI / 2), en(0.17, 0.32, -0.45), 0xb9bfc2);
  l.boite(0, 1.06, 0.4, 0.66, 0.03, 0.03, 0x9a9fa2);
  for (const x of [-0.34, 0.34]) {
    l.boite(x, 1.05, 0.36, 0.05, 0.04, 0.13, 0x1c1b1a);
    l.boite(x * 0.75, 1.2, 0.4, 0.11, 0.09, 0.02, 0x2a2c2d);
  }
  l.ajouter(new THREE.SphereGeometry(0.095, 8, 6), en(0, 0.95, 0.52), 0xd8dcdd);
  l.boite(0, 0.92, -0.86, 0.3, 0.03, 0.34, 0xb9bfc2);
  l.boite(0, 0.79, -0.93, 0.17, 0.09, 0.05, 0xb3261e);
  l.boite(0, 0.64, -0.95, 0.19, 0.14, 0.02, 0xeae8df);
  return l;
}

/** Chaise en plastique : on s'assied tourné vers -z. */
function chaise(l: Lot, c: number): void {
  l.boite(0, 0.42, 0, 0.42, 0.04, 0.4, c);
  l.boite(0, 0.68, 0.2, 0.42, 0.45, 0.03, c);
  for (const u of [-0.18, 0.18]) for (const v of [-0.17, 0.17]) l.boite(u, 0.21, v, 0.03, 0.42, 0.03, c);
}

function objet(sorte: number, r: () => number): Lot {
  const l = new Lot();
  switch (SORTES_OBJET[sorte]) {
    case 'charrette':
      l.boite(0, 0.62, 0, 1.05, 0.08, 1.7, 0x8a6240);
      for (const x of [-0.5, 0.5]) {
        l.boite(x, 0.8, 0, 0.05, 0.3, 1.7, 0x3f6a8a);
        l.ajouter(new THREE.TorusGeometry(0.27, 0.05, 5, 14).rotateY(Math.PI / 2), en(x * 1.2, 0.32, 0), 0x1c1b1a);
        l.boite(x * 0.8, 0.66, 1.3, 0.05, 0.05, 1, 0x64432b, 0x64432b, 0.12);
      }
      for (let k = 0; k < 5; k++) l.ajouter(new THREE.SphereGeometry(0.28, 7, 5).scale(1.1, 0.7, 1), en((r() - 0.5) * 0.4, 0.85 + (k > 2 ? 0.28 : 0), -0.5 + (k % 3) * 0.48), choisir(r, [0xd8cfb8, 0xe8e2d2, 0xb79a5c]));
      break;
    case 'pneus':
      for (let k = 0; k < 5; k++) l.ajouter(new THREE.TorusGeometry(0.27, 0.085, 6, 14).rotateX(Math.PI / 2), en((r() - 0.5) * 0.06, 0.09 + k * 0.165, (r() - 0.5) * 0.06), 0x1f1d1c, 0x4a3d30);
      l.ajouter(new THREE.TorusGeometry(0.27, 0.085, 6, 14).rotateX(0.35), en(0.12, 0.35, 0.42), 0x232120);
      l.ajouter(cyl(0.03, 0.03, 1.4, 6), en(-0.4, 0.7, 0), 0xc9b99a);
      l.ajouter(new THREE.TorusGeometry(0.2, 0.07, 6, 14), en(-0.4, 1.35, 0.03), 0xf0eee6);
      break;
    case 'sable':
      l.ajouter(new THREE.ConeGeometry(1.25, 0.75, 13, 2), en(0, 0.36, 0), 0xc9a878, 0xa98658);
      l.ajouter(new THREE.ConeGeometry(0.7, 0.45, 9), en(0.7, 0.22, 0.35), 0xbf9e6e, 0xa98658);
      l.boite(-0.1, 0.95, 0.1, 0.03, 0.9, 0.03, 0x8a6240, 0x8a6240, 0.4);
      break;
    case 'futs':
      for (const [x, z, c] of [[0, 0, 0x2f5d8c], [0.5, 0.3, 0xa4492f]] as const) {
        l.ajouter(cyl(0.28, 0.28, 0.88, 14), en(x, 0.44, z), c, 0x6a4a35);
        for (const y of [0.3, 0.6]) l.ajouter(cyl(0.292, 0.292, 0.03, 14), en(x, y, z), 0x55483c);
      }
      break;
    case 'banc':
      l.boite(0, 0.43, 0, 1.6, 0.05, 0.32, 0x8a6240);
      for (const x of [-0.65, 0.65]) l.boite(x, 0.2, 0, 0.06, 0.42, 0.28, 0x64432b);
      for (const x of [-0.3, 0.45]) {
        // Chaises en plastique.
        const c = choisir(r, [0xb3261e, 0xf0eee6, 0x1c5fb0, 0x2b8a5c]);
        l.boite(x, 0.42, -0.65, 0.42, 0.04, 0.4, c);
        l.boite(x, 0.68, -0.85, 0.42, 0.45, 0.03, c);
        for (const a of [-0.18, 0.18]) for (const b of [-0.82, -0.48]) l.boite(x + a, 0.21, b, 0.03, 0.42, 0.03, c);
      }
      break;
    case 'ordures':
      for (let k = 0; k < 12; k++) l.ajouter(new THREE.SphereGeometry(0.12 + r() * 0.16, 6, 4).scale(1, 0.65, 1), en((r() - 0.5) * 0.95, 0.08 + r() * 0.12, (r() - 0.5) * 0.8), choisir(r, [0x25282c, 0x25282c, 0x3a6f9a, 0xd8cfc0, 0x7a6a55]));
      for (let k = 0; k < 10; k++) l.boite((r() - 0.5) * 1.6, 0.01, (r() - 0.5) * 1.5, 0.1 + r() * 0.12, 0.015, 0.08 + r() * 0.1, choisir(r, [0xe8e4d8, 0x8fc4d8, 0xb3261e, 0xc9b99a]));
      break;
    case 'bidons':
      for (let k = 0; k < 6; k++) {
        const x = (k % 3) * 0.27 - 0.27, z = k < 3 ? 0 : 0.36;
        const c = r() < 0.75 ? 0xe0a81f : 0x2f6fb5;
        l.boite(x, 0.19, z, 0.2, 0.36, 0.3, c, 0x9a7a30);
        l.boite(x, 0.42, z, 0.05, 0.07, 0.17, c);
      }
      break;
    case 'parpaings':
      for (let k = 0; k < 22; k++) l.boite(((k % 4) - 1.5) * 0.42 + (r() - 0.5) * 0.04, 0.1 + Math.floor(k / 8) * 0.2, (Math.floor(k / 4) % 2) * 0.24 - 0.12, 0.4, 0.19, 0.2, choisir(r, [0xa8a196, 0x9b9489, 0xb3aa9c]));
      for (let k = 0; k < 4; k++) l.boite(0.2, 0.06 + k * 0.12, 0.62, 0.7, 0.12, 0.4, 0xcfc4a8);
      break;
    case 'pirogue': {
      // Pirogue de pêche peinte, étrave relevée aux deux bouts.
      const n = 15, L = 8.4, coque = new THREE.BufferGeometry(), pos: number[] = [], idx: number[] = [], prof = 7;
      for (let i = 0; i < n; i++) {
        const t = (i / (n - 1)) * 2 - 1, larg = 0.78 * Math.pow(1 - Math.pow(Math.abs(t), 2.6), 0.75) + 0.02, bas = 0.9 * Math.pow(Math.abs(t), 3.2);
        for (let k = 0; k < prof; k++) {
          const a = (k / (prof - 1)) * Math.PI;
          pos.push(-Math.cos(a) * larg, bas + 0.82 * (1 - Math.sin(a)) * (1 - 0.25 * Math.abs(t)) + 0.04, (t * L) / 2);
          if (i && k) {
            const q = (i - 1) * prof + k - 1;
            idx.push(q, q + 1, q + prof, q + 1, q + prof + 1, q + prof);
          }
        }
      }
      coque.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      coque.setIndex(idx);
      coque.computeVertexNormals();
      const [a, b] = choisir(r, [[0x1f5fa6, 0xf2c21c], [0xb3261e, 0xf0eee6], [0x1f8a55, 0xf2c21c], [0xf0eee6, 0x1f5fa6]] as const);
      l.ajouter(coque, new THREE.Matrix4(), a);
      for (const x of [-1, 1]) for (let i = 0; i < 8; i++) {
        const t = ((i + 0.5) / 8) * 2 - 1;
        l.boite(x * (0.79 * Math.pow(1 - Math.pow(Math.abs(t), 2.6), 0.75)), 0.8 + 0.72 * Math.pow(Math.abs(t), 3.2), (t * L) / 2, 0.05, 0.2, L / 8 + 0.05, i % 2 ? b : 0xf0eee6);
      }
      for (const z of [-2, 0, 2]) l.boite(0, 0.68, z, 1.35, 0.05, 0.26, 0x8a6240);
      for (let k = 0; k < 7; k++) l.ajouter(new THREE.SphereGeometry(0.3, 6, 4).scale(1, 0.5, 1), en((r() - 0.5) * 0.5, 0.42 + r() * 0.15, -1 + r() * 1.8), choisir(r, [0x2f8f8a, 0x3a6f9a, 0x4f8a5a]));
      break;
    }
    case 'kiosque': {
      // Cabine de tôle peinte : crédit de téléphone, café, boissons.
      const [c, d] = choisir(r, [[0xf2c21c, 0x25282c], [0x2a6fb8, 0xf0eee6], [0x1f8a55, 0xf2c21c], [0xc9472f, 0xf0eee6], [0x7fb0b8, 0x3a5560], [0xd98a3a, 0x6a3a24]] as const);
      l.boite(0, 0.09, 0, 2.1, 0.18, 1.6, 0x9b9489);
      l.motif = 36;
      for (const x of [-0.98, 0.98]) l.boite(x, 1.25, 0, 0.05, 2.15, 1.5, c, 0x8a6a48);
      l.boite(0, 1.25, -0.73, 2, 2.15, 0.05, c, 0x8a6a48);
      l.boite(0, 0.7, 0.73, 2, 1.05, 0.05, c, 0x8a6a48);
      l.motif = 0;
      l.boite(0, 2.42, 0, 2.3, 0.08, 1.8, 0x8d8f8e);
      l.boite(0, 2.18, 0.74, 2, 0.32, 0.06, d);
      l.boite(0, 1.24, 0.82, 2, 0.05, 0.42, 0x8a6240);
      // Volet relevé, tenu par deux tiges.
      l.boite(0, 2.12, 1.14, 1.9, 0.04, 0.85, d, d, 0.32);
      l.eclat = 0.9;
      l.boite(0, 1.6, -0.68, 1.9, 1.3, 0.03, 0x5a4a3c);
      for (const y of [1.3, 1.68]) {
        l.boite(0, y, -0.55, 1.85, 0.03, 0.24, 0x8a6240);
        for (let k = 0; k < 9; k++) l.boite(-0.82 + k * 0.205, y + 0.13, -0.55, 0.13, 0.17 + r() * 0.1, 0.13, choisir(r, [0xd8412f, 0xf2b632, 0x2f77b5, 0x3c9a5f, 0xefe6d5, 0xe07b2c]));
      }
      l.eclat = 12;
      l.boite(0, 2.3, 0, 0.7, 0.04, 0.06, 0xfff4dc);
      l.eclat = 0;
      for (let k = 0; k < 4; k++) l.ajouter(cyl(0.06, 0.06, 0.2, 7), en(-0.7 + k * 0.22, 1.36, 0.82), choisir(r, [0xe8e2d2, 0xb3261e, 0xd8b04a]));
      break;
    }
    case 'terrasse': {
      // Buvette de trottoir : table, chaises, parasol délavé.
      const c = choisir(r, [0xb3261e, 0xf0eee6, 0x1c5fb0, 0x2b8a5c]), p = choisir(r, [0xc9572f, 0xe0b23a, 0x3f7fb0, 0xd8cdb6, 0x4a8a62]);
      l.ajouter(cyl(0.03, 0.03, 2.35, 6), en(0, 1.17, 0), 0x9a9fa2);
      for (let k = 0; k < 8; k++) l.ajouter(new THREE.ConeGeometry(1.45, 0.48, 1, 1, true, (k * Math.PI) / 4, Math.PI / 4), en(0, 2.28, 0), k % 2 ? p : 0xe9e1cf);
      l.boite(0, 0.72, 0, 0.8, 0.04, 0.8, c);
      for (const x of [-0.33, 0.33]) for (const z of [-0.33, 0.33]) l.boite(x, 0.36, z, 0.04, 0.72, 0.04, c);
      for (let k = 0; k < 4; k++) l.ajouter(cyl(0.03, 0.035, 0.24, 7), en((r() - 0.5) * 0.55, 0.86, (r() - 0.5) * 0.55), choisir(r, [0x4a6a2a, 0x7a4a20, 0xd8dcdd]));
      for (let k = 0; k < 4; k++) {
        const a = k * 1.571 + 0.35;
        l.matrice.makeRotationY(a).setPosition(Math.sin(a) * 0.95, 0, Math.cos(a) * 0.95);
        chaise(l, c);
      }
      l.matrice.identity();
      break;
    }
    case 'linge': {
      // Corde à linge entre deux piquets.
      for (const x of [-1.8, 1.8]) l.boite(x, 0.95, 0, 0.06, 1.9, 0.06, 0x7a5a3c);
      l.boite(0, 1.8, 0, 3.6, 0.012, 0.012, 0xd8d2c4);
      for (let x = -1.6; x < 1.5;) {
        const w = 0.3 + r() * 0.65, h = 0.5 + r() * 0.65, c = choisir(r, [0xd8412f, 0xf2b632, 0x2f77b5, 0x3c9a5f, 0xefe6d5, 0xefe6d5, 0xd96c9c, 0x7a4fa0, 0x8fc4d8]);
        l.boite(x + w / 2, 1.8 - h / 2, 0, w, h, 0.02, c);
        if (r() < 0.4) l.boite(x + w / 2, 1.8 - h * 0.7, 0, w, 0.07, 0.026, 0xf0eee6);
        x += w + 0.07;
      }
      break;
    }
    case 'couture': {
      // Machine à coudre à pédale sous un petit auvent.
      l.boite(0, 0.72, 0, 1, 0.05, 0.5, 0x8a6240);
      for (const x of [-0.42, 0.42]) l.boite(x, 0.36, 0, 0.05, 0.72, 0.42, 0x25282a);
      l.boite(0.05, 0.86, 0, 0.42, 0.07, 0.13, 0x1c1d20);
      l.boite(0.2, 0.97, 0, 0.09, 0.26, 0.11, 0x1c1d20);
      l.boite(-0.02, 1.08, 0, 0.42, 0.08, 0.1, 0x1c1d20);
      l.ajouter(cyl(0.1, 0.1, 0.03, 10).rotateZ(Math.PI / 2), en(0.28, 1.03, 0), 0x9a9fa2);
      l.boite(-0.3, 0.78, 0.05, 0.42, 0.06, 0.52, choisir(r, [0xd96c9c, 0xf2b632, 0x2f77b5]));
      for (const x of [-0.95, 0.95]) for (const z of [-0.75, 0.75]) l.boite(x, 1.1, z, 0.05, 2.2, 0.05, 0x7a5a3c);
      l.boite(0, 2.2, 0, 2.2, 0.03, 1.8, choisir(r, [0x2f6fb5, 0xd9702a, 0xc9b99a]), 0x8a6a48, 0.1);
      for (let k = 0; k < 4; k++) l.boite(-0.7 + k * 0.45, 1.7, -0.74, 0.36, 0.85, 0.03, choisir(r, [0xd8412f, 0xf2b632, 0x3c9a5f, 0x7a4fa0, 0xe07b2c]));
      l.boite(0, 0.43, -0.45, 0.4, 0.05, 0.32, 0x8a6240);
      for (const x of [-0.15, 0.15]) l.boite(x, 0.21, -0.45, 0.04, 0.42, 0.26, 0x64432b);
      break;
    }
    case 'bois':
      for (let k = 0; k < 24; k++) l.ajouter(cyl(0.05 + r() * 0.03, 0.06, 0.95, 6).rotateX(Math.PI / 2), en(-0.55 + (k % 8) * 0.155, 0.07 + Math.floor(k / 8) * 0.125, (r() - 0.5) * 0.14), choisir(r, [0x7a5a3c, 0x8a6a48, 0x64482f]));
      // Foyer à trois pierres et marmite noircie.
      for (let k = 0; k < 3; k++) l.boite(0.95 + Math.sin(k * 2.1) * 0.2, 0.09, 0.2 + Math.cos(k * 2.1) * 0.2, 0.15, 0.18, 0.15, 0x6a6258);
      l.ajouter(new THREE.SphereGeometry(0.25, 10, 7).scale(1, 0.8, 1), en(0.95, 0.36, 0.2), 0x232120);
      l.ajouter(cyl(0.2, 0.2, 0.03, 10), en(0.95, 0.56, 0.2), 0xa9adb0);
      break;
    case 'bassines':
      // Lessive et eau de la journée.
      for (let k = 0; k < 4; k++) {
        const x = -0.55 + (k % 2) * 0.62 + r() * 0.1, z = k < 2 ? -0.25 : 0.32, c = choisir(r, [0x2f77b5, 0xb3261e, 0x3c9a5f, 0xb9bfc4, 0xd96c9c]);
        l.ajouter(cyl(0.29, 0.21, 0.2, 14), en(x, 0.1, z), c);
        l.ajouter(cyl(0.26, 0.26, 0.02, 14), en(x, 0.195, z), r() < 0.5 ? 0xb9c9cc : choisir(r, [0xefe6d5, 0x8fc4d8, 0xf2b632]));
      }
      l.ajouter(cyl(0.16, 0.13, 0.3, 12), en(0.6, 0.15, 0.1), 0x25282c);
      l.ajouter(new THREE.SphereGeometry(0.27, 10, 8), en(0.55, 0.27, -0.45), 0xa0583a);
      l.ajouter(cyl(0.12, 0.14, 0.1, 10), en(0.55, 0.55, -0.45), 0x8a4a30);
      break;
    case 'paillote': {
      // Buvette de plage : toit de paille, tables et chaises.
      l.ajouter(cyl(0.09, 0.11, 2.9, 8), en(0, 1.45, 0), 0x8a6a48);
      l.ajouter(new THREE.ConeGeometry(2.5, 1.25, 14, 1, true), en(0, 2.85, 0), 0xb09358, 0x8a6f40);
      l.ajouter(new THREE.ConeGeometry(2.45, 1.1, 14, 1, true).rotateX(Math.PI).scale(1, 0.05, 1), en(0, 2.25, 0), 0x6a5230);
      l.ajouter(cyl(0.6, 0.6, 0.05, 14), en(0, 0.76, 0), 0x9a7048);
      l.eclat = 7;
      l.ajouter(new THREE.SphereGeometry(0.07, 7, 5), en(0.35, 2.15, 0), 0xffe2a8);
      l.eclat = 0.3;
      const c = choisir(r, [0xb3261e, 0xf0eee6, 0x1c5fb0]);
      for (let k = 0; k < 4; k++) {
        const a = k * 1.57 + 0.4, m = new THREE.Matrix4().makeRotationY(a).setPosition(Math.sin(a) * 1.1, 0, Math.cos(a) * 1.1);
        l.matrice.copy(m);
        chaise(l, c);
      }
      l.matrice.identity();
      break;
    }
  }
  return l;
}

const VARIANTES = 3;
/** Objets assez hauts pour manquer s'ils disparaissent trop tôt. */
const GRANDS: string[] = ['kiosque', 'terrasse', 'linge', 'couture'];
const TEINTES_MOTO = [0xa32018, 0x1c1d20, 0x1f4a8a, 0x1c1d20, 0x7a1a24, 0x2f6b4a, 0xb9bfc2];

export function creerObjets(troncons: Troncons): void {
  const mat = materiauDecor({ side: THREE.DoubleSide });
  const pose = (e: { x: number; z: number; angle: number }) => new THREE.Matrix4().makeRotationY(e.angle).setPosition(e.x, 0, e.z);
  // Trois lots par morceau, selon la distance à laquelle un objet se remarque encore.
  const portees = new Map<number, { o: { x: number; z: number; angle: number }; g: THREE.BufferGeometry }[]>();
  SORTES_OBJET.forEach((nom, s) => {
    const ici = OBJETS.filter((o) => o.sorte === s);
    if (!ici.length || nom === 'chevalet' || nom === 'affiche') return;
    const n = nom === 'moto' ? TEINTES_MOTO.length : GRANDS.includes(nom) ? 6 : VARIANTES;
    const loin = nom === 'pirogue' || nom === 'paillote' ? Infinity : GRANDS.includes(nom) ? 110 : 65;
    const formes = Array.from({ length: n }, (_, v) => (nom === 'moto' ? moto(TEINTES_MOTO[v]!) : objet(s, hasard(s * 31 + v * 7 + 3))).geometrie());
    const lot = portees.get(loin) ?? [];
    portees.set(loin, lot);
    ici.forEach((o, i) => lot.push({ o, g: formes[(i * 5) % n]! }));
  });
  for (const [loin, lot] of portees) troncons.fondre(lot.map(({ o, g }) => ({ ...o, g })), (t) => t.g, mat, pose, 0, loin);

  // Chevalets et grandes affiches : textes différents, donc assemblés par morceau.
  const matPanneaux = materiauDecor({ map: textureEnseignes() });
  const parCle = parMorceau(OBJETS.map((o, i) => ({ ...o, i })).filter((o) => ['chevalet', 'affiche'].includes(SORTES_OBJET[o.sorte]!)));
  troncons.fabriquer((morceau) => {
    const ici = parCle.get(morceau.cle);
    if (!ici) return;
    const lots = nouveauxLots();
    for (const o of ici) {
      placer(lots, pose(o));
      const m = lots.murs;
      m.faces = 6;
      if (SORTES_OBJET[o.sorte] === 'chevalet') {
        const t = 0.7 + (o.i % 5) * 0.09;
        if (o.i % 3 === 0) {
          // Panneau rond ou carré en haut d'un mât.
          m.boite(0, 1.4, -0.02, 0.05, 2.8, 0.05, 0x7d7f80);
          m.boite(0, 2.7, -0.01, t + 0.06, t + 0.06, 0.03, 0xd8d2c4);
          panneau(lots, o.i * 7, 0, 2.7, 0, t, 0, true, 0.2);
        } else {
          for (const x of [-t / 2, t / 2]) m.boite(x, 0.6, -0.03, 0.05, 1.2, 0.05, 0x8a6240);
          m.boite(0, 0.78, -0.02, t + 0.04, t + 0.04, 0.03, 0xc9b99a);
          panneau(lots, o.i * 7, 0, 0.78, 0, t, 0, true, 0.05);
        }
      } else {
        for (const x of [-1.9, 1.9]) m.boite(x, 2.4, 0, 0.16, 4.8, 0.16, 0x6f7476);
        m.boite(0, 5.4, 0, 6.2, 2.9, 0.16, 0xe8e4d8, 0xc9c0ae);
        const k = 1 + ((o.i * 11) % 47);
        for (const cote of [0, Math.PI]) {
          placer(lots, pose(o).multiply(new THREE.Matrix4().makeRotationY(cote)));
          enseigne(lots, k, 0.9, 5.9, 0.1, 4.2, 0.62, 0.35);
          enseigne(lots, 1 + ((k + 20) % 47), 0.9, 4.7, 0.1, 4.2, 0.62, 0.35);
          panneau(lots, o.i * 3, -2.05, 5.4, 0.07, 1.8, 0, false, 0.35);
        }
      }
    }
    const a = new THREE.Mesh(lots.murs.geometrie(), mat), b = new THREE.Mesh(lots.enseignes.geometrie(), matPanneaux);
    ombres(a);
    morceau.ajouter(a);
    morceau.ajouter(b);
  });
}
