/** Bêtes en liberté dans les rues calmes : poules, coqs et chèvres qui s'écartent, et oiseaux du bord de mer. */
import * as THREE from 'three';
import { hasard, Lot } from '../outils';
import { materiauDecor } from './materiaux';
import { distancePlage, distancesSols, marge, margeFacades, RUES, surRue } from './plan';

const en = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
const boule = (r: number, x: number, y: number, z: number) => new THREE.SphereGeometry(r, 8, 6).scale(x, y, z);

/** Poule tournée vers -z, comme les personnages et la moto. */
function poule(c: number, queue: number, coq: boolean): THREE.BufferGeometry {
  const l = new Lot();
  l.ajouter(boule(0.12, 0.85, 0.85, 1.25), en(0, 0.21, 0), c);
  l.ajouter(boule(0.065, 0.8, 1.7, 0.8).rotateX(-0.35), en(0, 0.33, -0.12), c);
  l.ajouter(boule(0.045, 0.9, 1, 1.1), en(0, 0.43, -0.17), c);
  l.boite(0, 0.42, -0.23, 0.02, 0.02, 0.05, 0xd8a23a);
  l.boite(0, 0.48, -0.17, 0.012, coq ? 0.06 : 0.03, 0.07, 0xc22a1e);
  l.boite(0, 0.385, -0.205, 0.015, 0.04, 0.015, 0xc22a1e);
  for (let k = 0; k < (coq ? 4 : 2); k++) l.boite(0, 0.3 + k * 0.035, 0.15 + k * 0.015, 0.03, coq ? 0.22 : 0.13, 0.05, queue, queue, 0.9 - k * 0.2);
  for (const x of [-0.045, 0.045]) {
    l.boite(x, 0.06, 0, 0.014, 0.13, 0.014, 0xd8a23a);
    l.boite(x, 0.006, -0.02, 0.04, 0.012, 0.07, 0xd8a23a);
  }
  return l.geometrie();
}

/** Petite chèvre naine d'Afrique de l'Ouest : trapue, courte sur pattes. */
function chevre(c: number, tache: number): THREE.BufferGeometry {
  const l = new Lot();
  l.ajouter(boule(0.2, 0.85, 0.85, 1.65), en(0, 0.44, 0.02), c);
  l.ajouter(boule(0.175, 0.9, 0.9, 0.7), en(0, 0.44, 0.2), tache);
  l.ajouter(new THREE.CylinderGeometry(0.075, 0.11, 0.3, 7).rotateX(-0.7), en(0, 0.6, -0.32), c);
  l.ajouter(boule(0.085, 0.8, 0.85, 1.5), en(0, 0.72, -0.47), c);
  l.boite(0, 0.68, -0.585, 0.07, 0.06, 0.05, tache);
  l.boite(0, 0.6, -0.53, 0.02, 0.09, 0.03, tache);
  for (const x of [-1, 1]) {
    l.boite(x * 0.1, 0.74, -0.4, 0.09, 0.03, 0.05, c);
    l.boite(x * 0.035, 0.83, -0.39, 0.02, 0.11, 0.025, 0x5a5048, 0x5a5048, 0.5);
    l.boite(x * 0.072, 0.74, -0.49, 0.01, 0.02, 0.02, 0x141210);
  }
  l.boite(0, 0.56, 0.35, 0.035, 0.1, 0.04, tache, tache, 0.5);
  return l.geometrie();
}
/** Deux pattes en diagonale, qui pivotent à l'épaule. */
function pattes(cote: 1 | -1, c: number): THREE.BufferGeometry {
  const l = new Lot();
  for (const [x, z] of [[0.09 * cote, -0.2], [-0.09 * cote, 0.24]] as const) {
    l.boite(x, 0.19, z, 0.05, 0.36, 0.055, c);
    l.boite(x, 0.015, z, 0.055, 0.03, 0.065, 0x1c1a18);
  }
  return l.geometrie();
}

interface Bete {
  x: number; z: number; cap: number;
  /** Là où elle vit : elle y revient toujours. */
  x0: number; z0: number;
  but: { x: number; z: number } | null;
  attente: number; vitesse: number; phase: number; rang: number; taille: number; chevre: boolean;
}

export class Animaux {
  readonly racine = new THREE.Group();
  readonly betes: Bete[] = [];
  private readonly lots: { mesh: THREE.InstancedMesh; chevre: boolean; variante: number; partie: number }[] = [];
  private readonly corps: THREE.InstancedMesh;
  private readonly ailes: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly n = new THREE.Matrix4();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private temps = 0;

