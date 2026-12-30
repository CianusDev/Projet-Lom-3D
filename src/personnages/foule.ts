/**
 * Dessine beaucoup de personnages animés en peu d'appels : un par pièce (corps, tête, chapeau…) et par niveau de détail.
 * Les animations sont lues dans une texture par la carte graphique, sans calcul d'os sur le processeur.
 */
import * as THREE from 'three';
import { TEMPS } from '../monde/materiaux';
import { textureOmbre } from '../monde/textures';
import { ECHELLE_POS, imageDe, imagesDe, type Donnees, type NomClip, type NomPiece } from './donnees';
import { composer, type Allure, type NomModele } from './garderobe';
import { COULEUR_PARS, textureGammes, textureMotifs } from './tissus';

export interface Personne {
  modele: NomModele;
  /** N'importe quel entier : chaque numéro donne une autre allure, toujours la même. */
  tenue: number;
  /** Pièces, étoffes et corpulence, tirées du modèle et de la tenue. */
  allure: Allure;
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
  /** Vitesse de lecture des gestes : 1 = normale. */
  cadence: number;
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
/** Pièces trop petites pour être vues de loin ou pour que leur ombre compte. */
const PETITES = /\.(lunettes|ecouteurs|bandeau|sacoche|sacEpaule)$/;
const SANS_OMBRE = /\.(lunettes|ecouteurs|bandeau|sacoche|sacEpaule|casquette|calotte|foulard.*)$/;
const RANGS = { h: 0, f: 1, g: 2, p: 3 } as const;
/** Au-delà, on dessine le modèle léger, puis plus rien. */
const LOIN = { bas: [7, 45], moyen: [11, 65], eleve: [18, 95] } as const;

const SOMMET_PARS = /* glsl */ `
attribute vec4 aOs; attribute vec4 aPoids; attribute vec4 aAnim; attribute vec4 aCorps;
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

/** Corpulence, visage et cheveux, réglés sur le corps au repos, avant l'animation. */
export const FORME_PARS = /* glsl */ `
vec3 former(vec3 p, float matiere, vec4 corps) {
  float groupe = floor(corps.w / 4. + .01), coiffe = corps.w - 4. * groupe;
  if (groupe < 1.5) {
    // Cheveux rentrés sous le casque, le chapeau ou le foulard.
    if (matiere > .5 && matiere < 1.5 && coiffe > .5) {
      vec3 c = coiffe > 2.5 ? vec3(0., 1.6, -.055) : vec3(0., 1.7 - .075 * groupe, .01);
      vec3 v = p - c;
      float r = length(v), lim = coiffe > 2.5 ? .105 : coiffe > 1.5 ? .106 : .122;
      bool dessous = coiffe > 2.5 ? v.z < .07 && v.y > -.06 : v.y > (coiffe > 1.5 ? .02 : -.02);
      if (dessous && r > lim) p = c + v * (lim / r);
      // Sous le foulard, les cheveux longs se plaquent aussi contre la nuque.
      float q = length(p.xz - vec2(0., -.045));
      if (coiffe > 2.5 && p.y > 1.49 && p.y < 1.56 && p.z < .0 && q > .078) p.xz = vec2(0., -.045) + (p.xz - vec2(0., -.045)) * .078 / q;
    }
    float y = (p.y - 1.02) / .24, g = corps.x * exp(-y * y) * (1. - smoothstep(.22, .29, abs(p.x)));
    p.x *= 1. + .8 * g;
    p.z = (p.z + .02) * (1. + (p.z > -.02 ? 1.5 - .4 * groupe : .9) * g) - .02;
  }
  float cou = groupe < .5 ? 1.55 : groupe < 1.5 ? 1.485 : 1.2;
  float t = smoothstep(cou, cou + .06, p.y) * step(abs(p.x), .32);
  p = mix(p, vec3(p.x * corps.y * corps.z, cou + (p.y - cou) * corps.z, p.z * corps.z), t);
  return p;
}
`;

/** Ce que le sommet transmet au calcul de la couleur. */
export const SOMMET_COULEUR = 'attribute highp vec4 aLook; varying vec3 vUvPiece; varying vec3 vCoul; flat varying float vMatiere; flat varying highp vec4 vLook;\n';

export class Foule {
  readonly racine = new THREE.Group();
  readonly personnes: Personne[] = [];
  niveau: keyof typeof LOIN = 'moyen';
  /** Nombre de personnes dessinées à la dernière image. */
  dessinees = 0;
  private change = false;
  private readonly lots = new Map<NomPiece, [THREE.InstancedMesh, THREE.InstancedMesh]>();
  private readonly matieres: THREE.Material[] = [];
  private readonly ombres: THREE.InstancedMesh;
  private readonly uPeaux: { value: THREE.DataArrayTexture | null } = { value: null };
  /** Réglages de couleur, partagés avec le conducteur de la moto. */
  readonly couleurs: Record<string, THREE.IUniform>;
  private readonly vue = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly roulis = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly e = new THREE.Vector3();
  private readonly boule = new THREE.Sphere(new THREE.Vector3(), 1.25);

  constructor(private readonly donnees: Donnees, capaciteOmbres = 160) {
    this.couleurs = { uPeaux: this.uPeaux, uMotifs: { value: textureMotifs() }, uGammes: { value: textureGammes() }, uMouille: TEMPS.mouille };
    for (const pres of [true, false]) {
      const uniformes = { uAnimations: { value: donnees.animations }, ...this.couleurs };
      const m = new THREE.MeshLambertMaterial();
      const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      const o = new THREE.MeshDistanceMaterial();
      for (const x of [m, d, o] as THREE.Material[]) {
        x.defines = { ...x.defines, ...(pres ? { PRES: '' } : {}) };
        x.onBeforeCompile = (s) => {
          Object.assign(s.uniforms, uniformes);
          s.vertexShader = s.vertexShader
            .replace('#include <common>', `#include <common>\nattribute vec4 aCoul;\n${SOMMET_PARS}${FORME_PARS}${x === m ? SOMMET_COULEUR : ''}`)
            .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = mat3(peau()) * normal;')
            .replace('#include <begin_vertex>', `float matiere = floor(aCoul.a * 255. + .5); vec3 transformed = (peau() * vec4(former(position * ${ECHELLE_POS.toFixed(7)}, matiere, aCorps), 1.)).xyz;${x === m ? 'vUvPiece = vec3(uv, aAnim.w); vCoul = aCoul.rgb; vMatiere = matiere; vLook = aLook;' : ''}`);
          if (x === m) s.fragmentShader = s.fragmentShader
            .replace('#include <common>', `#include <common>\n${COULEUR_PARS}`)
            .replace('#include <map_fragment>', 'diffuseColor.rgb *= couleurPiece();');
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

