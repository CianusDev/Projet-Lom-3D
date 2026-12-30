/** Décor visible : sols, façades, poteaux, arbres, ciel, lumière. Les dimensions viennent de plan.ts. */
import * as THREE from 'three';
import { hasard, Lot } from '../outils';
import { creerBatiments } from './batiments';
import { ARBRES, POTEAUX, RALENTISSEURS, RUE, TERRE, TROUS } from './plan';
import { textureBordSable, textureCiel, textureFeuillage, texturePaves, textureSable, textureTrou, textureUsure } from './textures';

/** Position calculée du soleil à Lomé, un 15 décembre vers 14 h 15 : 44° de hauteur, au sud-ouest. */
export const DIRECTION_SOLEIL = new THREE.Vector3(-0.543, 0.695, 0.472).normalize();
const BRUME = 0xe3d3b8;

function plan(l: number, p: number, x: number, y: number, z: number, materiau: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(l, p).rotateX(-Math.PI / 2), materiau);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
}

/** Couche posée sur le sol, décalée en profondeur pour ne pas scintiller. */
function couche(ordre: number, options: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -ordre, polygonOffsetUnits: -2 * ordre, ...options });
}

function creerSol(): THREE.Group {
  const g = new THREE.Group();
  const sable = textureSable();
  sable.repeat.set(20, 75);
  g.add(plan(80, 300, 0, 0, 0, new THREE.MeshLambertMaterial({ map: sable })));

  const longueur = 2 * RUE.demiLongueur;
  const paves = texturePaves();
  paves.repeat.set(RUE.demiChaussee, longueur / 2);
  g.add(plan(2 * RUE.demiChaussee, longueur, 0, 0.004, 0, couche(1, { map: paves })));
  const usure = plan(2 * RUE.demiChaussee, longueur, 0, 0.006, 0, couche(2, { map: textureUsure(), transparent: true, depthWrite: false }));
  usure.renderOrder = 1;
  g.add(usure);

  // Le sable déborde sur les pavés, et recouvre toute la portion en terre.
  const bord = textureBordSable();
  bord.repeat.set(1, longueur / 14);
  const matBord = couche(3, { map: bord, transparent: true, depthWrite: false });
  for (const cote of [-1, 1]) {
    const b = plan(2.6, longueur, cote * (RUE.demiChaussee - 0.7), 0.008, 0, matBord);
    if (cote > 0) b.rotation.y = Math.PI;
    b.renderOrder = 2;
    g.add(b);
  }
  const lt = TERRE.zMax - TERRE.zMin;
  const terre = textureSable();
  terre.repeat.set(2, lt / 4);
  g.add(plan(2 * RUE.demiChaussee, lt, 0, 0.007, (TERRE.zMax + TERRE.zMin) / 2, couche(3, { map: terre })));
  const bout = textureBordSable();
  bout.repeat.set(1, 1);
  const matBout = couche(4, { map: bout, transparent: true, depthWrite: false });
  for (const [z, sens] of [[TERRE.zMin, 1], [TERRE.zMax, -1], [-RUE.demiLongueur, -1], [RUE.demiLongueur, 1]] as const) {
    // Le ruban est tourné d'un quart de tour : son bord effiloché regarde les pavés.
    const b = plan(5, 2 * RUE.demiChaussee, 0, 0.009, z - sens * 1.2, matBout);
    b.rotation.y = (sens * Math.PI) / 2;
    b.renderOrder = 3;
    g.add(b);
  }

  const matTrou = couche(5, { map: textureTrou(), transparent: true, depthWrite: false });
  for (const t of TROUS) {
    const m = plan(2.3 * t.r, 2.3 * t.r, t.x, 0.012, t.z, matTrou);
    m.renderOrder = 4;
    g.add(m);
  }

  for (const b of RALENTISSEURS) {
    const forme = new THREE.PlaneGeometry(2 * RUE.demiChaussee, 2 * b.demiLongueur, 16, 12).rotateX(-Math.PI / 2);
    const p = forme.attributes.position!;
    const couleurs: number[] = [];
    for (let i = 0; i < p.count; i++) p.setY(i, 0.012 + b.hauteur * 0.5 * (1 + Math.cos((Math.PI * p.getZ(i)) / b.demiLongueur)));
    const plate = forme.toNonIndexed();
    for (let i = 0; i < plate.attributes.position!.count; i++) {
      const c = Math.floor(i / 6) % 4 < 2 ? 0.75 : 0.12;
      couleurs.push(c, c, c * 0.92);
    }
    plate.setAttribute('color', new THREE.Float32BufferAttribute(couleurs, 3));
    plate.computeVertexNormals();
    const m = new THREE.Mesh(plate, new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.position.z = b.z;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

function creerPoteaux(): THREE.Group {
  const g = new THREE.Group();
  const lot = new Lot();
  lot.ajouter(new THREE.CylinderGeometry(0.1, 0.16, 8.4, 10), new THREE.Matrix4().makeTranslation(0, 4.2, 0), 0x8d8478, 0x7a624a);
  lot.boite(0, 7.7, 0, 1.5, 0.1, 0.1, 0x5a4a3a);
  lot.boite(0, 7.1, 0, 1.1, 0.1, 0.1, 0x5a4a3a);
  for (const x of [-0.65, -0.25, 0.25, 0.65]) lot.boite(x, 7.84, 0, 0.07, 0.18, 0.07, 0xd9d4c8);
  lot.boite(0.18, 2.1, 0, 0.16, 0.42, 0.3, 0x6f7476);
  const mats = new THREE.InstancedMesh(lot.geometrie(), new THREE.MeshLambertMaterial({ vertexColors: true }), POTEAUX.length);
  POTEAUX.forEach((p, i) => mats.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, 0, p.z)));
  mats.castShadow = true;
  mats.computeBoundingSphere();
  g.add(mats);

  // Fils électriques : chaînettes entre poteaux, et branchements vers les façades.
  const pts: number[] = [];
  const fil = (a: THREE.Vector3, b: THREE.Vector3, fleche: number) => {
    const n = 10;
    const en = (t: number) => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - fleche * 4 * t * (1 - t), a.z + (b.z - a.z) * t] as const;
    for (let i = 0; i < n; i++) pts.push(...en(i / n), ...en((i + 1) / n));
  };
  const r = hasard(91);
  POTEAUX.forEach((p, i) => {
    const s = POTEAUX[i + 1];
    if (s) for (const [k, dx] of [-0.65, -0.25, 0.25, 0.65].entries()) {
      fil(new THREE.Vector3(p.x + dx, 7.9, p.z), new THREE.Vector3(s.x + dx, 7.9, s.z), 0.5 + 0.14 * k);
    }
    for (let k = 0; k < 6; k++) {
      const cote = r() < 0.5 ? -1 : 1;
      fil(new THREE.Vector3(p.x, 7.1, p.z), new THREE.Vector3(cote * 7.7, 4.6 + r() * 2.5, p.z + (r() - 0.5) * 22), 0.3 + r() * 0.5);
    }
  });
  const lignes = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.add(new THREE.LineSegments(lignes, new THREE.LineBasicMaterial({ color: 0x2b2622 })));
  return g;
}

