/** Décor visible : sols, façades, poteaux, arbres. Les dimensions viennent de plan.ts. */
import * as THREE from 'three';
import { hasard, Lot } from '../outils';
import { TETES } from './ambiance';
import { Animaux } from './animaux';
import { creerBatiments } from './batiments';
import { creerDecor } from './decor';
import { CarteSol, materiauCouche, materiauDecor, materiauSol } from './materiaux';
import { creerLointain } from './lointain';
import { creerMer } from './mer';
import { creerObjets } from './objets';
import { ARBRES, distanceMurs, distancePlage, DOS_D_ANE, margeFacades, POTEAUX, RALENTISSEURS, RUES, surRue, TROUS } from './plan';
import { textureFeuillage, textureTrou } from './textures';
import { COTE, ombres, parMorceau, Troncons } from './troncons';

function plan(l: number, p: number, x: number, y: number, z: number, materiau: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(l, p).rotateX(-Math.PI / 2), materiau);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
}

/** Couche posée sur le sol, décalée en profondeur pour ne pas scintiller. */
function couche(ordre: number, options: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial {
  return materiauCouche({ ...decalage(ordre), ...options });
}
const decalage = (ordre: number) => ({ polygonOffset: true, polygonOffsetFactor: -ordre, polygonOffsetUnits: -2 * ordre });

function creerSol(eau: THREE.Material, troncons: Troncons, carte: CarteSol): THREE.Group {
  const g = new THREE.Group();
  g.add(plan(3000, 3000, 0, 0, 0, materiauSol(carte)));

  // Trous, et l'eau qui les remplit après la pluie.
  const matTrou = couche(5, { map: textureTrou(), color: 0x9c948c, opacity: 0.9, transparent: true, depthWrite: false });
  const pose = (y: number) => (t: { x: number; z: number; r: number }) =>
    new THREE.Matrix4().makeRotationY(t.x * 7).scale(new THREE.Vector3(t.r, 1, t.r)).setPosition(t.x, y, t.z);
  troncons.instances(TROUS, new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2), matTrou, pose(0.012), (m) => (m.renderOrder = 4), 0, 90);
  troncons.instances(TROUS, new THREE.CircleGeometry(0.86, 28).rotateX(-Math.PI / 2), eau, pose(0.014), (m) => (m.renderOrder = 5), 0, 90);

  for (const b of RALENTISSEURS) {
    const forme = new THREE.PlaneGeometry(2 * b.demi, 2 * DOS_D_ANE.demiLongueur, 16, 12).rotateX(-Math.PI / 2);
    const p = forme.attributes.position!;
    const couleurs: number[] = [];
    for (let i = 0; i < p.count; i++) p.setY(i, 0.012 + DOS_D_ANE.hauteur * 0.5 * (1 + Math.cos((Math.PI * p.getZ(i)) / DOS_D_ANE.demiLongueur)));
    const plate = forme.toNonIndexed();
    for (let i = 0; i < plate.attributes.position!.count; i++) {
      const c = Math.floor(i / 6) % 4 < 2 ? 0.75 : 0.12;
      couleurs.push(c, c, c * 0.92);
    }
    plate.setAttribute('color', new THREE.Float32BufferAttribute(couleurs, 3));
    plate.computeVertexNormals();
    const m = new THREE.Mesh(plate, new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.position.set(b.x, 0, b.z);
    m.rotation.y = Math.atan2(b.dx, b.dz);
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

function creerPoteaux(troncons: Troncons): void {
  const lot = new Lot();
  lot.ajouter(new THREE.CylinderGeometry(0.1, 0.16, 8.4, 10), new THREE.Matrix4().makeTranslation(0, 4.2, 0), 0x8d8478, 0x7a624a);
  lot.boite(0, 7.7, 0, 0.1, 0.1, 1.5, 0x5a4a3a);
  lot.boite(0, 7.1, 0, 0.1, 0.1, 1.1, 0x5a4a3a);
  for (const z of [-0.65, -0.25, 0.25, 0.65]) lot.boite(0, 7.84, z, 0.07, 0.18, 0.07, 0xd9d4c8);
  lot.boite(0.18, 2.1, 0, 0.16, 0.42, 0.3, 0x6f7476);
  // Lampadaire : le bras part vers +x, le poteau est tourné vers la chaussée.
  lot.ajouter(new THREE.CylinderGeometry(0.03, 0.04, TETES.avancee, 7).rotateZ(-Math.PI / 2 + 0.15), new THREE.Matrix4().makeTranslation(TETES.avancee / 2, TETES.hauteur - 0.02, 0), 0x7d7f80);
  lot.boite(TETES.avancee, TETES.hauteur + 0.1, 0, 0.55, 0.09, 0.2, 0x8b8e90);
  lot.eclat = 9;
  lot.boite(TETES.avancee, TETES.hauteur + 0.04, 0, 0.45, 0.04, 0.15, 0xfff0d2);
  troncons.instances(POTEAUX, lot.geometrie(), materiauDecor(), (p) => new THREE.Matrix4().makeRotationY(p.angle - Math.PI / 2).setPosition(p.x, 0, p.z), (m) => (m.castShadow = true));

  // Fils électriques : chaînettes entre poteaux d'une même rue, et branchements vers les façades.
  const matFil = new THREE.LineBasicMaterial({ color: 0x2b2622 });
  const parCle = parMorceau(POTEAUX.map((p, i) => ({ ...p, i })));
  troncons.fabriquer((morceau) => {
    const pts: number[] = [];
    const fil = (a: THREE.Vector3, b: THREE.Vector3, fleche: number) => {
      const n = 9;
      const en = (t: number) => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - fleche * 4 * t * (1 - t), a.z + (b.z - a.z) * t] as const;
      for (let i = 0; i < n; i++) pts.push(...en(i / n), ...en((i + 1) / n));
    };
    for (const p of parCle.get(morceau.cle) ?? []) {
      const r = hasard(91 + p.i);
      const fx = Math.sin(p.angle), fz = Math.cos(p.angle);
      const s = POTEAUX[p.i + 1];
      if (s && s.rue === p.rue && Math.hypot(s.x - p.x, s.z - p.z) < 60) for (const [k, d] of [-0.65, -0.25, 0.25, 0.65].entries()) {
        fil(new THREE.Vector3(p.x + fx * d, 7.9, p.z + fz * d), new THREE.Vector3(s.x + fx * d, 7.9, s.z + fz * d), 0.5 + 0.14 * k);
      }
      for (let k = 0; k < 6; k++) {
        // On avance dans une direction au hasard jusqu'à toucher une façade.
        const a = r() * 2 * Math.PI, dx = Math.sin(a), dz = Math.cos(a);
        for (let d = 2; d < 22; d += 0.5) {
          if (distanceMurs(p.x + dx * d, p.z + dz * d) > 0.1) continue;
          fil(new THREE.Vector3(p.x, 7.1, p.z), new THREE.Vector3(p.x + dx * d, 3.4 + r() * 1.6, p.z + dz * d), 0.2 + d * 0.035);
          break;
        }
      }
    }
    if (!pts.length) return;
    morceau.ajouter(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), matFil), 0, 130);
  });
}

