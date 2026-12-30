/** Façades sur rue. Chaque fonction dessine un pan de largeur `l`, centré sur la matrice, tourné vers +z. */
import * as THREE from 'three';
import { choisir, deplacer, Lot } from '../outils';
import { BETON, type Style } from './style';
import { NB_ENSEIGNES, NB_PANNEAUX, uvEnseigne, uvPanneau } from './textures';

/**
 * `murs` : volumes, avec ombre portée. `reliefs` : volets, cadres, auvents, dessinés à moyenne distance.
 * `details` : marchandises, dessinées de près et sans ombre.
 */
export interface Lots { murs: Lot; reliefs: Lot; details: Lot; grilles: Lot; enseignes: Lot; lueurs: Lot }
export const nouveauxLots = (): Lots => ({ murs: new Lot(), reliefs: new Lot(), details: new Lot(), grilles: new Lot(), enseignes: new Lot(), lueurs: new Lot() });

export const POUSSIERE = 0xa87850;
const VITRE = 0x342f29, VERRE = 0x3d5560;
const TOLES = [0x9a7a63, 0x8d8f8e, 0x7f4c38, 0xa9a49a, 0x5f7d8f];
const BACHES = [0x2f6fb5, 0x2f6fb5, 0x2a8a5e, 0xd9702a, 0xc9b99a, 0xb8c4c8, 0xa8453a];
export const MARCHANDISES = [0xd8412f, 0xf2b632, 0x2f77b5, 0x3c9a5f, 0xefe6d5, 0xd96c9c, 0xe07b2c, 0x7a4fa0, 0x25282c, 0x8fc4d8];

/** Matrice qui place l'origine en (x, 0, z) et tourne +z vers la direction (nx, nz). */
export const poseFacade = (x: number, z: number, nx: number, nz: number) =>
  new THREE.Matrix4().makeRotationY(Math.atan2(nx, nz)).setPosition(x, 0, z);

export function placer(lots: Lots, m: THREE.Matrix4): void {
  for (const l of Object.values(lots) as Lot[]) l.matrice.copy(m);
}

let rang = 7;
/** Deux enseignes proches ne sont jamais identiques. */
export const enseigneSuivante = () => 1 + ((rang = (rang + 17) % (NB_ENSEIGNES - 1)));

/** Panneau peint, face vers +z. */
export function enseigne(lots: Lots, i: number, x: number, y: number, z: number, l: number, h: number, eclat: number, teinte: THREE.ColorRepresentation = 0xffffff): void {
  const g = new THREE.PlaneGeometry(l, h);
  uvEnseigne(g.attributes.uv as THREE.BufferAttribute, i);
  lots.enseignes.eclat = eclat;
  lots.enseignes.ajouter(g, deplacer(x, y, z), teinte);
}

/** Petit panneau carré, tourné de `ry` ; dessiné des deux côtés si `double`. */
export function panneau(lots: Lots, i: number, x: number, y: number, z: number, t: number, ry = 0, double = false, eclat = 0): void {
  for (const a of double ? [ry, ry + Math.PI] : [ry]) {
    const g = new THREE.PlaneGeometry(t, t);
    uvPanneau(g.attributes.uv as THREE.BufferAttribute, i % NB_PANNEAUX);
    lots.enseignes.eclat = eclat;
    lots.enseignes.ajouter(g, new THREE.Matrix4().makeRotationY(a).setPosition(x + Math.sin(a) * 0.03, y, z + Math.cos(a) * 0.03), 0xffffff);
  }
}

function lueur(lots: Lots, x: number, l: number, avance = 1.5): void {
  lots.lueurs.ajouter(new THREE.PlaneGeometry(l + 1.6, 3.6).rotateX(-Math.PI / 2), deplacer(x, 0.03, avance), 0xffffff);
}

function plinthe(lots: Lots, l: number, s: Style, z = 0): void {
  if (s.plinthe === null) return;
  lots.murs.faces = 1;
  lots.murs.boite(0, 0.55, z + 0.005, l, 1.1, 0.02, s.plinthe, POUSSIERE);
  lots.murs.faces = 5;
}

/** `place` : largeur libre entre la façade et la chaussée ; les auvents ne dépassent pas. */
export function facade(lots: Lots, l: number, s: Style, r: () => number, place: number): void {
  for (const lot of Object.values(lots) as Lot[]) lot.faces = 5;
  if (s.famille === 'galerie') galerie(lots, l, s, r);
  else if (s.famille === 'bureau') bureau(lots, l, s, r);
  else if (s.famille === 'entrepot') entrepot(lots, l, s, r);
  else if (s.famille === 'maison') maison(lots, l, s, r);
  else if (s.famille === 'chantier') chantier(lots, l, s, r);
  else boutiques(lots, l, s, r, place);
  if (s.famille !== 'chantier') habiller(lots, l, s, r, place);
}

// --- Petites choses vues de près -------------------------------------------------------------------

