/**
 * Carrosseries des véhicules de la circulation, modélisées par le code, sans marque ni modèle réel.
 * Avant vers -z, origine au sol, au centre. Chaque sommet porte une couleur et une fiche :
 * part de peinture (teintée par véhicule), lueur la nuit, feu de freinage, brillance.
 */
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Sorte } from './trafic';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Matiere = readonly [couleur: number, peinture: number, lueur: number, frein: number, brillance: number];
const M = {
  peinture: [0xffffff, 1, 0, 0, 0.75],
  bas: [0x24262a, 0, 0, 0, 0.25],
  verre: [0x090d10, 0, 0, 0, 1],
  miroir: [0x39444c, 0, 0, 0, 1],
  joint: [0x0b0c0d, 0, 0, 0, 0.1],
  habitacle: [0x35302b, 0, 0, 0, 0.05],
  siege: [0x5b5046, 0, 0, 0, 0.05],
  argent: [0xa9adb0, 0, 0, 0, 0.8],
  taxi: [0xf2ecd8, 0, 0.9, 0, 0.4],
  toile: [0x23262b, 0, 0, 0, 0.1],
  noir: [0x121315, 0, 0, 0, 0.35],
  pneu: [0x161616, 0, 0, 0, 0.05],
  chrome: [0xb9bdc0, 0, 0, 0, 0.95],
  alu: [0x85898d, 0, 0, 0, 0.7],
  rouille: [0x7a5238, 0, 0, 0, 0.1],
  selle: [0x1d1917, 0, 0, 0, 0.3],
  phare: [0xfff6e0, 0, 3.2, 0, 1],
  feu: [0x8c1410, 0, 1.2, 4, 0.8],
  cligno: [0xd9801c, 0, 0.25, 0, 0.8],
  bache: [0x2f5d86, 0, 0, 0, 0.05],
  sac: [0xcdbf9c, 0, 0, 0, 0.05],
  sac2: [0xb04a35, 0, 0, 0, 0.05],
  bidon: [0xd8a31a, 0, 0, 0, 0.3],
  bois: [0x7d5c3c, 0, 0, 0, 0.05],
} satisfies Record<string, Matiere>;
type NomMatiere = keyof typeof M;

/** Emplacement d'une plaque d'immatriculation ; `arriere` : lue de dos. */
export interface Plaque { y: number; z: number; l: number; arriere: boolean; incline: number }

class Assemblage {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly fic: number[] = [];

  ajouter(m: NomMatiere, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): void {
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    const plate = g.index ? g.toNonIndexed() : g;
    const p = plate.attributes.position!, n = plate.attributes.normal!;
    const [couleur, ...fiche] = M[m];
    const c = new THREE.Color(couleur);
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      // Poussière : le bas des caisses est plus terne.
      const s = M[m][1] ? 0.72 + 0.28 * Math.min(1, Math.max(0, (p.getY(i) - 0.25) / 0.45)) : 1;
      this.col.push(c.r * s, c.g * s, c.b * s);
      this.fic.push(...fiche);
    }
  }

  boite(m: NomMatiere, x: number, y: number, z: number, l: number, h: number, p: number, rx = 0, ry = 0): void {
    this.ajouter(m, new THREE.BoxGeometry(l, h, p), x, y, z, rx, ry);
  }
  galbe(m: NomMatiere, x: number, y: number, z: number, l: number, h: number, p: number, rx = 0): void {
    this.ajouter(m, new THREE.SphereGeometry(0.5, 10, 7).scale(l, h, p), x, y, z, rx);
  }
  tige(m: NomMatiere, a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 5): void {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1, true);
    g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1)));
    this.ajouter(m, g);
  }

  private readonly tolerie = new Map<NomMatiere, number[]>();

  /** Tôles et vitres : assemblées à la fin, pour adoucir les angles faibles et garder les arêtes franches. */
  faces(m: NomMatiere, liste: THREE.Vector3[][]): void {
    const pts = this.tolerie.get(m) ?? [];
    this.tolerie.set(m, pts);
    for (const f of liste) for (let k = 2; k < f.length; k++) for (const q of [f[0]!, f[k - 1]!, f[k]!]) pts.push(q.x, q.y, q.z);
  }

  /** Vitres à part : elles sont dessinées en transparence, par-dessus l'habitacle. */
  private readonly vitrage: THREE.BufferGeometry[] = [];
  readonly plaques: Plaque[] = [];

  vitres(): THREE.BufferGeometry | null {
    return this.vitrage[0] ?? null;
  }

  /** Avant `vitres`, qui en dépend. */
  geometrie(): THREE.BufferGeometry {
    for (const [m, pts] of this.tolerie) {
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      if (m === 'verre') this.vitrage.push(toCreasedNormals(g, 0.62));
      else this.ajouter(m, toCreasedNormals(g, 0.62));
    }
    this.tolerie.clear();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('fiche', new THREE.Float32BufferAttribute(this.fic, 4));
    return g;
  }
}

/** Coupe d'une voiture à la distance z : demi-largeur et hauteurs du bas, de la ceinture et du toit. */
interface Coupe { z: number; l: number; bas: number; ceinture: number; toit?: number; lt?: number }
interface Carrosserie {
  coupes: Coupe[];
  /** Montants : z des séparations entre vitres latérales. */
  montants: number[];
  /** Vitres latérales pleines, en tôle, entre ces deux z. */
  tole?: [number, number];
  /** Jeux de portes et de capot, dessinés le long du flanc à ces z. */
  portes?: number[];
  /** Rangées de sièges : z de chaque dossier. Le volant est devant la première. */
  sieges?: number[];
  /** Hauteur d'une baguette sur le flanc, si le modèle en a une. */
  baguette?: number;
  roues: [number, number];
  rayon: number;
}

/**
 * Carrosserie tendue entre des coupes. Le contour monte du bas de caisse à la ceinture, puis aux vitres
 * et au toit ; les normales sont lissées dans la longueur mais gardent l'arête de la ceinture.
 */
