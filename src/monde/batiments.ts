/** Bâtiments fictifs : commerces en rez-de-chaussée, un à trois niveaux, couleurs passées. */
import * as THREE from 'three';
import { choisir, hasard, Lot } from '../outils';
import { materiauDecor } from './materiaux';
import { NB_ZONES, PLACE, RUE, zoneDe } from './plan';
import { NB_ENSEIGNES, textureEnduit, textureEnseignes, textureLueur, texturePiedMur } from './textures';

const MURS = [0xe8d3a6, 0xd9b27a, 0xf0e6d2, 0xa9c4b4, 0xe2a98a, 0x9fbcd0, 0xd8cfc0, 0xe6c35c, 0xc98f74, 0xc4cfa6];
const VOLETS = [0x2f5d8c, 0x2e6b4f, 0x7d3b2a, 0x6d6f70, 0x9a5a2c, 0x3d6f7a];
const TOLES = [0x9a7a63, 0x8d8f8e, 0x7f4c38, 0xa9a49a];
const MARCHANDISES = [0xd8412f, 0xf2b632, 0x2f77b5, 0x3c9a5f, 0xefe6d5, 0xd96c9c, 0xe07b2c];
const POUSSIERE = 0xa87850;

const translation = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);

interface Lots { murs: Lot[]; enseignes: Lot; pieds: Lot; lueurs: Lot; suivante: number }

