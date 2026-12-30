/**
 * Bâtiments du quartier. Les contours sont réels (OpenStreetMap, Google, Microsoft) ; les hauteurs,
 * les façades, les couleurs et les commerces sont inventés, faute de relevé sur place.
 */
import * as THREE from 'three';
import { choisir, deplacer, hasard } from '../outils';
import { facade, nouveauxLots, panneau, placer, POUSSIERE, poseFacade, type Lots } from './facades';
import { materiauDecor, materiauGrille } from './materiaux';
import { cathedrale, grandMarche } from './monuments';
import { BATIMENTS, dansPolygone, distanceMurs, distancePlage, distancesSols, margeFacades, ZONE, type Point } from './plan';
import { centreDe, styleDe, type Style } from './style';
import { NB_PANNEAUX, textureEnduit, textureEnseignes, textureLueur } from './textures';
import { COTE, ombres, parMorceau, type Troncons } from './troncons';

const teinte = (c: THREE.ColorRepresentation, k: number) => new THREE.Color(c).multiplyScalar(k);

export function toitPlat(c: Point[]): THREE.BufferGeometry {
  return new THREE.ShapeGeometry(new THREE.Shape(c.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2);
}

function toiture(lots: Lots, c: Point[], s: Style, r: () => number): void {
  const m = lots.murs, v = lots.reliefs, { h } = s;
  placer(lots, new THREE.Matrix4());
  const [cx, cz] = centreDe(c);
  m.motif = v.motif = 0;
  if (s.tole && c.length === 4 && s.aire > 30) {
    // Toit à deux pans, faîtage dans la longueur, tôle débordante.
    const cote = (i: number) => Math.hypot(c[(i + 1) % 4]![0] - c[i]![0], c[(i + 1) % 4]![1] - c[i]![1]);
    const q = cote(0) + cote(2) > cote(1) + cote(3) ? c : [c[1]!, c[2]!, c[3]!, c[0]!];
    const p = q.map(([x, z]) => new THREE.Vector2(x + (x - cx) * 0.05, z + (z - cz) * 0.05));
    const pente = Math.min(2.6, Math.min(cote(0), cote(1)) * (s.famille === 'galerie' ? 0.26 : 0.13));
    const croupe = s.famille === 'galerie' ? 0.3 : 0;
    const a = p[1]!.clone().lerp(p[2]!, 0.5), b = p[3]!.clone().lerp(p[0]!, 0.5);
    const f1 = b.clone().lerp(a, croupe), f2 = a.clone().lerp(b, croupe);
    const y = h + 0.05;
    const V = (w: THREE.Vector2, yy: number) => [w.x, yy, w.y];
    const pans = [[V(p[0]!, y), V(p[1]!, y), V(f2, y + pente), V(f1, y + pente)], [V(p[2]!, y), V(p[3]!, y), V(f1, y + pente), V(f2, y + pente)], [V(p[1]!, y), V(p[2]!, y), V(f2, y + pente)], [V(p[3]!, y), V(p[0]!, y), V(f1, y + pente)]];
    pans.forEach((pan, i) => {
      const g = new THREE.BufferGeometry();
      const tri = pan.length === 4 ? [0, 2, 1, 0, 3, 2] : [0, 2, 1];
      g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap((k) => pan[k]!), 3));
      const long = Math.hypot(pan[1]![0]! - pan[0]![0]!, pan[1]![2]! - pan[0]![2]!) / 4;
      const uv = pan.length === 4 ? [[0, 0], [long, 0], [long, 1], [0, 1]] : [[0, 0], [long, 0], [long / 2, 1]];
      g.setAttribute('uv', new THREE.Float32BufferAttribute(tri.flatMap((k) => uv[k]!), 2));
      g.computeVertexNormals();
      const pignon = i > 1 && !croupe;
      m.motif = pignon ? 0 : 34;
      m.ajouter(g, new THREE.Matrix4(), pignon ? s.mur : s.toit);
    });
    m.motif = 0;
    return;
  }
  m.motif = s.tole ? 1 : 0;
  m.ajouter(toitPlat(c), deplacer(0, h, 0), s.toit);
  m.motif = 0;
  if (s.tole || !dansPolygone(cx, cz, c)) return;
  m.faces = v.faces = 5;
  if (r() < 0.35 && s.famille !== 'bureau') {
    // Fers en attente d'un étage futur.
    c.forEach(([x, z]) => {
      const px = x + (cx - x) * 0.06, pz = z + (cz - z) * 0.06;
      v.boite(px, h + 0.6, pz, 0.3, 1.2, 0.3, 0xa39c92);
      for (const d of [-0.08, 0.08]) v.boite(px + d, h + 1.6, pz + d, 0.02, 0.9, 0.02, 0x7a4a34);
    });
  }
  if (r() < 0.45) {
    m.boite(cx, h + 0.6, cz, 1.4, 1.2, 1.4, 0x9c948a);
    m.ajouter(new THREE.CylinderGeometry(0.7, 0.75, 1.5, 10), deplacer(cx, h + 1.95, cz), choisir(r, [0x26292b, 0x26292b, 0x2f5d8c]));
  }
  const bord = (t: number): Point => [cx + (c[0]![0] - cx) * t, cz + (c[0]![1] - cz) * t];
  if (r() < 0.4) {
    const [x, z] = bord(0.5);
    v.boite(x, h + 0.6, z, 0.05, 1.2, 0.05, 0x777777);
    v.ajouter(new THREE.SphereGeometry(0.5, 10, 4, 0, 6.3, 0, 0.9).rotateX(1.1), deplacer(x, h + 1.1, z + 0.3), 0xc9c9c4);
  }
  if (s.aire > 120 && r() < 0.5) {
    // Cage d'escalier, avec antenne sur les plus hauts.
    const [x, z] = bord(0.35);
    m.faces = 6;
    m.boite(x, h + 1.3, z, 3, 2.6, 3.4, s.mur, s.sombre);
    if (s.etages > 2 && r() < 0.5) for (const [e, t] of [[0.12, 5], [0.05, 9]] as const) v.boite(x, h + 2.6 + t / 2, z, e, t, e, 0xb3463a);
  }
}

