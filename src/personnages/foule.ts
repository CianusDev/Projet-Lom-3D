/**
 * Dessine beaucoup de personnages animés en quelques appels : un par modèle et par niveau de détail.
 * Les animations sont lues dans une texture par la carte graphique, sans calcul d'os sur le processeur.
 */
import * as THREE from 'three';
import { TEMPS } from '../monde/materiaux';
import { textureOmbre } from '../monde/textures';
import { ECHELLE_POS, imagesDe, type Donnees, type NomClip, type NomModele } from './donnees';

export interface Personne {
  modele: NomModele;
  /** Couche de la texture des tenues. */
  tenue: number;
  x: number;
  y: number;
  z: number;
  /** Même convention que la moto : 0 regarde vers -z. */
  cap: number;
  taille: number;
  clip: NomClip;
  /** Secondes depuis le début du clip. */
  t: number;
  visible: boolean;
  /** Passage en douceur d'une animation à l'autre : ligne de départ et avancement. */
  ancienne: number;
  fondu: number;
  /** Inclinaison sur le côté, en radians, pour ceux qui roulent. */
  roulis?: number;
  /** Vrai sur un véhicule : visible d'aussi loin que lui, sans ombre ronde aux pieds. */
  porte?: boolean;
}

const AVANT = new THREE.Vector3(0, 0, 1);
const FONDU = 0.3;
/** Au-delà, on dessine le modèle léger, puis plus rien. */
const LOIN = { bas: [7, 45], moyen: [11, 65], eleve: [18, 95] } as const;

const SOMMET_PARS = /* glsl */ `
attribute vec4 aOs; attribute vec4 aPoids; attribute vec4 aAnim;
uniform highp sampler2D uAnimations;
mat4 osEn(int ligne, int o) {
  vec4 a = texelFetch(uAnimations, ivec2(o, ligne), 0), b = texelFetch(uAnimations, ivec2(o + 1, ligne), 0), c = texelFetch(uAnimations, ivec2(o + 2, ligne), 0);
  return mat4(a.x, b.x, c.x, 0., a.y, b.y, c.y, 0., a.z, b.z, c.z, 0., a.w, b.w, c.w, 1.);
}
mat4 osMele(float o) {
  int i = int(o + .5) * 3;
  return osEn(int(aAnim.x), i) * (1. - aAnim.z) + osEn(int(aAnim.y), i) * aAnim.z;
}
mat4 peau() {
  #ifdef PRES
  mat4 m = osMele(aOs.x) * aPoids.x;
  if (aPoids.y > 0.) m += osMele(aOs.y) * aPoids.y;
  if (aPoids.z > 0.) m += osMele(aOs.z) * aPoids.z;
  if (aPoids.w > 0.) m += osMele(aOs.w) * aPoids.w;
  return m;
  #else
  float s = aPoids.x + aPoids.y;
  mat4 m = osMele(aOs.x) * (aPoids.x / s);
  if (aPoids.y > 0.) m += osMele(aOs.y) * (aPoids.y / s);
  return m;
  #endif
}
`;

export class Foule {
  readonly racine = new THREE.Group();
  readonly personnes: Personne[] = [];
  niveau: keyof typeof LOIN = 'moyen';
  /** Nombre de personnes dessinées à la dernière image. */
  dessinees = 0;
  private change = false;
  private readonly lots = new Map<NomModele, [THREE.InstancedMesh, THREE.InstancedMesh]>();
  private readonly matieres: THREE.Material[] = [];
  private readonly ombres: THREE.InstancedMesh;
  private readonly uTenues: { value: THREE.DataArrayTexture | null } = { value: null };
  private readonly vue = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly roulis = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly e = new THREE.Vector3();
  private readonly boule = new THREE.Sphere(new THREE.Vector3(), 1.25);

