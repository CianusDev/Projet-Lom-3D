/**
 * Bâtiments du quartier. Les contours sont réels (OpenStreetMap, Google, Microsoft) ; les hauteurs,
 * les façades, les couleurs et les commerces sont inventés, faute de relevé sur place.
 */
import * as THREE from 'three';
import { choisir, deplacer, hasard, Lot } from '../outils';
import { materiauDecor, materiauGrille } from './materiaux';
import { cathedrale, grandMarche } from './monuments';
import { BATIMENTS, champLibre, champMurs, dansPolygone, lireChamp, NX, NZ, PAS_GRILLE, ZONE, type Point } from './plan';
import { NB_ENSEIGNES, textureEnduit, textureEnseignes, textureLueur, uvEnseigne } from './textures';
import { cleTroncon, ombres, type Troncons } from './troncons';

/** Crème, jaune et béton brut dominent, comme sur les photos du quartier. */
const BETON = 0xa8a196;
const MURS = [0xefe4c8, 0xefe4c8, 0xe9d49a, 0xe3cb7e, 0xdcbd62, 0xf0e9da, 0xeee9df, 0xd8cdb6, 0xd8cdb6, BETON, BETON, BETON, 0xd9a07c, 0xb5674c, 0xa9c4b4, 0xa3bccb];
const VOLETS = [0x2f5d8c, 0x2e6b4f, 0x7d3b2a, 0x6d6f70, 0x9a5a2c, 0x3d6f7a, 0x8c9396, 0xb0482e];
const TOLES = [0x8a4f38, 0x9c6247, 0x7d4a38, 0x8f6a55, 0x93989a, 0xa9adad, 0x858a8c, 0x3f6fb0];
const BACHES = [0x2f6fb5, 0x2f6fb5, 0x2a8a5e, 0xd9702a, 0xc9b99a];
const MARCHANDISES = [0xd8412f, 0xf2b632, 0x2f77b5, 0x3c9a5f, 0xefe6d5, 0xd96c9c, 0xe07b2c];
export const POUSSIERE = 0xa87850;

/** `details` : marchandises et menue déco, dessinées de près seulement et sans ombre portée. */
export interface Lots { murs: Lot; details: Lot; grilles: Lot; enseignes: Lot; lueurs: Lot }
interface Style { mur: number; clair: number; sombre: number; volet: number; etages: number; rdc: number }

const NIVEAU = 3.1;
const teinte = (c: THREE.ColorRepresentation, k: number) => new THREE.Color(c).multiplyScalar(k);

/** Panneau peint, face vers +z. */
export function enseigne(lots: Lots, i: number, x: number, y: number, z: number, l: number, h: number, eclat: number): void {
  const g = new THREE.PlaneGeometry(l, h);
  uvEnseigne(g.attributes.uv as THREE.BufferAttribute, i);
  lots.enseignes.matrice.copy(lots.murs.matrice);
  lots.enseignes.eclat = eclat;
  lots.enseignes.ajouter(g, deplacer(x, y, z), 0xffffff);
}