/** Bordures du boulevard, peintes en rouge et blanc par endroits, comme sur une photo du bord de mer. */
function creerBordures(troncons: Troncons): void {
  const blocs: { x: number; z: number; angle: number }[] = [];
  for (const rue of RUES) if (rue.demi >= 4.6) for (const cote of [-1, 1]) for (let d = 1; ; d += 2) {
    const s = surRue(rue, d);
    if (!s) break;
    const e = rue.demi + 0.05, x = s.x - s.dz * cote * e, z = s.z + s.dx * cote * e;
    // Pas de bordure en travers d'une autre rue.
    if (RUES.some((q) => q !== rue && q.p.some((_, k) => {
      if (!k) return false;
      const [ax, az] = q.p[k - 1]!, [bx, bz] = q.p[k]!, l2 = (bx - ax) ** 2 + (bz - az) ** 2;
      const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2));
      return Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)) < q.demi - 0.3;
    }))) continue;
    blocs.push({ x, z, angle: Math.atan2(s.dx, s.dz) });
  }
  const lot = new Lot();
  lot.boite(0, 0.06, 0, 0.24, 0.13, 2.02, 0xc4bcae, 0x8f867a);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  troncons.instances(blocs, lot.geometrie(), mat, (b) => new THREE.Matrix4().makeRotationY(b.angle).setPosition(b.x, 0, b.z), (m, ici) => {
    m.receiveShadow = true;
    ici.forEach((b, i) => m.setColorAt(i, new THREE.Color(Math.sin(b.x * 0.05) > 0.55 ? (blocs.indexOf(b) % 2 ? 0xc0392b : 0xffffff) : 0xe8e2d6)));
  }, 0, 120);
}

