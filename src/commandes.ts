/** Clavier et tactile, réunis dans une seule commande de moto. */
import type { Commandes } from './moto/physique';

// Codes physiques : KeyW/KeyA sont les touches Z/Q d'un clavier AZERTY.
const TOUCHES: Record<string, 'gaz' | 'frein' | 'gauche' | 'droite'> = {
  ArrowUp: 'gaz', KeyW: 'gaz',
  ArrowDown: 'frein', KeyS: 'frein', Space: 'frein',
  ArrowLeft: 'gauche', KeyA: 'gauche',
  ArrowRight: 'droite', KeyD: 'droite',
};
const COURSE = 48; // pixels de glissement pour braquer à fond

export class Pilotage {
  private readonly touches = new Set<string>();
  private readonly tactile: Commandes = { gaz: 0, frein: 0, direction: 0 };
  /** Désactivé tant que l'écran d'accueil est affiché. */
  actif = false;

  constructor(private readonly raccourcis: Record<string, () => void>, private readonly klaxon: (actif: boolean) => void) {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !this.actif) return;
      if (e.code in TOUCHES) {
        this.touches.add(e.code);
        e.preventDefault();
      } else if (e.code === 'KeyH') this.klaxon(true);
      else if (!e.repeat) this.raccourcis[e.code]?.();
    });
    addEventListener('keyup', (e) => {
      this.touches.delete(e.code);
      if (e.code === 'KeyH') this.klaxon(false);
    });
    addEventListener('blur', () => this.relacher());
    document.addEventListener('visibilitychange', () => this.relacher());
  }

  brancherTactile(zone: HTMLElement, curseur: HTMLElement, gaz: HTMLElement, frein: HTMLElement, klaxon: HTMLElement): void {
    let doigt = -1;
    let x0 = 0;
    const bouger = (e: PointerEvent) => {
      if (e.pointerId !== doigt) return;
      // Le centre suit le doigt au-delà de la course : contre-braquer répond aussitôt.
      const dx = e.clientX - x0;
      if (Math.abs(dx) > COURSE) x0 = e.clientX - Math.sign(dx) * COURSE;
      const s = Math.max(-1, Math.min(1, (e.clientX - x0) / COURSE));
      this.tactile.direction = Math.sign(s) * Math.abs(s) ** 1.15;
      curseur.style.setProperty('--x', `${s * 44}px`);
    };
    zone.addEventListener('pointerdown', (e) => {
      if (doigt !== -1) return;
      doigt = e.pointerId;
      x0 = e.clientX;
      zone.setPointerCapture(doigt);
      zone.classList.add('appui');
    });
    zone.addEventListener('pointermove', bouger);
    const fin = (e: PointerEvent) => {
      if (e.pointerId !== doigt) return;
      doigt = -1;
      this.tactile.direction = 0;
      curseur.style.setProperty('--x', '0px');
      zone.classList.remove('appui');
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) zone.addEventListener(t, fin);

    for (const [bouton, nom] of [[gaz, 'gaz'], [frein, 'frein']] as const) {
      bouton.addEventListener('pointerdown', (e) => {
        bouton.setPointerCapture(e.pointerId);
        this.tactile[nom] = 1;
        bouton.classList.add('appui');
      });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
        bouton.addEventListener(t, () => {
          this.tactile[nom] = 0;
          bouton.classList.remove('appui');
        });
      }
    }
    klaxon.addEventListener('pointerdown', (e) => {
      klaxon.setPointerCapture(e.pointerId);
      this.klaxon(true);
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) klaxon.addEventListener(t, () => this.klaxon(false));
    // Empêche le menu contextuel sur appui long.
    addEventListener('contextmenu', (e) => e.preventDefault());
  }

  lire(): Commandes {
    if (!this.actif) return { gaz: 0, frein: 0, direction: 0 };
    const c = { gaz: 0, gauche: 0, droite: 0, frein: 0 };
    for (const t of this.touches) c[TOUCHES[t]!] = 1;
    return {
      gaz: Math.max(c.gaz, this.tactile.gaz),
      frein: Math.max(c.frein, this.tactile.frein),
      direction: Math.max(-1, Math.min(1, c.droite - c.gauche + this.tactile.direction)),
    };
  }

  private relacher(): void {
    this.touches.clear();
    this.klaxon(false);
    this.tactile.gaz = this.tactile.frein = 0;
  }
}
