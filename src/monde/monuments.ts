/**
 * Les deux repères du quartier. Leur emprise au sol est réelle ; leur volume est approximatif.
 *
 * Grand Marché : quatre niveaux, d'après la presse ; dessin des façades inventé.
 * Cathédrale du Sacré-Cœur (1902) : néogothique, rouge, avec des flèches sur les clochers. Le plan montre
 * une façade plate au nord et un chevet arrondi au sud. Hauteurs et détails à corriger d'après photos.
 */
import * as THREE from 'three';
import { choisir, deplacer, hasard } from '../outils';
import { enseigne, poseFacade, type Lots } from './batiments';
import type { Point } from './plan';

export function grandMarche(lots: Lots, c: Point[]): void {
  const m = lots.murs;
  const r = hasard(4242);
  const NIV = 4.4, N = 4, H = NIV * N;
  const beton = 0xe4dccb, sombre = 0x9d9484, accent = 0xb5532f;
  lots.details.faces = 5;
  lots.details.eclat = 0.8;
  c.forEach((a, i) => {
    const b = c[(i + 1) % c.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    m.matrice.copy(poseFacade(a[0] + dx / 2, a[1] + dz / 2, dz / l, -dx / l));
    lots.details.matrice.copy(m.matrice);
    m.faces = 5;
    const n = Math.round(l / 5.2), lb = l / n;
    m.boite(0, H / 2 + NIV / 2, -1.6, l, H - NIV, 0.2, 0x5a5148);
    for (let e = 1; e <= N; e++) {
      m.boite(0, e * NIV, -0.6, l + 0.6, 0.45, 2.2, beton, sombre);
      if (e < N) m.boite(0, e * NIV + 0.72, 0.3, l + 0.6, 1, 0.12, e % 2 ? accent : beton);
    }
    for (let k = 0; k <= n; k++) m.boite(-l / 2 + k * lb, H / 2, -0.25, 0.5, H, 0.6, beton, sombre);
    for (let k = 0; k < n; k++) {
      const x = -l / 2 + (k + 0.5) * lb;
      // Rez-de-chaussée : boutiques sous arcade, plus ou moins ouvertes.
      if (r() < 0.35) {
        m.motif = 9;
        m.boite(x, 1.95, -1.3, lb - 0.5, 3.9, 0.08, choisir(r, [0x2f5d8c, 0x2e6b4f, 0x8c9396, 0xb0482e]));
        m.motif = 0;
      } else {
        m.eclat = 0.8;
        m.faces = 1;
        m.boite(x, 1.95, -1.7, lb - 0.5, 3.9, 0.1, 0x54463c);
        m.faces = 5;
        for (let q = 0; q < 14; q++) lots.details.boite(x - lb / 2 + 0.6 + r() * (lb - 1.2), 0.5 + Math.floor(q / 5) * 0.95, -1.35, 0.55, 0.75, 0.4, choisir(r, [0xc02f52, 0x1f5fa6, 0xe8a81f, 0x2b8a5c, 0x6c3490, 0xe06a25, 0xf0e2c4]));
        m.eclat = 14;
        m.boite(x, 3.8, -1, 1.2, 0.05, 0.08, 0xfff4dc);
        m.eclat = 0;
        lots.lueurs.matrice.copy(m.matrice);
        lots.lueurs.ajouter(new THREE.PlaneGeometry(lb, 4).rotateX(-Math.PI / 2), deplacer(x, 0.03, 1.4), 0xffffff);
      }
      for (let e = 1; e < N; e++) {
        // Étages : claustras et baies ouvertes en alternance.
        const y = e * NIV + 2.75;
        if ((k + e) % 3 === 0) {
          m.motif = 53;
          m.boite(x, y, -0.35, lb - 0.5, 2.7, 0.14, beton);
          m.motif = 0;
        } else {
          m.eclat = r() < 0.4 ? 5 : 0;
          m.faces = 1;
          m.boite(x, y, -1.45, lb - 0.5, 2.7, 0.1, 0x3f362b);
          m.faces = 5;
          m.eclat = 0;
        }
      }
    }
    m.faces = 6;
    m.boite(0, H + 0.6, -0.1, l + 0.4, 1, 0.25, beton, sombre);
    if (l > 100) for (const x of [-l / 4, l / 4]) {
      m.boite(x, H + 1.7, 0.32, 17, 2.5, 0.3, 0x5b5148);
      enseigne(lots, 0, x, H + 1.7, 0.49, 16.6, 2.3, 0.6);
    }
  });
  m.matrice.identity();
  m.ajouter(new THREE.ShapeGeometry(new THREE.Shape(c.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2), deplacer(0, H + 0.2, 0), 0xb7b0a4);
  // Cages d'escalier et lanterneaux sur le toit.
  const cx = (c[0]![0] + c[2]![0]) / 2, cz = (c[0]![1] + c[2]![1]) / 2;
  m.matrice.copy(poseFacade(cx, cz, 0.456, 0.89));
  for (const x of [-56, -20, 20, 56]) m.boite(x, H + 1.8, 0, 7, 3.2, 9, beton, sombre);
}

/** Baie en arc brisé, base en (0, 0), largeur l, hauteur h, dessinée dans le plan z = 0. */
function ogive(l: number, h: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const d = l / 2, y = h - l * 0.87;
  s.moveTo(-d, 0);
  s.lineTo(d, 0);
  s.lineTo(d, y);
  s.absarc(-d, y, l, 0, Math.PI / 3, false);
  s.absarc(d, y, l, (2 * Math.PI) / 3, Math.PI, false);
  return new THREE.ShapeGeometry(s, 5);
}

export function cathedrale(lots: Lots): void {
  const m = lots.murs;
  const brique = 0xa9472f, briqueSombre = 0x74301f, trait = 0xefe2c8, toit = 0x5c5753, vitre = 0x27333f;
  const L = 40;
  // Façade nord au milieu de l'arête plate du plan ; le corps part vers le sud.
  m.matrice.copy(poseFacade(101.3, 59, -0.3, -0.954));
  m.faces = 6;
  const baie = (x: number, y: number, z: number, l: number, h: number, ry = 0) => {
    const pose = (e: number) => new THREE.Matrix4().makeRotationY(ry).setPosition(x + Math.sin(ry) * e, y, z + Math.cos(ry) * e);
    m.ajouter(ogive(l + 0.45, h + 0.4), pose(0.04), trait);
    m.eclat = 9;
    m.ajouter(ogive(l, h), pose(0.07), vitre);
    m.eclat = 0;
    m.ajouter(new THREE.BoxGeometry(0.1, h * 0.8, 0.05), pose(0.1).multiply(deplacer(0, h * 0.42, 0)), trait);
  };
  const pignon = (l: number, base: number, haut: number, prof: number, z: number, couleur: number) => {
    const s = new THREE.Shape([new THREE.Vector2(-l / 2, 0), new THREE.Vector2(l / 2, 0), new THREE.Vector2(0, haut)]);
    m.ajouter(new THREE.ExtrudeGeometry(s, { depth: prof, bevelEnabled: false }), deplacer(0, base, z), couleur);
  };

  m.motif = 100;
  m.boite(0, 6.5, -L / 2, 8.4, 13, L - 6, brique, briqueSombre);
  for (const s of [-1, 1]) m.boite(s * 5.7, 3.4, -L / 2 - 1, 3.4, 6.8, L - 9, brique, briqueSombre);
  m.motif = 0;
  pignon(9.2, 13, 5.6, L - 6.4, -L + 3.2, toit);
  for (const s of [-1, 1]) {
    m.boite(s * 5.8, 7.6, -L / 2 - 1, 4.1, 0.16, L - 8.6, toit, toit, 0);
    for (let k = 0; k < 6; k++) {
      const z = -7.2 - k * 5;
      baie(s * 7.4, 1.7, z, 1.3, 3.8, (s * Math.PI) / 2);
      baie(s * 4.2, 8.4, z, 1.3, 3.4, (s * Math.PI) / 2);
      m.motif = 100;
      m.boite(s * 7.7, 3.1, z - 2.5, 0.9, 6.2, 0.7, brique, briqueSombre);
      m.motif = 0;
      m.boite(s * 7.7, 6.3, z - 2.5, 1.05, 0.25, 0.85, trait);
    }
  }
  // Chevet arrondi au sud.
  m.motif = 100;
  m.ajouter(new THREE.CylinderGeometry(4.2, 4.2, 12.4, 10, 1, true), deplacer(0, 6.2, -L + 3.4), brique, briqueSombre);
  m.motif = 0;
  m.ajouter(new THREE.ConeGeometry(4.7, 5, 10), deplacer(0, 14.9, -L + 3.4), toit);

  // Façade : pignon central, portail, rosace.
  m.motif = 100;
  m.boite(0, 7.5, -1.6, 7, 15, 3, brique, briqueSombre);
  m.motif = 0;
  pignon(7, 15, 5, 3, -3.1, brique);
  m.boite(0, 14.9, -0.02, 7.1, 0.3, 0.25, trait);
  m.boite(0, 7.1, -0.02, 7.1, 0.3, 0.25, trait);
  baie(0, 0, -0.1, 3, 5.6);
  m.ajouter(ogive(2.6, 5.1), deplacer(0, 0, 0.05), 0x5a3420);
  m.ajouter(new THREE.CircleGeometry(1.75, 28), deplacer(0, 10.9, -0.06), trait);
  m.eclat = 9;
  m.ajouter(new THREE.CircleGeometry(1.45, 28), deplacer(0, 10.9, -0.02), vitre);
  m.eclat = 0;
  for (let k = 0; k < 6; k++) m.ajouter(new THREE.BoxGeometry(2.9, 0.1, 0.05).rotateZ((k * Math.PI) / 6), deplacer(0, 10.9, 0.02), trait);

  for (const s of [-1, 1]) {
    const x = s * 5.6;
    m.motif = 100;
    m.boite(x, 11, -2.4, 4.4, 22, 4.4, brique, briqueSombre);
    m.motif = 0;
    for (const y of [7.1, 14.9, 21.9]) m.boite(x, y, -2.4, 4.75, 0.35, 4.75, trait);
    for (const dx of [-2.1, 2.1]) m.boite(x + dx, 11, -0.15, 0.4, 21.6, 0.35, trait);
    baie(x, 0.6, -0.2, 1.7, 4.2);
    baie(x, 8.6, -0.2, 1.3, 4.4);
    // Abat-sons sur les quatre faces du clocher.
    for (let q = 0; q < 4; q++) {
      const a = (q * Math.PI) / 2;
      for (const d of [-0.85, 0.85]) {
        const px = x + Math.sin(a) * 2.2 + Math.cos(a) * d, pz = -2.4 + Math.cos(a) * 2.2 - Math.sin(a) * d;
        const pose = (e: number) => new THREE.Matrix4().makeRotationY(a).setPosition(px + Math.sin(a) * e, 16, pz + Math.cos(a) * e);
        m.ajouter(ogive(1.35, 4.7), pose(0.04), trait);
        m.motif = 5;
        m.ajouter(ogive(1, 4.3), pose(0.08), 0x4a4038);
        m.motif = 0;
      }
    }
    m.ajouter(new THREE.ConeGeometry(3.15, 11.5, 4).rotateY(Math.PI / 4), deplacer(x, 27.8, -2.4), toit);
    for (const dx of [-1.95, 1.95]) for (const dz of [-1.95, 1.95]) m.ajouter(new THREE.ConeGeometry(0.42, 2.2, 4).rotateY(Math.PI / 4), deplacer(x + dx, 23.2, -2.4 + dz), trait);
    m.boite(x, 34.4, -2.4, 0.1, 1.9, 0.1, 0xd9d4c8);
    m.boite(x, 34.7, -2.4, 0.9, 0.1, 0.1, 0xd9d4c8);
  }
  // Marches du parvis.
  for (let k = 0; k < 3; k++) m.boite(0, 0.09 + k * 0.17, 0.9 - k * 0.35, 6.4 - k * 0.7, 0.18, 1.8 - k * 0.7, 0xc9bfae);
}