/** Dessine un bâtiment dont la façade est en z = 0, tournée vers +z, et le corps derrière. */
function batiment(lots: Lots, pose: THREE.Matrix4, l: number, p: number, graine: number): void {
  const r = hasard(graine);
  const m = lots.murs[zoneDe(pose.elements[14])]!;
  m.matrice.copy(pose);
  const etages = choisir(r, [0, 1, 1, 1, 2, 2]);
  const mur = choisir(r, MURS);
  const clair = new THREE.Color(mur).lerp(new THREE.Color(0xffffff), 0.45).getHex();
  const sombre = new THREE.Color(mur).multiplyScalar(0.6).getHex();
  const volet = choisir(r, VOLETS);
  const rdc = 4;
  const niveau = 3.1;
  const h = rdc + etages * niveau;

  // Le rez-de-chaussée est un cadre, pour que les boutiques ouvertes aient une vraie profondeur.
  const fond = 2.4;
  m.boite(0, h / 2, -fond - (p - fond) / 2, l, h, p - fond, mur, sombre);
  m.boite(0, (h + 2.9) / 2, -fond / 2, l, h - 2.9, fond, mur);
  m.boite(0, 0.06, 0.1, l, 0.12, 0.5, 0xb5aa9a, POUSSIERE);

  lots.pieds.matrice.copy(pose);
  lots.pieds.ajouter(new THREE.PlaneGeometry(l, 1.3).rotateX(-Math.PI / 2), translation(0, 0.014, 1), 0xffffff);

  const baies = Math.max(2, Math.round(l / 3.2));
  const lb = l / baies;
  for (let i = 0; i <= baies; i++) {
    const x = -l / 2 + i * lb;
    const e = i === 0 || i === baies ? 0.25 : 0;
    const cx = x + (i === 0 ? e : i === baies ? -e : 0);
    m.boite(cx, 1.45, -fond / 2, 0.5, 2.9, fond, mur, sombre);
    m.boite(cx, 0.35, 0.02, 0.54, 0.7, 0.06, sombre, POUSSIERE);
  }
  for (let i = 0; i < baies; i++) {
    const x = -l / 2 + (i + 0.5) * lb;
    const lo = lb - 0.5;
    if (r() < 0.45) {
      // Rideau métallique fermé, avec ses nervures.
      m.boite(x, 1.45, -0.2, lo, 2.9, 0.06, volet, new THREE.Color(volet).lerp(new THREE.Color(POUSSIERE), 0.45));
      for (let k = 0; k < 9; k++) m.boite(x, 0.3 + k * 0.3, -0.15, lo, 0.05, 0.05, new THREE.Color(volet).multiplyScalar(0.7));
    } else {
      // Boutique ouverte : l'intérieur s'éclaire à la tombée de la nuit.
      m.eclat = 0.9;
      m.boite(x, 0.04, -fond / 2, lo, 0.08, fond, 0x8a8178);
      m.boite(x, 1.45, -fond + 0.03, lo, 2.9, 0.06, 0x4b4038);
      for (let e = 0; e < 3; e++) {
        const y = 0.75 + e * 0.65;
        m.boite(x, y, -fond + 0.3, lo - 0.2, 0.05, 0.5, 0x6a4a30);
        for (let k = 0; k < 7; k++) {
          const hh = 0.18 + r() * 0.3;
          m.boite(x - lo / 2 + 0.3 + (k * (lo - 0.6)) / 6, y + hh / 2, -fond + 0.32, 0.26, hh, 0.3, choisir(r, MARCHANDISES));
        }
      }
      m.eclat = 0.45;
      m.boite(x, 0.5, -0.65, lo * 0.7, 0.95, 0.5, choisir(r, [0x7a5232, 0x3f6d8a, 0xb0a490]), 0x5a4028);
      m.eclat = 14;
      m.boite(x, 2.84, -1, 0.9, 0.04, 0.07, 0xfff4dc);
      m.eclat = 0;
      lots.lueurs.matrice.copy(pose);
      lots.lueurs.ajouter(new THREE.PlaneGeometry(lo + 1.6, 3.6).rotateX(-Math.PI / 2), translation(x, 0.02, 1.5), 0xffffff);
    }
  }

  // Enseigne peinte, puis auvent en tôle juste dessous.
  const le = Math.min(l - 0.6, 6.6);
  const he = (le * 2048) / NB_ENSEIGNES / 1024;
  m.boite(0, 3.02 + he / 2, 0.06, le + 0.12, he + 0.12, 0.12, 0x5b5148);
  const g = new THREE.PlaneGeometry(le, he);
  const i = lots.suivante++ % NB_ENSEIGNES;
  for (let k = 0; k < 4; k++) g.attributes.uv!.setY(k, 1 - (i + 1 - g.attributes.uv!.getY(k)) / NB_ENSEIGNES);
  lots.enseignes.matrice.copy(pose);
  lots.enseignes.eclat = r() < 0.6 ? 0.55 : 0.04;
  lots.enseignes.ajouter(g, translation(0, 3.02 + he / 2, 0.13), 0xffffff);
  if (r() < 0.75) {
    const tole = choisir(r, TOLES);
    m.boite(0, 2.74, 0.62, l - 0.3, 0.04, 1.35, tole, tole, 0.2);
    for (let k = 0; k < l * 2 - 1; k++) m.boite(-l / 2 + 0.4 + k * 0.5, 2.77, 0.62, 0.07, 0.04, 1.35, new THREE.Color(tole).multiplyScalar(0.75), undefined, 0.2);
  }

  for (let e = 0; e < etages; e++) {
    const y = rdc + 0.25 + e * niveau;
    m.boite(0, y - 0.1, 0.05, l + 0.06, 0.16, 0.16, clair);
    const balcon = r() < 0.55;
    if (balcon) {
      m.boite(0, y, 0.5, l - 0.8, 0.14, 1, clair);
      const metal = choisir(r, [0x3a3f42, 0xe6e2d6, volet]);
      m.boite(0, y + 1, 0.96, l - 0.8, 0.05, 0.05, metal);
      for (let k = 0; k <= (l - 0.8) * 4; k++) m.boite(-l / 2 + 0.4 + k * 0.25, y + 0.53, 0.96, 0.025, 0.95, 0.025, metal);
    }
    for (let b = 0; b < baies; b++) {
      const x = -l / 2 + (b + 0.5) * lb;
      const hf = balcon ? 2.1 : 1.35;
      const cy = y + (balcon ? 0.05 + hf / 2 : 1.55);
      m.boite(x, cy, 0.02, 1.35, hf + 0.2, 0.08, clair);
      const habitee = r() < 0.4;
      m.eclat = habitee ? 13 : 0;
      m.boite(x, cy, 0.05, 1.15, hf, 0.06, 0x2c3438);
      m.eclat = 0;
      if (r() < 0.6) {
        for (const s of [-1, 1]) {
          m.boite(x + s * 0.29, cy, 0.1, 0.55, hf, 0.05, volet);
          for (let k = 0; k < 6; k++) m.boite(x + s * 0.29, cy - hf / 2 + ((k + 0.5) * hf) / 6, 0.13, 0.45, 0.04, 0.03, new THREE.Color(volet).multiplyScalar(0.65));
        }
      } else m.boite(x, cy, 0.09, 0.04, hf, 0.04, clair);
      if (r() < 0.25) m.boite(x + 0.95, cy - 0.3, 0.22, 0.75, 0.55, 0.35, 0xd8d6cf, 0x9c948a);
    }
  }

  // Toit : garde-corps, ou fers en attente d'un étage futur, et parfois une citerne.
  m.boite(0, h + 0.3, -0.1, l, 0.6, 0.2, mur, sombre);
  for (const s of [-1, 1]) m.boite((s * (l - 0.2)) / 2, h + 0.3, -p / 2, 0.2, 0.6, p, mur, sombre);
  if (r() < 0.45) {
    for (let k = 0; k <= baies; k++) {
      const x = -l / 2 + 0.2 + (k * (l - 0.4)) / baies;
      m.boite(x, h + 0.75, -0.3, 0.3, 1.5, 0.3, 0xa39c92);
      for (const dx of [-0.09, 0.09]) for (const dz of [-0.09, 0.09]) m.boite(x + dx, h + 1.9, -0.3 + dz, 0.02, 0.9, 0.02, 0x7a4a34);
    }
  }
  if (r() < 0.4) {
    const x = (r() - 0.5) * (l - 3);
    m.boite(x, h + 0.7, -2.5, 1.4, 1.4, 1.4, 0x9c948a);
    m.ajouter(new THREE.CylinderGeometry(0.7, 0.75, 1.5, 16), translation(x, h + 2.15, -2.5), 0x26292b);
  }
}