const TUYAUX = [0x8d8f8e, 0xc9c4b8, 0x6d6f70, 0x9a6a50];

/** Descente d'eau, avec ses colliers et sa coulure au pied. */
function descente(lots: Lots, x: number, h: number, z: number, c: number): void {
  const v = lots.reliefs;
  v.ajouter(new THREE.CylinderGeometry(0.05, 0.05, h - 0.25, 6), deplacer(x, h / 2 + 0.12, z + 0.07), c);
  v.boite(x, 0.2, z + 0.13, 0.1, 0.1, 0.16, c);
  for (let y = 1; y < h - 0.4; y += 1.7) lots.details.boite(x, y, z + 0.06, 0.15, 0.04, 0.1, 0x5b5d5e);
}

/** Compteurs électriques, câbles, affiches, pots de fleurs, caisses : ce qui rend un mur habité. */
function habiller(lots: Lots, l: number, s: Style, r: () => number, place: number): void {
  const d = lots.details, v = lots.reliefs;
  const z = s.famille === 'galerie' ? 0.3 : 0.05;
  if (r() < 0.55) descente(lots, (r() < 0.5 ? -1 : 1) * (l / 2 - 0.14), s.h, z, choisir(r, TUYAUX));
  if (r() < 0.6) {
    // Coffret de compteur, et son câble qui monte vers le toit.
    const x = (r() < 0.5 ? -1 : 1) * (l / 2 - 0.42), n = 1 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      d.boite(x + k * 0.02, 1.75 + k * 0.42, z + 0.1, 0.26, 0.36, 0.14, 0xbfc3c1, 0x8f8a80);
      d.motif = 200;
      d.boite(x + k * 0.02, 1.8 + k * 0.42, z + 0.175, 0.15, 0.12, 0.01, 0x3d5560);
      d.motif = 0;
    }
    v.boite(x + 0.06, (s.h + 1.9 + n * 0.42) / 2, z + 0.03, 0.025, Math.max(0.1, s.h - 1.9 - n * 0.42), 0.025, 0x25282a);
    if (l > 3) d.boite(x * 0.4, s.rdc - 0.28, z + 0.04, Math.abs(x) * 1.2, 0.02, 0.02, 0x25282a);
  }
  if (r() < 0.4) {
    // Affiches collées côte à côte.
    const i = Math.floor(r() * NB_PANNEAUX), x = (r() < 0.5 ? -1 : 1) * (l / 2 - 0.24);
    if (s.famille !== 'galerie') for (let k = 0; k < 1 + r() * 2; k++) panneau(lots, k % 2 ? i + 3 : i, x, 1.25 + k * 0.44, z + 0.01, 0.38);
  }
  if (place > 0.75) {
    const t = r(), x = (r() - 0.5) * (l - 1), z1 = z + 0.42;
    if (t < 0.22) for (let k = 0; k < 1 + r() * 3; k++) {
      // Plantes en pot, dans des bidons ou des pots de terre.
      const px = x + k * 0.42, h = 0.24 + r() * 0.12;
      d.ajouter(new THREE.CylinderGeometry(0.15, 0.11, h, 8), deplacer(px, h / 2, z1), choisir(r, [0xa0583a, 0xa0583a, 0x2f6fb5, 0xe0a81f, 0xe6e2d6]));
      for (let q = 0; q < 6; q++) d.ajouter(new THREE.ConeGeometry(0.05, 0.42 + r() * 0.3, 4).translate(0, 0.22, 0).rotateX(0.55).rotateY(q * 1.05 + k), deplacer(px, h, z1), choisir(r, [0x4f7f35, 0x3f6d2e, 0x6b8f3a]));
    } else if (t < 0.42) {
      // Casiers de bouteilles et cartons empilés.
      const c = choisir(r, [0xb3261e, 0xe0a81f, 0x2f6fb5, 0xb08a5a, 0xb08a5a]);
      for (let k = 0; k < 2 + r() * 4; k++) d.boite(x + (k % 2) * 0.47, 0.15 + Math.floor(k / 2) * 0.29, z1, 0.44, 0.27, 0.32, c, new THREE.Color(c).multiplyScalar(0.7));
    } else if (t < 0.52) {
      // Bonbonnes de gaz.
      for (let k = 0; k < 3; k++) {
        d.ajouter(new THREE.CylinderGeometry(0.15, 0.15, 0.42, 10), deplacer(x + k * 0.34, 0.24, z1), choisir(r, [0x2f6fb5, 0xc9472f, 0x2f6fb5]));
        d.ajouter(new THREE.SphereGeometry(0.15, 10, 4, 0, 6.3, 0, 1.57).scale(1, 0.6, 1), deplacer(x + k * 0.34, 0.45, z1), 0xb9bfc4);
      }
    } else if (t < 0.62) {
      // Balai et seau appuyés au mur.
      d.boite(x, 0.72, z + 0.2, 0.03, 1.4, 0.03, 0x9a7448, 0x9a7448, 0.16);
      d.boite(x, 0.09, z + 0.32, 0.26, 0.18, 0.08, 0xb79a5c);
      d.ajouter(new THREE.CylinderGeometry(0.15, 0.12, 0.26, 10), deplacer(x + 0.38, 0.13, z1), choisir(r, [0x2f77b5, 0xb3261e, 0x25282c]));
    }
  }
}

