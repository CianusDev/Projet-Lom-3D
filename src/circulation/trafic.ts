/**
 * Circulation : chaque véhicule suit sa voie, garde ses distances, cède le passage au carrefour,
 * contourne ce qui le bloque et klaxonne. Aucune dépendance à three.js.
 *
 * Seuls les véhicules proches du joueur existent ; les autres sont replacés plus loin sur le réseau.
 */
import { marge } from '../monde/plan';
import { impasse, secroisent, sorties, virage, VOIES, type Noeud, type Position, type Voie } from './reseau';

export const SORTES = ['zem', 'tricycle', 'triporteur', 'taxi', 'berline', 'compacte', 'break', 'quatreQuatre', 'camionnette', 'minibus', 'camion'] as const;
export type Sorte = (typeof SORTES)[number];
export interface Gabarit { longueur: number; largeur: number; allure: number; acceleration: number; masse: number; part: number }
/** Mesures en mètres. `part` : fréquence dans la rue, estimée, à corriger par des habitants de Lomé. */
export const GABARITS: Record<Sorte, Gabarit> = {
  zem: { longueur: 1.9, largeur: 0.7, allure: 1.15, acceleration: 2.6, masse: 210, part: 62 },
  tricycle: { longueur: 3.1, largeur: 1.25, allure: 0.8, acceleration: 1.3, masse: 500, part: 7 },
  triporteur: { longueur: 2.75, largeur: 1.25, allure: 0.85, acceleration: 1.4, masse: 450, part: 5 },
  taxi: { longueur: 4.4, largeur: 1.72, allure: 1.05, acceleration: 2, masse: 1200, part: 7 },
  berline: { longueur: 4.4, largeur: 1.72, allure: 1, acceleration: 1.9, masse: 1200, part: 5 },
  compacte: { longueur: 3.6, largeur: 1.66, allure: 1, acceleration: 1.9, masse: 950, part: 5 },
  quatreQuatre: { longueur: 4.7, largeur: 1.88, allure: 1, acceleration: 1.9, masse: 2100, part: 3 },
  camion: { longueur: 5.95, largeur: 1.96, allure: 0.75, acceleration: 1, masse: 4200, part: 2 },
  break: { longueur: 4.5, largeur: 1.8, allure: 1, acceleration: 1.8, masse: 1500, part: 4 },
  camionnette: { longueur: 4.9, largeur: 1.8, allure: 0.9, acceleration: 1.5, masse: 1700, part: 3 },
  minibus: { longueur: 4.8, largeur: 1.85, allure: 0.9, acceleration: 1.4, masse: 1800, part: 4 },
};

/** Obstacle rond et mobile : un véhicule en compte de un à trois, un piéton un seul. */
export interface Disque { x: number; z: number; r: number; vx: number; vz: number; masse: number; de?: Vehicule }

export interface Vehicule {
  sorte: Sorte;
  /** Rang fixe, pour la couleur, le conducteur et le passager. */
  rang: number;
  x: number;
  z: number;
  /** Même convention que la moto : 0 regarde vers -z, positif vers la gauche. */
  cap: number;
  vitesse: number;
  acceleration: number;
  inclinaison: number;
  braquage: number;
  /** Distance roulée, pour faire tourner les roues. */
  roule: number;
  freine: boolean;
  klaxon: boolean;
  passager: boolean;
  voie: Voie;
  s: number;
  suite: Voie[];
  /** Écart latéral par rapport à la voie, positif à droite. */
  ecart: number;
  vise: number;
  habitude: number;
  allure: number;
  /** Déplacement dû à un choc, qui se résorbe. */
  px: number;
  pz: number;
  arret: number;
  attente: number;
  prochainChoix: number;
  prochainKlaxon: number;
  disques: Disque[];
}

const RAYON = 135;
const TEMPS_REACTION = 0.9;
const DISTANCE_ARRET = 1.1;

const pos: Position = { x: 0, z: 0, dx: 0, dz: 0 };