function caisse(a: Assemblage, c: Carrosserie): void {
  const en = (z: number): Required<Coupe> => {
    const q = c.coupes;
    let i = 1;
    while (i < q.length - 1 && q[i]!.z < z) i++;
    const u = q[i - 1]!, v = q[i]!, t = Math.min(1, Math.max(0, (z - u.z) / (v.z - u.z)));
    const m = (x: number, y: number) => x + (y - x) * t;
    return {
      z, l: m(u.l, v.l), bas: m(u.bas, v.bas), ceinture: m(u.ceinture, v.ceinture),
      toit: m(u.toit ?? u.ceinture, v.toit ?? v.ceinture), lt: m(u.lt ?? u.l * 0.93, v.lt ?? v.l * 0.93),
    };
  };
  const z0 = c.coupes[0]!.z, z1 = c.coupes.at(-1)!.z;
  const arcs = c.roues.flatMap((r) => Array.from({ length: 9 }, (_, i) => r - Math.cos((i / 8) * Math.PI) * (c.rayon + 0.07)));
  const zs = [...new Set([...c.coupes.map((q) => q.z), ...arcs, ...(c.portes ?? []), ...c.montants.flatMap((m) => [m - 0.035, m + 0.035])].map((z) => Math.round(z * 1000) / 1000))].filter((z) => z >= z0 && z <= z1).sort((x, y) => x - y);
  // Le bas de caisse remonte en arc au-dessus des roues.
  const bas = (z: number, b: number) => c.roues.reduce((m, r) => {
    const d = Math.abs(z - r), R = c.rayon + 0.07;
    return d < R ? Math.max(m, c.rayon + Math.sqrt(R * R - d * d)) : m;
  }, b);
  const profil = (z: number) => {
    const q = en(z), b = bas(z, q.bas);
    const h = q.ceinture - q.bas;
    // Flanc bombé : plus large à mi-hauteur.
    const flanc = [0, 0.3, 0.62, 0.9, 1].map((t) => {
      const y = Math.max(b, q.bas + h * t);
      const f = [0.95, 1, 1, 0.965, 0.9][Math.round(t === 0.3 ? 1 : t === 0.62 ? 2 : t === 0.9 ? 3 : t)]!;
      return V(q.l * (t === 1 ? 0.9 : f), y, z);
    });
    return { flanc, q };
  };
  const cotes = [1, -1];
  const face = (m: NomMatiere, s: number, p: THREE.Vector3[]) => {
    const f = p.map((v) => V(v.x * s, v.y, v.z));
    a.faces(m, [s > 0 ? f : f.reverse()]);
  };
  /** Fente sombre qui suit le galbe du flanc, et la largeur du capot si `dessus`. */
  const joint = (s: number, P: ReturnType<typeof profil>, dessus = false) => {
    const e = 0.004, z = P.flanc[0]!.z;
    const suite = P.flanc.map((v) => V(v.x + e, v.y, 0));
    if (dessus) suite.push(V(0, P.flanc[4]!.y + 0.05, 0));
    for (let k = dessus ? 4 : 2; k < suite.length; k++) face('joint', s, [V(suite[k - 1]!.x, suite[k - 1]!.y, z + e), V(suite[k - 1]!.x, suite[k - 1]!.y, z - e), V(suite[k]!.x, suite[k]!.y, z - e), V(suite[k]!.x, suite[k]!.y, z + e)]);
  };
  for (let i = 1; i < zs.length; i++) {
    const A = profil(zs[i - 1]!), B = profil(zs[i]!);
    const milieu = (zs[i - 1]! + zs[i]!) / 2;
    for (const s of cotes) {
      for (let k = 1; k < 5; k++) face(k === 1 ? 'bas' : 'peinture', s, [B.flanc[k - 1]!, A.flanc[k - 1]!, A.flanc[k]!, B.flanc[k]!]);
      const ha = A.q.toit - A.q.ceinture, hb = B.q.toit - B.q.ceinture;
      const ca = A.flanc[4]!, cb = B.flanc[4]!;
      if (ha < 0.02 && hb < 0.02) {
        // Capot ou coffre, légèrement bombé.
        const ma = V(0, ca.y + 0.045, ca.z), mb = V(0, cb.y + 0.045, cb.z);
        face('peinture', s, [cb, ca, ma, mb]);
        if (c.portes?.some((q) => Math.abs(q - zs[i]!) < 1e-3)) joint(s, B, true);
        continue;
      }
      const ta = V(A.q.lt, A.q.toit, ca.z), tb = V(B.q.lt, B.q.toit, cb.z);
      const incline = Math.abs(ha - hb) / (zs[i]! - zs[i - 1]!) > 0.45;
      const montant = c.montants.some((m) => Math.abs(m - milieu) < 0.04);
      if (c.portes?.some((q) => Math.abs(q - zs[i]!) < 1e-3)) joint(s, B);
      // Joint noir au pied des vitres.
      face('joint', s, [V(cb.x + 0.004, cb.y - 0.012, cb.z), V(ca.x + 0.004, ca.y - 0.012, ca.z), V(ca.x - 0.002, ca.y + 0.014, ca.z), V(cb.x - 0.002, cb.y + 0.014, cb.z)]);
      const plein = c.tole && milieu > c.tole[0] && milieu < c.tole[1];
      face(plein || montant ? 'peinture' : 'verre', s, [cb, ca, ta, tb].filter((p, k, l) => l.findIndex((o) => o.distanceTo(p) < 1e-3) === k));
      const xa = V(0, A.q.toit + (ha > 0.02 ? 0.035 : 0.045), ca.z), xb = V(0, B.q.toit + (hb > 0.02 ? 0.035 : 0.045), cb.z);
      // Pare-brise et lunette : la partie inclinée, bordée de montants peints.
      if (incline) {
        const r = 0.88;
        const ia = V(ta.x * r, ta.y + 0.004, ta.z), ib = V(tb.x * r, tb.y + 0.004, tb.z);
        face('peinture', s, [tb, ta, ia, ib]);
        face('verre', s, [ib, ia, xa, xb]);
      } else face('peinture', s, [tb, ta, xa, xb]);
    }
  }
  // Faces avant et arrière.
  for (const [z, sens] of [[z0, -1], [z1, 1]] as const) {
    const { flanc, q } = profil(z);
    for (const s of cotes) {
      for (let k = 1; k < 5; k++) face(k === 1 ? 'bas' : 'peinture', s * sens, [V(0, flanc[k]!.y, z), V(0, flanc[k - 1]!.y, z), V(sens * flanc[k - 1]!.x, flanc[k - 1]!.y, z), V(sens * flanc[k]!.x, flanc[k]!.y, z)].map((v) => V(v.x * sens, v.y, v.z)));
      if (q.toit - q.ceinture > 0.1) {
        const c0 = flanc[4]!;
        const poser = (m: NomMatiere, x0: number, x1: number, y0: number, y1: number, dz: number) => face(m, s * sens, [V(x0, y1, z + dz), V(x0, y0, z + dz), V(x1 * c0.x, y0, z + dz), V(x1 * q.lt, y1, z + dz)]);
        poser('peinture', 0, 1, c0.y, q.toit + 0.02, 0);
        poser('verre', 0, 0.84, c0.y + 0.05, q.toit - 0.1, sens * 0.006);
      }
    }
  }
  // Dessous et passages de roue sombres.
  if (c.baguette) for (let i = 1; i < zs.length; i++) {
    const [u, v] = [zs[i - 1]!, zs[i]!];
    if (c.roues.some((q) => Math.abs((u + v) / 2 - q) < c.rayon + 0.08) || u < z0 + 0.12 || v > z1 - 0.12) continue;
    for (const s of cotes) face('joint', s, [V(en(v).l + 0.012, c.baguette - 0.025, v), V(en(u).l + 0.012, c.baguette - 0.025, u), V(en(u).l + 0.012, c.baguette + 0.025, u), V(en(v).l + 0.012, c.baguette + 0.025, v)]);
  }
  // Habitacle : planche de bord, volant à gauche, sièges.
  if (c.sieges) {
    const q = c.coupes.find((o) => o.toit !== undefined)!, l = en(0).l;
    a.boite('habitacle', 0, q.ceinture - 0.13, q.z + 0.22, l * 1.7, 0.3, 0.5);
    a.ajouter('noir', new THREE.TorusGeometry(0.17, 0.016, 5, 14), -l * 0.42, q.ceinture + 0.02, c.sieges[0]! - 0.62, -0.45);
    a.boite('habitacle', 0, 0.5, (c.sieges[0]! + c.sieges.at(-1)!) / 2, l * 1.7, 0.08, c.sieges.at(-1)! - c.sieges[0]! + 1.3);
    c.sieges.forEach((z, i) => {
      for (const s of i ? [0] : cotes) {
        const largeur = i ? l * 1.55 : 0.5;
        a.boite('siege', s * l * 0.42, q.ceinture - 0.3, z - 0.24, largeur, 0.16, 0.5);
        a.boite('siege', s * l * 0.42, q.ceinture + (i ? -0.05 : 0.02), z + 0.05, largeur, i ? 0.48 : 0.62, 0.12, 0.14);
        if (!i) a.boite('siege', s * l * 0.42, Math.min(q.ceinture + 0.4, q.toit! - 0.2), z + 0.11, 0.24, 0.13, 0.08, 0.14);
      }
    });
  }
  const large = c.coupes[1]!.l;
  a.boite('noir', 0, (c.coupes[1]!.bas + 0.5) / 2, 0, large * 1.62, 0.5 - c.coupes[1]!.bas + 0.06, z1 - z0 - 0.3);
}