/** Mur qui ne donne pas sur une rue : fenêtres simples, climatiseurs, descentes. */
export function flanc(lots: Lots, l: number, s: Style, r: () => number): void {
  const m = lots.murs, v = lots.reliefs;
  const n = Math.floor(l / 3.5);
  const volets = r() < 0.5, trace = r();
  v.faces = 5;
  for (let e = 0; e <= s.etages; e++) {
    const y = 1.9 + (e ? s.rdc - s.niveau + e * s.niveau : 0);
    if (e && l > 2) v.boite(0, y - 1.95, 0.02, l, 0.14, 0.06, s.clair);
    for (let k = 0; k < n; k++) {
      if (r() < 0.4) continue;
      const x = (k + 0.5) * 3.5 - (n * 3.5) / 2;
      m.faces = 1;
      m.eclat = r() < 0.3 ? 11 : 0;
      m.motif = 200;
      m.boite(x, y, 0.03, 0.9, 1.1, 0.03, VITRE);
      m.eclat = m.motif = 0;
      m.faces = 5;
      // Appui, linteau et montants.
      v.boite(x, y - 0.6, 0.06, 1.16, 0.09, 0.16, s.clair, s.sombre);
      v.boite(x, y + 0.6, 0.04, 1.1, 0.1, 0.1, s.clair);
      for (const c of [-0.5, 0.5]) v.boite(x + c, y, 0.03, 0.09, 1.12, 0.07, s.clair);
      const t = r();
      if (volets && t < 0.7) {
        v.motif = 11;
        for (const c of [-1, 1]) v.boite(x + c * (t < 0.35 ? 0.77 : 0.23), y, 0.06, 0.44, 1.08, 0.04, s.volet);
        v.motif = 0;
      } else if (t < 0.85) for (const c of [-0.22, 0, 0.22]) v.boite(x + c, y, 0.05, 0.025, 1.1, 0.025, 0xd8d2c4);
      if (r() < 0.16) clim(lots, x + 1.05, y - 0.2);
    }
  }
  if (l > 3 && trace < 0.5) descente(lots, (trace < 0.25 ? -1 : 1) * (l / 2 - 0.2), s.h, 0, choisir(r, TUYAUX));
}

// --- Rez-de-chaussée commerçant et étages d'habitation --------------------------------------------

