import * as THREE from 'three';

/** Générateur pseudo-aléatoire reproductible : la ville est la même à chaque partie. */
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
const c1 = new THREE.Color();
const c2 = new THREE.Color();

/** Faces d'une boîte : normale, puis les quatre coins (signes), dans le sens trigonométrique. */
const FACES: [number[], number[][]][] = [
  [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
  [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]],
  [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
  [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]],
  [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
  [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
];

/** Assemble beaucoup de petites pièces en une seule géométrie, donc un seul appel de dessin. */
export class Lot {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private ecl: number[] = [];
  matrice = new THREE.Matrix4();
  /** Lueur nocturne des prochaines pièces, voir materiaux.ts. */
  eclat = 0;
  /** Motif des prochaines pièces : 0 = uni, n = n lames par mètre, 30 + n = n ondes verticales par mètre, 50 + n = claustra de n trous par mètre, 100 = briques, 200 = vitre. */
  motif = 0;
  /** Nombre de faces dessinées par boîte : 5 omet le dos, 1 ne garde que la face avant. */
  faces = 6;

  get vide(): boolean {
    return this.idx.length === 0;
  }

  /** Boîte centrée en (x, y, z). `bas` colore les sommets du bas, pour un dégradé de poussière. */
  boite(x: number, y: number, z: number, l: number, h: number, p: number, couleur: THREE.ColorRepresentation, bas = couleur, rx = 0): void {
    const haut = c1.set(couleur), pied = c2.set(bas);
    const e = this.matrice.elements;
    const cr = Math.cos(rx), sr = Math.sin(rx);
    for (let f = 0; f < this.faces; f++) {
      const [n, coins] = FACES[f]!;
      const base = this.pos.length / 3;
      const ny = n[1]! * cr - n[2]! * sr, nz = n[1]! * sr + n[2]! * cr;
      const NX = e[0]! * n[0]! + e[4]! * ny + e[8]! * nz, NY = e[1]! * n[0]! + e[5]! * ny + e[9]! * nz, NZ = e[2]! * n[0]! + e[6]! * ny + e[10]! * nz;
      for (const s of coins) {
        const lx = (s[0]! * l) / 2, ly = (s[1]! * h) / 2, lz = (s[2]! * p) / 2;
        const X = x + lx, Y = y + ly * cr - lz * sr, Z = z + ly * sr + lz * cr;
        this.pos.push(e[0]! * X + e[4]! * Y + e[8]! * Z + e[12]!, e[1]! * X + e[5]! * Y + e[9]! * Z + e[13]!, e[2]! * X + e[6]! * Y + e[10]! * Z + e[14]!);
        this.nor.push(NX, NY, NZ);
        // Textures à l'échelle : 4 m par motif.
        this.uv.push((n[0] ? z + lz : x + lx) / 4, (n[1] ? z + lz : y + ly) / 4);
        const c = s[1]! < 0 ? pied : haut;
        this.col.push(c.r, c.g, c.b);
        this.ecl.push(this.eclat, this.motif);
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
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
      this.ecl.push(this.eclat, this.motif);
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
    g.setAttribute('aspect', new THREE.Float32BufferAttribute(this.ecl, 2));
    g.setIndex(this.idx);
    return g;
  }
}

export const deplacer = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