export const ROUES: Record<Sorte, { x: number; z: number; r: number; l: number; braque: boolean }[]> = {
  zem: [{ x: 0, z: -0.635, r: 0.3, l: 0.085, braque: true }, { x: 0, z: 0.635, r: 0.3, l: 0.085, braque: false }],
  tricycle: [{ x: 0, z: -1.18, r: 0.27, l: 0.1, braque: true }, { x: 0.52, z: 0.72, r: 0.27, l: 0.12, braque: false }, { x: -0.52, z: 0.72, r: 0.27, l: 0.12, braque: false }],
  berline: quatre(0.74, -1.3, 1.28, 0.3, 0.19),
  break: quatre(0.77, -1.33, 1.32, 0.33, 0.21),
  camionnette: quatre(0.77, -1.5, 1.45, 0.35, 0.22),
  minibus: quatre(0.78, -1.32, 1.4, 0.32, 0.2),
  taxi: quatre(0.74, -1.3, 1.28, 0.3, 0.19),
  compacte: quatre(0.72, -1.12, 1.1, 0.29, 0.18),
  quatreQuatre: quatre(0.79, -1.42, 1.32, 0.38, 0.25),
  camion: quatre(0.8, -2.05, 1.75, 0.4, 0.26),
  triporteur: [{ x: 0, z: -1.12, r: 0.24, l: 0.1, braque: true }, { x: 0.5, z: 0.92, r: 0.24, l: 0.11, braque: false }, { x: -0.5, z: 0.92, r: 0.24, l: 0.11, braque: false }],
};
function quatre(x: number, av: number, ar: number, r: number, l: number) {
  return [-1, 1].flatMap((s) => [{ x: s * x, z: av, r, l, braque: true }, { x: s * x, z: ar, r, l, braque: false }]);
}

/** Une roue de rayon 1 et de largeur 1, axe le long de x ; étirée ensuite pour chaque véhicule. */
export function formeRoue(): THREE.BufferGeometry {
  const a = new Assemblage();
  const t = Math.PI / 2;
  a.ajouter('pneu', new THREE.CylinderGeometry(1, 1, 0.8, 18, 1, true), 0, 0, 0, 0, 0, t);
  for (const s of [-1, 1]) {
    a.ajouter('pneu', new THREE.CylinderGeometry(s > 0 ? 0.62 : 1, s > 0 ? 1 : 0.62, 0.1, 18, 1, true), s * 0.45, 0, 0, 0, 0, -t);
    a.ajouter('alu', new THREE.CircleGeometry(0.64, 14), s * 0.38, 0, 0, 0, s * t);
    for (let i = 0; i < 5; i++) {
      const an = (i / 5) * 2 * Math.PI;
      a.ajouter('noir', new THREE.CircleGeometry(0.13, 6), s * 0.395, Math.cos(an) * 0.4, Math.sin(an) * 0.4, 0, s * t);
    }
    a.ajouter('chrome', new THREE.CircleGeometry(0.14, 8), s * 0.41, 0, 0, 0, s * t);
  }
  return a.geometrie();
}