export class Trafic {
  readonly vehicules: Vehicule[] = [];
  /** Dernier klaxon donné, à faire entendre puis vider. */
  readonly klaxons: { x: number; z: number; sorte: Sorte }[] = [];
  private readonly prises = new Map<Noeud, Map<Vehicule, Voie>>();
  private rang = 0;
  private libreDepuis = 0;
  private debut = true;

  constructor(private readonly alea: () => number = Math.random) {}

  /** Cherche une place sur le réseau à bonne distance du joueur, hors de sa vue. */
  private placer(j: { x: number; z: number }, vu: (x: number, z: number) => boolean): void {
    const r = this.alea;
    let t = r() * SORTES.reduce((s, k) => s + GABARITS[k].part, 0);
    const sorte = SORTES.find((k) => (t -= GABARITS[k].part) <= 0) ?? 'zem';
    const g = GABARITS[sorte];
    for (let essai = 0; essai < 14; essai++) {
      const voie = VOIES[Math.floor(r() * VOIES.length)]!;
      if (sorte !== 'zem' && !voie.voitures) continue;
      // Les grandes rues attirent plus de monde que les ruelles.
      if (r() > voie.vitesse / 8.5) continue;
      if (voie.trace.longueur < 8) continue;
      const s = 3 + r() * (voie.trace.longueur - 6);
      voie.trace.en(s, pos);
      const d = Math.hypot(pos.x - j.x, pos.z - j.z);
      if (d > RAYON - 8 || d < (this.debut ? 14 : 45) || (!this.debut && d < 110 && vu(pos.x, pos.z))) continue;
      if (this.vehicules.some((v) => Math.hypot(v.x - pos.x, v.z - pos.z) < 9)) continue;
      if (marge(pos.x, pos.z) < g.largeur / 2) continue;
      const habitude = sorte === 'zem' ? (r() - 0.35) * Math.min(1.1, voie.demi) : 0;
      const v: Vehicule = {
        sorte, rang: this.rang++, x: pos.x, z: pos.z, cap: Math.atan2(-pos.dx, -pos.dz), vitesse: voie.vitesse * 0.7, acceleration: 0,
        inclinaison: 0, braquage: 0, roule: 0, freine: false, klaxon: false, passager: r() < 0.45,
        voie, s, suite: [], ecart: habitude, vise: habitude, habitude, allure: g.allure * (0.85 + r() * 0.3),
        px: 0, pz: 0, arret: 0, attente: 0, prochainChoix: 0, prochainKlaxon: 3 + r() * 25, disques: [],
      };
      this.prolonger(v);
      this.situer(v, 0);
      this.vehicules.push(v);
      return;
    }
  }

  private prolonger(v: Vehicule): void {
    while (v.suite.length < 3) {
      const d = v.suite.at(-1) ?? v.voie;
      if (d.virage) return;
      const choix = sorties(d, v.sorte !== 'zem');
      if (!choix.length) return;
      // Une impasse n'attire personne, une grande rue davantage.
      const poids = choix.map((c) => (impasse(c.noeud) ? 0.12 : 1) * c.vitesse);
      let t = this.alea() * poids.reduce((a, b) => a + b);
      const suivante = choix.find((_, i) => (t -= poids[i]!) <= 0) ?? choix[0]!;
      v.suite.push(virage(d, suivante), suivante);
    }
  }

  /** Point du trajet à `ds` mètres devant, ou null au bout du réseau. */
  private devant(v: Vehicule, ds: number, sortie: Position): Position | null {
    let s = v.s + ds, voie = v.voie;
    for (let i = 0; s > voie.trace.longueur; i++) {
      s -= voie.trace.longueur;
      const n = v.suite[i];
      if (!n) return null;
      voie = n;
    }
    return voie.trace.en(s, sortie);
  }