function boutiques(lots: Lots, l: number, s: Style, r: () => number, place: number): void {
  const m = lots.murs, v = lots.reliefs;
  const { mur, sombre } = s;
  // Chaque locataire repeint son bout de mur.
  const ici = s.marque !== null && r() < 0.7 ? s.marque : r() < 0.22 ? new THREE.Color(mur).multiplyScalar(0.78 + r() * 0.4).getHex() : mur;
  const volet = r() < 0.5 ? s.volet : choisir(r, [0x2f5d8c, 0x2e6b4f, 0x8c9396, 0xb0482e, 0xc9a227, 0x5b6770]);
  const h = s.h, fond = 1.3;
  const linteau = s.rdc - 1.1;
  if (ici === s.marque && s.etages) {
    m.boite(0, (s.rdc + linteau) / 2, -0.15, l, s.rdc - linteau, 0.3, ici);
    m.boite(0, (h + s.rdc) / 2, -0.15, l, h - s.rdc, 0.3, mur);
  } else m.boite(0, (h + linteau) / 2, -0.15, l, h - linteau, 0.3, ici);
  m.boite(0, linteau + 0.02, -fond / 2, l, 0.04, fond, sombre);
  const marche = r() < 0.7 ? 0.14 : 0.28;
  m.boite(0, marche / 2, 0.15, l, marche, 0.7, 0xb5aa9a, POUSSIERE);

  const baies = Math.max(1, Math.round(l / (2.6 + r() * 1.3)));
  const lb = l / baies;
  for (let i = 0; i <= baies; i++) {
    const x = -l / 2 + i * lb + (i === 0 ? 0.2 : i === baies ? -0.2 : 0);
    m.boite(x, linteau / 2, -fond / 2, 0.42, linteau, fond, ici, sombre);
    v.boite(x, 0.42, 0.02, 0.46, 0.84, 0.06, s.plinthe ?? sombre, POUSSIERE);
  }
  for (let i = 0; i < baies; i++) {
    const x = -l / 2 + (i + 0.5) * lb, lo = lb - 0.42, t = r();
    if (t < 0.3) {
      // Rideau de fer ou porte pliante.
      m.motif = r() < 0.6 ? 9 : 36;
      m.boite(x, linteau / 2, -0.2, lo, linteau, 0.06, volet, new THREE.Color(volet).lerp(new THREE.Color(POUSSIERE), 0.45));
      m.motif = 0;
    } else if (t < 0.4) {
      // Mur plein avec petite fenêtre et porte.
      m.boite(x, linteau / 2, -0.3, lo, linteau, 0.1, ici, sombre);
      v.boite(x - lo * 0.22, 1.05, -0.22, 0.95, 2.1, 0.08, volet, POUSSIERE);
      if (lo > 2) fenetre(lots, x + lo * 0.24, 1.6, -0.24, 0.9, 1, s, r);
    } else boutique(lots, x, lo, linteau, fond, r);
  }

  const he = 0.62 + r() * 0.34;
  if (r() < 0.8) {
    const le = Math.min(l - 0.5, he * (6 + r() * 1.6));
    const y = linteau + 0.1 + he / 2, x = (r() - 0.5) * Math.max(0, l - le - 0.4);
    v.boite(x, y, 0.06, le + 0.1, he + 0.08, 0.12, choisir(r, [0x5b5148, 0x3a3f42, 0xd9d2c0]));
    enseigne(lots, enseigneSuivante(), x, y, 0.13, le, he, r() < 0.6 ? 0.55 : 0.04);
  }
  if (r() < 0.24) {
    // Enseigne en drapeau.
    const x = (r() < 0.5 ? -1 : 1) * (l / 2 - 0.3), t = 0.7 + r() * 0.4;
    v.boite(x, s.rdc - 0.1, 0.55, 0.04, 0.04, 1.1, 0x555555);
    panneau(lots, Math.floor(r() * NB_PANNEAUX), x, s.rdc - 0.2 - t / 2, 0.7, t, Math.PI / 2, true, 0.3);
  }
  const auvent = r();
  if (place < 0.7) { /* Pas la place pour un auvent. */ }
  else if (auvent < 0.17) m.boite(0, linteau - 0.1, Math.min(1.9, place) / 2 - 0.05, l, 0.42, Math.min(1.9, place), 0x8f887d, 0x6f685e);
  else if (auvent < 0.46) {
    m.motif = 0;
    const tole = choisir(r, TOLES), p = Math.min(place, 1 + r() * 0.8);
    m.boite(0, linteau - 0.16, p / 2 - 0.05, l - 0.2, 0.05, p, tole, tole, 0.16 + r() * 0.12);
  } else if (auvent < 0.76) {
    const bache = choisir(r, BACHES), p = Math.min(place, 1.4 + r() * 0.9);
    m.boite(0, linteau - 0.3, p / 2 - 0.05, l - 0.5, 0.03, p, bache, bache, 0.28);
    for (const x of [-l / 2 + 0.4, l / 2 - 0.4]) v.boite(x, (linteau - 0.55) / 2, p - 0.15, 0.05, linteau - 0.55, 0.05, 0x7a5a3c);
  }
  const genre = r();
  for (let e = 0; e < s.etages; e++) etage(lots, l, baies, s.rdc + 0.2 + e * s.niveau, s, ici === s.marque ? mur : ici, genre, r);
}