/** Roue à rayons, pour les deux-roues. */
export function formeRoueFine(): THREE.BufferGeometry {
  const a = new Assemblage();
  const t = Math.PI / 2;
  a.ajouter('pneu', new THREE.TorusGeometry(0.87, 0.13, 6, 20).scale(1, 1, 3.4), 0, 0, 0, 0, t);
  a.ajouter('chrome', new THREE.TorusGeometry(0.73, 0.045, 5, 20).scale(1, 1, 3), 0, 0, 0, 0, t);
  a.ajouter('alu', new THREE.CylinderGeometry(0.24, 0.24, 0.9, 10), 0, 0, 0, 0, 0, t);
  for (let i = 0; i < 9; i++) {
    const an = (i / 9) * Math.PI;
    a.tige('chrome', V(i % 2 ? 0.25 : -0.25, Math.cos(an) * 0.72, Math.sin(an) * 0.72), V(i % 2 ? -0.25 : 0.25, -Math.cos(an) * 0.72, -Math.sin(an) * 0.72), 0.012, 3);
  }
  return a.geometrie();
}

type Phares = 'ronds' | 'carres' | 'fins';
function feux(a: Assemblage, av: number, ar: number, demi: number, y: number, yArriere = y, style: Phares = 'ronds', haut = false): void {
  for (const s of [-1, 1]) {
    if (style === 'ronds') {
      a.ajouter('chrome', new THREE.TorusGeometry(0.095, 0.016, 5, 14), s * (demi - 0.2), y, av - 0.04);
      a.galbe('phare', s * (demi - 0.2), y, av, 0.18, 0.18, 0.11);
    } else {
      const [l, h] = style === 'carres' ? [0.26, 0.15] : [0.34, 0.1];
      a.boite('joint', s * (demi - 0.2), y, av - 0.01, l + 0.04, h + 0.04, 0.06);
      a.boite('phare', s * (demi - 0.2), y, av - 0.025, l, h, 0.05);
    }
    a.boite('cligno', s * (demi - 0.02), y, av + 0.1, 0.05, 0.1, 0.12);
    // Feux arrière en colonne sur les utilitaires, en bandeau sur les berlines.
    if (haut) {
      a.boite('feu', s * (demi + 0.0), yArriere + 0.1, ar, 0.12, 0.26, 0.05);
      a.boite('cligno', s * (demi + 0.0), yArriere - 0.09, ar, 0.12, 0.1, 0.05);
    } else {
      a.boite('feu', s * (demi - 0.14), yArriere, ar, 0.26, 0.13, 0.05);
      a.boite('cligno', s * (demi - 0.33), yArriere, ar, 0.1, 0.13, 0.05);
    }
  }
  // Calandre.
  a.boite('joint', 0, y - 0.01, av - 0.005, demi * 1.08, 0.15, 0.05);
  for (let i = -1; i <= 1; i++) a.boite('chrome', 0, y - 0.01 + i * 0.045, av - 0.032, demi * 1.04, 0.009, 0.02);
  a.plaques.push({ y: y - 0.27, z: av - 0.085, l: 0.46, arriere: false, incline: 0 }, { y: yArriere - 0.16, z: ar + 0.045, l: 0.46, arriere: true, incline: 0 });
}

function retros(a: Assemblage, x: number, y: number, z: number): void {
  for (const s of [-1, 1]) {
    a.galbe('peinture', s * (x + 0.09), y, z, 0.19, 0.13, 0.1);
    a.boite('miroir', s * (x + 0.09), y, z + 0.05, 0.14, 0.09, 0.01);
  }
}
const poignees = (a: Assemblage, x: number, y: number, zs: number[]) => {
  for (const s of [-1, 1]) for (const z of zs) {
    a.boite('noir', s * x, y, z, 0.03, 0.025, 0.14);
  }
};

function berline(taxi = false): Assemblage {
  const a = new Assemblage();
  caisse(a, {
    coupes: [
      { z: -2.18, l: 0.7, bas: 0.32, ceinture: 0.68 }, { z: -2.02, l: 0.82, bas: 0.24, ceinture: 0.76 },
      { z: -1.0, l: 0.85, bas: 0.2, ceinture: 0.92 }, { z: -0.95, l: 0.85, bas: 0.2, ceinture: 0.93, toit: 0.94, lt: 0.76 },
      { z: -0.28, l: 0.86, bas: 0.2, ceinture: 0.94, toit: 1.38, lt: 0.6 }, { z: 0.72, l: 0.86, bas: 0.2, ceinture: 0.95, toit: 1.37, lt: 0.59 },
      { z: 1.38, l: 0.84, bas: 0.22, ceinture: 0.96, toit: 0.98, lt: 0.72 }, { z: 1.42, l: 0.84, bas: 0.22, ceinture: 0.97 },
      { z: 2.08, l: 0.8, bas: 0.28, ceinture: 0.93 }, { z: 2.18, l: 0.74, bas: 0.36, ceinture: 0.86 },
    ],
    montants: [0.2, 0.86], roues: [-1.3, 1.28], rayon: 0.3, portes: [-0.98, -0.7, 0.2, 0.96, 1.42], sieges: [0.28, 0.92], baguette: 0.55,
  });
  a.boite('bas', 0, 0.42, -2.19, 1.5, 0.16, 0.12);
  a.boite('bas', 0, 0.44, 2.19, 1.5, 0.16, 0.12);
  feux(a, -2.12, 2.17, 0.76, 0.66, 0.74);
  retros(a, 0.83, 0.98, -0.62);
  poignees(a, 0.845, 0.83, [0.05, 0.75]);
  if (taxi) {
    a.boite('joint', 0, 1.43, 0.05, 0.62, 0.03, 0.2);
    a.boite('taxi', 0, 1.5, 0.05, 0.56, 0.14, 0.14);
  } else a.tige('chrome', V(-0.6, 1.0, 1.6), V(-0.62, 1.7, 1.75), 0.006, 3);
  return a;
}

