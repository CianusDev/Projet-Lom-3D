/**
 * Réseau de circulation calculé à partir des vraies rues : carrefours, voies à droite, virages, itinéraires.
 * Aucune dépendance à three.js. Tout est déduit de RUES et ZONE : agrandir la carte suffit à agrandir le réseau.
 */
import { marge, RUES, ZONE, type Point, type Rue } from '../monde/plan';

export interface Position { x: number; z: number; dx: number; dz: number }

/** Suite de points orientée que suit un véhicule. */
export class Trace {
  readonly cumul: number[] = [0];
  constructor(readonly p: Point[]) {
    for (let i = 1; i < p.length; i++) this.cumul.push(this.cumul[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]));
  }

  get longueur(): number {
    return this.cumul.at(-1)!;
  }

  en(s: number, sortie: Position = { x: 0, z: 0, dx: 0, dz: 0 }): Position {
    const { p, cumul } = this;
    let i = 1;
    while (i < p.length - 1 && cumul[i]! < s) i++;
    const a = p[i - 1]!, b = p[i]!;
    const l = cumul[i]! - cumul[i - 1]! || 1e-6;
    const t = Math.min(1, Math.max(0, (s - cumul[i - 1]!) / l));
    sortie.x = a[0] + (b[0] - a[0]) * t;
    sortie.z = a[1] + (b[1] - a[1]) * t;
    sortie.dx = (b[0] - a[0]) / l;
    sortie.dz = (b[1] - a[1]) / l;
    return sortie;
  }
}

export interface Noeud { id: number; x: number; z: number; aretes: Arete[] }
export interface Arete { a: Noeud; b: Noeud; trace: Trace; rue: Rue; aller: Voie; /** Null sur une chaussée à sens unique. */ retour: Voie | null }
/** Un sens de circulation sur un tronçon, ou un virage dans un carrefour. */
export interface Voie {
  id: number;
  trace: Trace;
  rue: Rue;
  /** Vitesse habituelle, m/s. */
  vitesse: number;
  /** Carrefour d'arrivée ; pour un virage, celui que l'on traverse. */
  noeud: Noeud;
  virage: boolean;
  /** Largeur roulable de chaque côté de l'axe de la voie. */
  demi: number;
  /** Assez large pour qu'une voiture y passe et en croise une autre. */
  voitures: boolean;
}

/** Recul par rapport à la limite de la zone, où se trouvent les barrières. */
const RECUL = 9;
const dedans = ([x, z]: Point) => x > ZONE.x0 + RECUL && x < ZONE.x1 - RECUL && z > ZONE.z0 + RECUL && z < ZONE.z1 - RECUL;
/** Deux points de rue plus proches que cela sont le même carrefour. */
const TOLERANCE = 0.3;

export const NOEUDS: Noeud[] = [];
export const ARETES: Arete[] = [];
export const VOIES: Voie[] = [];
let prochaineVoie = 0;

const vitesseRue = (r: Rue) => (r.service ? 3.2 : r.demi >= 4.2 ? 8.5 : r.demi >= 3.8 ? 7.5 : 6);

