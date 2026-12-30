/** Clavier, souris et tactile, traduits en commandes de moto ou de marche. */
import type { CommandesPieton } from './joueur/pieton';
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
  private readonly tactile = { gaz: 0, frein: 0, direction: 0, avance: 0 };
  /** À pied, les mêmes touches servent à marcher ; Espace devient le saut. */
  aPied = false;
  /** Désactivé tant que l'écran d'accueil est affiché. */
  actif = false;

  constructor(private readonly raccourcis: Record<string, () => void>, private readonly klaxon: (actif: boolean) => void, private readonly saut: () => void) {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !this.actif) return;
      if (e.code in TOUCHES) {
        if (this.aPied && e.code === 'Space') {
          if (!e.repeat) this.saut();
        } else this.touches.add(e.code);
        e.preventDefault();
      } else if (e.code === 'KeyH') this.klaxon(true);
      else if (e.key === 'Shift') this.touches.add('Shift');
      else if (!e.repeat) this.raccourcis[e.code]?.();
    });
    addEventListener('keyup', (e) => {
      this.touches.delete(e.key === 'Shift' ? 'Shift' : e.code);
      if (e.code === 'KeyH') this.klaxon(false);
    });
    addEventListener('blur', () => this.relacher());
    document.addEventListener('visibilitychange', () => this.relacher());
  }

  brancherTactile(zone: HTMLElement, curseur: HTMLElement, gaz: HTMLElement, frein: HTMLElement, klaxon: HTMLElement): void {
    let doigt = -1;
    let x0 = 0, y0 = 0;
    const bouger = (e: PointerEvent) => {
      if (e.pointerId !== doigt) return;
      // Le centre suit le doigt au-delà de la course : contre-braquer répond aussitôt.
      const dx = e.clientX - x0;
      if (Math.abs(dx) > COURSE) x0 = e.clientX - Math.sign(dx) * COURSE;
      const s = Math.max(-1, Math.min(1, (e.clientX - x0) / COURSE));
      this.tactile.direction = Math.sign(s) * Math.abs(s) ** 1.15;
      const dy = e.clientY - y0;
      if (Math.abs(dy) > COURSE) y0 = e.clientY - Math.sign(dy) * COURSE;
      this.tactile.avance = Math.max(-1, Math.min(1, (y0 - e.clientY) / COURSE));
      curseur.style.setProperty('--x', `${s * 44}px`);
      curseur.style.setProperty('--y', this.aPied ? `${-this.tactile.avance * 44}px` : '0px');
    };
    zone.addEventListener('pointerdown', (e) => {
      if (doigt !== -1) return;
      doigt = e.pointerId;
      x0 = e.clientX;
      y0 = e.clientY;
      zone.setPointerCapture(doigt);
      zone.classList.add('appui');
    });
    zone.addEventListener('pointermove', bouger);
    const fin = (e: PointerEvent) => {
      if (e.pointerId !== doigt) return;
      doigt = -1;
      this.tactile.direction = this.tactile.avance = 0;
      curseur.style.setProperty('--x', '0px');
      curseur.style.setProperty('--y', '0px');
      zone.classList.remove('appui');
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) zone.addEventListener(t, fin);

    for (const [bouton, nom] of [[gaz, 'gaz'], [frein, 'frein']] as const) {
      bouton.addEventListener('pointerdown', (e) => {
        bouton.setPointerCapture(e.pointerId);
        if (this.aPied && nom === 'frein') this.saut();
        else this.tactile[nom] = 1;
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
    for (const t of this.touches) if (t in TOUCHES) c[TOUCHES[t]!] = 1;
    return {
      gaz: Math.max(c.gaz, this.tactile.gaz),
      frein: Math.max(c.frein, this.tactile.frein),
      direction: Math.max(-1, Math.min(1, c.droite - c.gauche + this.tactile.direction)),
    };
  }

  lirePied(): CommandesPieton {
    if (!this.actif) return { x: 0, y: 0, courir: false };
    const t = { gaz: 0, frein: 0, gauche: 0, droite: 0 };
    for (const k of this.touches) if (k in TOUCHES) t[TOUCHES[k]!] = 1;
    const { direction, avance, gaz } = this.tactile;
    // Bouton Courir sans toucher au pouce gauche : on court tout droit.
    const seul = gaz && Math.hypot(direction, avance) < 0.1 ? 1 : 0;
    return { x: t.droite - t.gauche + direction, y: t.gaz - t.frein + avance + seul, courir: this.touches.has('Shift') || gaz > 0 };
  }

  /** Regard libre : souris capturée si le navigateur l'autorise, sinon glisser ; un doigt au tactile. */
  brancherRegard(toile: HTMLElement, regarder: (dx: number, dy: number) => void): void {
    let doigt = -1, x = 0, y = 0;
    const capturee = () => document.pointerLockElement === toile;
    toile.addEventListener('pointerdown', (e) => {
      if (!this.actif || doigt !== -1) return;
      doigt = e.pointerId;
      x = e.clientX;
      y = e.clientY;
      toile.setPointerCapture(doigt);
    });
    toile.addEventListener('pointermove', (e) => {
      if (capturee()) regarder(e.movementX * 0.0026, e.movementY * 0.0022);
      else if (e.pointerId === doigt) {
        const k = e.pointerType === 'touch' ? 0.0065 : 0.005;
        regarder((e.clientX - x) * k, (e.clientY - y) * k * 0.8);
        x = e.clientX;
        y = e.clientY;
      }
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) toile.addEventListener(t, (e) => {
      if (e.pointerId === doigt) doigt = -1;
    });
    toile.addEventListener('click', (e) => {
      if (!this.actif || (e as PointerEvent).pointerType === 'touch' || capturee()) return;
      // Refusé dans certaines pages intégrées : glisser la souris marche toujours.
      try { void Promise.resolve(toile.requestPointerLock() as unknown).catch(() => {}); } catch { /* idem */ }
    });
  }

  relacher(): void {
    this.touches.clear();
    this.klaxon(false);
    this.tactile.gaz = this.tactile.frein = this.tactile.direction = this.tactile.avance = 0;
  }
}
