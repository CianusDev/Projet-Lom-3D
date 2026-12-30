/** Décor visible : sols, façades, poteaux, arbres. Les dimensions viennent de plan.ts. */
import * as THREE from 'three';
import { hasard, Lot } from '../outils';
import { TETES } from './ambiance';
import { creerBatiments } from './batiments';
import { creerDecor } from './decor';
import { materiauCouche, materiauDecor, materiauSol } from './materiaux';
import { ARBRES, champLibre, champMurs, DOS_D_ANE, lireChamp, POTEAUX, RALENTISSEURS, TROUS, ZONE } from './plan';
import { textureFeuillage, textureTrou } from './textures';
import { ombres, Troncons } from './troncons';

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

function creerSol(eau: THREE.Material, troncons: Troncons): THREE.Group {
  const g = new THREE.Group();
  g.add(plan(1000, 1000, 160, 0, -20, materiauSol()));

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

function creerPoteaux(troncons: Troncons): THREE.LineSegments {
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
  const pts: number[] = [];
  const fil = (a: THREE.Vector3, b: THREE.Vector3, fleche: number) => {
    const n = 9;
    const en = (t: number) => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - fleche * 4 * t * (1 - t), a.z + (b.z - a.z) * t] as const;
    for (let i = 0; i < n; i++) pts.push(...en(i / n), ...en((i + 1) / n));
  };
  const r = hasard(91);
  POTEAUX.forEach((p, i) => {
    const fx = Math.sin(p.angle), fz = Math.cos(p.angle);
    const s = POTEAUX[i + 1];
    if (s && s.rue === p.rue && Math.hypot(s.x - p.x, s.z - p.z) < 60) for (const [k, d] of [-0.65, -0.25, 0.25, 0.65].entries()) {
      fil(new THREE.Vector3(p.x + fx * d, 7.9, p.z + fz * d), new THREE.Vector3(s.x + fx * d, 7.9, s.z + fz * d), 0.5 + 0.14 * k);
    }
    for (let k = 0; k < 6; k++) {
      // On avance dans une direction au hasard jusqu'à toucher une façade.
      const a = r() * 2 * Math.PI, dx = Math.sin(a), dz = Math.cos(a);
      for (let d = 2; d < 22; d += 0.5) {
        if (lireChamp(champMurs, p.x + dx * d, p.z + dz * d) > 0.1) continue;
        fil(new THREE.Vector3(p.x, 7.1, p.z), new THREE.Vector3(p.x + dx * d, 3.9 + r() * 1.6, p.z + dz * d), 0.2 + d * 0.035);
        break;
      }
    }
  });
  const lignes = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return new THREE.LineSegments(lignes, new THREE.LineBasicMaterial({ color: 0x2b2622 }));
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
  const pose = (a: { x: number; z: number; taille: number }) =>
    new THREE.Matrix4().makeRotationY(a.x * 3).scale(new THREE.Vector3(a.taille, a.taille, a.taille)).setPosition(a.x, 0, a.z);
  // Pied chaulé, comme on en voit sur les arbres de rue.
  bois.ajouter(new THREE.CylinderGeometry(0.52, 0.58, 0.9, 12), new THREE.Matrix4().makeTranslation(0, 0.45, 0), 0xe9e3d4);
  // Aux arbres de la rue s'ajoutent ceux des cours, qui dépassent des clôtures.
  const tous = [...ARBRES, ...cours(9, 5, 211).slice(0, 60).map((c, i) => ({ ...c, taille: 0.7 + (i % 5) * 0.1 }))];
  troncons.instances(tous, bois.geometrie(), matBois, pose, ombres);
  troncons.instances(tous, geo, matFeuilles, pose, ombres);
}

/** Points au hasard dans les cours, loin des murs et hors de la zone roulable. */
function cours(ecart: number, recul: number, graine: number): { x: number; z: number }[] {
  const r = hasard(graine);
  const pts: { x: number; z: number }[] = [];
  for (let i = 0; i < 6000; i++) {
    const x = ZONE.x0 + r() * (ZONE.x1 - ZONE.x0), z = ZONE.z0 + r() * (ZONE.z1 - ZONE.z0);
    if (lireChamp(champLibre, x, z) < -1.5 && lireChamp(champMurs, x, z) > recul && pts.every((p) => Math.hypot(p.x - x, p.z - z) > ecart)) pts.push({ x, z });
  }
  return pts;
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
  const r = hasard(111);
  troncons.instances(cours(8, 2.2, 223).slice(0, 55), lot.geometrie(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), (c) => {
    const e = 0.8 + r() * 0.4;
    return new THREE.Matrix4().makeRotationY(r() * 6.3).scale(new THREE.Vector3(e, e, e)).setPosition(c.x, 0, c.z);
  });
}

export interface Monde { lueurs: THREE.MeshBasicMaterial; eau: THREE.MeshStandardMaterial; troncons: Troncons }

export function creerMonde(scene: THREE.Scene): Monde {
  const troncons = new Troncons();
  const eau = new THREE.MeshStandardMaterial({ color: 0x2a211a, roughness: 0.04, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
  const lueurs = creerBatiments(troncons);
  creerArbres(troncons);
  creerCocotiers(troncons);
  creerDecor(troncons);
  scene.add(creerSol(eau, troncons), creerPoteaux(troncons), troncons.racine);
  return { lueurs, eau, troncons };
}