  private situer(v: Vehicule, dt: number): void {
    v.voie.trace.en(v.s, pos);
    // Point visé un peu en avant : le véhicule arrondit ses virages au lieu de pivoter.
    const x = pos.x - pos.dz * v.ecart + v.px, z = pos.z + pos.dx * v.ecart + v.pz;
    const g = GABARITS[v.sorte];
    if (dt === 0) v.cap = Math.atan2(-pos.dx, -pos.dz);
    else {
      const derive = Math.hypot(x - v.x, z - v.z) > 0.004 ? Math.atan2(-(x - v.x), -(z - v.z)) : v.cap;
      const e = Math.atan2(Math.sin(derive - v.cap), Math.cos(derive - v.cap));
      const tour = e * (1 - Math.exp((-v.vitesse * dt) / (g.longueur * 0.28)));
      v.cap += tour;
      const lacet = tour / dt;
      const penche = v.sorte === 'zem' ? Math.atan((lacet * v.vitesse) / 9.81) : -Math.atan((lacet * v.vitesse) / 9.81) * 0.12;
      v.inclinaison += (Math.max(-0.5, Math.min(0.5, penche)) - v.inclinaison) * (1 - Math.exp(-dt * 6));
      const braque = v.vitesse > 0.3 ? Math.atan((lacet * g.longueur * 0.6) / Math.max(1, v.vitesse)) : v.braquage;
      v.braquage += (Math.max(-0.55, Math.min(0.55, braque)) - v.braquage) * (1 - Math.exp(-dt * 8));
    }
    v.x = x;
    v.z = z;
    const fx = -Math.sin(v.cap), fz = -Math.cos(v.cap);
    const n = v.sorte === 'zem' ? 2 : 3;
    const r = v.sorte === 'zem' ? 0.38 : g.largeur / 2;
    v.disques.length = n;
    for (let i = 0; i < n; i++) {
      const a = (g.longueur / 2 - r) * ((2 * i) / (n - 1) - 1);
      const d = (v.disques[i] ??= { x: 0, z: 0, r, vx: 0, vz: 0, masse: g.masse, de: v });
      d.x = v.x + fx * a;
      d.z = v.z + fz * a;
      d.vx = fx * v.vitesse;
      d.vz = fz * v.vitesse;
    }
  }

  /** Distance libre devant le véhicule s'il roulait à cet écart, et vitesse de ce qui le précède. */
  private libre(v: Vehicule, ecart: number, portee: number, proches: Disque[]): { d: number; v: number } {
    const g = GABARITS[v.sorte];
    const demi = g.largeur / 2 + 0.22;
    const q: Position = { x: 0, z: 0, dx: 0, dz: 0 };
    for (let ds = 0.4; ds < portee; ds += 0.8) {
      if (!this.devant(v, ds, q)) return { d: ds, v: 0 };
      // L'écart change en douceur : près du véhicule, on est encore à l'écart actuel.
      const e = v.ecart + (ecart - v.ecart) * Math.min(1, ds / 5);
      const x = q.x - q.dz * e, z = q.z + q.dx * e;
      for (const o of proches) {
        const ox = o.x - x, oz = o.z - z, l = demi + o.r;
        if (ox * ox + oz * oz < l * l) {
          // Un disque déjà derrière le centre du véhicule ne gêne plus.
          if ((o.x - v.x) * q.dx + (o.z - v.z) * q.dz < 0.2) continue;
          return { d: Math.max(0, ds + demi - g.longueur / 2), v: Math.max(-6, o.vx * q.dx + o.vz * q.dz) };
        }
      }
    }
    return { d: portee, v: 99 };
  }

  /** Demande le passage au carrefour ; plusieurs véhicules y entrent si leurs chemins ne se coupent pas. */
  private demander(v: Vehicule, tour: Voie): boolean {
    let p = this.prises.get(tour.noeud);
    if (!p) this.prises.set(tour.noeud, (p = new Map()));
    if (p.has(v)) return true;
    for (const [autre, voie] of p) if (autre !== v && secroisent(voie, tour)) return false;
    p.set(v, tour);
    return true;
  }

  private rendre(v: Vehicule, sauf?: Noeud): void {
    for (const [n, p] of this.prises) if (n !== sauf) p.delete(v);
  }

