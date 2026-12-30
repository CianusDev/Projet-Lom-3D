/** Dessine la circulation : une carrosserie et deux sortes de roues par appel, et les gens par la foule. */
import * as THREE from 'three';
import { TEMPS } from '../monde/materiaux';
import { hasard } from '../outils';
import { hauteurEn } from '../monde/plan';
import { textureOmbre } from '../monde/textures';
import { groupe, type NomModele } from '../personnages/garderobe';
import type { Foule, Personne } from '../personnages/foule';
import { fabriquer, formeRoue, formeRoueFine, ROUES, VOLANT, type Plaque } from './formes';
import { GABARITS, SORTES, type Sorte, type Vehicule } from './trafic';

export const CAPACITE = 40;
/** Teintes inventées, plutôt passées par le soleil ; la vraie couleur des taxis de Lomé reste à vérifier. */
const TEINTES: Record<Sorte, number[]> = {
  zem: [0xa3191d, 0x1d2a63, 0x15171a, 0x8c1a1c, 0x1f5a3a, 0xb23a16],
  tricycle: [0x1f4f9a, 0xa3221e, 0x2c6b3d],
  berline: [0xc9ccce, 0x7d1f22, 0x2b3c58, 0x9aa0a3, 0xe6e3da, 0x3c4a44],
  break: [0xe4e2da, 0x23272b, 0x8f9598, 0x5b2226, 0x31465f, 0x6c6a55],
  camionnette: [0xe2dfd6, 0x2c4c78, 0x8a2a24, 0x5f6b52],
  minibus: [0xe4e0d2, 0xd8d3c2, 0x3f6f8f, 0xb9b28f],
  triporteur: [0xd99a12, 0xe0a81c, 0xd99a12],
  taxi: [0xdba516, 0xd49c10],
  compacte: [0x7d1f22, 0xc9ccce, 0x2f5a86, 0x2e6b52, 0xb9a98a],
  quatreQuatre: [0xe9e7df, 0x1c1f23, 0x6d6f69, 0x4b2a22],
  camion: [0x2d5b8c, 0xb2371f, 0x3a6b45, 0xd8cfae],
};
const CONDUCTEURS: NomModele[] = ['conducteur', 'homme', 'conducteur', 'casquette', 'homme', 'conducteur', 'casquette'];
const AU_VOLANT: NomModele[] = ['homme', 'casquette', 'homme', 'boubou'];
const FINES: readonly Sorte[] = ['zem', 'tricycle', 'triporteur'];
/** Au-delà, on ne distingue plus personne derrière une vitre. */
const PORTEE_VOLANT = 38;
const PASSAGERS: NomModele[] = ['jeune', 'homme', 'jeune', 'casquette'];

