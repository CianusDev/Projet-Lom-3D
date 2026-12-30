/**
 * Les deux repères du quartier. Leur emprise au sol est réelle ; leur volume est approximatif.
 *
 * Grand Marché : quatre niveaux, d'après la presse ; dessin des façades inventé.
 * Cathédrale du Sacré-Cœur (1902) : modelée d'après une photo libre de Dan Sloan (voir CREDITS.md).
 * Clochers, flèches ajourées, horloge et toit vert sont observés ; mesures, bas de la façade et chevet estimés.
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
  const rouge = 0x93503f, clair = 0xa86250, blanc = 0xf3f1ea, tole = 0x4d8a58, vitre = 0x3a3128, fleche = 0x8a4a38;
  const L = 40, TOUR = 4.6, XT = 5.4, ZT = -2.5, CORNICHE = 18.6;
  // Façade nord au milieu de l'arête plate du plan ; le corps part vers le sud.
  m.matrice.copy(poseFacade(101.3, 59, -0.3, -0.954));
  m.faces = 6;

  /** Dessine sur une face verticale : x le long du mur, e en avant du mur. */
  const mur = (x0: number, z0: number, ry: number) => {
    const base = new THREE.Matrix4().makeRotationY(ry).setPosition(x0, 0, z0);
    const poser = (g: THREE.BufferGeometry, x: number, y: number, e: number, c: number) => m.ajouter(g, base.clone().multiply(deplacer(x, y, e)), c);
    const arc = (x: number, y: number, e: number, l: number, h: number, c: number) => poser(ogive(l, h), x, y, e, c);
    return {
      poser, arc,
      /** Panneau blanc bordé en haut d'une rangée d'arceaux. */
      panneau(x: number, y: number, l: number, h: number): void {
        poser(new THREE.PlaneGeometry(l, h - 0.7), x, y + (h - 0.7) / 2, 0.03, blanc);
        const n = Math.max(2, Math.round(l / 0.62)), p = l / n;
        for (let k = 0; k < n; k++) arc(x - l / 2 + (k + 0.5) * p, y + h - 0.72, 0.03, p * 0.72, 0.72, blanc);
      },
      baie(x: number, y: number, l: number, h: number, lames = 0): void {
        arc(x, y - 0.18, 0.05, l + 0.4, h + 0.4, rouge);
        m.eclat = lames ? 0 : 8;
        m.motif = lames;
        arc(x, y, 0.08, l, h, vitre);
        m.eclat = m.motif = 0;
      },
      /** Cadran ou rosace cerclé de rouge. */
      rond(x: number, y: number, r: number, traits: number): void {
        poser(new THREE.CircleGeometry(r + 0.18, 28), x, y, 0.05, clair);
        poser(new THREE.CircleGeometry(r, 28), x, y, 0.07, blanc);
        for (let k = 0; k < traits; k++) {
          const a = (k / traits) * 2 * Math.PI;
          poser(new THREE.PlaneGeometry(0.09, r * 0.24).rotateZ(-a), x + Math.sin(a) * r * 0.8, y + Math.cos(a) * r * 0.8, 0.09, 0x33302d);
        }
      },
    };
  };
  const croix = (x: number, y: number, z: number, h: number) => {
    m.boite(x, y + h / 2, z, h * 0.09, h, h * 0.09, 0x4a3a33);
    m.boite(x, y + h * 0.64, z, h * 0.5, h * 0.09, h * 0.09, 0x4a3a33);
  };
  const pinacle = (x: number, y: number, z: number) => {
    m.boite(x, y + 0.8, z, 0.62, 1.6, 0.62, rouge);
    m.ajouter(new THREE.ConeGeometry(0.5, 1.3, 4).rotateY(Math.PI / 4), deplacer(x, y + 2.25, z), clair);
    croix(x, y + 2.85, z, 0.6);
  };
  const pignon = (l: number, haut: number, prof: number, pose: THREE.Matrix4, c: number) => {
    const s = new THREE.Shape([new THREE.Vector2(-l / 2, 0), new THREE.Vector2(l / 2, 0), new THREE.Vector2(0, haut)]);
    m.ajouter(new THREE.ExtrudeGeometry(s, { depth: prof, bevelEnabled: false }), pose, c);
  };

  // Nef : murs blancs cadrés de rouge, un seul grand toit de tôle verte.
  const LARGE = 13.4, EAUX = 7.8, FOND = -L + 4;
  m.boite(0, EAUX / 2, (FOND + ZT) / 2, LARGE, EAUX, ZT - FOND, rouge);
  m.motif = 1;
  pignon(LARGE + 1, 5.4, ZT - 1 - FOND, deplacer(0, EAUX, FOND), tole);
  m.motif = 0;
  for (const s of [-1, 1]) {
    const f = mur((s * LARGE) / 2, 0, (s * Math.PI) / 2);
    for (let k = 0; k < 4; k++) {
      const x = s * (7.6 + k * 4.9);
      f.panneau(x, 1, 4, 6.2);
      for (const d of [-0.65, 0.65]) f.baie(x + d, 2.6, 0.75, 2.9);
      m.boite(s * (LARGE / 2 + 0.3), 2.7, -x * s - 2.45, 0.6, 5.4, 0.6, rouge);
    }
  }
  // Transept, puis fine flèche grise à la croisée.
  const ZX = -30.5;
  m.boite(0, EAUX / 2, ZX, LARGE + 1.6, EAUX, 6.4, rouge);
  m.motif = 1;
  pignon(6.8, 4.6, LARGE + 1.4, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(-(LARGE + 1.4) / 2, EAUX, ZX), tole);
  m.motif = 0;
  for (const s of [-1, 1]) {
    const x = s * (LARGE / 2 + 0.8);
    pignon(6.4, 4.9, 0.4, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x - 0.2, EAUX, ZX), rouge);
    const f = mur(x + s * 0.21, ZX, (s * Math.PI) / 2);
    f.panneau(0, 1, 4.8, 6.2);
    f.baie(0, 2.2, 1.5, 4);
    f.rond(0, EAUX + 1.5, 0.95, 12);
    for (const d of [-3.1, 3.1]) pinacle(x, EAUX - 0.2, ZX + d);
    croix(x, EAUX + 4.8, ZX, 0.9);
  }
  for (const a of [0, 1, 2, 3, 4, 5]) m.boite(Math.cos(a * 1.047) * 0.55, 14, ZX + Math.sin(a * 1.047) * 0.55, 0.1, 2.4, 0.1, 0x7d837e);
  m.ajouter(new THREE.ConeGeometry(0.85, 7.5, 8), deplacer(0, 18.9, ZX), 0x8b938c);
  m.ajouter(new THREE.SphereGeometry(0.25, 8, 6), deplacer(0, 22.7, ZX), 0x7d837e);
  croix(0, 22.8, ZX, 1.2);
  // Chevet arrondi au sud.
  m.ajouter(new THREE.CylinderGeometry(4.4, 4.4, EAUX - 0.6, 10, 1, true), deplacer(0, (EAUX - 0.6) / 2, FOND), blanc, 0xc9b7a4);
  m.ajouter(new THREE.ConeGeometry(4.9, 3.8, 10), deplacer(0, EAUX + 1.2, FOND), tole);

  // Travée centrale : grand portail, horloge, pignon.
  m.boite(0, 6.6, -1.7, 6.6, 13.2, 3, rouge);
  pignon(6.6, 4.2, 3, deplacer(0, 13.2, -3.2), rouge);
  croix(0, 17.3, -1.7, 1.1);
  const c = mur(0, -0.2, 0);
  c.panneau(0, 0.6, 5, 7);
  c.arc(0, 0, 0.05, 3.9, 6.2, rouge);
  c.arc(0, 0, 0.08, 3.3, 5.7, 0x5b2f22);
  c.poser(new THREE.CircleGeometry(0.95, 24), 0, 3.95, 0.1, clair);
  m.eclat = 8;
  c.poser(new THREE.CircleGeometry(0.78, 24), 0, 3.95, 0.12, vitre);
  m.eclat = 0;
  for (let k = 0; k < 4; k++) c.poser(new THREE.PlaneGeometry(1.6, 0.09).rotateZ((k * Math.PI) / 4), 0, 3.95, 0.14, clair);
  c.poser(new THREE.PlaneGeometry(0.08, 2.9), 0, 1.45, 0.1, 0x3a1d15);
  for (const x of [-1.9, 0, 1.9]) c.arc(x, 8.6, 0.04, x ? 0.8 : 2.4, x ? 4 : 6.6, blanc);
  c.rond(0, 12.1, 1.05, 12);
  m.boite(0, 8.1, -0.1, 6.6, 0.3, 0.35, clair);

  for (const s of [-1, 1]) {
    const x = s * XT;
    m.boite(x, CORNICHE / 2, ZT, TOUR, CORNICHE, TOUR, rouge);
    for (const y of [8.1, 11.1]) m.boite(x, y, ZT, TOUR + 0.3, 0.3, TOUR + 0.3, clair);
    m.boite(x, CORNICHE, ZT, TOUR + 0.55, 0.35, TOUR + 0.55, clair);
    m.boite(x, CORNICHE + 0.75, ZT, TOUR, 1.2, TOUR, blanc);
    for (let q = 0; q < 4; q++) {
      const a = (q * Math.PI) / 2;
      const f = mur(x + (Math.sin(a) * TOUR) / 2, ZT + (Math.cos(a) * TOUR) / 2, a);
      f.panneau(0, 0.8, 3.4, 6.6);
      f.baie(0, 1.9, 1.05, 3);
      for (const [i, d] of [-1.35, -0.45, 0.45, 1.35].entries()) {
        if (i % 3) f.baie(d, 8.75, 0.45, 1.6);
        else f.arc(d, 8.65, 0.04, 0.6, 1.8, blanc);
      }
      for (const d of [-0.98, 0.98]) {
        f.arc(d, 11.5, 0.04, 1.7, 6.3, blanc);
        f.baie(d, 11.9, 0.75, 4.3, 5);
      }
      for (let k = -2; k <= 2; k++) f.arc(k * 0.68, CORNICHE + 0.3, 0.03, 0.36, 0.8, 0x5a3a30);
    }
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) pinacle(x + (dx * TOUR) / 2, CORNICHE + 0.2, ZT + (dz * TOUR) / 2);
    // Flèche ajourée : arêtes et anneaux, on voit le ciel au travers.
    const bas = CORNICHE + 0.6, haut = bas + 15, rayon = (y: number) => 0.12 + 1.75 * (1 - (y - bas) / (haut - bas));
    const barre = (p: THREE.Vector3, q: THREE.Vector3, e: number) => {
      const d = q.clone().sub(p);
      const tour = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
      m.ajouter(new THREE.CylinderGeometry(e * 0.6, e, d.length(), 4, 1, true), new THREE.Matrix4().compose(p.clone().add(q).multiplyScalar(0.5), tour, new THREE.Vector3(1, 1, 1)), fleche);
    };
    const sommet = (k: number, y: number) => {
      const a = ((k + 0.5) * Math.PI) / 4;
      return new THREE.Vector3(x + Math.cos(a) * rayon(y), y, ZT + Math.sin(a) * rayon(y));
    };
    for (let k = 0; k < 8; k++) {
      barre(sommet(k, bas), sommet(k, haut), 0.17);
      barre(sommet(k, bas).lerp(sommet(k + 1, bas), 0.5), sommet(k, haut), 0.09);
      for (let y = bas + 0.9; y < haut - 1; y += 1.05) barre(sommet(k, y), sommet(k + 1, y), 0.1);
    }
    croix(x, haut - 0.2, ZT, 1.9);
  }
  // Marches du parvis.
  for (let k = 0; k < 3; k++) m.boite(0, 0.09 + k * 0.17, 0.9 - k * 0.35, 5.6 - k * 0.6, 0.18, 1.8 - k * 0.7, 0xc9bfae);
}