  /** Un choc avec le joueur : le véhicule s'écarte un peu, s'arrête et proteste. */
  heurter(v: Vehicule, dx: number, dz: number): void {
    const l = Math.min(0.9, Math.hypot(dx, dz)) / (Math.hypot(dx, dz) || 1);
    v.px += dx * l;
    v.pz += dz * l;
    v.vitesse *= 0.3;
    v.arret = Math.max(v.arret, 1.6);
    v.prochainKlaxon = Math.min(v.prochainKlaxon, 0.35);
  }

  /** `obstacles` : le joueur, sa moto et les piétons ; `vu` dit si un point est dans le champ de la caméra. */
  avancer(dt: number, nombre: number, j: { x: number; z: number }, obstacles: Disque[], vu: (x: number, z: number) => boolean): void {
    const liste = this.vehicules;
    for (let i = liste.length - 1; i >= 0; i--) {
      const v = liste[i]!;
      const d = Math.hypot(v.x - j.x, v.z - j.z);
      const perdu = !v.suite.length && v.s > v.voie.trace.longueur - 0.5;
      const cache = d > 100 || (d > 30 && !vu(v.x, v.z));
      if (d > RAYON || (cache && (perdu || v.attente > 14 || liste.length > nombre))) {
        this.rendre(v);
        liste.splice(i, 1);
      }
    }
    this.libreDepuis += dt;
    if (this.debut) {
      for (let i = 0; i < nombre * 3 && liste.length < nombre; i++) this.placer(j, vu);
      this.debut = false;
    } else if (liste.length < nombre && this.libreDepuis > 0.12) {
      this.libreDepuis = 0;
      this.placer(j, vu);
    }
    for (const v of liste) this.conduire(v, dt, obstacles);
  }