/** Coupe une rue aux limites de la zone. */
function decouper(p: Point[]): Point[][] {
  const morceaux: Point[][] = [];
  let ici: Point[] = [];
  for (let k = 0; k < p.length; k++) {
    if (k) {
      const a = p[k - 1]!, b = p[k]!;
      if (dedans(a) !== dedans(b)) {
        let t0 = 0, t1 = 1;
        for (let i = 0; i < 24; i++) {
          const t = (t0 + t1) / 2;
          if (dedans([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) === dedans(a)) t0 = t; else t1 = t;
        }
        ici.push([a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0]);
        if (dedans(a)) { morceaux.push(ici); ici = []; }
      }
    }
    if (dedans(p[k]!)) ici.push([...p[k]!]);
  }
  if (ici.length > 1) morceaux.push(ici);
  return morceaux.filter((m) => m.length > 1);
}

/**
 * Décale un tracé vers sa droite et raccourcit ses deux bouts. Là où un mur ou un poteau mord sur la
 * voie, celle-ci se rapproche de l'axe. `serre` : le plus petit écart qu'il a fallu garder.
 */
function decaler(t: Trace, ecart: number, debut: number, fin: number): { trace: Trace; serre: number; libre: number } {
  const s0 = Math.min(debut, t.longueur * 0.42), s1 = t.longueur - Math.min(fin, t.longueur * 0.42);
  const n = Math.max(1, Math.round((s1 - s0) / 2));
  const axe = Array.from({ length: n + 1 }, (_, i) => {
    const s = s0 + ((s1 - s0) * i) / n;
    // Direction moyennée : la voie ne fait pas de cassure aux angles de la rue.
    const a = t.en(Math.max(0, s - 2)), b = t.en(Math.min(t.longueur, s + 2)), q = t.en(s);
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: q.x, z: q.z, nx: -(b.z - a.z) / l, nz: (b.x - a.x) / l };
  });
  const possible = axe.map((q) => {
    for (let e = ecart; e > 0; e -= 0.2) if (marge(q.x + q.nx * e, q.z + q.nz * e) > 1.05) return e;
    return 0;
  });
  // On s'écarte avant l'obstacle, pas au dernier moment.
  const large = possible.map((_, i) => Math.min(...possible.slice(Math.max(0, i - 3), i + 4)));
  const doux = large.map((_, i) => { const v = large.slice(Math.max(0, i - 2), i + 3); return v.reduce((x, y) => x + y) / v.length; });
  const p = axe.map((q, i): Point => [q.x + q.nx * doux[i]!, q.z + q.nz * doux[i]!]);
  return { trace: new Trace(p), serre: Math.min(...doux), libre: Math.min(...p.map(([x, z]) => marge(x, z))) };
}

/** Regroupe les points presque confondus, et coupe une rue là où une autre vient buter dessus. */
function souder(lignes: Point[][]): Map<Point, string> {
  const bouts = lignes.flatMap((p) => [p[0]!, p.at(-1)!]);
  for (const p of lignes) for (const q of bouts) for (let k = 1; k < p.length; k++) {
    const a = p[k - 1]!, b = p[k]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / l2;
    if (t * Math.sqrt(l2) < TOLERANCE || (1 - t) * Math.sqrt(l2) < TOLERANCE) continue;
    if (Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dz) < TOLERANCE) {
      p.splice(k, 0, [q[0], q[1]]);
      break;
    }
  }
  const cases = new Map<string, { q: Point; nom: string }[]>();
  const noms = new Map<Point, string>();
  for (const q of lignes.flat()) {
    const i = Math.floor(q[0]), j = Math.floor(q[1]);
    let nom: string | undefined;
    for (let u = -1; u <= 1 && !nom; u++) for (let v = -1; v <= 1 && !nom; v++) {
      nom = cases.get(`${i + u},${j + v}`)?.find((o) => Math.hypot(o.q[0] - q[0], o.q[1] - q[1]) < TOLERANCE)?.nom;
    }
    if (!nom) {
      nom = `${q[0]},${q[1]}`;
      cases.set(`${i},${j}`, [...(cases.get(`${i},${j}`) ?? []), { q, nom }]);
    }
    noms.set(q, nom);
  }
  return noms;
}

/** Boulevard à deux chaussées : chacune est tracée dans son sens de circulation, l'autre est à sa gauche. */
function sensUnique(rue: Rue): boolean {
  if (rue.demi < 6) return false;
  const milieu = (r: Rue) => new Trace(r.p);
  const t = milieu(rue), q = t.en(t.longueur / 2);
  return RUES.some((o) => {
    if (o === rue || o.demi < 6) return false;
    const u = milieu(o);
    for (let s = 0; s <= u.longueur; s += 5) {
      const w = u.en(s);
      const ex = w.x - q.x, ez = w.z - q.z;
      const gauche = ex * q.dz - ez * q.dx;
      if (w.dx * q.dx + w.dz * q.dz < -0.6 && gauche > 5 && gauche < 35 && Math.abs(ex * q.dx + ez * q.dz) < 8) return true;
    }
    return false;
  });
}

