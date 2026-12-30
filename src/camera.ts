/** Caméra du jeu : poursuite de la moto, suivi à pied, vue conducteur, et regard libre à la souris ou au doigt. */
import * as THREE from 'three';
import { margeFacades } from './monde/plan';
import type { EtatMoto } from './moto/physique';

export type Vue = 'poursuite' | 'conducteur';
export interface Pied { x: number; y: number; z: number; cap: number; vitesse: number }

const TANGAGE_PIED = 0.14;
/** Secondes sans toucher au regard avant que la caméra revienne derrière. */
const REPOS = 1.6;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class CameraJeu {
  readonly objet = new THREE.PerspectiveCamera(60, 1, 0.08, 600);
  vue: Vue = 'poursuite';
  /** Direction suivie, sans le regard libre. À pied, c'est la direction de la caméra elle-même. */
  private cap = 0;
  /** Regard libre sur la moto, ajouté à la poursuite. */
  private ecart = 0;
  private tangage = 0;
  private repos = REPOS;
  private recul = 5;
  private hauteur = 0;
  private secousse = 0;
  private temps = 0;
  private mode: 'moto' | 'pied' = 'moto';
  private readonly cible = new THREE.Vector3();
  private readonly place = new THREE.Vector3();
  /** Passage en douceur entre la moto et la marche. */
  private readonly restePlace = new THREE.Vector3();
  private readonly resteCible = new THREE.Vector3();
  private readonly derniereCible = new THREE.Vector3();

  /** Vers où regarde la caméra : « avancer » à pied veut dire aller par là. */
  get direction(): number {
    return this.cap + this.ecart;
  }

  replacer(cap: number): void {
    this.cap = cap;
    this.ecart = this.hauteur = this.secousse = 0;
    this.tangage = this.mode === 'pied' ? TANGAGE_PIED : 0;
    this.restePlace.set(0, 0, 0);
    this.resteCible.set(0, 0, 0);
  }

  choc(vitesse: number): void {
    this.secousse = Math.min(1, this.secousse + vitesse / 12);
  }

  /** Déplacement de la souris ou du doigt, en radians. */
  regarder(dx: number, dy: number): void {
    this.repos = 0;
    if (this.mode === 'pied') this.cap -= dx;
    else this.ecart = angle(this.ecart - dx);
    this.tangage = Math.max(this.mode === 'pied' ? -0.45 : -0.3, Math.min(1.1, this.tangage + dy));
  }

  /** Voitures proches : à pied, la caméra reste devant elles au lieu d'entrer dedans. */
  obstacles: readonly { x: number; z: number; r: number }[] = [];

  private changer(mode: 'moto' | 'pied'): boolean {
    if (this.mode === mode) return false;
    this.mode = mode;
    if (mode === 'pied') {
      this.cap = angle(this.cap + this.ecart);
      this.tangage += TANGAGE_PIED;
      this.ecart = 0;
    } else {
      this.tangage -= TANGAGE_PIED;
    }
    return true;
  }

  /** Distance possible derrière un point avant de toucher une façade. */
  private degager(x: number, z: number, dx: number, dz: number, voulu: number, mini: number): number {
    for (let d = mini; d < voulu; d += 0.12) if (margeFacades(x + dx * d, z + dz * d) < 0.28 || this.obstacles.some((o) => Math.hypot(x + dx * d - o.x, z + dz * d - o.z) < o.r + 0.2)) return Math.max(mini, d - 0.12);
    return voulu;
  }

  private finir(dt: number, fov: number, nouveau: boolean, roulis = 0): void {
    const c = this.objet;
    if (nouveau) {
      this.restePlace.copy(c.position).sub(this.place);
      this.resteCible.copy(this.derniereCible).sub(this.cible);
    }
    const r = Math.exp(-dt * 5);
    this.restePlace.multiplyScalar(r);
    this.resteCible.multiplyScalar(r);
    c.position.copy(this.place).add(this.restePlace);
    c.position.y = Math.max(0.25, c.position.y);
    this.derniereCible.copy(this.cible);
    c.up.set(0, 1, 0);
    c.lookAt(this.cible.add(this.resteCible));
    c.rotateZ(roulis);
    const s = this.secousse * 0.03;
    c.rotateX(Math.sin(this.temps * 61) * s);
    c.rotateY(Math.sin(this.temps * 47) * s);
    const suivant = c.fov + (fov - c.fov) * (1 - Math.exp(-dt * 8));
    if (Math.abs(c.fov - suivant) > 0.005) {
      c.fov = suivant;
      c.updateProjectionMatrix();
    }
  }

  private vieillir(dt: number): void {
    this.temps += dt;
    this.repos += dt;
    this.secousse *= Math.exp(-dt * 5);
  }

  suivreMoto(e: EtatMoto, dt: number): void {
    const nouveau = this.changer('moto');
    this.vieillir(dt);
    const c = this.objet;
    const v = Math.abs(e.vitesse);
    this.cap += angle(e.cap - this.cap) * (1 - Math.exp(-dt * (3 + v * 0.26)));
    if (this.repos > REPOS && v > 1.5) {
      const k = Math.exp(-dt * 2.4);
      this.ecart *= k;
      this.tangage *= k;
    }
    const milieu = (e.avant + e.arriere) / 2;
    this.hauteur += (milieu - this.hauteur) * (1 - Math.exp(-dt * 9));

    // En portrait, on élargit l'angle vertical pour garder la rue visible.
    const portrait = Math.max(0, 1 - c.aspect);
    if (this.vue === 'conducteur') {
      // Le conducteur compense un peu l'inclinaison de la moto, voir modele.ts.
      const penche = e.inclinaison * 0.84;
      const cote = Math.sin(penche) * 1.55;
      const h = 1.6 * Math.cos(penche) + milieu;
      const sx = Math.sin(e.cap), cx = Math.cos(e.cap);
      this.place.set(e.x - cx * cote + sx * 0.14, h, e.z + sx * cote + cx * 0.14);
      const bascule = Math.atan2(e.avant - e.arriere, 1.27) * 0.6;
      const a = e.cap + Math.max(-2, Math.min(2, this.ecart));
      this.cible.set(this.place.x - Math.sin(a) * 10, h - 3.6 * Math.cos(this.ecart) + (bascule - this.tangage) * 10, this.place.z - Math.cos(a) * 10);
      this.finir(dt, 68 + v * 0.5 + portrait * 18, nouveau, e.inclinaison * 0.6);
      return;
    }
    const a = this.cap + this.ecart;
    const sx = Math.sin(a), cx = Math.cos(a);
    const plat = Math.cos(this.tangage);
    const recul = this.degager(e.x, e.z, sx, cx, (4.3 + v * 0.05 + portrait * 1.2) * plat, 1.3);
    this.recul += (recul - this.recul) * (1 - Math.exp(-dt * (recul < this.recul ? 14 : 2.5)));
    this.place.set(e.x + sx * this.recul, 2.05 + this.hauteur * 0.6 + Math.max(0, 4.3 * plat - this.recul) * 0.25 + Math.sin(this.tangage) * 4.3, e.z + cx * this.recul);
    // De face, on regarde la moto ; de dos, la route devant elle.
    const devant = 2.5 * Math.max(0, Math.cos(this.ecart)) * plat;
    this.cible.set(e.x - Math.sin(e.cap) * devant, 1.12 + this.hauteur * 0.5, e.z - Math.cos(e.cap) * devant);
    this.finir(dt, 56 + v * 0.75 + portrait * 16, nouveau, e.inclinaison * 0.14 * Math.cos(this.ecart));
  }

  suivrePied(p: Pied, dt: number): void {
    const nouveau = this.changer('pied');
    this.vieillir(dt);
    // La caméra se remet derrière quand on avance, sauf si l'on marche vers elle.
    const e = angle(p.cap - this.cap);
    if (this.repos > REPOS && p.vitesse > 0.5 && Math.abs(e) < 2.3) {
      this.cap += e * (1 - Math.exp(-dt * (0.5 + p.vitesse * 0.28)));
      this.tangage += (TANGAGE_PIED - this.tangage) * (1 - Math.exp(-dt * 0.8));
    }
    this.hauteur += (p.y - this.hauteur) * (1 - Math.exp(-dt * 12));
    const portrait = Math.max(0, 1 - this.objet.aspect);
    const sx = Math.sin(this.cap), cx = Math.cos(this.cap);
    const plat = Math.cos(this.tangage);
    const recul = this.degager(p.x, p.z, sx, cx, (3.3 + p.vitesse * 0.12 + portrait * 2.2) * plat, 0.55);
    this.recul += (recul - this.recul) * (1 - Math.exp(-dt * (recul < this.recul ? 16 : 3)));
    const tete = 1.5 + this.hauteur;
    // Léger décalage sur l'épaule, réduit quand un mur est proche.
    const epaule = 0.28 * Math.min(1, this.recul / 3);
    const ox = cx * epaule, oz = -sx * epaule;
    this.place.set(p.x + sx * this.recul + ox, tete + 0.12 + (this.recul / plat) * Math.sin(this.tangage), p.z + cx * this.recul + oz);
    this.cible.set(p.x + ox, tete, p.z + oz);
    this.finir(dt, 57 + p.vitesse * 1.3 + portrait * 14, nouveau);
  }
}