  private conduire(v: Vehicule, dt: number, obstacles: Disque[]): void {
    const g = GABARITS[v.sorte];
    const zem = v.sorte === 'zem';
    this.prolonger(v);
    const portee = 5 + v.vitesse * 1.6 + g.longueur / 2;
    const fantome = v.attente > 18;
    const proches: Disque[] = [];
    const ajouter = (o: Disque) => {
      if (Math.abs(o.x - v.x) < portee + 3 && Math.abs(o.z - v.z) < portee + 3) proches.push(o);
    };
    obstacles.forEach(ajouter);
    // Après une longue attente, un véhicule coincé se faufile entre les autres, jamais à travers le joueur.
    if (!fantome) for (const o of this.vehicules) if (o !== v && Math.abs(o.x - v.x) < portee + 6 && Math.abs(o.z - v.z) < portee + 6) o.disques.forEach(ajouter);

    let gene = this.libre(v, v.vise, portee, proches);
    v.prochainChoix -= dt;
    const bloque = gene.d < 5 + v.vitesse && gene.v < v.vitesse + 0.3;
    if (v.prochainChoix <= 0) {
      v.prochainChoix = 0.35 + this.alea() * 0.2;
      let mieux = v.habitude, note = -Infinity;
      const place = Math.max(0, v.voie.demi - g.largeur / 2);
      const choix = zem ? [v.habitude, 0, -place, place, -place - 1.3, -place * 2 - 1.2]
        : bloque && v.attente > 1.2 ? [0, -1.4, -2.4, -3.2] : [0];
      for (const e of choix) {
        this.devant(v, 3, pos);
        if (e !== v.habitude && marge(pos.x - pos.dz * e, pos.z + pos.dx * e) < g.largeur / 2 + 0.15) continue;
        const l = e === v.vise ? gene : this.libre(v, e, e < -place - 0.5 ? portee + 9 : portee, proches);
        // Rouler à contresens ou changer d'avis coûte : on ne le fait que si cela dégage vraiment la route.
        const n = Math.min(l.d, portee + (e < -place - 0.5 ? 2 : 0)) - Math.abs(e - v.habitude) * 1.3 - Math.abs(e - v.vise) * 0.5 - (e < -place - 0.5 ? 2 : 0);
        if (n > note) { note = n; mieux = e; }
      }
      if (mieux !== v.vise) {
        v.vise = mieux;
        gene = this.libre(v, mieux, portee, proches);
      }
    }
    // À l'arrêt, un zém se décale en poussant du pied ; une voiture a besoin d'avancer.
    const glisse = Math.min(1.5, Math.max(zem ? 0.5 : 0.12, 0.35 * v.vitesse)) * dt;
    v.ecart += Math.max(-glisse, Math.min(glisse, v.vise - v.ecart));

    // Vitesse voulue : la rue, puis le virage qui arrive.
    let voulue = v.voie.vitesse * v.allure;
    const reste = v.voie.trace.longueur - v.s;
    const suivante = v.suite[0];
    if (suivante) voulue = Math.min(voulue, Math.sqrt((suivante.vitesse * v.allure) ** 2 + 2 * 1.6 * reste));
    let ecartDevant = gene.d, vDevant = gene.v;
    if (suivante?.virage && suivante.noeud.aretes.length > 2 && !fantome) {
      const arret = Math.max(5, (v.vitesse * v.vitesse) / (2 * 2.2) + 3);
      if (reste - g.longueur / 2 < arret && !this.demander(v, suivante)) {
        const l = Math.max(0, reste - g.longueur / 2 + 0.6);
        if (l < ecartDevant) { ecartDevant = l; vDevant = 0; }
      }
    }
    if (!suivante) { ecartDevant = Math.min(ecartDevant, reste); vDevant = Math.min(vDevant, 0); }
    v.arret = Math.max(0, v.arret - dt);
    if (v.arret > 0) voulue = 0.01;

    // Modèle de conduite « Intelligent Driver Model » : accélère vers la vitesse voulue en gardant ses distances.
    const dv = v.vitesse - Math.min(vDevant, 99);
    const souhait = DISTANCE_ARRET + Math.max(0, v.vitesse * TEMPS_REACTION + (v.vitesse * dv) / (2 * Math.sqrt(g.acceleration * 2.6)));
    let a = g.acceleration * (1 - Math.min(6, (v.vitesse / Math.max(0.1, voulue)) ** 4) - (vDevant > 50 ? 0 : (souhait / Math.max(0.25, ecartDevant)) ** 2));
    a = Math.max(-8, Math.min(g.acceleration, a));
    v.vitesse = Math.max(0, v.vitesse + a * dt);
    if (ecartDevant < 0.3 && vDevant < 1) v.vitesse = 0;
    v.acceleration += (a - v.acceleration) * Math.min(1, dt * 8);
    v.freine = a < -0.9 || v.vitesse < 0.15;
    v.attente = v.vitesse < 0.35 && v.arret === 0 ? v.attente + dt : Math.max(0, v.attente - dt * 6);

    v.prochainKlaxon -= dt * (bloque && v.vitesse < 2 ? 4 : 1);
    if (v.prochainKlaxon <= 0) {
      v.prochainKlaxon = 9 + this.alea() * 30;
      if (this.klaxons.length < 4) this.klaxons.push({ x: v.x, z: v.z, sorte: v.sorte });
    }

    v.s += v.vitesse * dt;
    v.roule += v.vitesse * dt;
    while (v.s > v.voie.trace.longueur) {
      const n = v.suite.shift();
      if (!n) {
        v.s = v.voie.trace.longueur;
        v.vitesse = 0;
        break;
      }
      v.s -= v.voie.trace.longueur;
      v.voie = n;
    }
    // Le carrefour est rendu une fois l'arrière du véhicule sorti.
    if (!v.voie.virage && v.s > g.longueur / 2 + 0.5) this.rendre(v, v.suite[0]?.noeud);
    const r = Math.exp(-dt * 0.8);
    v.px *= r;
    v.pz *= r;
    this.situer(v, dt);
  }
}

/** Nombre de véhicules selon l'heure et la pluie, de 0 à 1. */
export function affluence(heure: number, pluie: number): number {
  const rampe = (a: number, b: number) => Math.min(1, Math.max(0, (heure - a) / (b - a)));
  return Math.max(0.12, rampe(4.5, 7) * (1 - 0.5 * rampe(19, 21)) * (1 - 0.75 * rampe(21.5, 24))) * (1 - 0.25 * pluie);
}