export interface Batiments { groupe: THREE.Group; lueurs: THREE.MeshBasicMaterial }

export function creerBatiments(): Batiments {
  const lots: Lots = { murs: Array.from({ length: NB_ZONES }, () => new Lot()), enseignes: new Lot(), pieds: new Lot(), lueurs: new Lot(), suivante: 0 };
  const poser = (x: number, z: number, angle: number, l: number, p: number, g: number) =>
    batiment(lots, new THREE.Matrix4().makeRotationY(angle).setPosition(x, 0, z), l, p, g);

  for (const cote of [-1, 1]) {
    const r = hasard(cote * 77 + 200);
    const fin = 94;
    let z = -fin;
    let n = 0;
    while (z < fin - 1) {
      let l = 8 + r() * 5;
      if (fin - z - l < 8) l = fin - z;
      if (l > 15) l /= 2;
      poser(cote * (RUE.demiLargeur + 0.35), z + l / 2, (-cote * Math.PI) / 2, l - 0.08, 9, 1000 * (cote + 2) + n++);
      z += l;
    }
  }
  for (const bout of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      // Angle compté depuis l'ouverture vers la rue.
      const a = ((45 + i * 33.75) * Math.PI) / 180;
      const d = PLACE.rayon + 0.5;
      const x = Math.sin(a) * d;
      const dz = -bout * Math.cos(a) * d;
      poser(x, bout * PLACE.z + dz, Math.atan2(-x, -dz), 10.6, 8, 5000 + 100 * bout + i);
    }
  }

  const groupe = new THREE.Group();
  const matMurs = materiauDecor({ map: textureEnduit() });
  for (const lot of lots.murs) {
    const murs = new THREE.Mesh(lot.geometrie(), matMurs);
    murs.castShadow = murs.receiveShadow = true;
    groupe.add(murs);
  }
  const enseignes = new THREE.Mesh(lots.enseignes.geometrie(), materiauDecor({ map: textureEnseignes() }));
  enseignes.receiveShadow = true;
  const pieds = new THREE.Mesh(
    lots.pieds.geometrie(),
    new THREE.MeshBasicMaterial({ map: texturePiedMur(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }),
  );
  pieds.renderOrder = 5;
  // Lumière des boutiques sur le trottoir ; son opacité suit la nuit.
  const matLueurs = new THREE.MeshBasicMaterial({ map: textureLueur(), color: 0xffa95a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 });
  const lueurs = new THREE.Mesh(lots.lueurs.geometrie(), matLueurs);
  lueurs.renderOrder = 7;
  groupe.add(enseignes, pieds, lueurs);
  return { groupe, lueurs: matLueurs };
}
