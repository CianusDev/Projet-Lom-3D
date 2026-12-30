/** Lecture des personnages préparés par outils/personnages : maillages, squelettes, animations, tenues. */
import * as THREE from 'three';
import sommaire from './donnees/personnages.json';
import adresseBin from './donnees/personnages.bin?url';

const ADRESSES = import.meta.glob<string>('./donnees/tenue-*.webp', { eager: true, query: '?url', import: 'default' });

export type NomModele = keyof typeof sommaire.modeles;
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
export const REPOS = sommaire.repos as unknown as Record<'h' | 'f', [number, number, number][]>;
/** Tenues qui vont à chaque modèle : numéros de couche dans la texture. */
export const TENUES = {} as Record<NomModele, number[]>;
sommaire.tenues.forEach((modeles, i) => {
  for (const m of modeles as NomModele[]) (TENUES[m] ??= []).push(i);
});

const NB_OS = OS.length;
export const ECHELLE_POS = 32767 / 16000;

export interface Donnees {
  geometrie(modele: NomModele, niveau: 0 | 1): THREE.BufferGeometry;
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
    const v = new Int16Array(bin, c.debut, c.images * NB_OS * 7);
    for (let i = 0; i < c.images * NB_OS; i++) {
      const k = i * 7;
      m.makeRotationFromQuaternion(q.set(v[k]!, v[k + 1]!, v[k + 2]!, v[k + 3]!).normalize());
      const e = m.elements;
      const s = (ligne * NB_OS + i) * 12;
      for (let l = 0; l < 3; l++) {
        pixels[s + l * 4] = e[l]!;
        pixels[s + l * 4 + 1] = e[4 + l]!;
        pixels[s + l * 4 + 2] = e[8 + l]!;
        pixels[s + l * 4 + 3] = v[k + 4 + l]! / 8000;
      }
    }
    ligne += c.images;
  }
  const animations = new THREE.DataTexture(pixels, NB_OS * 3, lignes, THREE.RGBAFormat, THREE.FloatType);
  animations.needsUpdate = true;

  return {
    animations,
    clips,
    geometrie(modele, niveau) {
      const cle = `${modele}${niveau}`;
      const deja = cache.get(cle);
      if (deja) return deja;
      const s = sommaire.modeles[modele];
      const n = s.sommets;
      const g = new THREE.BufferGeometry();
      const lod = s.lods[niveau]!;
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, lod.debut, lod.indices), 1));
      const jumelle = cache.get(`${modele}${1 - niveau}`);
      if (jumelle) for (const [nom, a] of Object.entries(jumelle.attributes)) g.setAttribute(nom, a);
      else {
        g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(bin, s.pos, n * 4), 4, true));
        g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, s.nor, n * 4), 4, true));
        g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bin, s.uv, n * 2), 2, true));
        g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(bin, s.col, n * 4), 4, true));
        g.setAttribute('aOs', new THREE.BufferAttribute(new Uint8Array(bin, s.os, n * 4), 4));
        g.setAttribute('aPoids', new THREE.BufferAttribute(new Uint8Array(bin, s.poids, n * 4), 4, true));
      }
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.3);
      cache.set(cle, g);
      return g;
    },
  };
}

async function image(i: number): Promise<HTMLImageElement> {
  const url = ADRESSES[`./donnees/tenue-${String(i).padStart(2, '0')}.webp`];
  const img = new Image();
  img.src = url!;
  await img.decode();
  return img;
}

function dessiner(img: HTMLImageElement, taille: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = taille;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, taille, taille);
  return c;
}

/** Toutes les tenues dans une seule texture à couches : un même appel de dessin habille chacun différemment. */
export async function chargerTenues(taille: number): Promise<THREE.DataArrayTexture> {
  const n = sommaire.tenues.length;
  const pas = taille * taille * 4;
  const pixels = new Uint8Array(pas * n);
  await Promise.all(sommaire.tenues.map(async (_, i) => {
    const c = dessiner(await image(i), taille);
    pixels.set(c.getContext('2d')!.getImageData(0, 0, taille, taille).data, i * pas);
  }));
  const t = new THREE.DataArrayTexture(pixels, taille, taille, n);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Une seule tenue, en texture ordinaire. */
export async function chargerTenue(i: number): Promise<THREE.Texture> {
  const t = new THREE.Texture(await image(i));
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