  constructor() {
    const r = hasard(711);
    const bete = (x: number, z: number, chevre: boolean) => {
      if (marge(x, z) < 0.45 || distancePlage(x, z) > -4) return;
      this.betes.push({ x, z, x0: x, z0: z, cap: r() * 6.28, but: null, attente: r() * 6, vitesse: 0, phase: r() * 9, rang: Math.floor(r() * 12), taille: chevre ? 0.85 + r() * 0.3 : 0.85 + r() * 0.35, chevre });
    };
    for (const rue of RUES) {
      if (rue.demi >= 4.2) continue;
      for (let d = 10 + r() * 40; ; d += 38 + r() * 55) {
        const s = surRue(rue, d);
        if (!s) break;
        const c = r() < 0.5 ? 1 : -1, e = rue.demi + 0.9, x = s.x - s.dz * c * e, z = s.z + s.dx * c * e;
        // Pas dans la foule du marché.
        if (Math.hypot(x - 210, z + 47) < 130) continue;
        const chevre = r() < 0.4;
        for (let k = 0; k < (chevre ? 2 + r() * 2 : 3 + r() * 3); k++) bete(x + (r() - 0.5) * 3, z + (r() - 0.5) * 3, chevre);
      }
    }
    const mat = materiauDecor();
    const lot = (g: THREE.BufferGeometry, chevre: boolean, variante: number, partie: number) => {
      const mesh = new THREE.InstancedMesh(g, mat, 40);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.count = 0;
      this.racine.add(mesh);
      this.lots.push({ mesh, chevre, variante, partie });
    };
    [[0xa0522c, 0x3a2418, 0], [0xe6dfd0, 0xcfc6b4, 0], [0x3a302a, 0x1c1a1c, 0], [0xb8621f, 0x16332c, 1]].forEach(([c, q, coq], v) => lot(poule(c!, q!, !!coq), false, v, 0));
    [[0xe8e0d0, 0x4a3426], [0x8a5a38, 0x2a201a], [0x2e2a28, 0xd8d0c2]].forEach(([c, t], v) => {
      lot(chevre(c!, t!), true, v, 0);
      lot(pattes(1, t!), true, v, 1);
      lot(pattes(-1, t!), true, v, -1);
    });

    // Oiseaux : le corps, et une aile dessinée deux fois.
    const corps = new Lot(), aile = new Lot();
    corps.ajouter(boule(0.12, 0.7, 0.6, 2), new THREE.Matrix4(), 0x4a4038);
    corps.boite(0, 0, 0.28, 0.12, 0.02, 0.2, 0x3a322c);
    aile.boite(0.24, 0, 0, 0.48, 0.02, 0.2, 0x4a4038);
    aile.boite(0.6, 0, 0.04, 0.3, 0.015, 0.13, 0x2a2420);
    this.corps = new THREE.InstancedMesh(corps.geometrie(), mat, OISEAUX);
    this.ailes = new THREE.InstancedMesh(aile.geometrie(), mat, OISEAUX * 2);
    for (const o of [this.corps, this.ailes]) {
      o.frustumCulled = false;
      this.racine.add(o);
    }
  }

  /** `dangers` : ce qui fait fuir les bêtes, le joueur et les véhicules proches. */
  avancer(dt: number, j: { x: number; z: number }, dangers: readonly { x: number; z: number; vitesse: number }[], nuit: number): void {
    this.temps += dt;
    for (const l of this.lots) l.mesh.count = 0;
    for (const b of this.betes) {
      if (Math.abs(b.x - j.x) > 60 || Math.abs(b.z - j.z) > 60) continue;
      this.vivre(b, dt, dangers);
      // Les poules rentrent dormir.
      if (!b.chevre && nuit > 0.6) continue;
      const variantes = b.chevre ? 3 : 4, marche = b.vitesse > 0.05;
      const pas = Math.sin(b.phase * (b.chevre ? 1 : 1.6));
      // À l'arrêt, elles picorent ou broutent par moments.
      const mange = marche ? 0 : Math.max(0, Math.sin(this.temps * 0.7 + b.rang)) * (b.chevre ? 0.16 : 0.5 + 0.35 * Math.sin(this.temps * 9 + b.rang));
      this.e.set(-mange, b.cap, marche ? pas * 0.05 : 0);
      this.m.makeRotationFromEuler(this.e).scale(ECHELLE.setScalar(b.taille)).setPosition(b.x, marche ? Math.abs(pas) * 0.02 : 0, b.z);
      for (const l of this.lots) {
        if (l.chevre !== b.chevre || l.variante !== b.rang % variantes || l.mesh.count >= 40) continue;
        if (l.partie) {
          // Rotation autour de l'épaule, à 36 cm du sol.
          this.e.set((marche ? pas * 0.45 * l.partie : 0) + mange, 0, 0);
          this.n.makeRotationFromEuler(this.e);
          const c = this.n.elements;
          this.n.setPosition(-0, 0.36 - 0.36 * c[5]!, -0.36 * c[6]!);
          this.n.premultiply(this.m);
          l.mesh.setMatrixAt(l.mesh.count++, this.n);
        } else l.mesh.setMatrixAt(l.mesh.count++, this.m);
      }
    }
    for (const { mesh } of this.lots) {
      mesh.visible = mesh.count > 0;
      if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
    }
    this.voler(j, nuit);
  }