  constructor(private readonly donnees: Donnees, capaciteOmbres = 160) {
    for (const pres of [true, false]) {
      const uniformes = { uAnimations: { value: donnees.animations }, uTenues: this.uTenues, uMouille: TEMPS.mouille };
      const m = new THREE.MeshLambertMaterial({ vertexColors: true });
      const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      const o = new THREE.MeshDistanceMaterial();
      for (const x of [m, d, o] as THREE.Material[]) {
        x.defines = { ...x.defines, ...(pres ? { PRES: '' } : {}) };
        x.onBeforeCompile = (s) => {
          Object.assign(s.uniforms, uniformes);
          s.vertexShader = s.vertexShader
            .replace('#include <common>', `#include <common>\n${SOMMET_PARS}${x === m ? 'varying vec3 vTenue;' : ''}`)
            .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = mat3(peau()) * normal;')
            .replace('#include <begin_vertex>', `vec3 transformed = (peau() * vec4(position * ${ECHELLE_POS.toFixed(7)}, 1.)).xyz;${x === m ? 'vTenue = vec3(uv, aAnim.w);' : ''}`);
          if (x === m) s.fragmentShader = s.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform mediump sampler2DArray uTenues; uniform float uMouille; varying vec3 vTenue;')
            .replace('#include <map_fragment>', 'diffuseColor.rgb *= texture(uTenues, vTenue).rgb * (1. - .16 * uMouille);');
        };
        x.customProgramCacheKey = () => `foule${x.type}${pres}`;
        this.matieres.push(x);
      }
    }
    this.ombres = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.85, 0.85).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: textureOmbre(), transparent: true, depthWrite: false, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 }),
      capaciteOmbres,
    );
    this.ombres.frustumCulled = false;
    this.ombres.renderOrder = 6;
    this.ombres.count = 0;
    this.racine.add(this.ombres);
  }

  /** Remplace la texture des tenues, par exemple quand la qualité change. */
  habiller(t: THREE.DataArrayTexture): void {
    this.uTenues.value?.dispose();
    this.uTenues.value = t;
  }

  ajouter(p: Pick<Personne, 'modele' | 'tenue' | 'x' | 'z' | 'cap' | 'clip'> & Partial<Personne>): Personne {
    const complete: Personne = { y: 0, taille: 1, t: Math.random() * 10, visible: true, ancienne: -1, fondu: 1, ...p };
    this.personnes.push(complete);
    this.change = true;
    return complete;
  }

  /** Change d'animation avec un court fondu. */
  jouer(p: Personne, clip: NomClip): void {
    if (p.clip === clip) return;
    p.ancienne = imagesDe(this.donnees.clips[p.clip], p.t)[0];
    p.fondu = 0;
    p.clip = clip;
    p.t = 0;
  }

  /** Vrai quand un geste joué une seule fois est arrivé au bout. */
  fini(p: Personne): boolean {
    const c = this.donnees.clips[p.clip];
    return c.unique && p.t >= c.duree;
  }

  duree(clip: NomClip): number {
    return this.donnees.clips[clip].duree;
  }

  vitesse(clip: NomClip): number {
    return this.donnees.clips[clip].vitesse;
  }

  /** Prévoit assez de place pour toutes les personnes de ce modèle. */
  private agrandir(modele: NomModele): void {
    let l = this.lots.get(modele);
    const besoin = this.personnes.reduce((n, p) => n + Number(p.modele === modele), 0);
    if (l && l[0].instanceMatrix.count >= besoin) return;
    if (l) for (const x of l) { this.racine.remove(x); x.geometry.dispose(); x.dispose(); }
    l = [0, 1].map((n) => {
      // Une géométrie propre à ce lot : elle partage les sommets, mais porte ses attributs d'instance.
      const source = this.donnees.geometrie(modele, n as 0 | 1);
      const g = new THREE.BufferGeometry();
      g.setIndex(source.index);
      for (const [nom, a] of Object.entries(source.attributes)) g.setAttribute(nom, a);
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(besoin * 4), 4);
      anim.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aAnim', anim);
      const mesh = new THREE.InstancedMesh(g, this.matieres[n * 3], besoin);
      mesh.customDepthMaterial = this.matieres[n * 3 + 1];
      mesh.customDistanceMaterial = this.matieres[n * 3 + 2];
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = n === 0;
      mesh.receiveShadow = true;
      this.racine.add(mesh);
      return mesh;
    }) as [THREE.InstancedMesh, THREE.InstancedMesh];
    this.lots.set(modele, l);
  }

  private tourner(p: Personne): THREE.Quaternion {
    this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, p.cap + Math.PI);
    return p.roulis ? this.q.multiply(this.roulis.setFromAxisAngle(AVANT, -p.roulis)) : this.q;
  }

  avancer(dt: number, camera: THREE.PerspectiveCamera): void {
    camera.updateMatrixWorld();
    this.vue.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const [pres, fin] = LOIN[this.niveau];
    for (const l of this.lots.values()) l[0].count = l[1].count = 0;
    if (this.change) {
      this.change = false;
      for (const modele of new Set(this.personnes.map((p) => p.modele))) this.agrandir(modele);
    }
    let ombres = 0;
    this.dessinees = 0;
    for (const p of this.personnes) {
      p.t += dt;
      p.fondu = Math.min(1, p.fondu + dt / FONDU);
      if (!p.visible) continue;
      const d = Math.hypot(p.x - camera.position.x, p.z - camera.position.z);
      if (d > (p.porte ? 140 : fin)) continue;
      this.boule.center.set(p.x, p.y + 1, p.z);
      // Tout près, on garde aussi ceux qui sont hors champ : leur ombre peut être visible.
      if (d > 6 && !this.vue.intersectsSphere(this.boule)) continue;
      const mesh = this.lots.get(p.modele)![d < pres ? 0 : 1];
      const i = mesh.count++;
      this.m.compose(this.p.set(p.x, p.y, p.z), this.tourner(p), this.e.setScalar(p.taille));
      mesh.setMatrixAt(i, this.m);
      const [a, b, f] = imagesDe(this.donnees.clips[p.clip], p.t);
      const anim = mesh.geometry.attributes.aAnim as THREE.InstancedBufferAttribute;
      if (p.fondu < 1 && p.ancienne >= 0) anim.setXYZW(i, p.ancienne, a, p.fondu * p.fondu * (3 - 2 * p.fondu), p.tenue);
      else anim.setXYZW(i, a, b, f, p.tenue);
      if (!p.porte && ombres < this.ombres.instanceMatrix.count && d < 40) {
        this.m.makeTranslation(p.x, p.y + 0.015, p.z);
        this.ombres.setMatrixAt(ombres++, this.m);
      }
      this.dessinees++;
    }
    for (const l of this.lots.values()) for (const mesh of l) {
      mesh.visible = mesh.count > 0;
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.geometry.attributes.aAnim!.needsUpdate = true;
    }
    this.ombres.count = ombres;
    this.ombres.instanceMatrix.needsUpdate = true;
  }
}