/** Pan de façade commerçante de largeur `l`, centré sur l'origine de la matrice, tourné vers +z. */
function devanture(lots: Lots, l: number, s: Style, r: () => number): void {
  const m = lots.murs;
  m.faces = 5;
  const { mur, sombre, volet } = s;
  const h = s.rdc + s.etages * NIVEAU;
  const fond = 1.3;
  const linteau = s.rdc - 1.1;
  m.boite(0, (h + linteau) / 2, -0.15, l, h - linteau, 0.3, mur);
  m.boite(0, linteau + 0.02, -fond / 2, l, 0.04, fond, sombre);
  m.boite(0, 0.07, 0.15, l, 0.14, 0.7, 0xb5aa9a, POUSSIERE);

  const baies = Math.max(1, Math.round(l / 3.1));
  const lb = l / baies;
  for (let i = 0; i <= baies; i++) {
    const x = -l / 2 + i * lb + (i === 0 ? 0.2 : i === baies ? -0.2 : 0);
    m.boite(x, linteau / 2, -fond / 2, 0.42, linteau, fond, mur, sombre);
    m.boite(x, 0.35, 0.02, 0.46, 0.7, 0.06, sombre, POUSSIERE);
  }
  for (let i = 0; i < baies; i++) {
    const x = -l / 2 + (i + 0.5) * lb;
    const lo = lb - 0.42;
    if (r() < 0.4) {
      m.motif = 9;
      m.boite(x, linteau / 2, -0.2, lo, linteau, 0.06, volet, new THREE.Color(volet).lerp(new THREE.Color(POUSSIERE), 0.45));
      m.motif = 0;
    } else {
      boutique(lots, x, lo, linteau, fond, r);
    }
  }

  // Enseigne peinte, puis auvent en tôle ou bâche juste dessous.
  const he = 0.86;
  if (r() < 0.82) {
    const le = Math.min(l - 0.5, he * 6);
    const y = linteau + 0.12 + he / 2;
    m.boite(0, y, 0.06, le + 0.12, he + 0.1, 0.12, 0x5b5148);
    enseigne(lots, 1 + Math.floor(r() * (NB_ENSEIGNES - 1)), 0, y, 0.13, le, he, r() < 0.6 ? 0.55 : 0.04);
  }
  const auvent = r();
  if (auvent < 0.22) {
    // Longue dalle de béton en avancée, comme le vieux bâtiment en face de la cathédrale.
    m.boite(0, linteau - 0.1, 0.9, l, 0.42, 1.9, 0x8f887d, 0x6f685e);
  } else if (auvent < 0.5) {
    const tole = choisir(r, TOLES);
    m.motif = 0;
    m.boite(0, linteau - 0.16, 0.62, l - 0.2, 0.05, 1.35, tole, tole, 0.2);
  } else if (auvent < 0.78) {
    const bache = choisir(r, BACHES);
    m.boite(0, linteau - 0.3, 0.8, l - 0.5, 0.03, 1.75, bache, bache, 0.28);
    for (const x of [-l / 2 + 0.4, l / 2 - 0.4]) m.boite(x, (linteau - 0.5) / 2, 1.6, 0.05, linteau - 0.5, 0.05, 0x7a5a3c);
  }

  for (let e = 0; e < s.etages; e++) etage(lots, l, baies, s.rdc + 0.25 + e * NIVEAU, s, r);
}

function boutique(lots: Lots, x: number, lo: number, linteau: number, fond: number, r: () => number): void {
  const m = lots.murs;
  // L'intérieur s'éclaire à la tombée de la nuit.
  m.eclat = 0.9;
  m.boite(x, 0.04, -fond / 2, lo, 0.08, fond, 0x8a8178);
  m.faces = 1;
  m.boite(x, linteau / 2, -fond + 0.03, lo, linteau, 0.06, 0x4b4038);
  m.faces = 5;
  const dt = lots.details;
  dt.matrice.copy(m.matrice);
  dt.faces = 5;
  dt.eclat = 0.9;
  for (let e = 0; e < 3; e++) {
    const y = 0.75 + e * 0.65;
    dt.boite(x, y, -fond + 0.3, lo - 0.1, 0.05, 0.5, 0x6a4a30);
    const n = Math.max(2, Math.floor(lo / 0.4));
    for (let k = 0; k < n; k++) {
      const hh = 0.18 + r() * 0.32;
      dt.boite(x - lo / 2 + 0.2 + (k * (lo - 0.4)) / (n - 1), y + hh / 2, -fond + 0.32, 0.3, hh, 0.3, choisir(r, MARCHANDISES));
    }
  }
  m.eclat = 0.45;
  if (r() < 0.5) m.boite(x, 0.5, -0.35, lo * 0.7, 0.95, 0.4, choisir(r, [0x7a5232, 0x3f6d8a, 0xb0a490]), 0x5a4028);
  m.eclat = 14;
  m.boite(x, linteau - 0.08, -0.6, 0.9, 0.04, 0.07, 0xfff4dc);
  m.eclat = 0;
  lots.lueurs.matrice.copy(m.matrice);
  lots.lueurs.ajouter(new THREE.PlaneGeometry(lo + 1.6, 3.6).rotateX(-Math.PI / 2), deplacer(x, 0.03, 1.5), 0xffffff);
}

