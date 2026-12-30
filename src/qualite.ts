/** Réglage de qualité : bas, moyen, élevé, avec baisse automatique si l'appareil peine. */
import * as THREE from 'three';

export type Niveau = 'bas' | 'moyen' | 'eleve';
const NIVEAUX: Record<Niveau, { pixels: number; ombre: number; lampes: number }> = {
  bas: { pixels: 1, ombre: 0, lampes: 0 },
  moyen: { pixels: 1.5, ombre: 1024, lampes: 2 },
  eleve: { pixels: 2, ombre: 2048, lampes: 4 },
};
const CLE = 'lome3d.qualite';

export class Qualite {
  niveau: Niveau;
  ips = 0;
  /** Vrai tant que le joueur n'a pas choisi lui-même. */
  private auto = true;
  private images = 0;
  private duree = 0;
  private lent = 0;

  constructor(
    private readonly rendu: THREE.WebGLRenderer,
    private readonly soleil: THREE.DirectionalLight,
    private readonly change: (n: Niveau, lampes: number) => void,
  ) {
    let choix: string | null = null;
    try { choix = localStorage.getItem(CLE); } catch { /* stockage indisponible */ }
    if (choix && choix in NIVEAUX) {
      this.niveau = choix as Niveau;
      this.auto = false;
    } else this.niveau = matchMedia('(pointer: coarse)').matches ? 'moyen' : 'eleve';
    this.appliquer();
  }

  choisir(n: Niveau): void {
    this.niveau = n;
    this.auto = false;
    try { localStorage.setItem(CLE, n); } catch { /* le choix vaut pour cette partie */ }
    this.appliquer();
  }

  /** À appeler à chaque image ; mesure la fluidité chaque seconde. */
  mesurer(dt: number): void {
    this.images++;
    this.duree += dt;
    if (this.duree < 1) return;
    this.ips = Math.round(this.images / this.duree);
    this.images = this.duree = 0;
    this.lent = this.ips < 28 ? this.lent + 1 : 0;
    if (this.auto && this.lent >= 3 && this.niveau !== 'bas') {
      this.niveau = this.niveau === 'eleve' ? 'moyen' : 'bas';
      this.lent = 0;
      this.appliquer();
    }
  }

  private appliquer(): void {
    const { pixels, ombre, lampes } = NIVEAUX[this.niveau];
    this.rendu.setPixelRatio(Math.min(devicePixelRatio, pixels));
    this.soleil.castShadow = ombre > 0;
    if (ombre) this.soleil.shadow.mapSize.set(ombre, ombre);
    this.soleil.shadow.map?.dispose();
    this.soleil.shadow.map = null;
    this.change(this.niveau, lampes);
  }
}