function construire(): void {
  const morceaux = RUES.flatMap((rue) => decouper(rue.p).map((p) => ({ rue, p })));
  const noms = souder(morceaux.map((m) => m.p));
  const cle = (q: Point) => noms.get(q)!;
  const usages = new Map<string, number>();
  for (const { p } of morceaux) p.forEach((q, i) => usages.set(cle(q), (usages.get(cle(q)) ?? 0) + (i === 0 || i === p.length - 1 ? 2 : 1)));
  const noeuds = new Map<string, Noeud>();
  const noeud = (q: Point): Noeud => {
    let n = noeuds.get(cle(q));
    if (!n) {
      n = { id: NOEUDS.length, x: q[0], z: q[1], aretes: [] };
      noeuds.set(cle(q), n);
      NOEUDS.push(n);
    }
    return n;
  };
  const brutes: { a: Noeud; b: Noeud; trace: Trace; rue: Rue }[] = [];
  for (const { rue, p } of morceaux) {
    let debut = 0;
    for (let i = 1; i < p.length; i++) {
      if (i < p.length - 1 && usages.get(cle(p[i]!))! < 2) continue;
      const trace = new Trace(p.slice(debut, i + 1));
      const a = noeud(p[debut]!), b = noeud(p[i]!);
      debut = i;
      if (trace.longueur > 1 && a !== b) brutes.push({ a, b, trace, rue });
    }
  }
  const largeur = (n: Noeud, sauf: object) => brutes.reduce((m, e) => (e !== sauf && (e.a === n || e.b === n) ? Math.max(m, e.rue.demi) : m), 0);
  for (const e of brutes) {
    const ra = largeur(e.a, e), rb = largeur(e.b, e);
    const { demi } = e.rue;
    const envers = new Trace([...e.trace.p].reverse());
    const voie = (t: Trace, n: Noeud, d: number, f: number): Voie => {
      const { trace, serre, libre } = decaler(t, demi / 2, d, f);
      const v: Voie = {
        id: prochaineVoie++, trace, rue: e.rue, vitesse: vitesseRue(e.rue), noeud: n, virage: false,
        demi: Math.min(demi / 2, Math.max(0.4, libre)), voitures: !e.rue.service && serre > 0.95 && libre > 0.95,
      };
      VOIES.push(v);
      return v;
    };
    const arete: Arete = { ...e, aller: voie(e.trace, e.b, ra + 1.2, rb + 1.2), retour: sensUnique(e.rue) ? null : voie(envers, e.a, rb + 1.2, ra + 1.2) };
    ARETES.push(arete);
    e.a.aretes.push(arete);
    e.b.aretes.push(arete);
  }
}
construire();

const virages = new Map<string, Voie>();
/** Courbe douce entre la fin d'une voie et le début d'une autre. */
export function virage(de: Voie, vers: Voie): Voie {
  const k = `${de.id}>${vers.id}`;
  const deja = virages.get(k);
  if (deja) return deja;
  const a = de.trace.en(de.trace.longueur), b = vers.trace.en(0);
  const l = Math.hypot(b.x - a.x, b.z - a.z);
  const droit = a.dx * b.dx + a.dz * b.dz;
  const c = droit < -0.8 ? Math.max(2.4, l * 0.9) : l * (droit > 0.9 ? 0.33 : 0.42);
  const p: Point[] = [];
  const n = Math.max(4, Math.round(l / 0.8));
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const q = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
    p.push([
      q[0] * a.x + q[1] * (a.x + a.dx * c) + q[2] * (b.x - b.dx * c) + q[3] * b.x,
      q[0] * a.z + q[1] * (a.z + a.dz * c) + q[2] * (b.z - b.dz * c) + q[3] * b.z,
    ]);
  }
  const v: Voie = {
    id: prochaineVoie++, trace: new Trace(p), rue: vers.rue, noeud: de.noeud, virage: true, demi: Math.min(de.demi, vers.demi), voitures: de.voitures && vers.voitures,
    vitesse: droit > 0.9 ? Math.min(de.vitesse, vers.vitesse) : droit < -0.8 ? 1.8 : 3.4,
  };
  virages.set(k, v);
  return v;
}