function breakTout(): Assemblage {
  const a = new Assemblage();
  caisse(a, {
    coupes: [
      { z: -2.22, l: 0.78, bas: 0.4, ceinture: 0.86 }, { z: -2.08, l: 0.88, bas: 0.32, ceinture: 0.98 },
      { z: -1.0, l: 0.9, bas: 0.28, ceinture: 1.08 }, { z: -0.95, l: 0.9, bas: 0.28, ceinture: 1.09, toit: 1.1, lt: 0.8 },
      { z: -0.42, l: 0.9, bas: 0.28, ceinture: 1.1, toit: 1.66, lt: 0.68 }, { z: 1.85, l: 0.9, bas: 0.28, ceinture: 1.12, toit: 1.66, lt: 0.67 },
      { z: 2.2, l: 0.86, bas: 0.36, ceinture: 1.1, toit: 1.5, lt: 0.66 },
    ],
    montants: [0.12, 0.92], roues: [-1.33, 1.32], rayon: 0.33, portes: [-0.98, -0.74, 0.12, 0.92], sieges: [0.22, 1.08], baguette: 0.68,
  });
  a.boite('bas', 0, 0.5, -2.24, 1.66, 0.2, 0.14);
  a.boite('bas', 0, 0.5, 2.23, 1.66, 0.2, 0.14);
  feux(a, -2.18, 2.2, 0.8, 0.84, 0.95, 'carres', true);
  retros(a, 0.88, 1.15, -0.68);
  poignees(a, 0.885, 0.96, [0.0, 0.8]);
  for (const s of [-1, 1]) a.tige('noir', V(s * 0.6, 1.73, -0.3), V(s * 0.6, 1.73, 1.8), 0.018);
  for (const z of [0.1, 1.3]) a.tige('noir', V(-0.62, 1.74, z), V(0.62, 1.74, z), 0.016);
  return a;
}

function camionnette(): Assemblage {
  const a = new Assemblage();
  caisse(a, {
    coupes: [
      { z: -2.42, l: 0.78, bas: 0.42, ceinture: 0.88 }, { z: -2.28, l: 0.86, bas: 0.36, ceinture: 0.99 },
      { z: -1.24, l: 0.88, bas: 0.32, ceinture: 1.08 }, { z: -1.2, l: 0.88, bas: 0.32, ceinture: 1.09, toit: 1.1, lt: 0.78 },
      { z: -0.68, l: 0.88, bas: 0.32, ceinture: 1.1, toit: 1.64, lt: 0.66 }, { z: 0.22, l: 0.88, bas: 0.32, ceinture: 1.1, toit: 1.63, lt: 0.66 },
      { z: 0.34, l: 0.87, bas: 0.32, ceinture: 1.1, toit: 1.56, lt: 0.66 },
    ],
    montants: [-0.1], roues: [-1.5, 9], rayon: 0.35, portes: [-1.22, -0.98, 0.2], sieges: [0.02],
  });
  // Benne ouverte, chargée de sacs.
  a.boite('peinture', 0, 0.72, 1.4, 1.62, 0.1, 2.06);
  for (const s of [-1, 1]) {
    a.boite('peinture', s * 0.83, 0.92, 1.4, 0.07, 0.42, 2.06);
    a.ajouter('noir', new THREE.CylinderGeometry(0.43, 0.43, 0.1, 14, 1, false, 0, Math.PI), s * 0.82, 0.42, 1.45, 0, Math.PI / 2, Math.PI / 2);
  }
  a.boite('peinture', 0, 0.92, 2.42, 1.7, 0.42, 0.06);
  a.boite('peinture', 0, 0.92, 0.42, 1.62, 0.42, 0.05);
  a.boite('noir', 0, 0.5, 1.35, 1.1, 0.3, 2);
  const sacs: [number, number, number][] = [[-0.45, 0.93, 0.85], [0.4, 0.93, 0.8], [-0.4, 0.93, 1.5], [0.42, 0.93, 1.5], [0, 1.18, 1.15], [-0.3, 0.93, 2.05], [0.45, 0.93, 2.05]];
  sacs.forEach(([x, y, z], i) => a.galbe(i % 3 === 1 ? 'sac2' : 'sac', x, y, z, 0.78, 0.38, 0.6));
  a.boite('bas', 0, 0.52, -2.44, 1.64, 0.2, 0.14);
  a.boite('chrome', 0, 0.48, 2.5, 1.5, 0.12, 0.08);
  feux(a, -2.38, 2.45, 0.78, 0.84, 0.86, 'carres', true);
  retros(a, 0.88, 1.16, -0.92);
  return a;
}

function minibus(): Assemblage {
  const a = new Assemblage();
  caisse(a, {
    coupes: [
      { z: -2.36, l: 0.82, bas: 0.38, ceinture: 0.98 }, { z: -2.24, l: 0.9, bas: 0.3, ceinture: 1.1, toit: 1.12, lt: 0.84 },
      { z: -1.62, l: 0.92, bas: 0.28, ceinture: 1.14, toit: 1.9, lt: 0.76 }, { z: 2.2, l: 0.92, bas: 0.28, ceinture: 1.16, toit: 1.92, lt: 0.78 },
      { z: 2.38, l: 0.89, bas: 0.36, ceinture: 1.14, toit: 1.82, lt: 0.76 },
    ],
    montants: [-0.78, 0.35, 1.4], roues: [-1.32, 1.4], rayon: 0.32, portes: [-1.66, -0.78, 0.35], sieges: [-0.82, 0.05, 0.9, 1.75],
  });
  // Galerie et bagages sous une bâche.
  for (const s of [-1, 1]) a.tige('chrome', V(s * 0.68, 2.05, -1), V(s * 0.68, 2.05, 2), 0.018);
  for (let z = -1; z <= 2; z += 0.6) a.tige('chrome', V(-0.68, 2.02, z), V(0.68, 2.02, z), 0.014);
  a.galbe('bache', 0, 2.16, 0.85, 1.25, 0.5, 1.7);
  a.galbe('sac', -0.2, 2.14, -0.4, 0.8, 0.36, 0.6);
  a.galbe('sac2', 0.35, 2.13, -0.55, 0.5, 0.32, 0.55);
  a.boite('bas', 0, 0.45, -2.38, 1.7, 0.2, 0.12);
  a.boite('bas', 0, 0.45, 2.4, 1.7, 0.2, 0.12);
  feux(a, -2.33, 2.38, 0.82, 0.86, 0.98, 'ronds', true);
  retros(a, 0.92, 1.26, -1.86);
  for (const s of [-1, 1]) a.boite('noir', s * 0.925, 0.98, 0.9, 0.012, 0.03, 2.2);
  return a;
}

