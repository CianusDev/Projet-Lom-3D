/**
 * Chargement du décor par morceaux : la ville est découpée en carrés de 48 m, fabriqués à l'approche
 * du joueur, un peu à chaque image, puis libérés quand il s'éloigne. Au-delà, voir lointain.ts.
 */
import * as THREE from 'three';
import { ZONE } from './plan';

export const COTE = 48;
const NI = Math.ceil((ZONE.x1 - ZONE.x0) / COTE), NJ = Math.ceil((ZONE.z1 - ZONE.z0) / COTE);

export interface Morceau {
  cle: number;
  /** Coin nord-ouest, en mètres. */
  x0: number;
  z0: number;
  /** `de` et `a` : distances entre lesquelles l'objet se dessine. `propre` : géométrie à libérer avec le morceau. */
  ajouter(objet: THREE.Object3D, de?: number, a?: number, propre?: boolean): void;
}
/** Une fabrique peut rendre la main entre deux étapes, pour ne jamais bloquer l'image. */
export type Fabrique = (m: Morceau) => Generator<void> | void;

interface Etat { groupe: THREE.Group; i: number; j: number; suite: Generator<void>; pret: boolean }

export const morceauEn = (x: number, z: number) =>
  Math.min(NJ - 1, Math.max(0, Math.floor((z - ZONE.z0) / COTE))) * NI + Math.min(NI - 1, Math.max(0, Math.floor((x - ZONE.x0) / COTE)));

/** Range une liste par morceau. */
export function parMorceau<T extends { x: number; z: number }>(liste: readonly T[]): Map<number, T[]> {
  const m = new Map<number, T[]>();
  for (const t of liste) {
    const k = morceauEn(t.x, t.z), l = m.get(k);
    if (l) l.push(t);
    else m.set(k, [t]);
  }
  return m;
}

export class Troncons {
  readonly racine = new THREE.Group();
  /** Rayon des morceaux détaillés, en mètres. */
  portee = 150;
  private readonly fabriques: Fabrique[] = [];
  private readonly etats = new Map<number, Etat>();
  private file: number[] = [];
  private repere = { x: NaN, z: NaN, portee: 0 };

  /** Carte des morceaux prêts, lue par le décor lointain pour s'effacer. */
  readonly masque: THREE.DataTexture;

  constructor() {
    this.masque = new THREE.DataTexture(new Uint8Array(NI * NJ * 4), NI, NJ, THREE.RGBAFormat);
    this.masque.needsUpdate = true;
  }

  fabriquer(f: Fabrique): void {
    this.fabriques.push(f);
  }

  /** Objets répétés : une instance par élément, un lot par morceau. */
  instances<T extends { x: number; z: number }>(
    liste: readonly T[], forme: THREE.BufferGeometry, materiau: THREE.Material,
    pose: (t: T) => THREE.Matrix4, regler?: (m: THREE.InstancedMesh, ici: T[]) => void, de = 0, a = Infinity,
  ): void {
    const parCle = parMorceau(liste);
    this.fabriquer((morceau) => {
      const ici = parCle.get(morceau.cle);
      if (!ici) return;
      const m = new THREE.InstancedMesh(forme, materiau, ici.length);
      ici.forEach((t, i) => m.setMatrixAt(i, pose(t)));
      m.computeBoundingSphere();
      regler?.(m, ici);
      morceau.ajouter(m, de, a, false);
    });
  }

