/** Lecture des personnages préparés par outils/personnages : pièces, squelettes, animations, images. */
import * as THREE from 'three';
import sommaire from './donnees/personnages.json';
import type { Groupe } from './garderobe';
import adresseBin from './donnees/personnages.bin?url';

const ADRESSES = import.meta.glob<string>('./donnees/peau-*.webp', { eager: true, query: '?url', import: 'default' });

export { TENUES, type NomModele } from './garderobe';
export type NomPiece = keyof typeof sommaire.pieces;
export type NomClip = keyof typeof sommaire.clips;
/** `unique` : le geste se joue une seule fois, puis reste sur sa dernière image. */
export interface Clip { debut: number; images: number; duree: number; vitesse: number; unique: boolean }

/** Les deux images qui encadrent l'instant `t` d'un clip, et la part de la deuxième. */
export function imagesDe(c: Clip, t: number): [number, number, number] {
  const f = c.unique ? Math.min(1, Math.max(0, t / c.duree)) * (c.images - 1) : ((((t / c.duree) % 1) + 1) % 1) * c.images;
  const a = Math.min(c.images - 1, Math.floor(f));
  return [c.debut + a, c.debut + (c.unique ? Math.min(c.images - 1, a + 1) : (a + 1) % c.images), f - a];
}

export const OS: readonly string[] = sommaire.os;
export const PARENTS: readonly number[] = sommaire.parents;
/** Position de chaque os au repos, en mètres. x = gauche du personnage, z = devant lui. */
export const REPOS = sommaire.repos as unknown as Record<Groupe, [number, number, number][]>;
/** Rang de l'image lue par une pièce, ou -1. */
export const imageDe = (p: NomPiece): number => sommaire.pieces[p].image;

const NB_OS = OS.length;
export const ECHELLE_POS = 32767 / 16000;

export interface Donnees {
  /** 0 = de loin, 1 = de près, 2 = la plus fine quand elle existe. */
  geometrie(piece: NomPiece, finesse: 0 | 1 | 2): THREE.BufferGeometry;
  /** Une ligne par image, trois pixels par os : les trois lignes de sa matrice. */
  animations: THREE.DataTexture;
  clips: Record<NomClip, Clip>;
}