/** Voies où l'on peut continuer. Demi-tour seulement s'il n'y a pas d'autre choix. */
export function sorties(v: Voie, voiture: boolean): Voie[] {
  const s: Voie[] = [];
  let demiTour: Voie | null = null;
  for (const e of v.noeud.aretes) {
    const suite = e.a === v.noeud ? e.aller : e.retour;
    if (!suite || (voiture && !suite.voitures)) continue;
    if (e.aller === v || e.retour === v) demiTour = suite;
    else s.push(suite);
  }
  return s.length || !demiTour ? s : [demiTour];
}

export const impasse = (n: Noeud) => n.aretes.length < 2;

const croisements = new Map<string, boolean>();
/** Vrai si deux virages du même carrefour se coupent ou se frôlent. */
export function secroisent(a: Voie, b: Voie): boolean {
  if (a === b) return false; // l'un suit l'autre
  const k = a.id < b.id ? `${a.id},${b.id}` : `${b.id},${a.id}`;
  let r = croisements.get(k);
  if (r === undefined) {
    r = a.trace.p.some((p) => b.trace.p.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.9));
    croisements.set(k, r);
  }
  return r;
}

/** Plus proche point du réseau : tronçon et distance le long de son tracé. */
export function accrocher(x: number, z: number): { arete: Arete; s: number; d: number } | null {
  let m: { arete: Arete; s: number; d: number } | null = null;
  for (const arete of ARETES) {
    const { p, cumul } = arete.trace;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1]!, b = p[i]!;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
      if (!m || d < m.d) m = { arete, s: cumul[i - 1]! + t * (cumul[i]! - cumul[i - 1]!), d };
    }
  }
  return m;
}

const tranche = (t: Trace, s0: number, s1: number): Point[] => {
  const bout = (s: number): Point => { const q = t.en(s); return [q.x, q.z]; };
  const [a, b] = s0 < s1 ? [s0, s1] : [s1, s0];
  const p = [bout(a), ...t.p.filter((_, i) => t.cumul[i]! > a && t.cumul[i]! < b), bout(b)];
  return s0 < s1 ? p : p.reverse();
};

/** Chemin le plus court par les rues, du point de départ à l'arrivée. */
export function itineraire(x0: number, z0: number, x1: number, z1: number): Point[] | null {
  const a = accrocher(x0, z0), b = accrocher(x1, z1);
  if (!a || !b) return null;
  if (a.arete === b.arete) return [[x0, z0], ...tranche(a.arete.trace, a.s, b.s), [x1, z1]];
  const cout = new Map<Noeud, number>(), par = new Map<Noeud, { de: Noeud; arete: Arete } | null>();
  const ouverts = new Set<Noeud>();
  for (const [n, c] of [[a.arete.a, a.s], [a.arete.b, a.arete.trace.longueur - a.s]] as const) {
    cout.set(n, c);
    par.set(n, null);
    ouverts.add(n);
  }
  while (ouverts.size) {
    let n: Noeud | null = null;
    for (const o of ouverts) if (!n || cout.get(o)! < cout.get(n)!) n = o;
    ouverts.delete(n!);
    for (const e of n!.aretes) {
      const v = e.a === n ? e.b : e.a;
      const c = cout.get(n!)! + e.trace.longueur * (e.rue.service ? 1.6 : 1);
      if (c < (cout.get(v) ?? Infinity)) {
        cout.set(v, c);
        par.set(v, { de: n!, arete: e });
        ouverts.add(v);
      }
    }
  }
  const ca = (cout.get(b.arete.a) ?? Infinity) + b.s, cb = (cout.get(b.arete.b) ?? Infinity) + b.arete.trace.longueur - b.s;
  if (!Number.isFinite(Math.min(ca, cb))) return null;
  let n = ca < cb ? b.arete.a : b.arete.b;
  const fin = tranche(b.arete.trace, ca < cb ? 0 : b.arete.trace.longueur, b.s);
  const milieu: Point[][] = [];
  for (let e = par.get(n); e; e = par.get(n)) {
    milieu.unshift(e.arete.a === e.de ? e.arete.trace.p : [...e.arete.trace.p].reverse());
    n = e.de;
  }
  const debut = tranche(a.arete.trace, a.s, n === a.arete.a ? 0 : a.arete.trace.longueur);
  return [[x0, z0], ...debut, ...milieu.flat(), ...fin, [x1, z1]];
}
