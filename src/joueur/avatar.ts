/** Le personnage du joueur hors de la moto : choisit son mouvement et cale ses pas sur sa vitesse. */
import { TENUES } from '../personnages/donnees';
import type { Foule, Personne } from '../personnages/foule';
import type { Joueur } from './joueur';
import { solPieton, vitessePieton } from './pieton';

export class Avatar {
  private p: Personne | null = null;
  private foulee = 0;

  /** À appeler avant la foule. `pas` est appelé à chaque pied posé, avec la force de l'appui. */
  poser(foule: Foule, j: Joueur, x: number, z: number, dt: number, pas: (force: number) => void): void {
    const p = (this.p ??= foule.ajouter({ modele: 'conducteur', tenue: TENUES.conducteur[0]!, x: 0, z: 0, cap: 0, clip: 'h.attente', visible: false }));
    p.visible = !j.enSelle;
    if (j.enSelle) return;
    if (j.enTransition) {
      const clip = j.mode === 'montee' ? 'h.monte' : 'h.descend';
      foule.jouer(p, clip);
      p.fondu = 1;
      // Le temps du mouvement est celui du jeu ; la foule y ajoute `dt` ensuite.
      p.t = j.avancement * foule.duree(clip) - dt;
      p.x = j.moto.x;
      p.z = j.moto.z;
      p.y = 0;
      p.cap = j.moto.cap;
      p.porte = true;
      return;
    }
    const sortie = p.porte;
    p.porte = false;
    const e = j.pieton;
    p.x = x;
    p.z = z;
    p.y = solPieton(e);
    p.cap = e.cap;
    const v = vitessePieton(e);
    if (e.y > 0 || e.vy > 0) foule.jouer(p, 'h.saute');
    else {
      const clip = v < 0.2 ? 'h.attente' : v < 2.7 ? 'h.marche' : 'h.court';
      foule.jouer(p, clip);
      if (v >= 0.2) {
        // Les pieds avancent à la vitesse du sol : ils ne patinent pas.
        const k = v / foule.vitesse(clip);
        p.t += dt * (k - 1);
        const phase = Math.floor((p.t / foule.duree(clip)) * 2);
        if (phase !== this.foulee) pas(clip === 'h.court' ? 1 : 0.35);
        this.foulee = phase;
      }
    }
    if (sortie) p.fondu = 1;
  }
}
