/** Le conducteur du zémidjan : un vrai personnage, dont les mains et les pieds suivent la moto. */
import * as THREE from 'three';
import { ECHELLE_POS, imageDe, OS, PARENTS, REPOS, type Donnees } from './donnees';
import { FORME_PARS, SOMMET_COULEUR, type Foule } from './foule';
import { composer } from './garderobe';
import { COULEUR_PARS } from './tissus';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const O = REPOS.h.map((p) => V(...p));
const N = Object.fromEntries(OS.map((n, i) => [n, i])) as Record<string, number>;
const X = V(1, 0, 0);

/** Repère dont le premier axe est `d` et le deuxième le plus proche de `s`. */
function repere(d: THREE.Vector3, s: THREE.Vector3): THREE.Quaternion {
  const a = d.clone().normalize();
  const b = s.clone().addScaledVector(a, -s.dot(a)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b, a.clone().cross(b)));
}

/** Rotation qui amène (direction, côté) du repos vers la pose voulue. */
const amener = (d: THREE.Vector3, s: THREE.Vector3, d0: THREE.Vector3, s0: THREE.Vector3) => repere(d, s).multiply(repere(d0, s0).invert());

/** Du repère de la moto (avant = -z) à celui du personnage (avant = +z). */
const versPersonnage = (v: THREE.Vector3) => V(-v.x, v.y, -v.z);

export interface PoseConducteur {
  /** Centre des poignées, repère de la moto : gauche puis droite. */
  poignees: [THREE.Vector3, THREE.Vector3];
  /** Rotation du guidon autour de la verticale. */
  guidon: number;
  /** 0 = pied gauche sur le repose-pied, 1 = pied au sol. */
  appui: number;
  /** Regard : tourné à gauche si positif, et inclinaison. */
  regard: number;
  penche: number;
  teteVisible: boolean;
}

export class Conducteur {
  readonly racine = new THREE.Group();
  private readonly os: THREE.Bone[];
  private readonly rot = OS.map(() => new THREE.Quaternion());
  private readonly pos = OS.map(() => new THREE.Vector3());