function etage(lots: Lots, l: number, baies: number, y: number, s: Style, r: () => number): void {
  const m = lots.murs;
  const lb = l / baies;
  m.boite(0, y - 0.1, 0.05, l, 0.16, 0.16, s.clair);
  const genre = r();
  if (genre < 0.18) {
    // Claustras : parpaings ajourés, qui laissent passer l'air.
    m.motif = 55;
    m.boite(0, y + 1.5, 0.05, l - 0.5, 1.9, 0.12, s.clair);
    m.motif = 0;
    return;
  }
  const balcon = genre < 0.6 && l > 3.5;
  if (balcon) {
    m.boite(0, y, 0.5, l - 0.5, 0.14, 1, s.clair);
    const metal = choisir(r, [0x3a3f42, 0xe6e2d6, s.volet]);
    if (r() < 0.4) {
      m.motif = r() < 0.5 ? 54 : 0;
      m.boite(0, y + 0.52, 0.94, l - 0.5, 0.92, 0.1, s.mur, s.sombre);
      m.motif = 0;
    } else {
      m.boite(0, y + 1, 0.96, l - 0.5, 0.05, 0.05, metal);
      lots.grilles.matrice.copy(m.matrice);
      lots.grilles.faces = 1;
      lots.grilles.boite(0, y + 0.53, 0.955, l - 0.5, 0.94, 0.01, metal);
    }
    if (r() < 0.3) {
      // Linge ou pagnes qui sèchent sur la rambarde.
      for (let k = 0; k < 3; k++) m.boite(-l / 3 + r() * (l * 0.6), y + 0.68, 1.03, 0.7 + r() * 0.5, 0.72, 0.02, choisir(r, MARCHANDISES));
    }
  }
  for (let b = 0; b < baies; b++) {
    const x = -l / 2 + (b + 0.5) * lb;
    const hf = balcon ? 2.1 : 1.35;
    const cy = y + (balcon ? 0.05 + hf / 2 : 1.55);
    const lf = Math.min(1.15, lb - 0.7);
    m.faces = 4;
    m.boite(x, cy, 0.02, lf + 0.2, hf + 0.2, 0.08, s.clair);
    m.faces = 1;
    m.eclat = r() < 0.4 ? 13 : 0;
    m.boite(x, cy, 0.05, lf, hf, 0.06, 0x342f29);
    m.eclat = 0;
    if (r() < 0.6) {
      m.motif = 11;
      const ouvert = r() < 0.35;
      for (const c of [-1, 1]) m.boite(x + c * (ouvert ? lf * 0.78 : lf * 0.25), cy, 0.1, lf * 0.48, hf, 0.05, s.volet);
      m.motif = 0;
    } else m.boite(x, cy, 0.09, 0.04, hf, 0.04, s.clair);
    m.faces = 5;
    if (r() < 0.25 && lb > 2.4) m.boite(x + lf * 0.95, cy - 0.3, 0.22, 0.75, 0.55, 0.35, 0xd8d6cf, 0x9c948a);
  }
}

function toiture(lots: Lots, c: Point[], h: number, s: Style, aire: number, r: () => number): void {
  const m = lots.murs;
  m.matrice.identity();
  const contour = c.map(([x, z]) => new THREE.Vector2(x, -z));
  const g = new THREE.ShapeGeometry(new THREE.Shape(contour)).rotateX(-Math.PI / 2);
  // La tôle ondulée, souvent rouillée, couvre la plupart des bâtiments bas.
  const petit = s.etages === 0 && (aire < 90 || r() < 0.7);
  m.motif = petit ? 1 : 0;
  m.ajouter(g, deplacer(0, h, 0), petit ? choisir(r, TOLES) : 0xa39c90);
  const cx = c.reduce((t, p) => t + p[0], 0) / c.length, cz = c.reduce((t, p) => t + p[1], 0) / c.length;
  m.motif = 0;
  if (petit || !dansPolygone(cx, cz, c)) return;
  m.faces = 5;
  if (r() < 0.35) {
    // Fers en attente d'un étage futur.
    c.forEach(([x, z]) => {
      const px = x + (cx - x) * 0.06, pz = z + (cz - z) * 0.06;
      m.boite(px, h + 0.6, pz, 0.3, 1.2, 0.3, 0xa39c92);
      for (const d of [-0.08, 0.08]) m.boite(px + d, h + 1.6, pz + d, 0.02, 0.9, 0.02, 0x7a4a34);
    });
  }
  if (r() < 0.45) {
    m.boite(cx, h + 0.6, cz, 1.4, 1.2, 1.4, 0x9c948a);
    m.ajouter(new THREE.CylinderGeometry(0.7, 0.75, 1.5, 12), deplacer(cx, h + 1.95, cz), 0x26292b);
  }
  if (r() < 0.4) {
    const x = cx + (c[0]![0] - cx) * 0.5, z = cz + (c[0]![1] - cz) * 0.5;
    m.boite(x, h + 0.6, z, 0.05, 1.2, 0.05, 0x777777);
    m.ajouter(new THREE.SphereGeometry(0.5, 12, 4, 0, 6.3, 0, 0.9).rotateX(1.1), deplacer(x, h + 1.1, z + 0.3), 0xc9c9c4);
  }
}

