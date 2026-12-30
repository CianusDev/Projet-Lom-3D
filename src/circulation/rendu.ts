/** Dessine la circulation : une carrosserie et deux sortes de roues par appel, et les gens par la foule. */
import * as THREE from 'three';
import { TEMPS } from '../monde/materiaux';
import { hauteurEn } from '../monde/plan';
import { textureOmbre } from '../monde/textures';
import { TENUES, type NomModele } from '../personnages/donnees';
import type { Foule, Personne } from '../personnages/foule';
import { FORMES, formeRoue, formeRoueFine, ROUES } from './formes';
import { GABARITS, SORTES, type Sorte, type Vehicule } from './trafic';

export const CAPACITE = 40;
/** Teintes inventées, plutôt passées par le soleil ; la vraie couleur des taxis de Lomé reste à vérifier. */
const TEINTES: Record<Sorte, number[]> = {
  zem: [0xa3191d, 0x1d2a63, 0x15171a, 0x8c1a1c, 0x1f5a3a, 0xb23a16],
  tricycle: [0x1f4f9a, 0xa3221e, 0x2c6b3d],
  berline: [0xd9a514, 0xd9a514, 0xc9ccce, 0x7d1f22, 0x2b3c58, 0x9aa0a3, 0xe6e3da, 0x3c4a44],
  break: [0xe4e2da, 0x23272b, 0x8f9598, 0x5b2226, 0x31465f, 0x6c6a55],
  camionnette: [0xe2dfd6, 0x2c4c78, 0x8a2a24, 0x5f6b52],
  minibus: [0xe4e0d2, 0xd8d3c2, 0x3f6f8f, 0xb9b28f],
};
const CONDUCTEURS: NomModele[] = ['conducteur', 'homme', 'conducteur', 'casquette', 'homme', 'conducteur', 'casquette'];
const PASSAGERS: NomModele[] = ['jeune', 'homme', 'jeune', 'casquette'];