function batiment(lots: Lots, c: Point[], s: Style, graine: number): void {
  const r = hasard(graine);
  const garde = s.tole ? 0 : s.etages > 0 || s.aire > 120 ? 0.6 : 0;
  c.forEach((a, i) => {
    const b = c[(i + 1) % c.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    if (l < 0.05) return;
    const nx = dz / l, nz = -dx / l;
    const surRue = l > 3 && [0.25, 0.5, 0.75].filter((t) => margeFacades(a[0] + dx * t + nx * 1.3, a[1] + dz * t + nz * 1.3) > 0.4).length >= 2;
    const m = lots.murs;
    if (surRue) {
      // Une longue façade abrite plusieurs commerces voisins, de largeurs inégales.
      const n = Math.max(1, Math.round(l / (6.5 + r() * 4)));
      const parts = Array.from({ length: n }, () => 0.75 + r() * 0.6), somme = parts.reduce((x, y) => x + y, 0);
      let t = 0;
      for (const p of parts) {
        const large = (p / somme) * l;
        const x = a[0] + (dx * (t + large / 2)) / l, z = a[1] + (dz * (t + large / 2)) / l;
        placer(lots, poseFacade(x, z, nx, nz));
        const sol = distancesSols(x + nx * 0.2, z + nz * 0.2);
        facade(lots, large, s, r, Math.max(0, 0.1 - Math.max(sol.paves, sol.bitume, sol.terre)));
        t += large;
      }
      placer(lots, poseFacade(a[0] + dx / 2, a[1] + dz / 2, nx, nz));
    } else {
      placer(lots, poseFacade(a[0] + dx / 2, a[1] + dz / 2, nx, nz));
      m.faces = 1;
      if (s.famille === 'chantier') m.motif = 100;
      m.boite(0, s.h / 2, -0.05, l, s.h, 0.1, s.mur, s.sombre);
      m.motif = 0;
      if (l > 3.5) for (let e = 0; e <= s.etages; e++) for (let k = 0; k < Math.floor(l / 3.5); k++) {
        if (r() < 0.45) continue;
        m.eclat = r() < 0.3 ? 11 : 0;
        m.boite((k + 0.5) * 3.5 - (Math.floor(l / 3.5) * 3.5) / 2, 1.9 + (e ? s.rdc - s.niveau + e * s.niveau : 0), 0, 0.9, 1.1, 0.06, 0x342f29);
        m.eclat = 0;
      }
    }
    if (garde) {
      m.faces = 6;
      m.boite(0, s.h + garde / 2, -0.09, l, garde, 0.18, s.mur, s.sombre);
    }
  });
  toiture(lots, c, s, r);
}

const MURETS = [0xd9cdb8, 0xc9b08a, 0xa9a295, 0xa9a295, 0xe0d6c2, 0xb98a6a, 0xd9c27a, 0xa3b5a8, 0xcfc4b4];
const alea = (i: number, j: number) => {
  const t = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return t - Math.floor(t);
};

/** Clôtures des cours : elles suivent exactement la limite de la zone roulable. */
function* clotures(lots: Lots, x0: number, z0: number): Generator<void> {
  const N = COTE + 1;
  const libre = new Float32Array(N * N), murs = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      murs[j * N + i] = distanceMurs(x0 + i, z0 + j);
      libre[j * N + i] = margeFacades(x0 + i, z0 + j, murs[j * N + i]);
    }
    if (j % 8 === 7) yield;
  }
  const m = lots.murs, v = lots.reliefs;
  for (let j = 0; j < COTE; j++) for (let i = 0; i < COTE; i++) {
    const k = j * N + i;
    const coins = [k, k + 1, k + N + 1, k + N];
    const val = coins.map((q) => libre[q]!);
    if (val.every((w) => w > 0) || val.every((w) => w <= 0) || coins.some((q) => murs[q]! < 0.7)) continue;
    const x = x0 + i, z = z0 + j;
    const sommets: Point[] = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]];
    const pts: Point[] = [];
    for (let e = 0; e < 4; e++) {
      const a = val[e]!, b = val[(e + 1) % 4]!;
      if (a > 0 === b > 0) continue;
      const t = a / (a - b), p = sommets[e]!, q = sommets[(e + 1) % 4]!;
      pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
    if (pts.length !== 2) continue;
    const [a, b] = pts as [Point, Point];
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.05) continue;
    let nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l;
    if (margeFacades(mx + nx * 0.5, mz + nz * 0.5) < margeFacades(mx - nx * 0.5, mz - nz * 0.5)) {
      nx = -nx;
      nz = -nz;
    }
    // Rien dans l'eau, et une clôture de plage seulement en haut du sable.
    if (distancePlage(mx, mz) > 5 && Math.min(mx - ZONE.x0, ZONE.x1 - mx) > 4.6) continue;
    placer(lots, poseFacade(mx, mz, nx, nz));
    m.faces = v.faces = 6;
    if (Math.min(mx - ZONE.x0, ZONE.x1 - mx, mz - ZONE.z0, ZONE.z1 - mz) < 4.6) {
      // Fin de la zone construite : barrière de chantier rayée.
      const rouge = Math.floor(mx + mz) % 2 ? 0xc9321f : 0xf1ece0;
      m.boite(0, 0.95, 0, l + 0.02, 0.28, 0.08, rouge);
      m.boite(0, 0.45, 0, l + 0.02, 0.22, 0.08, rouge);
      continue;
    }
    // Chaque parcelle a sa clôture : la couleur et le genre changent tous les 14 m environ.
    const pi = Math.floor(mx / 14), pj = Math.floor(mz / 14);
    const couleur = MURETS[Math.floor(alea(pi, pj) * MURETS.length)]!, genre = alea(pj + 9, pi), h = 1.9 + alea(pi + 3, pj + 5) * 0.7;
    const sombre = teinte(couleur, 0.65);
    if (genre < 0.13) {
      // Tôles de récupération.
      m.motif = 34;
      const c = [0x93989a, 0x8a4f38, 0x9c6247, 0x7f8f96][Math.floor(alea(i + x0, j + z0) * 4)]!;
      m.boite(0, 1.05 + alea(i, j) * 0.1, 0, l + 0.05, 2.1, 0.05, c, teinte(c, 0.7));
      m.motif = 0;
    } else if (genre < 0.3) {
      // Muret surmonté de claustras.
      m.boite(0, 0.6, -0.1, l + 0.03, 1.2, 0.2, couleur, sombre);
      m.motif = 54;
      m.boite(0, h / 2 + 0.6, -0.1, l + 0.03, h - 1.2, 0.12, 0xc9c0ae);
      m.motif = 0;
      m.boite(0, h + 0.04, -0.1, l + 0.03, 0.08, 0.24, couleur);
    } else {
      if (genre > 0.85) m.motif = 100;
      m.boite(0, h / 2, -0.1, l + 0.03, h, 0.2, genre > 0.85 ? 0xa8a196 : couleur, sombre);
      m.motif = 0;
      m.boite(0, h + 0.04, -0.1, l + 0.03, 0.08, 0.3, 0xb3aa9c);
      if (genre > 0.45 && genre < 0.6) for (const d of [0.12, 0.26, 0.4]) v.boite(0, h + d, -0.1, l + 0.02, 0.015, 0.015, 0x55585a);
      if (genre > 0.72 && genre < 0.85) {
        // Bougainvillier qui déborde.
        for (let q = 0; q < 2; q++) {
          const w = alea(i * 3 + q, j);
          v.ajouter(new THREE.IcosahedronGeometry(0.42 + w * 0.3, 0), deplacer((w - 0.5) * l, h - 0.1 + w * 0.3, 0.05), w < 0.45 ? 0xc23a86 : w < 0.6 ? 0xe07ab0 : 0x4c7a34);
        }
      }
    }
    const t = alea(i + x0 * 1.3, j + z0 * 0.7);
    if (l > 0.5 && t < 0.035) {
      const portail = [0x2f5d8c, 0x2e6b4f, 0x7d3b2a, 0x3a3f42, 0xb0482e, 0x8c9396][Math.floor(t * 170)]!;
      m.motif = 35;
      m.boite(0, 1.2, 0.05, 3.1, 2.4, 0.1, portail, teinte(portail, 0.6));
      m.motif = 0;
      for (const d of [-1.7, 1.7]) m.boite(d, 1.35, 0, 0.36, 2.7, 0.36, teinte(couleur, 1.08), POUSSIERE);
      m.boite(0, 1.2, 0.11, 0.05, 2.4, 0.03, 0x25282c);
    } else if (l > 0.5 && t < 0.06) panneau(lots, Math.floor(t * 5000) % NB_PANNEAUX, 0, 1.35, 0.01, 0.9);
  }
}