function creerArbres(): THREE.Group {
  const g = new THREE.Group();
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
  for (const b of boules) for (let k = 0; k < 44; k++) {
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
  const troncs = new THREE.InstancedMesh(bois.geometrie(), matBois, ARBRES.length);
  const cimes = new THREE.InstancedMesh(geo, matFeuilles, ARBRES.length);
  ARBRES.forEach((a, i) => {
    const m = new THREE.Matrix4().makeRotationY(i * 2).setPosition(a.x, 0, a.z);
    troncs.setMatrixAt(i, m);
    cimes.setMatrixAt(i, m);
  });
  for (const m of [troncs, cimes]) {
    m.castShadow = m.receiveShadow = true;
    m.computeBoundingSphere();
    g.add(m);
  }
  // Bordure peinte autour du tronc, sous le rayon d'obstacle pour ne pas tromper l'œil.
  for (const a of ARBRES) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.58, 0.9, 14), new THREE.MeshLambertMaterial({ color: 0xe9e3d4 }));
    b.position.set(a.x, 0.45, a.z);
    b.castShadow = b.receiveShadow = true;
    g.add(b);
  }
  return g;
}

/** Cocotiers derrière les façades, qui dépassent des toits. */
function creerCocotiers(): THREE.InstancedMesh {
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
  const n = 22;
  const mesh = new THREE.InstancedMesh(lot.geometrie(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), n);
  for (let i = 0; i < n; i++) {
    const cote = i % 2 ? 1 : -1;
    const e = 0.85 + r() * 0.35;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(cote * (19 + r() * 7), 0, i < 18 ? -92 + i * 10.6 : (i < 20 ? -1 : 1) * (140 + r() * 4)),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.3),
      new THREE.Vector3(e, e, e),
    );
    mesh.setMatrixAt(i, m);
  }
  mesh.computeBoundingSphere();
  return mesh;
}

export interface Monde { soleil: THREE.DirectionalLight; ciel: THREE.Mesh }

export function creerMonde(scene: THREE.Scene, rendu: THREE.WebGLRenderer): Monde {
  scene.fog = new THREE.Fog(BRUME, 45, 330);
  const ciel = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 20),
    new THREE.MeshBasicMaterial({ map: textureCiel(), side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }),
  );
  ciel.renderOrder = -1;

  // Reflets du ciel sur la peinture et les chromes de la moto.
  const reflets = new THREE.Scene();
  reflets.add(ciel);
  const pmrem = new THREE.PMREMGenerator(rendu);
  scene.environment = pmrem.fromScene(reflets, 0.02, 1, 1000).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  scene.add(ciel);

  scene.add(new THREE.HemisphereLight(0xcfe2f2, 0xc79a6a, 1.55));
  const soleil = new THREE.DirectionalLight(0xffe6bd, 3.6);
  soleil.shadow.camera.left = soleil.shadow.camera.bottom = -34;
  soleil.shadow.camera.right = soleil.shadow.camera.top = 34;
  soleil.shadow.camera.near = 1;
  soleil.shadow.camera.far = 130;
  soleil.shadow.bias = -0.0004;
  soleil.shadow.normalBias = 0.04;
  scene.add(soleil, soleil.target);

  scene.add(creerSol(), creerBatiments(), creerPoteaux(), creerArbres(), creerCocotiers());
  return { soleil, ciel };
}

const pas = new THREE.Vector3();
const inverse = new THREE.Quaternion();
const versLumiere = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), DIRECTION_SOLEIL);

/** L'ombre suit la moto par pas d'un pixel, sinon ses bords tremblent en roulant. */
export function suivreSoleil(monde: Monde, x: number, z: number): void {
  const { soleil, ciel } = monde;
  const taille = 68 / soleil.shadow.mapSize.x;
  inverse.copy(versLumiere).invert();
  pas.set(x, 0, z).applyQuaternion(inverse);
  pas.x = Math.round(pas.x / taille) * taille;
  pas.y = Math.round(pas.y / taille) * taille;
  pas.applyQuaternion(versLumiere);
  soleil.target.position.copy(pas);
  soleil.position.copy(pas).addScaledVector(DIRECTION_SOLEIL, 65);
  ciel.position.set(x, 0, z);
}