/** Moto-taxi : plus légère que celle du joueur, car il y en a beaucoup. */
function zem(): Assemblage {
  const a = new Assemblage();
  a.galbe('peinture', 0, 0.84, -0.17, 0.28, 0.25, 0.5, 0.2);
  a.galbe('peinture', 0, 0.8, 0.03, 0.17, 0.15, 0.34, 0.25);
  for (const s of [-1, 1]) a.galbe('argent', s * 0.115, 0.84, -0.17, 0.06, 0.13, 0.32, 0.2);
  a.galbe('selle', 0, 0.79, 0.4, 0.26, 0.13, 0.86, 0.03);
  a.galbe('peinture', 0, 0.71, 0.66, 0.2, 0.12, 0.36, 0.15);
  for (const s of [-1, 1]) {
    a.galbe('peinture', s * 0.1, 0.62, 0.24, 0.05, 0.17, 0.3);
    a.tige('chrome', V(s * 0.085, 0.3, -0.635), V(s * 0.085, 0.92, -0.4), 0.02);
    a.tige('noir', V(s * 0.075, 0.34, 0.16), V(s * 0.075, 0.3, 0.635), 0.018);
    a.tige('chrome', V(s * 0.1, 0.36, 0.585), V(s * 0.1, 0.72, 0.46), 0.024);
    a.tige('chrome', V(0, 0.99, -0.4), V(s * 0.24, 1.07, -0.38), 0.013);
    a.tige('noir', V(s * 0.24, 1.07, -0.38), V(s * 0.385, 1.05, -0.3), 0.018);
    a.tige('noir', V(s * 0.22, 1.07, -0.39), V(s * 0.29, 1.26, -0.42), 0.006, 3);
    a.galbe('noir', s * 0.3, 1.29, -0.42, 0.13, 0.085, 0.03);
    a.tige('noir', V(s * 0.08, 0.3, 0.1), V(s * 0.23, 0.3, 0.1), 0.016);
    a.tige('noir', V(s * 0.08, 0.36, 0.42), V(s * 0.2, 0.36, 0.42), 0.014);
    a.tige('chrome', V(s * 0.11, 0.76, 0.6), V(s * 0.1, 0.85, 1.0), 0.011);
    a.galbe('cligno', s * 0.17, 0.68, 0.86, 0.06, 0.05, 0.06);
    a.galbe('cligno', s * 0.17, 0.87, -0.5, 0.06, 0.05, 0.06);
  }
  a.tige('noir', V(0, 0.8, -0.38), V(0, 0.3, -0.16), 0.024);
  a.tige('noir', V(0, 0.3, -0.16), V(0, 0.42, 0.24), 0.024);
  a.tige('noir', V(0, 0.78, -0.2), V(0, 0.72, 0.7), 0.026);
  a.boite('noir', 0, 0.37, 0.07, 0.2, 0.2, 0.32);
  a.ajouter('alu', new THREE.CylinderGeometry(0.11, 0.11, 0.25, 10), 0, 0.36, 0.02, 0, 0, Math.PI / 2);
  a.boite('alu', 0, 0.53, -0.06, 0.17, 0.16, 0.16, -0.15);
  a.tige('chrome', V(0.11, 0.3, -0.18), V(0.14, 0.27, 0.26), 0.018);
  a.tige('chrome', V(0.145, 0.28, 0.26), V(0.155, 0.38, 0.86), 0.038, 8);
  a.galbe('peinture', 0, 0.9, -0.52, 0.23, 0.23, 0.17);
  a.galbe('phare', 0, 0.9, -0.585, 0.17, 0.17, 0.1);
  a.boite('noir', 0, 1.03, -0.46, 0.1, 0.03, 0.08, 0.6);
  // Garde-boue.
  for (const [z, m, debut, fin] of [[-0.635, 'peinture', 0.2, 2.6], [0.635, 'noir', 1.3, 3.05]] as const) {
    const g = new THREE.CylinderGeometry(0.345, 0.345, 0.12, 12, 1, true, debut - Math.PI / 2, fin - debut);
    g.rotateZ(Math.PI / 2);
    a.ajouter(m, g, 0, 0.3, z);
  }
  a.boite('feu', 0, 0.73, 0.93, 0.13, 0.07, 0.05);
  a.plaques.push({ y: 0.57, z: 0.965, l: 0.2, arriere: true, incline: -0.2 });
  return a;
}

/** Tricycle à benne : avant de moto, plateau chargé derrière. */
function tricycle(): Assemblage {
  const a = new Assemblage();
  a.galbe('peinture', 0, 0.8, -0.66, 0.28, 0.24, 0.5, 0.1);
  a.galbe('selle', 0, 0.76, -0.2, 0.3, 0.13, 0.56);
  a.boite('noir', 0, 0.4, -0.5, 0.22, 0.26, 0.36);
  a.galbe('peinture', 0, 0.9, -1.04, 0.24, 0.24, 0.18);
  a.galbe('phare', 0, 0.9, -1.11, 0.18, 0.18, 0.1);
  for (const s of [-1, 1]) {
    a.tige('chrome', V(s * 0.085, 0.27, -1.18), V(s * 0.085, 0.92, -0.92), 0.022);
    a.tige('chrome', V(0, 0.99, -0.92), V(s * 0.26, 1.07, -0.9), 0.014);
    a.tige('noir', V(s * 0.26, 1.07, -0.9), V(s * 0.4, 1.05, -0.82), 0.018);
    a.tige('noir', V(s * 0.1, 0.34, -0.6), V(s * 0.3, 0.44, 0.2), 0.028);
    a.boite('peinture', s * 0.6, 0.8, 0.82, 0.04, 0.36, 1.4);
    a.boite('feu', s * 0.5, 0.52, 1.54, 0.12, 0.08, 0.03);
    a.tige('noir', V(s * 0.1, 0.32, -0.55), V(s * 0.25, 0.32, -0.55), 0.016);
  }
  a.boite('noir', 0, 0.5, 0.8, 0.9, 0.1, 1.36);
  a.boite('peinture', 0, 0.61, 0.82, 1.22, 0.05, 1.42);
  a.boite('peinture', 0, 0.8, 0.12, 1.22, 0.36, 0.04);
  a.boite('peinture', 0, 0.8, 1.52, 1.22, 0.36, 0.04);
  a.tige('noir', V(0, 0.8, -0.9), V(0, 0.36, -0.7), 0.026);
  a.plaques.push({ y: 0.5, z: 1.56, l: 0.24, arriere: true, incline: 0 });
  for (const [x, z, h, m] of [[-0.28, 0.45, 0.34, 'sac'], [0.3, 0.45, 0.34, 'sac'], [-0.26, 1.1, 0.34, 'sac2'], [0.3, 1.08, 0.34, 'sac'], [0, 0.75, 0.34, 'sac']] as const) a.galbe(m, x, 0.82 + (x === 0 ? 0.24 : 0), z, 0.6, h, 0.62);
  a.boite('bois', 0, 1.13, 1.15, 0.7, 0.24, 0.42, 0, 0.2);
  return a;
}