/** Arbres et cocotiers au hasard dans les cours, loin des murs et hors de la zone roulable. */
interface Plante { x: number; z: number; taille: number }
function cours(x0: number, z0: number): { manguiers: Plante[]; cocotiers: Plante[] } {
  const r = hasard(Math.floor(x0 * 7 + z0 * 13) + 50000);
  const manguiers: Plante[] = [], cocotiers: Plante[] = [];
  for (let i = 0; i < 34; i++) {
    const p = { x: x0 + r() * COTE, z: z0 + r() * COTE, taille: 0.62 + r() * 0.5 };
    if (margeFacades(p.x, p.z) > -1.5 || distancePlage(p.x, p.z) > -4) continue;
    const mur = distanceMurs(p.x, p.z);
    if ([...manguiers, ...cocotiers].some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 8)) continue;
    if (mur > 4.5) manguiers.push(p);
    else if (mur > 2) cocotiers.push(p);
  }
  return { manguiers, cocotiers };
}

function creerArbres(troncons: Troncons): void {
  const bois = new Lot();
  const r = hasard(101);
  const membre = (a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number) => {
    const d = b.clone().sub(a);
    const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, 1, 1));
    bois.ajouter(new THREE.CylinderGeometry(rb, ra, d.length(), 9), m, 0x6b5442);
  };
  const pied = new THREE.Vector3(0, 0, 0);
  const fourche = new THREE.Vector3(0.1, 2.7, 0);
  membre(pied, fourche, 0.55, 0.36);
  const boules: THREE.Vector4[] = [new THREE.Vector4(0, 7.2, 0, 2.7)];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 2 * Math.PI + r() * 0.4;
    const d = 2.8 + r() * 1.1;
    const bout = new THREE.Vector3(Math.cos(a) * d, 5 + r() * 1.1, Math.sin(a) * d);
    membre(fourche, bout, 0.2, 0.07);
    boules.push(new THREE.Vector4(bout.x, bout.y + 0.4, bout.z, 1.9 + r() * 0.6));
  }
  const feuilles = new Lot();
  const centre = new THREE.Vector3(0, 5.2, 0);
  for (const b of boules) for (let k = 0; k < 34; k++) {
    const dir = new THREE.Vector3(r() - 0.5, r() - 0.42, r() - 0.5).normalize();
    const p = new THREE.Vector3(b.x, b.y, b.z).addScaledVector(dir, b.w * (0.7 + r() * 0.3));
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6));
    const t = 1.5 + r() * 0.7;
    const carte = new THREE.PlaneGeometry(t, t);
    const ombre = 0.55 + 0.45 * Math.min(1, Math.max(0, (p.y - 3.8) / 4.5));
    feuilles.ajouter(carte, new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1)), new THREE.Color(ombre, ombre, ombre * 0.92));
  }
  const geo = feuilles.geometrie();
  // Normales tournées vers l'extérieur du feuillage : l'arbre est éclairé comme un volume.
  const p = geo.attributes.position!, n = geo.attributes.normal!;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(centre).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  const matBois = new THREE.MeshLambertMaterial({ vertexColors: true });
  const matFeuilles = new THREE.MeshLambertMaterial({ map: textureFeuillage(), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide });
  // Pied chaulé, comme on en voit sur les arbres de rue.
  bois.ajouter(new THREE.CylinderGeometry(0.52, 0.58, 0.9, 12), new THREE.Matrix4().makeTranslation(0, 0.45, 0), 0xe9e3d4);
  planter(troncons, 'manguier', (c) => c.manguiers, [[bois.geometrie(), matBois], [geo, matFeuilles]]);
}