function materiau(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNuit = TEMPS.nuit;
    s.uniforms.uMouille = TEMPS.mouille;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 fiche; attribute float freine; attribute float usure; varying vec4 vFiche; varying float vFreine; varying vec4 vPlace;')
      .replace('#include <color_vertex>', `vColor = vec4(color, 1.);
        #ifdef USE_INSTANCING_COLOR
        vColor.rgb *= mix(vec3(1.), instanceColor.rgb, fiche.x);
        #endif
        vFiche = fiche; vFreine = freine; vPlace = vec4(position, usure);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNuit; uniform float uMouille; varying vec4 vFiche; varying float vFreine; varying vec4 vPlace;
        float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f);
          vec4 h = fract(sin(vec4(dot(i, vec2(12.99, 78.23)), dot(i + vec2(1., 0.), vec2(12.99, 78.23)), dot(i + vec2(0., 1.), vec2(12.99, 78.23)), dot(i + 1., vec2(12.99, 78.23)))) * 43758.5);
          return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
        float vPoussiere;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // Poussière de latérite : surtout en bas, en taches sur les surfaces planes, lavée par la pluie.
          vec2 q = vPlace.zy * vec2(3.1, 4.7) + vPlace.w * 17. + vPlace.x;
          float n = grain(q) * .6 + grain(q * 3.7) * .4;
          float bas = 1. - smoothstep(.2, .95, vPlace.y + (n - .5) * .5);
          vPoussiere = vFiche.x * clamp(bas * .75 + smoothstep(.55, .85, n) * .22, 0., 1.) * (.35 + .65 * vPlace.w) * (1. - .7 * uMouille);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .27, .15), vPoussiere * .8);
          // Éraflures et peinture passée, différentes d'un véhicule à l'autre.
          diffuseColor.rgb *= 1. - vFiche.x * .22 * smoothstep(.62, .7, grain(vPlace.zy * vec2(2.3, 11.) + vPlace.w * 41.)) * vPlace.w;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.95, .12, clamp(vFiche.w * (1. - .8 * vPoussiere) + uMouille * .2, 0., 1.));')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * (vFiche.y * uNuit + vFiche.z * vFreine);');
  };
  m.customProgramCacheKey = () => 'vehicule';
  return m;
}

const ROLES = ['guidon', 'passager', 'volant'] as const;
type Role = (typeof ROLES)[number];
interface Cavalier { p: Personne; pris: Vehicule | null; role: Role }

export class RenduTrafic {
  readonly racine = new THREE.Group();
  private readonly caisses = {} as Record<Sorte, THREE.InstancedMesh>;
  private readonly vitres = {} as Partial<Record<Sorte, THREE.InstancedMesh>>;
  private readonly plaques = {} as Record<Sorte, Plaque[]>;
  private readonly immatriculations: THREE.InstancedMesh;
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
    const verre = new THREE.MeshStandardMaterial({ color: 0x0c1418, roughness: 0.06, transparent: true, opacity: 0.58, depthWrite: false });
    const lot = (g: THREE.BufferGeometry, n: number) => {
      g.setAttribute('usure', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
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
      const f = fabriquer(s);
      this.plaques[s] = f.plaques;
      if (f.vitres) {
        const x = new THREE.InstancedMesh(f.vitres, verre, CAPACITE);
        x.instanceMatrix = this.partager(s);
        x.frustumCulled = false;
        x.renderOrder = 3;
        x.count = 0;
        this.vitres[s] = x;
        this.racine.add(x);
      }
      this.caisses[s] = lot(f.caisse, CAPACITE);
      this.caisses[s].instanceMatrix = this.partager(s);
      // Créé d'avance : la couleur par véhicule fait partie du programme de la carte graphique.
      this.caisses[s].setColorAt(0, this.c.set(0xffffff));
    }
    this.immatriculations = creerPlaques();
    this.racine.add(this.immatriculations);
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

  private readonly matrices = new Map<Sorte, THREE.InstancedBufferAttribute>();
  /** La caisse et ses vitres suivent les mêmes positions. */
  private partager(s: Sorte): THREE.InstancedBufferAttribute {
    let a = this.matrices.get(s);
    if (!a) this.matrices.set(s, (a = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITE * 16), 16).setUsage(THREE.DynamicDrawUsage)));
    return a;
  }

  /** Prépare les conducteurs et passagers des deux-roues, une fois les personnages chargés. */
  private asseoir(foule: Foule): void {
    const ajouter = (modele: NomModele, i: number, role: Role) => {
      const femme = groupe(modele) === 'f';
      const p = foule.ajouter({
        modele, tenue: 1 + i * 7919 + ROLES.indexOf(role) * 104729, x: 0, z: 0, cap: 0, visible: false, porte: true,
        clip: role === 'passager' ? (femme ? 'f.passager' : 'h.passager') : role === 'volant' ? 'h.assis' : 'h.conduit',
      });
      this.cavaliers.push({ p, pris: null, role });
    };
    for (let i = 0; i < 34; i++) ajouter(CONDUCTEURS[i % CONDUCTEURS.length]!, i, 'guidon');
    for (let i = 0; i < 18; i++) ajouter(PASSAGERS[i % PASSAGERS.length]!, i, 'passager');
    for (let i = 0; i < 12; i++) ajouter(AU_VOLANT[i % AU_VOLANT.length]!, i, 'volant');
  }

  poser(vehicules: readonly Vehicule[], foule: Foule | null, camera: THREE.Vector3, nuit: number): void {
    if (foule && !this.cavaliers.length) this.asseoir(foule);
    for (const x of [...Object.values(this.caisses), this.roues, this.rouesFines, this.immatriculations]) x.count = 0;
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
      (caisse.geometry.attributes.usure as THREE.InstancedBufferAttribute).setX(i, ((v.rang * 37) % 100) / 100);
      if (loin < 45) for (const q of this.plaques[v.sorte]) {
        const lot = this.immatriculations, k = lot.count;
        if (k >= lot.instanceMatrix.count) break;
        this.n.makeRotationFromEuler(this.e.set(q.incline, q.arriere ? 0 : Math.PI, 0)).scale(this.t.set(q.l, q.l * (deux ? 0.62 : 0.5), 1)).setPosition(0, q.y, q.z);
        lot.setMatrixAt(k, this.n.premultiply(this.m));
        (lot.geometry.attributes.numero as THREE.InstancedBufferAttribute).setX(k, (v.rang * 11) % 64);
        lot.count++;
      }

      for (const r of ROUES[v.sorte]) {
        const lot = FINES.includes(v.sorte) ? this.rouesFines : this.roues;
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
      this.cavaler(v, y, loin);
    }
    for (const x of [...Object.values(this.caisses), this.roues, this.rouesFines]) {
      x.visible = x.count > 0;
      if (!x.count) continue;
      x.instanceMatrix.needsUpdate = true;
      x.geometry.attributes.freine!.needsUpdate = x.geometry.attributes.usure!.needsUpdate = true;
      if (x.instanceColor) x.instanceColor.needsUpdate = true;
    }
    for (const s of SORTES) {
      const x = this.vitres[s];
      if (x) { x.count = this.caisses[s].count; x.visible = x.count > 0; }
    }
    this.immatriculations.visible = this.immatriculations.count > 0;
    this.immatriculations.instanceMatrix.needsUpdate = this.immatriculations.geometry.attributes.numero!.needsUpdate = true;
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

  private cavaler(v: Vehicule, y: number, loin: number): void {
    let gens = this.sieges.get(v);
    const volant = VOLANT[v.sorte];
    if (volant && loin > PORTEE_VOLANT) {
      if (gens) {
        for (const c of gens) { c.pris = null; c.p.visible = false; }
        this.sieges.delete(v);
      }
      return;
    }
    if (!gens) {
      if (!this.cavaliers.length) return;
      gens = [];
      const roles: Role[] = volant ? ['volant'] : v.passager && v.sorte === 'zem' ? ['guidon', 'passager'] : ['guidon'];
      for (const role of roles) {
        const libres = this.cavaliers.filter((c) => !c.pris && c.role === role);
        const c = libres[v.rang % Math.max(1, libres.length)];
        if (!c) continue;
        c.pris = v;
        gens.push(c);
      }
      this.sieges.set(v, gens);
    }
    // Sur le tricycle, la selle est plus en avant que sur la moto.
    const avance = volant ? -volant.z : v.sorte === 'tricycle' ? 0.5 : 0, cote = volant?.x ?? 0;
    for (const { p } of gens) {
      p.visible = true;
      p.x = v.x - Math.sin(v.cap) * avance + Math.cos(v.cap) * cote;
      p.z = v.z - Math.cos(v.cap) * avance - Math.sin(v.cap) * cote;
      p.y = y + (volant?.y ?? 0);
      p.cap = v.cap;
      p.roulis = v.inclinaison;
    }
  }
}

/** Plaques à deux lignes, comme sur les photos de Lomé ; tous les numéros sont tirés au hasard. */
function creerPlaques(): THREE.InstancedMesh {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const x = c.getContext('2d')!;
  const r = hasard(2028);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  for (let i = 0; i < 64; i++) {
    x.setTransform(1, 0, 0, 1, (i % 8) * 128, Math.floor(i / 8) * 128);
    x.fillStyle = '#ece8dc';
    x.fillRect(0, 0, 128, 128);
    x.strokeStyle = '#23211e';
    x.lineWidth = 4;
    x.strokeRect(5, 5, 118, 118);
    x.fillStyle = '#23211e';
    x.font = '900 48px "Arial Narrow", Arial, sans-serif';
    const lettre = () => 'ABCDEFGHJKLMNPRSTUVWXYZ'[Math.floor(r() * 23)]!;
    x.fillText(`${lettre()}${lettre()}`, 46, 38);
    x.font = '700 24px Arial, sans-serif';
    x.fillText('TG', 100, 44);
    x.font = '900 52px "Arial Narrow", Arial, sans-serif';
    x.fillText(String(1000 + Math.floor(r() * 9000)), 64, 90);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const n = CAPACITE * 2;
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('numero', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.MeshLambertMaterial({ map: t });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float numero;')
      .replace('#include <uv_vertex>', 'vMapUv = (uv + vec2(mod(numero, 8.), 7. - floor(numero / 8.))) / 8.;');
  };
  const lot = new THREE.InstancedMesh(g, m, n);
  lot.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  lot.frustumCulled = false;
  lot.count = 0;
  return lot;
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