function compacte(): Assemblage {
  const a = new Assemblage();
  caisse(a, {
    coupes: [
      { z: -1.82, l: 0.68, bas: 0.32, ceinture: 0.7 }, { z: -1.68, l: 0.79, bas: 0.24, ceinture: 0.8 },
      { z: -0.96, l: 0.82, bas: 0.2, ceinture: 0.94 }, { z: -0.92, l: 0.82, bas: 0.2, ceinture: 0.95, toit: 0.96, lt: 0.74 },
      { z: -0.3, l: 0.83, bas: 0.2, ceinture: 0.96, toit: 1.42, lt: 0.6 }, { z: 0.9, l: 0.83, bas: 0.2, ceinture: 0.99, toit: 1.42, lt: 0.59 },
      { z: 1.58, l: 0.8, bas: 0.24, ceinture: 1.0, toit: 1.04, lt: 0.68 }, { z: 1.72, l: 0.76, bas: 0.32, ceinture: 0.92 },
    ],
    montants: [0.18, 0.88], roues: [-1.12, 1.1], rayon: 0.29, portes: [-0.94, -0.7, 0.18, 0.88], sieges: [0.26, 0.98],
  });
  a.boite('bas', 0, 0.42, -1.82, 1.42, 0.2, 0.12);
  a.boite('bas', 0, 0.42, 1.74, 1.42, 0.2, 0.12);
  feux(a, -1.76, 1.72, 0.74, 0.68, 0.78, 'fins', true);
  retros(a, 0.8, 1.02, -0.6);
  poignees(a, 0.825, 0.85, [0.04, 0.74]);
  return a;
}

function quatreQuatre(): Assemblage {
  const a = new Assemblage();
  caisse(a, {
    coupes: [
      { z: -2.3, l: 0.84, bas: 0.5, ceinture: 1.0 }, { z: -2.2, l: 0.9, bas: 0.42, ceinture: 1.1 },
      { z: -1.0, l: 0.93, bas: 0.38, ceinture: 1.16 }, { z: -0.96, l: 0.93, bas: 0.38, ceinture: 1.17, toit: 1.18, lt: 0.84 },
      { z: -0.62, l: 0.93, bas: 0.38, ceinture: 1.18, toit: 1.82, lt: 0.74 }, { z: 2.0, l: 0.93, bas: 0.38, ceinture: 1.2, toit: 1.84, lt: 0.74 },
      { z: 2.16, l: 0.9, bas: 0.46, ceinture: 1.18, toit: 1.76, lt: 0.74 },
    ],
    montants: [0.12, 0.98], roues: [-1.42, 1.32], rayon: 0.38, portes: [-1.0, -0.8, 0.12, 0.98], sieges: [0.18, 1.06], baguette: 0.82,
  });
  a.boite('joint', 0, 0.6, -2.36, 1.78, 0.24, 0.16);
  a.boite('joint', 0, 0.6, 2.2, 1.78, 0.2, 0.14);
  // Roue de secours sur le hayon, pare-buffle, marchepieds, barres de toit.
  a.ajouter('pneu', new THREE.CylinderGeometry(0.37, 0.37, 0.2, 16), 0.12, 1.05, 2.3, Math.PI / 2);
  a.ajouter('alu', new THREE.CircleGeometry(0.22, 12), 0.12, 1.05, 2.405);
  for (const s of [-1, 1]) {
    a.tige('chrome', V(s * 0.45, 0.55, -2.44), V(s * 0.45, 1.05, -2.42), 0.03);
    a.boite('noir', s * 0.93, 0.42, 0, 0.16, 0.05, 1.7);
    a.tige('noir', V(s * 0.66, 1.92, -0.4), V(s * 0.66, 1.92, 1.9), 0.02);
  }
  a.tige('chrome', V(-0.6, 1.05, -2.42), V(0.6, 1.05, -2.42), 0.03);
  a.tige('chrome', V(-0.6, 0.76, -2.44), V(0.6, 0.76, -2.44), 0.022);
  feux(a, -2.26, 2.17, 0.84, 0.92, 0.95, 'carres', true);
  a.plaques[1]!.y = 0.6;
  a.plaques[1]!.z = 2.28;
  retros(a, 0.92, 1.24, -0.72);
  poignees(a, 0.925, 1.06, [0.0, 0.86]);
  return a;
}