/** Matrice qui place l'origine en (x, 0, z) et tourne +z vers la direction (nx, nz). */
export const poseFacade = (x: number, z: number, nx: number, nz: number) =>
  new THREE.Matrix4().makeRotationY(Math.atan2(nx, nz)).setPosition(x, 0, z);

function batiment(lots: Lots, c: Point[], graine: number): void {
  const r = hasard(graine);
  let aire = 0;
  c.forEach((a, i) => (aire += (a[0] * c[(i + 1) % c.length]![1] - c[(i + 1) % c.length]![0] * a[1]) / 2));
  const mur = choisir(r, MURS);
  const s: Style = {
    mur, clair: new THREE.Color(mur).lerp(new THREE.Color(0xffffff), 0.45).getHex(), sombre: teinte(mur, 0.6).getHex(), volet: choisir(r, VOLETS),
    etages: aire < 50 ? 0 : aire < 110 ? choisir(r, [0, 0, 0, 1]) : choisir(r, [0, 0, 0, 1, 1, 2, 2, 3]),
    rdc: aire < 80 ? 3.4 : 4.1,
  };
  const h = s.rdc + s.etages * NIVEAU;
  const garde = s.etages > 0 || aire > 120 ? 0.6 : 0;
  c.forEach((a, i) => {
    const b = c[(i + 1) % c.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz);
    const nx = dz / l, nz = -dx / l;
    const surRue = [0.25, 0.5, 0.75].filter((t) => lireChamp(champLibre, a[0] + dx * t + nx * 1.3, a[1] + dz * t + nz * 1.3) > 0.4
      && a[0] > ZONE.x0 && a[0] < ZONE.x1 && a[1] > ZONE.z0 && a[1] < ZONE.z1).length >= 2;
    const m = lots.murs;
    if (surRue && l > 3) {
      // Une longue façade abrite plusieurs commerces voisins.
      const n = Math.max(1, Math.round(l / 8.5));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        m.matrice.copy(poseFacade(a[0] + dx * t, a[1] + dz * t, nx, nz));
        devanture(lots, l / n, s, r);
      }
      m.matrice.copy(poseFacade(a[0] + dx / 2, a[1] + dz / 2, nx, nz));
    } else {
      m.matrice.copy(poseFacade(a[0] + dx / 2, a[1] + dz / 2, nx, nz));
      m.faces = 1;
      m.boite(0, h / 2, -0.05, l, h, 0.1, mur, s.sombre);
      if (l > 3.5) for (let e = 0; e <= s.etages; e++) for (let k = 0; k < Math.floor(l / 3.5); k++) {
        if (r() < 0.45) continue;
        m.eclat = r() < 0.3 ? 11 : 0;
        m.boite((k + 0.5) * 3.5 - (Math.floor(l / 3.5) * 3.5) / 2, 1.9 + e * NIVEAU, 0, 0.9, 1.1, 0.06, 0x342f29);
        m.eclat = 0;
      }
    }
    if (garde) {
      m.faces = 6;
      m.boite(0, h + garde / 2, -0.09, l, garde, 0.18, mur, s.sombre);
    }
  });
  toiture(lots, c, h, s, aire, r);
}