/** Le fichier peut être une adresse, ou être inclus dans la page en base64. */
async function octets(url: string): Promise<ArrayBuffer> {
  if (!url.startsWith('data:')) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Fichier absent : ${url}`);
    return r.arrayBuffer();
  }
  return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer;
}

export async function chargerDonnees(): Promise<Donnees> {
  const bin = await octets(adresseBin);
  const cache = new Map<string, THREE.BufferGeometry>();

  const lignes = Object.values(sommaire.clips).reduce((n, c) => n + c.images, 0);
  const pixels = new Float32Array(NB_OS * 3 * lignes * 4);
  const clips = {} as Record<NomClip, Clip>;
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  let ligne = 0;
  for (const [nom, c] of Object.entries(sommaire.clips)) {
    clips[nom as NomClip] = { debut: ligne, images: c.images, duree: c.duree, vitesse: c.vitesse, unique: c.unique };
    const taille = NB_OS * 4 + 3;
    const v = new Int16Array(bin, c.debut, c.images * taille);
    const repos = REPOS[nom[0] as Groupe];
    const pos = new Float32Array(NB_OS * 3);
    for (let i = 0; i < c.images; i++) {
      const b0 = i * taille;
      for (let o = 0; o < NB_OS; o++) {
        const k = b0 + o * 4, s = ((ligne + i) * NB_OS + o) * 12, r = repos[o]!;
        m.makeRotationFromQuaternion(q.set(v[k]!, v[k + 1]!, v[k + 2]!, v[k + 3]!).normalize());
        const e = m.elements;
        // La place d'un os découle de celle de son parent ; le bassin est enregistré, la racine ne bouge pas.
        const pa = PARENTS[o]!;
        for (let l = 0; l < 3; l++) {
          let p = 0;
          if (pa >= 0) {
            const t = ((ligne + i) * NB_OS + pa) * 12 + l * 4, rp = repos[pa]!;
            p = pos[pa * 3 + l]! + pixels[t]! * (r[0] - rp[0]) + pixels[t + 1]! * (r[1] - rp[1]) + pixels[t + 2]! * (r[2] - rp[2]);
          } else if (o === 0) p = v[b0 + NB_OS * 4 + l]! / 8000;
          pos[o * 3 + l] = p;
          pixels[s + l * 4] = e[l]!;
          pixels[s + l * 4 + 1] = e[4 + l]!;
          pixels[s + l * 4 + 2] = e[8 + l]!;
          pixels[s + l * 4 + 3] = p - (e[l]! * r[0] + e[4 + l]! * r[1] + e[8 + l]! * r[2]);
        }
      }
    }
    ligne += c.images;
  }
  const animations = new THREE.DataTexture(pixels, NB_OS * 3, lignes, THREE.RGBAFormat, THREE.FloatType);
  animations.needsUpdate = true;

  return {
    animations,
    clips,
    geometrie(piece, finesse) {
      const s = sommaire.pieces[piece];
      const lod = s.lods[Math.max(0, s.lods.length - 1 - finesse)]!;
      // Deux pièces peuvent partager la même forme avec une autre image.
      const cle = `${s.pos}/${lod.debut}`;
      const deja = cache.get(cle);
      if (deja) return deja;
      const n = s.sommets;
      const g = new THREE.BufferGeometry();
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, lod.debut, lod.indices), 1));
      const jumelle = cache.get(String(s.pos));
      if (jumelle) for (const [nom, a] of Object.entries(jumelle.attributes)) g.setAttribute(nom, a);
      else {
        g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(bin, s.pos, n * 4), 4, true));
        g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, s.nor, n * 4), 4, true));
        g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bin, s.uv, n * 2), 2, true));
        // Rouge, vert, bleu, puis la matière.
        g.setAttribute('aCoul', new THREE.BufferAttribute(new Uint8Array(bin, s.col, n * 4), 4, true));
        g.setAttribute('aOs', new THREE.BufferAttribute(new Uint8Array(bin, s.os, n * 4), 4));
        g.setAttribute('aPoids', new THREE.BufferAttribute(new Uint8Array(bin, s.poids, n * 4), 4, true));
        cache.set(String(s.pos), g);
      }
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.3);
      cache.set(cle, g);
      return g;
    },
  };
}

async function image(nom: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = ADRESSES[`./donnees/peau-${nom}.webp`]!;
  await img.decode();
  return img;
}

/**
 * Toutes les images dans une seule texture à couches. Dans le fichier, les quatre poids de chaque point
 * (peau, haut, bas ou cheveux, reste) sont rangés côte à côte en niveaux de gris ; ici on les réunit.
 */
export async function chargerPeaux(taille: number): Promise<THREE.DataArrayTexture> {
  const n = sommaire.images.length;
  const pas = taille * taille * 4;
  const pixels = new Uint8Array(pas * n);
  await Promise.all(sommaire.images.map(async (nom, i) => {
    const img = await image(nom);
    const c = document.createElement('canvas');
    c.width = c.height = taille * 2;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.imageSmoothingQuality = 'high';
    const d = img.width / 2;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) x.drawImage(img, a * d, b * d, d, d, a * taille, b * taille, taille, taille);
    const src = x.getImageData(0, 0, taille * 2, taille * 2).data;
    for (let l = 0; l < taille; l++) for (let k = 0; k < taille; k++) {
      const o = i * pas + (l * taille + k) * 4;
      const h = (l * taille * 2 + k) * 4, b = ((l + taille) * taille * 2 + k) * 4;
      pixels[o] = src[h]!;
      pixels[o + 1] = src[h + taille * 4]!;
      pixels[o + 2] = src[b]!;
      pixels[o + 3] = src[b + taille * 4]!;
    }
  }));
  const t = new THREE.DataArrayTexture(pixels, taille, taille, n);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