/** Petit camion à ridelles, chargé de caisses et de bidons. */
function camion(): Assemblage {
  const a = new Assemblage();
  caisse(a, {
    coupes: [
      { z: -2.9, l: 0.88, bas: 0.5, ceinture: 1.24 }, { z: -2.86, l: 0.94, bas: 0.46, ceinture: 1.28, toit: 1.3, lt: 0.88 },
      { z: -2.62, l: 0.95, bas: 0.44, ceinture: 1.3, toit: 2.06, lt: 0.82 }, { z: -1.4, l: 0.95, bas: 0.44, ceinture: 1.3, toit: 2.08, lt: 0.82 },
    ],
    montants: [-1.62], roues: [-2.05, 9], rayon: 0.4, portes: [-2.5, -1.62], sieges: [-1.62],
  });
  a.boite('noir', 0, 0.62, 0.8, 0.9, 0.24, 4.2);
  a.boite('bois', 0, 0.94, 0.86, 1.88, 0.1, 4.2);
  for (const s of [-1, 1]) {
    for (const y of [1.12, 1.32, 1.52]) a.boite('bois', s * 0.93, y, 0.86, 0.04, 0.14, 4.2);
    for (let z = -1.2; z <= 2.95; z += 0.82) a.boite('peinture', s * 0.965, 1.28, z, 0.04, 0.72, 0.07);
    a.ajouter('noir', new THREE.CylinderGeometry(0.47, 0.47, 0.34, 14, 1, false, 0, Math.PI), s * 0.76, 0.46, 1.75, 0, Math.PI / 2, Math.PI / 2);
    a.tige('noir', V(s * 0.95, 1.6, -2.72), V(s * 1.05, 1.75, -2.78), 0.012, 4);
    a.boite('noir', s * 1.06, 1.62, -2.78, 0.13, 0.26, 0.05);
  }
  for (const z of [-1.24, 2.96]) for (const y of [1.12, 1.32, 1.52]) a.boite('bois', 0, y, z, 1.86, 0.14, 0.04);
  const charge: [NomMatiere, number, number, number][] = [['sac', -0.5, 1.2, -0.7], ['sac2', 0.45, 1.2, -0.7], ['sac', 0, 1.2, 0], ['sac', -0.55, 1.2, 0.65], ['sac2', 0.5, 1.2, 0.6], ['sac', -0.1, 1.55, -0.35], ['sac', 0.35, 1.55, 0.35], ['sac2', -0.4, 1.55, 0.5]];
  for (const [m, x, y, z] of charge) a.galbe(m, x, y, z, 0.85, 0.44, 0.75);
  for (const [x, z] of [[-0.55, 1.5], [0, 1.5], [0.55, 1.5], [-0.55, 2.15], [0, 2.15], [0.55, 2.15]] as const) {
    a.ajouter('bidon', new THREE.CylinderGeometry(0.2, 0.2, 0.5, 10), x, 1.25, z);
    a.ajouter('bidon', new THREE.CylinderGeometry(0.06, 0.18, 0.1, 8), x, 1.55, z);
  }
  a.boite('noir', 0, 0.56, -2.92, 1.84, 0.24, 0.14);
  feux(a, -2.88, 2.99, 0.86, 0.84, 0.8, 'ronds', true);
  return a;
}

/** Taxi à trois roues, capoté de toile : cabine jaune, banquette pour deux ou trois clients. */
function triporteur(): Assemblage {
  const a = new Assemblage();
  caisse(a, {
    coupes: [
      { z: -1.32, l: 0.36, bas: 0.5, ceinture: 0.86 }, { z: -1.2, l: 0.46, bas: 0.42, ceinture: 1.0, toit: 1.02, lt: 0.44 },
      { z: -0.86, l: 0.56, bas: 0.36, ceinture: 1.05, toit: 1.7, lt: 0.5 }, { z: -0.8, l: 0.57, bas: 0.36, ceinture: 1.05, toit: 1.72, lt: 0.5 },
    ],
    montants: [], roues: [-9, 9], rayon: 0.24,
  });
  // Bas de caisse, ailes et toile tendue sur des arceaux ; les côtés restent ouverts.
  a.boite('peinture', 0, 0.38, 0.15, 1.16, 0.1, 2.0);
  a.boite('peinture', 0, 0.68, 0.95, 1.22, 0.56, 0.72);
  a.boite('toile', 0, 1.36, 1.3, 1.14, 0.84, 0.03);
  const g = new THREE.CylinderGeometry(0.68, 0.68, 2.2, 14, 1, true, Math.PI * 0.28, Math.PI * 0.44);
  a.ajouter('toile', g.rotateY(Math.PI / 2).rotateX(0).applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2)).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)), 0, 1.14, 0.22);
  a.boite('toile', 0, 1.76, 0.24, 1.12, 0.05, 2.16);
  for (const s of [-1, 1]) {
    for (const z of [-0.8, 0.45, 1.28]) a.tige('noir', V(s * 0.55, 0.42, z), V(s * 0.53, 1.76, z), 0.022);
    a.boite('toile', s * 0.555, 1.66, 0.24, 0.03, 0.2, 2.14);
    a.boite('toile', s * 0.56, 1.3, 0.95, 0.025, 0.72, 0.66);
    a.boite('peinture', s * 0.56, 0.7, 0.5, 0.05, 0.5, 0.12);
    a.boite('feu', s * 0.48, 0.72, 1.33, 0.14, 0.1, 0.03);
    a.galbe('cligno', s * 0.4, 0.92, -1.22, 0.1, 0.07, 0.08);
    a.tige('noir', V(0, 1.02, -0.92), V(s * 0.3, 1.06, -0.72), 0.014);
  }
  a.boite('siege', 0, 0.76, 0.75, 1.06, 0.12, 0.46);
  a.boite('siege', 0, 1.08, 1.05, 1.06, 0.5, 0.1, 0.12);
  a.boite('siege', 0, 0.68, -0.12, 0.6, 0.12, 0.4);
  a.galbe('peinture', 0, 0.5, -1.2, 0.26, 0.2, 0.5);
  a.ajouter('joint', new THREE.CylinderGeometry(0.09, 0.09, 0.04, 14), 0, 0.72, -1.36, Math.PI / 2);
  a.galbe('phare', 0, 0.72, -1.38, 0.16, 0.16, 0.07);
  a.boite('joint', 0, 0.54, -1.34, 0.4, 0.05, 0.05);
  a.plaques.push({ y: 0.55, z: 1.34, l: 0.24, arriere: true, incline: 0 });
  return a;
}

export interface Forme { caisse: THREE.BufferGeometry; vitres: THREE.BufferGeometry | null; plaques: Plaque[] }
const ATELIER: Record<Sorte, () => Assemblage> = { zem, tricycle, triporteur, taxi: () => berline(true), berline, compacte, break: breakTout, quatreQuatre, camionnette, minibus, camion };
export function fabriquer(sorte: Sorte): Forme {
  const a = ATELIER[sorte]();
  return { caisse: a.geometrie(), vitres: a.vitres(), plaques: a.plaques };
}

/** Siège du conducteur, repère du véhicule ; null pour ceux qui ont une selle. */
export const VOLANT: Partial<Record<Sorte, { x: number; y: number; z: number }>> = {
  taxi: { x: -0.36, y: -0.16, z: 0.18 }, berline: { x: -0.36, y: -0.16, z: 0.18 }, compacte: { x: -0.35, y: -0.13, z: 0.16 },
  break: { x: -0.38, y: 0.1, z: 0.12 }, quatreQuatre: { x: -0.39, y: 0.24, z: 0.08 }, camionnette: { x: -0.37, y: 0.08, z: -0.08 },
  minibus: { x: -0.39, y: 0.3, z: -0.92 }, camion: { x: -0.4, y: 0.48, z: -1.72 }, triporteur: { x: 0, y: 0.16, z: -0.12 },
};
