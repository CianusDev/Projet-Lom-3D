import * as THREE from 'three';

/** Générateur pseudo-aléatoire reproductible : la rue est la même à chaque partie. */
export function hasard(graine: number): () => number {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const choisir = <T,>(r: () => number, liste: readonly T[]): T => liste[Math.floor(r() * liste.length)]!;

export function toile(l: number, h: number, dessin: (c: CanvasRenderingContext2D) => void, repeter = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = l;
  canvas.height = h;
  dessin(canvas.getContext('2d', { willReadFrequently: true })!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeter) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const v = new THREE.Vector3();
const nm = new THREE.Matrix3();

/** Assemble beaucoup de petites pièces en une seule géométrie, donc un seul appel de dessin. */
export class Lot {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private ecl: number[] = [];
  /** Lueur nocturne des prochaines pièces ajoutées, voir materiaux.ts. */
  eclat = 0;
  matrice = new THREE.Matrix4();

  /** Boîte centrée en (x, y, z). `bas` colore les sommets du bas, pour un dégradé de poussière. */
  boite(x: number, y: number, z: number, l: number, h: number, p: number, couleur: THREE.ColorRepresentation, bas = couleur, rx = 0): void {
    const g = new THREE.BoxGeometry(l, h, p);
    const uv = g.attributes.uv!;
    // Ordre des faces : +x -x +y -y +z -z. Textures à l'échelle : 4 m par motif.
    for (let i = 0; i < 24; i++) {
      const f = i >> 2;
      uv.setXY(i, (uv.getX(i) * (f < 2 ? p : l) + x) / 4, (uv.getY(i) * (f === 2 || f === 3 ? p : h) + y) / 4);
    }
    const m = new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z);
    this.ajouter(g, m, couleur, bas);
  }

  ajouter(g: THREE.BufferGeometry, locale: THREE.Matrix4, couleur: THREE.ColorRepresentation, bas = couleur): void {
    const m = new THREE.Matrix4().multiplyMatrices(this.matrice, locale);
    nm.getNormalMatrix(m);
    const base = this.pos.length / 3;
    const p = g.attributes.position!;
    const n = g.attributes.normal!;
    const u = g.attributes.uv;
    const haut = new THREE.Color(couleur);
    const pied = new THREE.Color(bas);
    for (let i = 0; i < p.count; i++) {
      const c = p.getY(i) < 0 ? pied : haut;
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
      this.col.push(c.r, c.g, c.b);
      this.ecl.push(this.eclat);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    g.dispose();
  }

  geometrie(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('eclat', new THREE.Float32BufferAttribute(this.ecl, 1));
    g.setIndex(this.idx);
    return g;
  }
}