/** Styles calculés une fois : le décor lointain et les façades détaillées doivent concorder. */
export const STYLES = BATIMENTS.map(styleDe);

export function creerBatiments(troncons: Troncons): THREE.MeshBasicMaterial {
  const murs = materiauDecor({ map: textureEnduit() }, true);
  const enseignes = materiauDecor({ map: textureEnseignes() });
  const grilles = materiauGrille();
  const lueurs = new THREE.MeshBasicMaterial({ map: textureLueur(), color: 0xffa95a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 });
  const parCle = parMorceau(BATIMENTS.map((b, i) => ({ b, i, x: centreDe(b.c)[0], z: centreDe(b.c)[1] })));

  troncons.fabriquer(function* (morceau) {
    const lots = nouveauxLots();
    for (const { b, i } of parCle.get(morceau.cle) ?? []) {
      if (b.nom === 'Grand Marché') grandMarche(lots, b.c);
      else if (b.nom?.startsWith('Cathédrale')) cathedrale(lots);
      else batiment(lots, b.c, STYLES[i]!, 9000 + i);
      yield;
    }
    yield* clotures(lots, morceau.x0, morceau.z0);
    yield;
    for (const [nom, mat, a] of [['murs', murs, Infinity], ['reliefs', murs, 85], ['details', murs, 34], ['enseignes', enseignes, Infinity], ['grilles', grilles, 60], ['lueurs', lueurs, 110]] as const) {
      if (lots[nom].vide) continue;
      const mesh = new THREE.Mesh(lots[nom].geometrie(), mat);
      if (nom === 'murs' || nom === 'reliefs') ombres(mesh);
      if (nom === 'enseignes' || nom === 'details') mesh.receiveShadow = true;
      if (nom === 'grilles') mesh.renderOrder = 9;
      if (nom === 'lueurs') mesh.renderOrder = 7;
      morceau.ajouter(mesh, 0, a);
      yield;
    }
  });
  return lueurs;
}