  /**
   * Objets variés mais peu nombreux : tous ceux d'un morceau sont soudés en une seule géométrie,
   * donc un seul appel de dessin, quel que soit le nombre de formes.
   */
  fondre<T extends { x: number; z: number }>(
    liste: readonly T[], forme: (t: T) => THREE.BufferGeometry, materiau: THREE.Material, pose: (t: T) => THREE.Matrix4, de = 0, a = Infinity,
  ): void {
    const parCle = parMorceau(liste);
    this.fabriquer(function* (morceau) {
      const ici = parCle.get(morceau.cle);
      if (!ici) return;
      const formes = ici.map(forme);
      const n = formes.reduce((s, g) => s + g.attributes.position!.count, 0), t = formes.reduce((s, g) => s + g.index!.count, 0);
      const noms = ['position', 'normal', 'uv', 'color', 'aspect'] as const, tailles = [3, 3, 2, 3, 2];
      const sortie = tailles.map((k) => new Float32Array(n * k)), index = new Uint32Array(t);
      let v = 0, i = 0;
      for (const [k, g] of formes.entries()) {
        const e = pose(ici[k]!).elements, nb = g.attributes.position!.count;
        noms.forEach((nom, q) => {
          const src = g.attributes[nom]!.array as Float32Array, dst = sortie[q]!, o = v * tailles[q]!;
          if (q > 1) return dst.set(src, o);
          for (let s = 0; s < src.length; s += 3) {
            const x = src[s]!, y = src[s + 1]!, z = src[s + 2]!;
            for (let c = 0; c < 3; c++) dst[o + s + c] = e[c]! * x + e[4 + c]! * y + e[8 + c]! * z + (q ? 0 : e[12 + c]!);
          }
        });
        const src = g.index!.array;
        for (let s = 0; s < src.length; s++) index[i + s] = src[s]! + v;
        i += src.length;
        v += nb;
        if (k % 4 === 3) yield;
      }
      const g = new THREE.BufferGeometry();
      noms.forEach((nom, q) => g.setAttribute(nom, new THREE.BufferAttribute(sortie[q]!, tailles[q]!)));
      g.setIndex(new THREE.BufferAttribute(index, 1));
      const mesh = new THREE.Mesh(g, materiau);
      ombres(mesh);
      morceau.ajouter(mesh, de, a);
    });
  }

  private commencer(cle: number): Etat {
    const i = cle % NI, j = Math.floor(cle / NI);
    const groupe = new THREE.Group();
    const morceau: Morceau = {
      cle, x0: ZONE.x0 + i * COTE, z0: ZONE.z0 + j * COTE,
      ajouter: (o, de = 0, a = Infinity, propre = true) => {
        o.userData = { de, a, propre };
        groupe.add(o);
      },
    };
    const { fabriques } = this;
    const suite = (function* () {
      for (const f of fabriques) {
        const g = f(morceau);
        if (g) yield* g;
        yield;
      }
    })();
    return { groupe, i, j, suite, pret: false };
  }

  private distance(i: number, j: number, x: number, z: number): number {
    const dx = Math.abs(ZONE.x0 + (i + 0.5) * COTE - x) - COTE / 2, dz = Math.abs(ZONE.z0 + (j + 0.5) * COTE - z) - COTE / 2;
    return Math.hypot(Math.max(0, dx), Math.max(0, dz));
  }

  private marquer(cle: number, pret: boolean): void {
    (this.masque.image.data as Uint8Array)[cle * 4] = pret ? 255 : 0;
    this.masque.needsUpdate = true;
  }

  /** `budget` : temps de fabrication permis pour cette image, en millisecondes. */
  avancer(x: number, z: number, budget = 3): void {
    if (!(Math.hypot(x - this.repere.x, z - this.repere.z) < 6) || this.repere.portee !== this.portee) {
      this.repere = { x, z, portee: this.portee };
      const voulus: [number, number][] = [];
      for (let j = 0; j < NJ; j++) for (let i = 0; i < NI; i++) {
        const d = this.distance(i, j, x, z), cle = j * NI + i;
        if (d < this.portee && !this.etats.get(cle)?.pret) voulus.push([d, cle]);
      }
      this.file = voulus.sort((a, b) => a[0] - b[0]).map((v) => v[1]);
      for (const [cle, e] of this.etats) if (this.distance(e.i, e.j, x, z) > this.portee + COTE) this.liberer(cle, e);
    }
    const fin = performance.now() + budget;
    while (this.file.length && performance.now() < fin) {
      const cle = this.file[0]!;
      let e = this.etats.get(cle);
      if (!e) this.etats.set(cle, (e = this.commencer(cle)));
      let fini = false;
      while (!fini && performance.now() < fin) fini = e.suite.next().done!;
      if (!fini) break;
      e.pret = true;
      this.racine.add(e.groupe);
      this.marquer(cle, true);
      this.file.shift();
    }
    for (const e of this.etats.values()) {
      if (!e.pret) continue;
      const d = this.distance(e.i, e.j, x, z);
      for (const o of e.groupe.children) o.visible = d >= o.userData.de && d < o.userData.a;
    }
  }

  private liberer(cle: number, e: Etat): void {
    this.racine.remove(e.groupe);
    for (const o of e.groupe.children) {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      else if (o.userData.propre) (o as THREE.Mesh).geometry.dispose();
    }
    this.etats.delete(cle);
    if (e.pret) this.marquer(cle, false);
  }
}

export const ombres = (m: THREE.Mesh) => {
  m.castShadow = m.receiveShadow = true;
};