export function boutique(lots: Lots, x: number, lo: number, linteau: number, fond: number, r: () => number): void {
  const m = lots.murs, d = lots.details;
  // L'intérieur s'éclaire à la tombée de la nuit.
  m.eclat = 0.9;
  m.faces = 1;
  m.boite(x, linteau / 2, -fond + 0.03, lo, linteau, 0.06, choisir(r, [0x4b4038, 0x5a5348, 0x3f4a4c, 0x6a4a3a]));
  m.faces = 5;
  m.boite(x, 0.04, -fond / 2, lo, 0.08, fond, 0x8a8178);
  d.eclat = 0.9;
  const t = r();
  if (t < 0.5) {
    // Étagères ; une couleur domine selon le commerce.
    const palette = r() < 0.5 ? MARCHANDISES : [choisir(r, MARCHANDISES), choisir(r, MARCHANDISES), 0xefe6d5];
    const pas = 0.45 + r() * 0.25;
    for (let y = 0.7; y < linteau - 0.5; y += pas) {
      d.boite(x, y, -fond + 0.3, lo - 0.1, 0.04, 0.5, 0x6a4a30);
      const n = Math.max(2, Math.floor(lo / 0.36));
      for (let k = 0; k < n; k++) {
        if (r() < 0.12) continue;
        const hh = pas * (0.4 + r() * 0.45);
        d.boite(x - lo / 2 + 0.2 + (k * (lo - 0.4)) / (n - 1), y + hh / 2, -fond + 0.32, 0.27, hh, 0.3, choisir(r, palette));
      }
    }
  } else if (t < 0.72) {
    // Vêtements ou pagnes pendus.
    for (const y of [linteau - 0.75, linteau - 1.75]) for (let k = 0; k < lo / 0.3 - 1; k++) {
      const hh = 0.6 + r() * 0.3;
      d.boite(x - lo / 2 + 0.25 + k * 0.3, y - hh / 2 + 0.3, -fond + 0.25 + r() * 0.3, 0.26, hh, 0.04, choisir(r, MARCHANDISES));
    }
  } else if (t < 0.86) {
    // Gros articles : marmites, seaux, sacs empilés.
    const c = choisir(r, [0xb9bfc4, 0x2f77b5, 0xd8c9a0, 0xe07b2c]);
    for (let k = 0; k < 9; k++) d.ajouter(new THREE.CylinderGeometry(0.2, 0.17, 0.34, 8), deplacer(x - lo / 2 + 0.3 + r() * (lo - 0.6), 0.25 + Math.floor(k / 3) * 0.36, -fond + 0.35 + r() * 0.3), c);
  } else {
    // Salon : miroir, affiches et chaises.
    d.boite(x, 1.6, -fond + 0.1, lo * 0.7, 0.9, 0.03, 0xa9c2cc);
    for (const k of [-0.25, 0.25]) d.boite(x + lo * k, 0.45, -fond + 0.7, 0.45, 0.9, 0.45, choisir(r, [0xb3261e, 0x25282c, 0x1c5fb0]));
  }
  // Articles pendus au linteau, juste à l'entrée.
  if (r() < 0.4) {
    const palette = r() < 0.5 ? MARCHANDISES : [choisir(r, MARCHANDISES), 0xefe6d5];
    for (let k = 0; k < lo / 0.24 - 1; k++) {
      if (r() < 0.25) continue;
      const hh = 0.22 + r() * 0.35, px = x - lo / 2 + 0.2 + k * 0.24;
      d.boite(px, linteau - 0.05, -0.1, 0.01, 0.12, 0.01, 0x3a3f42);
      d.boite(px, linteau - 0.1 - hh / 2, -0.1, 0.17, hh, 0.05, choisir(r, palette));
    }
  }
  // Rouleau du rideau de fer.
  lots.reliefs.boite(x, linteau - 0.12, -0.25, lo, 0.24, 0.24, 0x8c9396, 0x6a6f70);
  if (r() < 0.45) d.boite(x + (r() - 0.5) * lo * 0.3, 0.5, -0.35, lo * (0.4 + r() * 0.35), 0.95, 0.4, choisir(r, [0x7a5232, 0x3f6d8a, 0xb0a490, 0xc9d2d4]), 0x5a4028);
  m.eclat = 14;
  m.boite(x, linteau - 0.08, -0.6, 0.9, 0.04, 0.07, 0xfff4dc);
  m.eclat = 0;
  lueur(lots, x, lo);
}

function fenetre(lots: Lots, x: number, cy: number, z: number, lf: number, hf: number, s: Style, r: () => number): void {
  const m = lots.murs, v = lots.reliefs;
  v.faces = 4;
  v.boite(x, cy, z + 0.01, lf + 0.2, hf + 0.2, 0.08, s.clair);
  m.faces = 1;
  m.eclat = r() < 0.4 ? 9 + r() * 5 : 0;
  m.motif = 200;
  m.boite(x, cy, z + 0.05, lf, hf, 0.03, VITRE);
  m.eclat = m.motif = 0;
  m.faces = v.faces = 5;
  const t = r();
  if (t < 0.45) {
    v.motif = 11;
    const ouvert = r() < 0.35;
    for (const c of [-1, 1]) v.boite(x + c * (ouvert ? lf * 0.78 : lf * 0.25), cy, z + 0.09, lf * 0.48, hf, 0.05, s.volet);
    v.motif = 0;
  } else if (t < 0.75) {
    // Grille antivol.
    lots.grilles.faces = 1;
    lots.grilles.boite(x, cy, z + 0.1, lf, hf, 0.01, 0xe6e2d6);
    for (const q of [-0.45, 0, 0.45]) v.boite(x, cy + q * hf, z + 0.1, lf, 0.03, 0.03, 0xe6e2d6);
  } else if (t < 0.9) {
    // Lames de verre.
    v.motif = 7;
    v.boite(x, cy, z + 0.07, lf, hf, 0.03, 0x7f959c);
    v.motif = 0;
  } else v.boite(x, cy, z + 0.08, 0.04, hf, 0.04, s.clair);
}

function clim(lots: Lots, x: number, y: number, z = 0.22): void {
  lots.reliefs.boite(x, y, z, 0.78, 0.55, 0.32, 0xd8d6cf, 0x9c948a);
  lots.reliefs.boite(x - 0.1, y, z + 0.17, 0.42, 0.42, 0.02, 0x4a4c4d);
}