  private vivre(b: Bete, dt: number, dangers: readonly { x: number; z: number; vitesse: number }[]): void {
    let fuite: { x: number; z: number } | null = null;
    for (const d of dangers) {
      const dx = b.x - d.x, dz = b.z - d.z, l = Math.hypot(dx, dz);
      if (l < 1.6 + Math.min(5, Math.abs(d.vitesse) * 0.7)) fuite = { x: b.x + (dx / (l || 1)) * 3, z: b.z + (dz / (l || 1)) * 3 };
    }
    const vite = b.chevre ? 2.6 : 3;
    if (fuite) {
      b.but = fuite;
      b.vitesse = vite;
    } else if (!b.but && (b.attente -= dt) < 0) {
      const a = Math.random() * 6.28, l = 0.5 + Math.random() * 2.6, x = b.x0 + Math.sin(a) * l, z = b.z0 + Math.cos(a) * l;
      const s = distancesSols(x, z);
      if (Math.max(s.bitume, s.paves) < 0.2) b.but = { x, z };
      b.vitesse = b.chevre ? 0.55 : 0.4;
    }
    if (!b.but) return;
    const dx = b.but.x - b.x, dz = b.but.z - b.z, l = Math.hypot(dx, dz);
    const cap = Math.atan2(-dx, -dz);
    b.cap += Math.atan2(Math.sin(cap - b.cap), Math.cos(cap - b.cap)) * Math.min(1, dt * 7);
    const x = b.x - Math.sin(b.cap) * b.vitesse * dt, z = b.z - Math.cos(b.cap) * b.vitesse * dt;
    b.phase += dt * (5 + b.vitesse * 5);
    if (l < 0.2 || (marge(x, z) < 0.2 && margeFacades(x, z) < margeFacades(b.x, b.z) + 1e-4)) {
      b.but = null;
      b.vitesse = 0;
      b.attente = 1 + Math.random() * 7;
      return;
    }
    b.x = x;
    b.z = z;
  }

  /** Une volée tourne au-dessus du joueur, assez haut, sans jamais se poser. */
  private voler(j: { x: number; z: number }, nuit: number): void {
    this.corps.visible = this.ailes.visible = nuit < 0.5;
    if (!this.corps.visible) return;
    for (let i = 0; i < OISEAUX; i++) {
      const groupe = i % 3, sens = groupe === 1 ? -1 : 1;
      const rayon = 26 + groupe * 17 + (i % 5) * 2.4, a = sens * this.temps * (0.17 - groupe * 0.025) + groupe * 2 + i * 0.055;
      const cx = Math.round(j.x / 90) * 90, cz = Math.round(j.z / 90) * 90;
      const x = cx + Math.sin(a) * rayon, z = cz + Math.cos(a) * rayon * 1.3, y = 19 + groupe * 6 + Math.sin(this.temps * 0.4 + i) * 1.6;
      // Quelques battements, puis un vol plané.
      const bat = Math.sin(this.temps * 0.5 + i * 0.6) > 0.1 ? Math.sin(this.temps * 13 + i * 1.7) * 0.6 : 0.12;
      this.e.set(0, a - (sens * Math.PI) / 2, sens * 0.3);
      this.m.makeRotationFromEuler(this.e).setPosition(x, y, z);
      this.corps.setMatrixAt(i, this.m);
      for (const c of [0, 1]) {
        this.e.set(0, 0, c ? Math.PI - bat : bat);
        this.ailes.setMatrixAt(i * 2 + c, this.n.makeRotationFromEuler(this.e).premultiply(this.m));
      }
    }
    this.corps.instanceMatrix.needsUpdate = this.ailes.instanceMatrix.needsUpdate = true;
  }
}
const OISEAUX = 21;
const ECHELLE = new THREE.Vector3();