/** Plante les arbres du plan et ceux des cours ; chacun a sa taille, sa forme et sa nuance de vert. */
function planter(troncons: Troncons, sorte: 'manguier' | 'cocotier', desCours: (c: ReturnType<typeof cours>) => Plante[], pieces: [THREE.BufferGeometry, THREE.Material][]): void {
  const parCle = parMorceau(ARBRES.filter((a) => a.sorte === sorte));
  troncons.fabriquer((morceau) => {
    const ici: Plante[] = [...(parCle.get(morceau.cle) ?? []), ...desCours(cours(morceau.x0, morceau.z0))];
    if (!ici.length) return;
    pieces.forEach(([forme, mat], k) => {
      const m = new THREE.InstancedMesh(forme, mat, ici.length);
      ici.forEach((a, i) => {
        const r = hasard(Math.floor(a.x * 41 + a.z * 73) + 80000);
        const large = a.taille * (0.88 + r() * 0.3);
        m.setMatrixAt(i, new THREE.Matrix4().makeRotationY(r() * 6.28).scale(new THREE.Vector3(large, a.taille * (0.85 + r() * 0.35), large)).setPosition(a.x, 0, a.z));
        if (k || sorte === 'cocotier') m.setColorAt(i, new THREE.Color().setHSL(0.13 + r() * 0.1, 0.3 + r() * 0.3, 0.6 + r() * 0.16));
      });
      m.computeBoundingSphere();
      ombres(m);
      morceau.ajouter(m, 0, Infinity, false);
    });
  });
}

/** Cocotiers derrière les façades, qui dépassent des toits. */
function creerCocotiers(troncons: Troncons): void {
  const lot = new Lot();
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Matrix4().makeRotationZ(-0.06).setPosition(0.13 * i * i * 0.18, 0.85 + i * 1.65, 0);
    lot.ajouter(new THREE.CylinderGeometry(0.15 - i * 0.006, 0.19 - i * 0.006, 1.75, 7), m, 0x8c7860, 0x6f5d49);
  }
  const tete = new THREE.Vector3(1.25, 13.4, 0);
  for (let k = 0; k < 17; k++) {
    const palme = new THREE.PlaneGeometry(4.4, 1.1, 9, 2);
    const p = palme.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const t = (p.getX(i) + 2.2) / 4.4;
      const cote = p.getY(i);
      const largeur = Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08));
      p.setXYZ(i, t * 4, 1.1 * Math.sin(t * 2) - 2.9 * t * t - Math.abs(cote) * 0.55 * largeur, cote * largeur);
    }
    palme.computeVertexNormals();
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, k * 2.4, 0.5 - (k / 17) * 0.75, 'YXZ')).setPosition(tete);
    lot.ajouter(palme, m, new THREE.Color(0x5f8a34).multiplyScalar(0.75 + (k % 4) * 0.13));
  }
  planter(troncons, 'cocotier', (c) => c.cocotiers, [[lot.geometrie(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })]]);
}

export interface Monde { lueurs: THREE.MeshBasicMaterial; eau: THREE.MeshStandardMaterial; troncons: Troncons; animaux: Animaux }

export function creerMonde(scene: THREE.Scene, rendu: THREE.WebGLRenderer): Monde {
  const troncons = new Troncons();
  const carte = new CarteSol(rendu);
  const eau = new THREE.MeshStandardMaterial({ color: 0x2a211a, roughness: 0.04, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
  // L'ordre compte : le sol d'abord, puis les murs, puis ce qui les habille.
  troncons.fabriquer(carte.fabrique);
  const lueurs = creerBatiments(troncons);
  creerArbres(troncons);
  creerCocotiers(troncons);
  creerDecor(troncons);
  creerObjets(troncons);
  creerPoteaux(troncons);
  creerBordures(troncons);
  const animaux = new Animaux();
  scene.add(animaux.racine, creerSol(eau, troncons, carte), creerMer(), ...creerLointain(troncons), troncons.racine);
  return { lueurs, eau, troncons, animaux };
}