function etage(lots: Lots, l: number, baies: number, y: number, s: Style, mur: number, genre: number, r: () => number): void {
  const m = lots.murs, v = lots.reliefs;
  const lb = l / baies;
  v.boite(0, y - 0.1, 0.05, l, 0.16, 0.16, s.clair);
  if (genre < 0.13) {
    // Claustras : parpaings ajourés, qui laissent passer l'air.
    m.motif = 52 + Math.floor(genre * 40);
    m.boite(0, y + 1.5, 0.05, l - 0.5, 1.9, 0.12, s.clair);
    m.motif = 0;
    return;
  }
  const balcon = genre < 0.5 && l > 3.5;
  if (balcon) {
    const p = 0.9 + r() * 0.3;
    m.boite(0, y, p / 2, l - 0.5, 0.14, p, s.clair);
    const metal = choisir(r, [0x3a3f42, 0xe6e2d6, s.volet, 0xb9bfc4]);
    if (genre < 0.25) {
      m.motif = genre < 0.19 ? 54 : 0;
      m.boite(0, y + 0.52, p - 0.06, l - 0.5, 0.92, 0.1, mur, s.sombre);
      m.motif = 0;
    } else {
      v.boite(0, y + 1, p - 0.04, l - 0.5, 0.05, 0.05, metal);
      lots.grilles.faces = 1;
      lots.grilles.boite(0, y + 0.53, p - 0.045, l - 0.5, 0.94, 0.01, metal);
    }
    if (r() < 0.35) for (let k = 0; k < 2 + r() * 3; k++) v.boite(-l / 3 + r() * l * 0.6, y + 0.68, p + 0.03, 0.5 + r() * 0.7, 0.72, 0.02, choisir(r, MARCHANDISES));
    if (r() < 0.25) for (let k = 0; k < 3; k++) v.ajouter(new THREE.SphereGeometry(0.28, 6, 4), deplacer(-l / 3 + r() * l * 0.6, y + 1.05, p - 0.2), 0x4f7f35);
  }
  for (let b = 0; b < baies; b++) {
    const x = -l / 2 + (b + 0.5) * lb;
    const hf = balcon ? 2.1 : 1.1 + genre * 0.5;
    const lf = Math.min(0.9 + genre * 0.5, lb - 0.7);
    fenetre(lots, x, y + (balcon ? 0.05 + hf / 2 : 1.55), 0, lf, hf, s, r);
    if (r() < 0.22 && lb > 2.4) clim(lots, x + lf * 0.5 + 0.55, y + 1);
    if (!balcon && genre > 0.8) v.boite(x, y + 1.6 + hf / 2 + 0.12, 0.3, lf + 0.5, 0.08, 0.6, s.clair);
  }
}

// --- Vieilles maisons à galerie, héritées de l'époque coloniale -------------------------------------

function galerie(lots: Lots, l: number, s: Style, r: () => number): void {
  const m = lots.murs, v = lots.reliefs, P = 1.9;
  const n = Math.max(1, Math.round(l / 2.9)), lb = l / n;
  // Le mur du fond est en retrait ; devant, une rangée d'arcades.
  m.boite(0, s.h / 2, -P, l, s.h, 0.2, s.mur, s.sombre);
  m.boite(0, 0.12, -P / 2 + 0.15, l, 0.24, P + 0.5, 0xb9a68c, POUSSIERE);
  const mur = new THREE.Shape([new THREE.Vector2(-l / 2, 0), new THREE.Vector2(l / 2, 0), new THREE.Vector2(l / 2, s.rdc), new THREE.Vector2(-l / 2, s.rdc)]);
  for (let k = 0; k < n; k++) {
    const x = -l / 2 + (k + 0.5) * lb, a = lb / 2 - 0.28, y = Math.max(1.6, s.rdc - a - 0.55);
    const trou = new THREE.Path();
    trou.moveTo(x - a, 0.01);
    trou.lineTo(x + a, 0.01);
    trou.lineTo(x + a, y);
    trou.absarc(x, y, a, 0, Math.PI, false);
    trou.lineTo(x - a, 0.01);
    mur.holes.push(trou);
  }
  m.ajouter(new THREE.ExtrudeGeometry(mur, { depth: 0.3, bevelEnabled: false, curveSegments: 7 }), deplacer(0, 0, -0.3), s.mur, s.sombre);
  for (let e = 0; e <= s.etages; e++) {
    const y = e ? s.rdc + (e - 1) * s.niveau : 0;
    if (e) {
      m.boite(0, y, -P / 2 + 0.1, l, 0.22, P + 0.35, s.clair);
      for (let k = 0; k <= n; k++) m.boite(-l / 2 + k * lb + (k ? (k === n ? -0.12 : 0) : 0.12), y + s.niveau / 2, 0, 0.22, s.niveau, 0.22, s.clair);
      v.boite(0, y + 1.05, 0, l, 0.08, 0.12, s.clair);
      lots.grilles.faces = 1;
      lots.grilles.boite(0, y + 0.55, 0, l, 0.95, 0.01, s.clair);
    }
    for (let k = 0; k < n; k++) {
      const x = -l / 2 + (k + 0.5) * lb;
      // Hautes portes à persiennes.
      v.boite(x, y + 1.35, -P + 0.12, 1.35, 2.6, 0.06, s.clair);
      v.motif = 11;
      v.boite(x, y + 1.3, -P + 0.17, 1.15, 2.45, 0.05, s.volet);
      v.motif = 0;
    }
  }
  if (r() < 0.55) {
    const le = Math.min(l - 0.6, 4.6);
    v.boite(0, s.rdc - 0.15, 0.06, le + 0.1, 0.72, 0.1, 0x4a3a2c);
    enseigne(lots, enseigneSuivante(), 0, s.rdc - 0.15, 0.12, le, 0.64, 0.4);
  }
  m.boite(0, s.h + 0.02, 0.1, l, 0.16, 0.9, s.clair);
  lueur(lots, 0, l * 0.6, 0.6);
}