function materiau(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNuit = TEMPS.nuit;
    s.uniforms.uMouille = TEMPS.mouille;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 fiche; attribute float freine; varying vec4 vFiche; varying float vFreine;')
      .replace('#include <color_vertex>', `vColor = vec4(color, 1.);
        #ifdef USE_INSTANCING_COLOR
        vColor.rgb *= mix(vec3(1.), instanceColor.rgb, fiche.x);
        #endif
        vFiche = fiche; vFreine = freine;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNuit; uniform float uMouille; varying vec4 vFiche; varying float vFreine;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.95, .12, clamp(vFiche.w + uMouille * .2, 0., 1.));')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * (vFiche.y * uNuit + vFiche.z * vFreine);');
  };
  m.customProgramCacheKey = () => 'vehicule';
  return m;
}

interface Cavalier { p: Personne; pris: Vehicule | null; passager: boolean }

export class RenduTrafic {
  readonly racine = new THREE.Group();
  private readonly caisses = {} as Record<Sorte, THREE.InstancedMesh>;
  private readonly roues: THREE.InstancedMesh;
  private readonly rouesFines: THREE.InstancedMesh;
  private readonly ombres: THREE.InstancedMesh;
  private readonly faisceaux: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** Éclat des phares et des feux arrière, la nuit. */
  private readonly eclats: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private cavaliers: Cavalier[] = [];
  private readonly sieges = new Map<Vehicule, Cavalier[]>();
  private readonly m = new THREE.Matrix4();
  private readonly n = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly p = new THREE.Vector3();
  private readonly t = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const mat = materiau();
    const lot = (g: THREE.BufferGeometry, n: number) => {
      g.setAttribute('freine', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
      const x = new THREE.InstancedMesh(g, mat, n);
      x.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      x.castShadow = x.receiveShadow = true;
      x.frustumCulled = false;
      x.count = 0;
      this.racine.add(x);
      return x;
    };
    for (const s of SORTES) {
      this.caisses[s] = lot(FORMES[s](), CAPACITE);
      // Créé d'avance : la couleur par véhicule fait partie du programme de la carte graphique.
      this.caisses[s].setColorAt(0, this.c.set(0xffffff));
    }
    this.roues = lot(formeRoue(), CAPACITE * 4);
    this.rouesFines = lot(formeRoueFine(), CAPACITE * 3);
    const couche = (map: THREE.Texture, options: THREE.MeshBasicMaterialParameters) => {
      const x = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16, ...options }), CAPACITE);
      x.frustumCulled = false;
      x.renderOrder = 6;
      x.count = 0;
      this.racine.add(x);
      return x;
    };
    this.ombres = couche(textureOmbre(), { opacity: 0.95 });
    // Lueur des phares sur la route : bien moins coûteuse que de vraies lumières.
    this.faisceaux = couche(textureFaisceau(), { color: 0xffe2b0, blending: THREE.AdditiveBlending });
    this.faisceaux.renderOrder = 7;
    const g = new THREE.BufferGeometry();
    for (const a of ['position', 'color']) g.setAttribute(a, new THREE.BufferAttribute(new Float32Array(CAPACITE * 12), 3).setUsage(THREE.DynamicDrawUsage));
    this.eclats = new THREE.Points(g, new THREE.PointsMaterial({ map: textureEclat(), size: 1.5, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.eclats.frustumCulled = false;
    this.eclats.renderOrder = 9;
    this.racine.add(this.eclats);
    scene.add(this.racine);
  }

  /** Prépare les conducteurs et passagers des deux-roues, une fois les personnages chargés. */
  private asseoir(foule: Foule): void {
    const ajouter = (modele: NomModele, i: number, passager: boolean) => {
      const choix = TENUES[modele];
      const femme = modele === 'jeune';
      const p = foule.ajouter({
        modele, tenue: choix[(i * 5 + (i >> 2)) % choix.length]!, x: 0, z: 0, cap: 0, visible: false, porte: true,
        clip: passager ? (femme ? 'f.passager' : 'h.passager') : 'h.conduit',
      });
      this.cavaliers.push({ p, pris: null, passager });
    };
    for (let i = 0; i < 34; i++) ajouter(CONDUCTEURS[i % CONDUCTEURS.length]!, i, false);
    for (let i = 0; i < 18; i++) ajouter(PASSAGERS[i % PASSAGERS.length]!, i, true);
  }

  poser(vehicules: readonly Vehicule[], foule: Foule | null, camera: THREE.Vector3, nuit: number): void {
    if (foule && !this.cavaliers.length) this.asseoir(foule);
    for (const x of [...Object.values(this.caisses), this.roues, this.rouesFines]) x.count = 0;
    let n = 0, e = 0;
    const presents = new Set(vehicules);
    for (const [v, gens] of this.sieges) if (!presents.has(v)) {
      for (const c of gens) { c.pris = null; c.p.visible = false; }
      this.sieges.delete(v);
    }
    for (const v of vehicules) {
      if (n >= CAPACITE) break;
      const g = GABARITS[v.sorte], deux = v.sorte === 'zem';
      const fx = -Math.sin(v.cap), fz = -Math.cos(v.cap);
      const loin = Math.hypot(v.x - camera.x, v.z - camera.z);
      const b = g.longueur * 0.3;
      // De loin, le relief de la route ne se voit pas.
      const ha = loin < 45 ? hauteurEn(v.x + fx * b, v.z + fz * b) : 0, hr = loin < 45 ? hauteurEn(v.x - fx * b, v.z - fz * b) : 0;
      const y = Math.max(-0.05, (ha + hr) / 2);
      const plonge = Math.max(-0.035, Math.min(0.025, v.acceleration * 0.007));
      this.e.set(Math.atan2(ha - hr, 2 * b) + plonge, v.cap, v.inclinaison);
      this.q.setFromEuler(this.e);
      this.m.compose(this.p.set(v.x, y, v.z), this.q, this.t.set(1, 1, 1));
      const caisse = this.caisses[v.sorte], i = caisse.count++;
      caisse.setMatrixAt(i, this.m);
      const teintes = TEINTES[v.sorte];
      caisse.setColorAt(i, this.c.set(teintes[(v.rang * 7) % teintes.length]!));
      (caisse.geometry.attributes.freine as THREE.InstancedBufferAttribute).setX(i, v.freine ? 1 : 0);

      for (const r of ROUES[v.sorte]) {
        const lot = deux || v.sorte === 'tricycle' ? this.rouesFines : this.roues;
        this.e.set(-v.roule / r.r, r.braque ? v.braquage : 0, 0);
        this.n.compose(this.p.set(r.x, r.r, r.z), this.q.setFromEuler(this.e), this.t.set(r.l, r.r, r.r));
        lot.setMatrixAt(lot.count++, this.n.premultiply(this.m));
      }
      this.n.makeRotationY(v.cap).scale(this.t.set(g.largeur * 1.6, 1, g.longueur * 1.3)).setPosition(v.x, 0.02, v.z);
      this.ombres.setMatrixAt(n, this.n);
      const d = g.longueur / 2 + 3.6;
      this.n.makeRotationY(v.cap).scale(this.t.set(deux ? 3.2 : 4.6, 1, 7.4)).setPosition(v.x + fx * d, 0.03, v.z + fz * d);
      this.faisceaux.setMatrixAt(n, this.n);
      n++;
      if (nuit > 0.02 && loin < 110) for (const [cote, long, avant] of deux ? [[0, -0.66, 1], [0, 0.98, 0]] as const : [[1, -0.5, 1], [-1, -0.5, 1], [1, 0.51, 0], [-1, 0.51, 0]] as const) {
        const f = this.p.set(cote * (g.largeur / 2 - 0.2), deux ? 0.88 - 0.14 * (1 - avant) : 0.82, deux ? long : long * g.longueur).applyMatrix4(this.m);
        // Un phare n'éblouit que de face, un feu ne se voit que de dos.
        const face = ((camera.x - v.x) * fx + (camera.z - v.z) * fz) / Math.max(1, loin) * (avant ? 1 : -1);
        const k = nuit * Math.max(0, face) ** 0.7 * (avant ? 1 : v.freine ? 0.75 : 0.28);
        if (k < 0.01) continue;
        this.eclats.geometry.attributes.position!.setXYZ(e, f.x, f.y, f.z);
        this.eclats.geometry.attributes.color!.setXYZ(e++, k, avant ? k * 0.88 : k * 0.06, avant ? k * 0.62 : k * 0.03);
      }
      if (deux || v.sorte === 'tricycle') this.cavaler(v, y);
    }
    for (const x of [...Object.values(this.caisses), this.roues, this.rouesFines]) {
      x.visible = x.count > 0;
      if (!x.count) continue;
      x.instanceMatrix.needsUpdate = true;
      x.geometry.attributes.freine!.needsUpdate = true;
      if (x.instanceColor) x.instanceColor.needsUpdate = true;
    }
    this.eclats.visible = e > 0;
    this.eclats.geometry.setDrawRange(0, e);
    for (const a of ['position', 'color']) this.eclats.geometry.attributes[a]!.needsUpdate = true;
    this.ombres.count = n;
    this.ombres.instanceMatrix.needsUpdate = true;
    this.faisceaux.visible = nuit > 0.02;
    this.faisceaux.count = n;
    this.faisceaux.material.opacity = nuit * 0.55;
    this.faisceaux.instanceMatrix.needsUpdate = true;
  }

  private cavaler(v: Vehicule, y: number): void {
    let gens = this.sieges.get(v);
    if (!gens) {
      if (!this.cavaliers.length) return;
      gens = [];
      for (const passager of v.passager && v.sorte === 'zem' ? [false, true] : [false]) {
        const libres = this.cavaliers.filter((c) => !c.pris && c.passager === passager);
        const c = libres[v.rang % Math.max(1, libres.length)];
        if (!c) continue;
        c.pris = v;
        gens.push(c);
      }
      this.sieges.set(v, gens);
    }
    // Sur le tricycle, la selle est plus en avant que sur la moto.
    const avance = v.sorte === 'tricycle' ? 0.5 : 0;
    for (const { p } of gens) {
      p.visible = true;
      p.x = v.x - Math.sin(v.cap) * avance;
      p.z = v.z - Math.cos(v.cap) * avance;
      p.y = y;
      p.cap = v.cap;
      p.roulis = v.inclinaison;
    }
  }
}

function textureEclat(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [t, v] of [[0, 255], [0.08, 220], [0.2, 80], [0.5, 22], [1, 0]] as const) g.addColorStop(t, `rgb(${v},${v},${v})`);
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function textureFaisceau(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const x = c.getContext('2d')!;
  const image = x.createImageData(64, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) {
    const t = 1 - j / 127; // 0 près du véhicule, 1 au loin
    const u = Math.abs(i - 31.5) / 32 / (0.35 + 0.6 * t);
    const v = 255 * Math.max(0, 1 - u * u) ** 2 * Math.min(1, t * 8) * (1 - t) ** 1.4;
    image.data.set([v, v, v, 255], (j * 64 + i) * 4);
  }
  x.putImageData(image, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
