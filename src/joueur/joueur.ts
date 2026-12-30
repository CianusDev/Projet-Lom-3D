/**
 * Le joueur : tantôt sur sa moto, tantôt à pied. Règle les passages de l'un à l'autre et les chocs avec
 * la circulation. Aucune dépendance à three.js, pour être testé sans navigateur.
 */
import type { Disque } from '../circulation/trafic';
import { marge } from '../monde/plan';
import { avancer as avancerMoto, MOTO, nouvelEtat, type Commandes, type EtatMoto } from '../moto/physique';
import { avancerPieton, nouveauPieton, PIETON, sauter, vitessePieton, type CommandesPieton, type EtatPieton } from './pieton';

/** `approche` : le personnage marche tout seul jusqu'à sa moto. `arret` : la moto freine avant qu'il descende. */
export type Mode = 'moto' | 'arret' | 'descente' | 'pied' | 'approche' | 'montee';

export const DUREE_MONTEE = 1.2;
/** Où l'on se tient pour monter : à gauche de la selle, un peu en arrière. Repris du mouvement `h.monte`. */
const COTE = 0.75;
const ARRIERE = 0.235;
/** Distance à laquelle on peut prendre la moto. */
export const PORTEE_MOTO = 3.2;

const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface Choc { force: number; disque: Disque; nx: number; nz: number }

export class Joueur {
  mode: Mode = 'moto';
  moto: EtatMoto = nouvelEtat();
  pieton: EtatPieton = nouveauPieton(0, 0, 0);
  /** Avancement de la montée ou de la descente, de 0 à 1. */
  avancement = 0;
  private temps = 0;
  /** Chocs avec un véhicule pendant le dernier pas. */
  readonly chocs: Choc[] = [];

  get enSelle(): boolean {
    return this.mode === 'moto' || this.mode === 'arret';
  }
  /** Le personnage est animé à part, ni assis ni en marche. */
  get enTransition(): boolean {
    return this.mode === 'montee' || this.mode === 'descente';
  }
  get x(): number { return this.mode === 'pied' || this.mode === 'approche' ? this.pieton.x : this.moto.x; }
  get z(): number { return this.mode === 'pied' || this.mode === 'approche' ? this.pieton.z : this.moto.z; }
  get distanceMoto(): number {
    return Math.hypot(this.pieton.x - this.moto.x, this.pieton.z - this.moto.z);
  }

  private aCote(): { x: number; z: number } {
    const e = this.moto;
    return {
      x: e.x - Math.cos(e.cap) * COTE + Math.sin(e.cap) * ARRIERE,
      z: e.z + Math.sin(e.cap) * COTE + Math.cos(e.cap) * ARRIERE,
    };
  }

  recommencer(mouille: number): void {
    this.moto = nouvelEtat();
    this.moto.mouille = mouille;
    this.mode = 'moto';
    this.avancement = this.temps = 0;
  }

  /** Monter ou descendre. Rend faux si c'est impossible ici. */
  agir(): boolean {
    this.temps = 0;
    if (this.mode === 'moto') this.mode = 'arret';
    else if (this.mode === 'arret') this.mode = 'moto';
    else if (this.mode === 'approche') this.mode = 'pied';
    else if (this.mode === 'pied' && this.distanceMoto < PORTEE_MOTO && this.pieton.y === 0) this.mode = 'approche';
    else return false;
    return true;
  }

  sauter(): void {
    if (this.mode === 'pied') sauter(this.pieton);
  }

  /** `disques` : véhicules et gens proches. `vue` : cap de la caméra. */
  avancer(dt: number, moto: Commandes, pied: CommandesPieton, vue: number, disques: Disque[]): void {
    this.chocs.length = 0;
    this.temps += dt;
    const e = this.moto;
    const garee = !this.enSelle;
    // Une moto garée est tenue par sa béquille : elle ne bouge que si on la pousse.
    if (garee) {
      e.vitesse = e.acceleration = 0;
      e.choc = 0;
      e.direction *= Math.exp(-dt * 4);
      e.inclinaison *= Math.exp(-dt * 8);
    } else avancerMoto(e, this.mode === 'arret' ? { gaz: 0, frein: Math.abs(e.vitesse) > 0.05 ? 1 : 0, direction: moto.direction } : moto, dt);
    if (!garee) this.heurter(disques);

    if (this.mode === 'arret' && Math.abs(e.vitesse) < 0.25) {
      e.vitesse = 0;
      this.mode = 'descente';
      this.avancement = this.temps = 0;
    } else if (this.mode === 'descente') {
      this.avancement = Math.min(1, this.temps / DUREE_MONTEE);
      if (this.avancement === 1) {
        const p = this.aCote();
        this.pieton = nouveauPieton(p.x, p.z, e.cap);
        this.degager();
        this.mode = 'pied';
      }
    } else if (this.mode === 'montee') {
      this.avancement = Math.min(1, this.temps / DUREE_MONTEE);
      if (this.avancement === 1) this.mode = 'moto';
    } else if (this.mode === 'pied') {
      avancerPieton(this.pieton, pied, vue, [...disques, ...this.disquesMoto()], dt);
    } else if (this.mode === 'approche') this.approcher(dt, disques, pied);
  }