// --- Immeubles de bureaux ---------------------------------------------------------------------------

function bureau(lots: Lots, l: number, s: Style, r: () => number): void {
  const m = lots.murs, v = lots.reliefs;
  const n = Math.max(1, Math.round(l / 3.2)), lb = l / n;
  m.motif = 200;
  m.boite(0, s.rdc / 2, -1.2, l, s.rdc, 0.1, VERRE, 0x2c3a40);
  m.motif = 0;
  m.boite(0, s.rdc + 0.1, -0.5, l, 0.5, 1.5, s.clair);
  for (let k = 0; k <= n; k++) m.boite(-l / 2 + k * lb + (k ? (k === n ? -0.25 : 0) : 0.25), s.h / 2, -0.05, 0.5, s.h, 0.55, s.mur, s.sombre);
  if (r() < 0.8) {
    const le = Math.min(l - 1, 7);
    enseigne(lots, enseigneSuivante(), 0, s.rdc + 0.1, 0.27, Math.min(le, 3.4), 0.48, 0.7);
  }
  const bandeau = r() < 0.6;
  for (let e = 0; e < s.etages; e++) {
    const y = s.rdc + 0.35 + e * s.niveau;
    m.boite(0, y + 0.45, -0.1, l, 0.95, 0.3, s.mur);
    for (let k = 0; k < n; k++) {
      const x = -l / 2 + (k + 0.5) * lb;
      m.faces = 1;
      m.eclat = r() < 0.28 ? 6 : 0;
      m.motif = 200;
      m.boite(x, y + 1.95, -0.2, lb - 0.3, 2.1, 0.05, VERRE);
      m.eclat = m.motif = 0;
      m.faces = 5;
      if (!bandeau) v.boite(x, y + 1.95, -0.1, 0.06, 2.1, 0.08, 0xc9cdd0);
      if (r() < 0.3) clim(lots, x, y + 0.5, 0.2);
    }
    if (bandeau) v.boite(0, y + 2.95, 0.25, l, 0.1, 0.75, s.clair);
  }
  m.boite(0, s.h + 0.3, 0, l, 0.7, 0.4, s.clair);
  lueur(lots, 0, l * 0.7, 0.8);
}

// --- Entrepôts et ateliers ---------------------------------------------------------------------------

function entrepot(lots: Lots, l: number, s: Style, r: () => number): void {
  const m = lots.murs, v = lots.reliefs;
  m.boite(0, s.h / 2, -0.15, l, s.h, 0.3, s.mur, s.sombre);
  plinthe(lots, l, s);
  const n = Math.max(1, Math.round(l / 5));
  for (let k = 0; k <= n; k++) v.boite(-l / 2 + (k * l) / n, s.h / 2, 0.06, 0.35, s.h, 0.2, s.clair, s.sombre);
  if (l > 4.5 && r() < 0.75) {
    // Grand portail métallique.
    const x = (r() - 0.5) * (l - 4.4);
    m.motif = 35;
    m.boite(x, 1.95, 0.03, 3.6, 3.9, 0.08, s.volet, new THREE.Color(s.volet).lerp(new THREE.Color(POUSSIERE), 0.5));
    m.motif = 0;
    v.boite(x, 3.98, 0.08, 3.9, 0.16, 0.2, 0x6f7476);
    v.boite(x, 1.95, 0.09, 0.06, 3.9, 0.05, 0x3c3f41);
  }
  v.motif = 53;
  for (let k = 0; k < n; k++) v.boite(-l / 2 + ((k + 0.5) * l) / n, s.h - 0.9, 0.04, Math.min(2.4, l / n - 0.9), 0.8, 0.06, s.clair);
  v.motif = 0;
  const t = r();
  if (t < 0.3 && l > 5) enseigne(lots, enseigneSuivante(), 0, s.h - 1.75, 0.02, Math.min(l - 1, 6.4), 0.9, 0.05);
  else if (t < 0.55) panneau(lots, Math.floor(r() * NB_PANNEAUX), (r() - 0.5) * (l - 3), 2.3, 0, 1.6 + r() * 0.8);
}