  /** Remplace les images des pièces, par exemple quand la qualité change. */
  habiller(t: THREE.DataArrayTexture): void {
    this.uPeaux.value?.dispose();
    this.uPeaux.value = t;
  }

  ajouter(p: Pick<Personne, 'modele' | 'tenue' | 'x' | 'z' | 'cap' | 'clip'> & Partial<Personne>): Personne {
    const complete: Personne = { allure: composer(p.modele, p.tenue), y: 0, taille: 1, t: Math.random() * 10, visible: true, cadence: 1, ancienne: -1, fondu: 1, ...p };
    this.personnes.push(complete);
    this.change = true;
    return complete;
  }

  retirer(p: Personne): void {
    const i = this.personnes.indexOf(p);
    if (i >= 0) this.personnes.splice(i, 1);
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

  /** Donne une autre allure à quelqu'un, par exemple quand un passant réapparaît plus loin. */
  changer(p: Personne, modele: NomModele, tenue: number): void {
    p.modele = modele;
    p.tenue = tenue;
    p.allure = composer(modele, tenue);
    this.change = true;
  }

  /** Prévoit assez de place pour toutes les personnes qui portent cette pièce. */
  private agrandir(piece: NomPiece, besoin: number): void {
    let l = this.lots.get(piece);
    if (l && l[0].instanceMatrix.count >= besoin) return;
    if (l) for (const x of l) { this.racine.remove(x); x.geometry.dispose(); x.dispose(); }
    const place = Math.ceil(besoin * 1.5) + 2;
    l = [0, 1].map((n) => {
      // Une géométrie propre à ce lot : elle partage les sommets, mais porte ses attributs d'instance.
      const source = this.donnees.geometrie(piece, n ? 0 : 1);
      const g = new THREE.BufferGeometry();
      g.setIndex(source.index);
      for (const [nom, a] of Object.entries(source.attributes)) g.setAttribute(nom, a);
      for (const nom of ['aAnim', 'aLook', 'aCorps']) g.setAttribute(nom, new THREE.InstancedBufferAttribute(new Float32Array(place * 4), 4).setUsage(THREE.DynamicDrawUsage));
      const mesh = new THREE.InstancedMesh(g, this.matieres[n * 3], place);
      mesh.customDepthMaterial = this.matieres[n * 3 + 1];
      mesh.customDistanceMaterial = this.matieres[n * 3 + 2];
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = n === 0 && !SANS_OMBRE.test(piece);
      mesh.receiveShadow = true;
      mesh.count = 0;
      this.racine.add(mesh);
      return mesh;
    }) as [THREE.InstancedMesh, THREE.InstancedMesh];
    this.lots.set(piece, l);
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
      const besoins = new Map<NomPiece, number>();
      for (const p of this.personnes) for (const { nom } of p.allure.pieces) besoins.set(nom, (besoins.get(nom) ?? 0) + 1);
      for (const [nom, n] of besoins) this.agrandir(nom, n);
    }
    let ombres = 0;
    this.dessinees = 0;
    for (const p of this.personnes) {
      p.t += dt * p.cadence;
      p.fondu = Math.min(1, p.fondu + dt / FONDU);
      if (!p.visible) continue;
      const d = Math.hypot(p.x - camera.position.x, p.z - camera.position.z);
      if (d > (p.porte ? 140 : fin)) continue;
      this.boule.center.set(p.x, p.y + 1, p.z);
      // Tout près, on garde aussi ceux qui sont hors champ : leur ombre peut être visible.
      if (d > 6 && !this.vue.intersectsSphere(this.boule)) continue;
      const l = p.allure;
      this.m.compose(this.p.set(p.x, p.y, p.z), this.tourner(p), this.e.setScalar(p.taille * l.taille));
      const [a, b, f] = imagesDe(this.donnees.clips[p.clip], p.t);
      const enFondu = p.fondu < 1 && p.ancienne >= 0;
      const forme = l.coiffe + 4 * RANGS[p.clip[0] as keyof typeof RANGS];
      for (const { nom, accent } of l.pieces) {
        if (d > pres && PETITES.test(nom)) continue;
        const mesh = this.lots.get(nom)![d < pres ? 0 : 1];
        const i = mesh.count++;
        mesh.setMatrixAt(i, this.m);
        const { aAnim, aLook, aCorps } = mesh.geometry.attributes as Record<string, THREE.InstancedBufferAttribute>;
        if (enFondu) aAnim!.setXYZW(i, p.ancienne, a, p.fondu * p.fondu * (3 - 2 * p.fondu), imageDe(nom));
        else aAnim!.setXYZW(i, a, b, f, imageDe(nom));
        aLook!.setXYZW(i, l.haut, l.bas, accent, l.teinte);
        aCorps!.setXYZW(i, l.corps[0], l.corps[1], l.corps[2], forme);
      }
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
      for (const nom of ['aAnim', 'aLook', 'aCorps']) mesh.geometry.attributes[nom]!.needsUpdate = true;
    }
    this.ombres.count = ombres;
    this.ombres.instanceMatrix.needsUpdate = true;
  }
}
