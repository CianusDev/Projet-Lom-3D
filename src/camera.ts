/** Caméra de poursuite, avec une vue à la première personne en option. */
import * as THREE from 'three';
import { margeFacades } from './monde/plan';
import type { EtatMoto } from './moto/physique';

export type Vue = 'poursuite' | 'conducteur';

export class CameraMoto {
  readonly objet = new THREE.PerspectiveCamera(60, 1, 0.08, 600);
  vue: Vue = 'poursuite';
  private cap = 0;
  private recul = 5;
  private hauteur = 0;
  private secousse = 0;
  private temps = 0;
  private readonly cible = new THREE.Vector3();

  replacer(e: EtatMoto): void {
    this.cap = e.cap;
    this.hauteur = 0;
    this.secousse = 0;
  }

  choc(vitesse: number): void {
    this.secousse = Math.min(1, this.secousse + vitesse / 12);
  }

  avancer(e: EtatMoto, dt: number): void {
    const c = this.objet;
    this.temps += dt;
    this.secousse *= Math.exp(-dt * 5);
    const v = Math.abs(e.vitesse);
    const ecart = Math.atan2(Math.sin(e.cap - this.cap), Math.cos(e.cap - this.cap));
    this.cap += ecart * (1 - Math.exp(-dt * (3 + v * 0.26)));
    const milieu = (e.avant + e.arriere) / 2;
    this.hauteur += (milieu - this.hauteur) * (1 - Math.exp(-dt * 9));

    // En portrait, on élargit l'angle vertical pour garder la rue visible.
    const portrait = Math.max(0, 1 - c.aspect);
    let fov: number;
    if (this.vue === 'conducteur') {
      // Le conducteur compense un peu l'inclinaison de la moto, voir modele.ts.
      const penche = e.inclinaison * 0.84;
      const cote = Math.sin(penche) * 1.55;
      const h = 1.6 * Math.cos(penche) + milieu;
      const sx = Math.sin(e.cap), cx = Math.cos(e.cap);
      c.position.set(e.x - cx * cote + sx * 0.14, h, e.z + sx * cote + cx * 0.14);
      const tangage = Math.atan2(e.avant - e.arriere, 1.27) * 0.6;
      this.cible.set(c.position.x - sx * 10, h - 3.6 + tangage * 10, c.position.z - cx * 10);
      c.up.set(0, 1, 0);
      c.lookAt(this.cible);
      c.rotateZ(e.inclinaison * 0.6);
      fov = 68 + v * 0.5 + portrait * 18;
    } else {
      const sx = Math.sin(this.cap), cx = Math.cos(this.cap);
      let recul = 4.3 + v * 0.05 + portrait * 1.2;
      while (recul > 1.4 && margeFacades(e.x + sx * recul, e.z + cx * recul) < 0.35) recul -= 0.1;
      this.recul += (recul - this.recul) * (1 - Math.exp(-dt * (recul < this.recul ? 14 : 2.5)));
      c.position.set(e.x + sx * this.recul, 2.05 + this.hauteur * 0.6 + (4.3 - Math.min(4.3, this.recul)) * 0.25, e.z + cx * this.recul);
      this.cible.set(e.x - Math.sin(e.cap) * 2.5, 1.12 + this.hauteur * 0.5, e.z - Math.cos(e.cap) * 2.5);
      c.lookAt(this.cible);
      c.rotateZ(e.inclinaison * 0.14);
      fov = 56 + v * 0.75 + portrait * 16;
    }
    const s = this.secousse * 0.03;
    c.rotateX(Math.sin(this.temps * 61) * s);
    c.rotateY(Math.sin(this.temps * 47) * s);
    if (Math.abs(c.fov - fov) > 0.01) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
  }
}