  /** Marche vers le flanc gauche de la moto, puis enfourche. */
  private approcher(dt: number, disques: Disque[], pied: CommandesPieton): void {
    const p = this.pieton, but = this.aCote();
    // Une commande du joueur annule l'approche.
    if (this.temps > 0.4 && Math.hypot(pied.x, pied.y) > 0.5) { this.mode = 'pied'; return; }
    const e = this.moto;
    const cote = (p.x - e.x) * Math.cos(e.cap) - (p.z - e.z) * Math.sin(e.cap);
    const long = -(p.x - e.x) * Math.sin(e.cap) - (p.z - e.z) * Math.cos(e.cap);
    let bx = but.x, bz = but.z;
    // Venant de la droite, on contourne la moto par l'arrière ou par l'avant.
    if (cote > -0.35 && Math.hypot(p.x - but.x, p.z - but.z) > 0.3) {
      const s = long > 0.3 ? 1.5 : -1.6;
      const l = Math.abs(long) < 1.25 ? Math.min(0.7, cote) : -0.8;
      bx = e.x - Math.sin(e.cap) * s + Math.cos(e.cap) * l;
      bz = e.z - Math.cos(e.cap) * s - Math.sin(e.cap) * l;
    }
    const dx = bx - p.x, dz = bz - p.z, d = Math.hypot(dx, dz);
    if (Math.hypot(but.x - p.x, but.z - p.z) < 0.14 || this.temps > 4) {
      // Dernier alignement : le personnage se tourne comme la moto.
      const k = 1 - Math.exp(-dt * 14);
      p.vx = p.vz = 0;
      p.x += (but.x - p.x) * k;
      p.z += (but.z - p.z) * k;
      const a = angle(e.cap - p.cap);
      p.cap += a * k;
      if (Math.abs(a) < 0.12) {
        this.mode = 'montee';
        this.avancement = this.temps = 0;
      }
      return;
    }
    const f = Math.min(1, d / 0.5 + 0.25);
    avancerPieton(p, { x: 0, y: f, courir: false }, Math.atan2(-dx, -dz), [...disques, ...this.disquesMoto(0.24)], dt);
  }

  /** Si le bord de la moto touche un mur, on descend au plus près. */
  private degager(): void {
    const p = this.pieton, e = this.moto;
    if (marge(p.x, p.z) >= PIETON.rayon) return;
    for (let r = 0.75; r < 3; r += 0.25) for (let i = 0; i < 16; i++) {
      const a = e.cap + Math.PI / 2 + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 8;
      const x = e.x - Math.sin(a) * r, z = e.z - Math.cos(a) * r;
      if (marge(x, z) >= PIETON.rayon + 0.02) { p.x = x; p.z = z; return; }
    }
    p.x = e.x;
    p.z = e.z;
  }

  disquesMoto(r = 0.3): Disque[] {
    const e = this.moto;
    const fx = -Math.sin(e.cap), fz = -Math.cos(e.cap);
    return [-0.55, 0, 0.55].map((a) => ({ x: e.x + fx * a, z: e.z + fz * a, r, vx: fx * e.vitesse, vz: fz * e.vitesse, masse: 210 }));
  }

  /** Ce que la circulation et les piétons doivent éviter. */
  obstacles(): Disque[] {
    const d = this.disquesMoto(0.36);
    if (this.mode === 'pied' || this.mode === 'approche') {
      const p = this.pieton;
      d.push({ x: p.x, z: p.z, r: PIETON.rayon, vx: p.vx, vz: p.vz, masse: 75 });
    }
    return d;
  }

  /** Chocs de la moto contre les véhicules : la vitesse se partage selon les masses. */
  private heurter(disques: Disque[]): void {
    const e = this.moto;
    for (const a of [0.5, -0.5]) for (const o of disques) {
      if (!o.de) continue;
      const fx = -Math.sin(e.cap), fz = -Math.cos(e.cap);
      const dx = e.x + fx * a - o.x, dz = e.z + fz * a - o.z, l = Math.hypot(dx, dz), m = o.r + 0.36;
      if (l >= m || l < 1e-4) continue;
      const nx = dx / l, nz = dz / l;
      const x = e.x + nx * (m - l), z = e.z + nz * (m - l);
      // Coincée entre un mur et un véhicule, la moto reste du bon côté du mur.
      if (marge(x, z) > MOTO.rayonChoc * 0.6) { e.x = x; e.z = z; }
      const vers = (fx * e.vitesse - o.vx) * nx + (fz * e.vitesse - o.vz) * nz;
      if (vers >= -0.05) continue;
      const part = o.masse / (o.masse + 210);
      const elan = -1.25 * vers * part;
      e.vitesse += elan * (nx * fx + nz * fz);
      e.cap += Math.max(-0.05, Math.min(0.05, (nx * fz - nz * fx) * a * elan * 0.06));
      if (vers < -0.8) this.chocs.push({ force: -vers, disque: o, nx: -nx * (1 - part) * -vers, nz: -nz * (1 - part) * -vers });
    }
  }

  get vitesse(): number {
    return this.enSelle ? Math.abs(this.moto.vitesse) : vitessePieton(this.pieton);
  }
}