  /** `foule` prête ses étoffes : le conducteur à pied et sur la moto porte exactement la même tenue. */
  constructor(donnees: Donnees, foule: Foule, tenue = 0) {
    const allure = composer('conducteur', tenue);
    this.os = OS.map(() => new THREE.Bone());
    const squelette = new THREE.Skeleton(this.os, OS.map(() => new THREE.Matrix4()));
    const matiere = new THREE.MeshStandardMaterial({ roughness: 0.82 });
    matiere.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, foule.couleurs);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 aCoul; attribute vec4 aCorps; attribute float aImage;\n${FORME_PARS}${SOMMET_COULEUR}`)
        .replace('#include <begin_vertex>', 'float matiere = floor(aCoul.a * 255. + .5); vec3 transformed = former(position, matiere, aCorps); vUvPiece = vec3(uv, aImage); vCoul = aCoul.rgb; vMatiere = matiere; vLook = aLook;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${COULEUR_PARS}`)
        .replace('#include <map_fragment>', 'diffuseColor.rgb *= couleurPiece();');
    };
    for (const { nom, accent } of allure.pieces) {
      const s = donnees.geometrie(nom, 2);
      // Une seule « instance » : les réglages de la personne valent pour tous les sommets.
      const g = new THREE.InstancedBufferGeometry();
      g.instanceCount = 1;
      g.setIndex(s.index);
      const p = s.attributes.position!;
      const pos = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = p.getComponent(i, k) * ECHELLE_POS;
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      for (const a of ['normal', 'uv', 'aCoul']) g.setAttribute(a, s.attributes[a]!);
      g.setAttribute('skinIndex', s.attributes.aOs!);
      g.setAttribute('skinWeight', s.attributes.aPoids!);
      const fixe = (nom: string, v: number[]) => g.setAttribute(nom, new THREE.InstancedBufferAttribute(new Float32Array(v), v.length));
      fixe('aLook', [allure.haut, allure.bas, accent, allure.teinte]);
      fixe('aCorps', [...allure.corps, allure.coiffe]);
      fixe('aImage', [imageDe(nom)]);
      const mesh = new THREE.SkinnedMesh(g, matiere);
      // Les os sont tous enfants directs de la racine : la hiérarchie est calculée dans `enchainer`.
      mesh.bind(squelette, new THREE.Matrix4());
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.racine.add(mesh);
    }
    this.racine.add(...this.os);
    this.racine.rotation.y = Math.PI;
  }

  private enchainer(i: number): void {
    const p = PARENTS[i]!;
    if (p >= 0) this.pos[i]!.copy(O[i]!).sub(O[p]!).applyQuaternion(this.rot[p]!).add(this.pos[p]!);
  }

  /** Place un membre en deux segments ; `s` est le côté où pointe le coude ou le genou. */
  private membre(a: number, b: number, c: number, cible: THREE.Vector3, s: THREE.Vector3, s0: THREE.Vector3): void {
    this.enchainer(a);
    const A = this.pos[a]!;
    const l1 = O[a]!.distanceTo(O[b]!), l2 = O[b]!.distanceTo(O[c]!);
    const v = cible.clone().sub(A);
    const d = Math.min(v.length(), l1 + l2 - 0.004);
    v.normalize();
    const cote = s.clone().addScaledVector(v, -s.dot(v)).normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const milieu = A.clone().addScaledVector(v, x).addScaledVector(cote, Math.sqrt(Math.max(0, l1 * l1 - x * x)));
    const bout = A.clone().addScaledVector(v, d);
    this.rot[a]!.copy(amener(milieu.clone().sub(A), cote, O[b]!.clone().sub(O[a]!), s0));
    this.rot[b]!.copy(amener(bout.sub(milieu), cote, O[c]!.clone().sub(O[b]!), s0));
    this.enchainer(b);
    this.enchainer(c);
  }

  poser(e: PoseConducteur): void {
    const axe = (nom: string, x: number, y = 0, z = 0) => {
      this.rot[N[nom]!]!.setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
      this.enchainer(N[nom]!);
    };
    // Assis, le dos un peu courbé vers le guidon.
    this.pos[0]!.set(0.035 * e.appui, 0.925 - 0.03 * e.appui, -0.235);
    axe('Pelvis', 0.02, 0, -0.05 * e.appui);
    axe('Spine', 0.1);
    axe('Spine1', 0.17, e.guidon * 0.15);
    axe('Spine2', 0.22, e.guidon * 0.25);
    axe('Neck', 0.24, e.regard * 0.4);
    axe('Head', 0.1, e.regard, e.penche);

    ([['L', 1], ['R', -1]] as const).forEach(([c, sens], i) => {
      const k = (n: string) => N[`${c} ${n}`]!;
      this.rot[k('Clavicle')]!.setFromEuler(new THREE.Euler(0.1, -sens * 0.22, 0));
      this.enchainer(k('Clavicle'));
      const poignee = versPersonnage(e.poignees[i]!);
      const poignet = poignee.clone().add(V(-sens * 0.012, 0.036, -0.082).applyAxisAngle(THREE.Object3D.DEFAULT_UP, e.guidon));
      this.membre(k('UpperArm'), k('Forearm'), k('Hand'), poignet, V(sens * 0.75, -0.65, -0.35), V(0, 0, -1));
      // Paume sur la poignée, doigts refermés autour.
      const doigts0 = O[k('Finger2')]!.clone().sub(O[k('Hand')]!);
      const paume0 = doigts0.clone().cross(V(0, 0, 1)).multiplyScalar(sens);
      const main = amener(V(sens * 0.12, -0.1, 1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, e.guidon), V(0, -1, -0.1), doigts0, paume0);
      this.rot[k('Hand')]!.copy(main);
      const plier = (n: string, a: number) => {
        this.rot[k(n)]!.setFromAxisAngle(X, a).multiply(main);
        this.enchainer(k(n));
      };
      plier('Finger0', 0.25);
      plier('Finger2', 1.0);
      plier('Finger21', 2.3);

      const sol = c === 'L' ? e.appui : 0;
      const cheville = V(sens * 0.185, 0.415, -0.2).lerp(V(0.3, 0.105, -0.06), sol);
      this.membre(k('Thigh'), k('Calf'), k('Foot'), cheville, V(sens * 0.32, 0.25, 1), V(0, 0, 1));
      this.rot[k('Foot')]!.setFromEuler(new THREE.Euler(0.1 * (1 - sol), sens * 0.12, 0, 'YXZ'));
      this.rot[k('Toe0')]!.copy(this.rot[k('Foot')]!);
      this.enchainer(k('Toe0'));
    });

    this.os.forEach((o, i) => {
      o.quaternion.copy(this.rot[i]!);
      o.position.copy(this.pos[i]!).sub(O[i]!.clone().applyQuaternion(this.rot[i]!));
      o.scale.setScalar(1);
    });
    if (!e.teteVisible) {
      const t = this.os[N.Head!]!;
      t.scale.setScalar(1e-4);
      t.position.copy(this.pos[N.Neck!]!);
    }
  }
}
