/** Le client dans la rue : il vient à la moto, monte derrière, descend, puis repart avec les passants. */
import type { Disque } from '../circulation/trafic';
import { marge } from '../monde/plan';
import type { Foule, Personne } from '../personnages/foule';
import { groupe } from '../personnages/garderobe';
import type { NomClip } from '../personnages/donnees';
import { capVers } from '../personnages/peuplement';

export type Pose = 'debout' | 'approche' | 'monte' | 'assis' | 'descend' | 'descendu';
interface Moto { x: number; z: number; cap: number; vitesse: number; inclinaison: number }

/** Où l'on se tient pour monter : à gauche, au niveau de la place arrière. */
const COTE = 0.75, ARRIERE = 0.62;
/** Le mouvement `h.monte` finit à la place du conducteur ; on le joue plus en arrière. */
const RECUL = 0.36;
const DUREE = 1.2;

export class Client {
  pose: Pose = 'debout';
  private temps = 0;
  private readonly g: 'h' | 'f';

  constructor(readonly p: Personne, private readonly foule: Foule) {
    this.g = groupe(p.modele) === 'f' ? 'f' : 'h';
  }

  /** Geste pendant qu'il discute du prix. */
  get repos(): NomClip { return `${this.g}.parle`; }
  venir(): void { this.passer('approche'); }
  descendre(): void { this.passer('descend'); }

  private passer(pose: Pose): void {
    this.pose = pose;
    this.temps = 0;
  }

  private flanc(m: Moto, cote = COTE): { x: number; z: number } {
    return { x: m.x - Math.cos(m.cap) * cote + Math.sin(m.cap) * ARRIERE, z: m.z + Math.sin(m.cap) * cote + Math.cos(m.cap) * ARRIERE };
  }

  /** `sol` : hauteur du sol sous la moto. `voisins` : véhicules et gens à contourner. */
  avancer(dt: number, m: Moto, sol: number, voisins: readonly Disque[]): void {
    this.temps += dt;
    const { p, foule, g } = this;
    if (this.pose === 'approche') this.marcher(dt, m, voisins);
    else if (this.pose === 'debout') this.tourner(capVers(m.x - p.x, m.z - p.z), dt * 5);
    else if (this.pose === 'monte' || this.pose === 'descend') {
      const k = Math.min(1, this.temps / DUREE), monte = this.pose === 'monte';
      p.porte = true;
      p.y = sol;
      p.cap = m.cap;
      p.roulis = 0;
      if (g === 'h') {
        foule.jouer(p, monte ? 'h.monte' : 'h.descend');
        if (monte ? this.temps - dt > 0 : p.fondu > 0.99) p.fondu = 1;
        p.t = k * foule.duree(p.clip) - dt;
        // En descendant, on part de la position assise : le recul vient avec le fondu.
        this.placer(m, RECUL * (monte ? 1 : fondu(p.fondu)));
      } else {
        // Assise en amazone : elle passe de debout à assise d'un petit élan.
        const s = monte ? fondu(Math.min(1, k * 1.3)) : 1 - fondu(Math.min(1, k * 1.3));
        foule.jouer(p, monte ? 'f.passager' : 'f.attente');
        p.fondu = Math.min(1, k * 1.3);
        const f = this.flanc(m);
        p.x = f.x + (m.x - f.x) * s;
        p.z = f.z + (m.z - f.z) * s;
        p.y = sol + 0.1 * Math.sin(Math.PI * s);
      }
      if (k === 1) {
        if (monte) {
          this.passer('assis');
          foule.jouer(p, `${g}.passager`);
        } else {
          this.passer('descendu');
          p.porte = false;
          p.y = sol;
          foule.jouer(p, `${g}.attente`);
          p.fondu = 1;
          Object.assign(p, this.flanc(m));
        }
      }
    }
    if (this.pose === 'assis') {
      p.y = sol;
      p.cap = m.cap;
      p.roulis = m.inclinaison;
      this.placer(m, g === 'h' ? RECUL * (1 - fondu(p.fondu)) : 0);
    }
  }

  private placer(m: Moto, recul: number): void {
    this.p.x = m.x + Math.sin(m.cap) * recul;
    this.p.z = m.z + Math.cos(m.cap) * recul;
  }

  private tourner(cap: number, k: number): number {
    const a = Math.atan2(Math.sin(cap - this.p.cap), Math.cos(cap - this.p.cap));
    this.p.cap += a * Math.min(1, k);
    return Math.abs(a);
  }

  private marcher(dt: number, m: Moto, voisins: readonly Disque[]): void {
    const { p, foule, g } = this;
    const but = this.flanc(m);
    const reste = Math.hypot(but.x - p.x, but.z - p.z);
    // Trop vite pour monter : le client attend que la moto s'arrête.
    if (Math.abs(m.vitesse) > 0.6 && reste < 2.5) {
      foule.jouer(p, `${g}.attente`);
      this.tourner(capVers(m.x - p.x, m.z - p.z), dt * 5);
      return;
    }
    if (reste < 0.16 || (this.temps > 14 && reste < 6)) {
      p.x += (but.x - p.x) * Math.min(1, dt * 10);
      p.z += (but.z - p.z) * Math.min(1, dt * 10);
      foule.jouer(p, `${g}.attente`);
      if (this.tourner(m.cap, dt * 10) < 0.2) this.passer('monte');
      return;
    }
    let { x, z } = but;
    const cote = (p.x - m.x) * Math.cos(m.cap) - (p.z - m.z) * Math.sin(m.cap);
    const long = -(p.x - m.x) * Math.sin(m.cap) - (p.z - m.z) * Math.cos(m.cap);
    // Venu de la droite, on fait le tour par l'arrière.
    if (cote > -0.4) {
      const derriere = long < -1.45 ? -0.85 : Math.max(0.75, cote);
      x = m.x + Math.sin(m.cap) * 1.75 + Math.cos(m.cap) * derriere;
      z = m.z + Math.cos(m.cap) * 1.75 - Math.sin(m.cap) * derriere;
    }
    const clip = reste > 5 ? (g === 'f' ? 'f.court' : 'h.court') : `${g}.presse` as const;
    foule.jouer(p, clip);
    const v = foule.vitesse(clip) * p.cadence * p.allure.taille;
    this.pas(x - p.x, z - p.z, v * dt, voisins, dt);
  }

  private pas(dx: number, dz: number, d: number, voisins: readonly Disque[], dt: number): void {
    const p = this.p, l = Math.hypot(dx, dz) || 1;
    const avance = Math.min(d, l);
    let x = p.x + (dx / l) * avance, z = p.z + (dz / l) * avance;
    for (const o of voisins) {
      const ex = x - o.x, ez = z - o.z, e = Math.hypot(ex, ez), min = o.r + 0.25;
      if (e < min && e > 1e-3) { x += (ex / e) * (min - e); z += (ez / e) * (min - e); }
    }
    if (marge(x, z) > 0.15 || marge(x, z) > marge(p.x, p.z)) { p.x = x; p.z = z; }
    this.tourner(capVers(dx, dz), dt * 9);
  }
}

const fondu = (t: number) => t * t * (3 - 2 * t);