/** Clôtures des cours : elles suivent exactement la limite de la zone roulable. */
function clotures(lotEn: (x: number, z: number) => Lots): void {
  const P = 2;
  const murets = [0xd9cdb8, 0xc9b08a, 0xa9a295, 0xe0d6c2, 0xb98a6a];
  for (let j = 0; j + P < NZ; j += P) for (let i = 0; i + P < NX; i += P) {
    const k = j * NX + i;
    const coins = [k, k + P, k + P * NX + P, k + P * NX];
    const val = coins.map((q) => champLibre[q]!);
    if (val.every((v) => v > 0) || val.every((v) => v <= 0) || coins.some((q) => champMurs[q]! < 0.7)) continue;
    const x = ZONE.x0 + i * PAS_GRILLE, z = ZONE.z0 + j * PAS_GRILLE, c = P * PAS_GRILLE;
    const sommets: Point[] = [[x, z], [x + c, z], [x + c, z + c], [x, z + c]];
    const pts: Point[] = [];
    for (let e = 0; e < 4; e++) {
      const a = val[e]!, b = val[(e + 1) % 4]!;
      if (a > 0 === b > 0) continue;
      const t = a / (a - b), p = sommets[e]!, q = sommets[(e + 1) % 4]!;
      pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
    if (pts.length !== 2) continue;
    const [a, b] = pts as [Point, Point];
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.05) continue;
    let nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l;
    if (lireChamp(champLibre, mx + nx * 0.5, mz + nz * 0.5) < lireChamp(champLibre, mx - nx * 0.5, mz - nz * 0.5)) {
      nx = -nx;
      nz = -nz;
    }
    const m = lotEn(mx, mz).murs;
    m.matrice.copy(poseFacade(mx, mz, nx, nz));
    m.faces = 6;
    const bout = Math.min(mx - ZONE.x0, ZONE.x1 - mx, mz - ZONE.z0, ZONE.z1 - mz) < 4.6;
    if (bout) {
      // Fin de la zone construite : barrière de chantier rayée.
      const rouge = Math.floor(mx + mz) % 2 ? 0xc9321f : 0xf1ece0;
      m.boite(0, 0.95, 0, l + 0.02, 0.28, 0.08, rouge);
      m.boite(0, 0.45, 0, l + 0.02, 0.22, 0.08, rouge);
    } else {
      const teinteMur = murets[Math.abs(Math.floor(mx / 14) * 7 + Math.floor(mz / 14) * 3) % murets.length]!;
      m.boite(0, 1.1, -0.1, l + 0.03, 2.2, 0.2, teinteMur, teinte(teinteMur, 0.65));
      m.boite(0, 2.24, -0.1, l + 0.03, 0.08, 0.3, 0xb3aa9c);
    }
  }
}

export function creerBatiments(troncons: Troncons): THREE.MeshBasicMaterial {
  const lots = new Map<string, Lots>();
  const lotEn = (x: number, z: number): Lots => {
    const k = cleTroncon(x, z);
    let l = lots.get(k);
    if (!l) lots.set(k, (l = { murs: new Lot(), details: new Lot(), grilles: new Lot(), enseignes: new Lot(), lueurs: new Lot() }));
    return l;
  };
  BATIMENTS.forEach(({ c, nom }, i) => {
    const l = lotEn(c.reduce((t, p) => t + p[0], 0) / c.length, c.reduce((t, p) => t + p[1], 0) / c.length);
    if (nom === 'Grand Marché') grandMarche(l, c);
    else if (nom?.startsWith('Cathédrale')) cathedrale(l);
    else batiment(l, c, 9000 + i);
  });
  clotures(lotEn);

  const murs = materiauDecor({ map: textureEnduit() });
  const enseignes = materiauDecor({ map: textureEnseignes() });
  const grilles = materiauGrille();
  const lueurs = new THREE.MeshBasicMaterial({ map: textureLueur(), color: 0xffa95a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 });
  for (const [k, l] of lots) for (const [nom, mat] of [['murs', murs], ['details', murs], ['enseignes', enseignes], ['grilles', grilles], ['lueurs', lueurs]] as const) {
    if (l[nom].vide) continue;
    const mesh = new THREE.Mesh(l[nom].geometrie(), mat);
    if (nom === 'murs') ombres(mesh);
    if (nom === 'enseignes') mesh.receiveShadow = true;
    if (nom === 'grilles') mesh.renderOrder = 9;
    if (nom === 'lueurs') mesh.renderOrder = 7;
    if (nom === 'details') mesh.receiveShadow = true;
    troncons.ajouter(k, mesh, 0, nom === 'details' ? 55 : nom === 'grilles' ? 110 : Infinity);
  }
  return lueurs;
}