// --- Maisons basses des rues calmes -------------------------------------------------------------------

function maison(lots: Lots, l: number, s: Style, r: () => number): void {
  const m = lots.murs, v = lots.reliefs;
  const brut = r() < 0.25;
  if (brut) m.motif = 100;
  m.boite(0, s.h / 2, -0.1, l, s.h, 0.2, brut ? BETON : s.mur, brut ? 0x8a7a68 : s.sombre);
  m.motif = 0;
  if (!brut) plinthe(lots, l, s);
  const n = Math.max(1, Math.round(l / 2.7)), lb = l / n, porte = Math.floor(r() * n);
  for (let e = 0; e <= s.etages; e++) for (let k = 0; k < n; k++) {
    const x = -l / 2 + (k + 0.5) * lb, y = e * s.niveau + (e ? s.rdc - s.niveau : 0);
    if (!e && k === porte) {
      v.motif = r() < 0.5 ? 36 : 0;
      v.boite(x, 1.12, 0.02, 1, 2.14, 0.08, s.volet, POUSSIERE);
      v.motif = 0;
      m.boite(x, 0.09, 0.35, 1.5, 0.18, 0.7, 0xb5aa9a, POUSSIERE);
      // Rideau de tissu, très courant devant une porte ouverte.
      if (r() < 0.4) v.boite(x, 1.1, 0.08, 0.86, 1.95, 0.02, choisir(r, MARCHANDISES));
      if (r() < 0.4) v.boite(x, 2.45, 0.45, 1.7, 0.05, 1, choisir(r, TOLES), 0x7a5a44, 0.2);
    } else if (r() < 0.8) fenetre(lots, x, y + 1.6, 0, 0.95, 1.05, s, r);
  }
  const t = r();
  if (t < 0.16) panneau(lots, Math.floor(r() * NB_PANNEAUX), -l / 2 + 0.8, 2.1, 0, 0.8);
  else if (t < 0.3) {
    // Petite boutique de quartier, ouverte dans le mur.
    const x = l / 2 - Math.min(1.3, l / 3);
    v.eclat = 0.9;
    v.boite(x, 1.65, 0.02, 1.5, 1.1, 0.06, 0x4b4038);
    for (let k = 0; k < 6; k++) v.boite(x - 0.55 + k * 0.22, 1.45 + (k % 2) * 0.3, 0.07, 0.17, 0.26, 0.04, choisir(r, MARCHANDISES));
    v.eclat = 0;
    v.boite(x, 2.35, 0.4, 1.8, 0.05, 0.9, s.volet, s.volet, 0.25);
    enseigne(lots, enseigneSuivante(), x, 2.62, 0.03, 1.9, 0.28, 0.3);
    lueur(lots, x, 1);
  }
}

// --- Immeubles en construction, comme sur la photo de l'avenue ------------------------------------------

function chantier(lots: Lots, l: number, s: Style, r: () => number): void {
  const m = lots.murs, v = lots.reliefs;
  const n = Math.max(1, Math.round(l / 3.6)), lb = l / n;
  for (let k = 0; k <= n; k++) {
    const x = -l / 2 + k * lb + (k ? (k === n ? -0.15 : 0) : 0.15);
    m.boite(x, s.h / 2, -0.15, 0.3, s.h, 0.3, 0x9b9489);
    for (const d of [-0.08, 0.08]) v.boite(x + d, s.h + 0.55, -0.15 + d, 0.025, 1.1, 0.025, 0x7a4a34);
  }
  for (let e = 0; e <= s.etages; e++) {
    const y = e ? s.rdc + (e - 1) * s.niveau : 0, hh = e ? s.niveau : s.rdc;
    m.boite(0, y + hh - 0.1, -1, l + 0.1, 0.24, 2.2, 0xa39c90);
    for (let k = 0; k < n; k++) {
      const x = -l / 2 + (k + 0.5) * lb, t = r();
      const plein = e === s.etages ? 0.45 : 0.75;
      m.motif = 100;
      if (t < plein) {
        const muret = t < 0.2 ? hh * 0.45 : hh - 0.2;
        m.boite(x, y + muret / 2, -0.2, lb - 0.3, muret, 0.2, BETON, 0x8f857a);
        m.motif = 0;
        if (t > 0.35) {
          m.faces = 1;
          m.boite(x, y + 1.6, -0.08, 1.3, 1.2, 0.02, 0x2a2724);
          m.faces = 5;
        }
      }
      m.motif = 0;
      if (t > plein && r() < 0.6) for (const d of [-0.7, 0.1, 0.8]) v.boite(x + d, y + hh / 2, -0.7, 0.07, hh, 0.07, 0x9a7448);
    }
  }
  m.faces = 1;
  m.boite(0, s.h / 2, -2.1, l, s.h, 0.1, 0x55504a);
  m.faces = 5;
  if (r() < 0.4) panneau(lots, 9, 0, 1.7, 0.05, 1.3);
}
