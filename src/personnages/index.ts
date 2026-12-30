/** Point d'entrée des personnages : le jeu crée `Personnages`, appelle `charger`, puis `avancer` à chaque image. */
import * as THREE from 'three';
import type { Disque } from '../circulation/trafic';
import { hauteurEn, marge, RUES } from '../monde/plan';
import type { ModeleMoto } from '../moto/modele';
import type { Niveau } from '../qualite';
import { Conducteur } from './conducteur';
import { chargerDonnees, chargerTenues, TENUES, type NomClip, type NomModele } from './donnees';
import { Foule, type Personne } from './foule';
import { BOUCLES, capVers, ESPACE, FIXES, surBoucle, TABOURETS, type Boucle } from './peuplement';

const PASSANTS: Record<Niveau, number> = { bas: 26, moyen: 42, eleve: 64 };
/** Les passants vivent dans ce rayon autour du joueur ; plus loin, ils réapparaissent ailleurs. */
const BULLE = 75;

interface Passant {
  p: Personne;
  boucle: Boucle;
  d: number;
  sens: 1 | -1;
  /** Écart pris pour laisser passer la moto. */
  ex: number;
  ez: number;
  pause: number;
  prochaine: number;
  rang: number;
  marche: NomClip;
  arret: NomClip;
}

export interface Joueur { x: number; z: number; cap: number; vitesse: number }
/** Ce devant quoi un piéton s'écarte : moto, voiture, coureur. `demi` : largeur du passage à lui laisser. */
export interface Danger extends Joueur { demi: number }

const rampe = (h: number, a: number, b: number) => Math.min(1, Math.max(0, (h - a) / (b - a)));
/** Part des gens dehors selon l'heure et la pluie, de 0 à 1. */
export function presence(heure: number, pluie: number, quand: 'marche' | 'rue'): number {
  const abri = 1 - 0.55 * pluie;
  return quand === 'marche'
    ? rampe(heure, 5.5, 8) * (1 - 0.7 * rampe(heure, 17.5, 19.5)) * (1 - rampe(heure, 20.5, 22)) * (1 - 0.25 * pluie)
    : Math.max(0.06, rampe(heure, 5, 7.5) * (1 - 0.45 * rampe(heure, 18.5, 20)) * (1 - 0.9 * rampe(heure, 21.5, 23.5))) * abri;
}

const allure = (m: NomModele, lent: boolean): [NomClip, NomClip] =>
  m === 'porteuse' ? ['f.porte', 'f.porteAttente']
  : m === 'jeune' || m === 'mere' || m === 'marchande' ? [lent ? 'f.flane' : 'f.marche', 'f.attente']
  : m === 'glacier' ? ['h.pousse', 'h.pousse']
  : [lent ? 'h.flane' : 'h.marche', lent ? 'h.attente' : 'h.telephone'];

export class Personnages {
  readonly racine = new THREE.Group();
  /** Le vendeur de glaces, pour y accrocher le son de sa trompe. Null tant qu'il n'est pas là. */
  glacier: { x: number; z: number } | null = null;
  /** Null tant que les personnages ne sont pas chargés. */
  foule: Foule | null = null;
  /** Dangers proches de la personne en cours, réutilisé pour ne rien allouer. */
  private dangers: readonly Danger[] = [];
  private passants: Passant[] = [];
  private fixes: { p: Personne; f: (typeof FIXES)[number]; rang: number; x: number; z: number }[] = [];
  private vendeur: Passant | null = null;
  private tailleTenues = 0;
  private niveau: Niveau = 'moyen';
  private temps = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.racine);
  }

  get dessinees(): number {
    return this.foule?.dessinees ?? 0;
  }

  /** Charge tout en arrière-plan : le jeu tourne déjà pendant ce temps. */
  async charger(moto: ModeleMoto): Promise<void> {
    const donnees = await chargerDonnees();
    const foule = new Foule(donnees);
    foule.habiller(await this.tenues());
    moto.accueillir(await Conducteur.charger(donnees));
    foule.niveau = this.niveau;

    for (const f of FIXES) {
      const choix = TENUES[f.modele];
      const p = foule.ajouter({ modele: f.modele, tenue: choix[f.tenue % choix.length]!, x: f.x, z: f.z, y: hauteurEn(f.x, f.z), cap: f.cap, clip: f.clip, taille: 0.95 + Math.random() * 0.08 });
      this.fixes.push({ p, f, rang: Math.random(), x: f.x, z: f.z });
    }
    const passant = (modele: NomModele, rang: number): Passant => {
      const lent = Math.random() < 0.4;
      const [marche, arret] = allure(modele, lent);
      const choix = TENUES[modele];
      const p = foule.ajouter({ modele, tenue: choix[Math.floor(Math.random() * choix.length)]!, x: 0, z: 0, cap: 0, clip: marche, visible: false, taille: 0.94 + Math.random() * 0.1 });
      return { p, boucle: BOUCLES[0]!, d: 0, sens: 1, ex: 0, ez: 0, pause: 0, prochaine: 5 + Math.random() * 40, rang, marche, arret };
    };
    const sortes: NomModele[] = ['homme', 'porteuse', 'jeune', 'casquette', 'homme', 'mere', 'boubou', 'jeune', 'homme', 'porteuse'];
    for (let i = 0; i < PASSANTS.eleve; i++) this.passants.push(passant(sortes[i % sortes.length]!, i));

    // Le vendeur de glaces fait le tour de la rue du Grand Marché.
    const rue = RUES.find((r) => r.nom === 'Rue du Grand Marché');
    const milieu = rue?.p[rue.p.length >> 1];
    const boucle = milieu && BOUCLES.reduce((a, b) => (ecart(b, milieu) < ecart(a, milieu) ? b : a));
    if (boucle) {
      this.vendeur = { ...passant('glacier', 0), boucle, prochaine: Infinity };
      this.vendeur.p.visible = true;
    }

    // Tabourets en plastique des marchandes assises.
    if (TABOURETS.length) {
      const g = new THREE.CylinderGeometry(0.15, 0.19, 0.44, 10).translate(0, 0.22, 0);
      const t = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial(), TABOURETS.length);
      const m = new THREE.Matrix4();
      const teintes = [0x1c5fb0, 0xb3261e, 0xe8e4d8, 0x1f7a4d].map((c) => new THREE.Color(c));
      TABOURETS.forEach((s, i) => {
        t.setMatrixAt(i, m.makeTranslation(s.x + Math.sin(s.cap) * 0.06, hauteurEn(s.x, s.z), s.z + Math.cos(s.cap) * 0.06));
        t.setColorAt(i, teintes[i % teintes.length]!);
      });
      this.racine.add(t);
    }
    this.racine.add(foule.racine);
    this.foule = foule;
  }

  private async tenues(): Promise<THREE.DataArrayTexture> {
    this.tailleTenues = this.niveau === 'eleve' ? 1024 : 512;
    return chargerTenues(this.tailleTenues);
  }

  regler(niveau: Niveau): void {
    this.niveau = niveau;
    if (!this.foule) return;
    this.foule.niveau = niveau;
    if ((niveau === 'eleve') !== (this.tailleTenues === 1024)) void this.tenues().then((t) => this.foule!.habiller(t));
  }

  /** Remet un passant quelque part autour du joueur, hors de sa vue proche. */
  private placer(q: Passant, j: Joueur, debut: boolean): boolean {
    const total = BOUCLES.reduce((s, b) => s + b.poids, 0);
    for (let essai = 0; essai < 24; essai++) {
      let t = Math.random() * total;
      const b = BOUCLES.find((x) => (t -= x.poids) <= 0) ?? BOUCLES[0]!;
      const d = Math.random() * b.longueur;
      const s = surBoucle(b, d);
      const l = Math.hypot(s.x - j.x, s.z - j.z);
      if (l > BULLE || l < (debut ? 4 : 42)) continue;
      Object.assign(q, { boucle: b, d, sens: Math.random() < 0.5 ? 1 : -1, ex: 0, ez: 0, pause: 0 });
      return true;
    }
    return false;
  }

  avancer(dt: number, camera: THREE.PerspectiveCamera, j: Joueur, heure: number, pluie: number, dangers: readonly Danger[], surMoto = true): void {
    this.dangers = dangers;
    const foule = this.foule;
    if (!foule) return;
    const debut = this.temps === 0;
    this.temps += dt;
    const nombre = PASSANTS[this.niveau] * presence(heure, pluie, 'rue');
    for (const q of this.passants) {
      const loin = Math.hypot(q.p.x - j.x, q.p.z - j.z);
      if (q.rang >= nombre) {
        // On ne fait disparaître quelqu'un que loin du joueur.
        if (loin > 40) q.p.visible = false;
        if (!q.p.visible) continue;
      } else if (!q.p.visible || loin > BULLE + 8) {
        q.p.visible = this.placer(q, j, debut);
        if (!q.p.visible) continue;
        q.p.cap = NaN;
      }
      this.marcher(q, j, dt, foule);
    }
    const marche = presence(heure, pluie, 'marche'), rue = presence(heure, pluie, 'rue');
    if (this.vendeur) {
      const v = this.vendeur;
      v.p.visible = heure > 9 && heure < 18.5 && pluie < 0.4;
      if (v.p.visible) this.marcher(v, j, dt, foule);
      this.glacier = v.p.visible ? v.p : null;
    }
    for (const s of this.fixes) {
      s.p.visible = s.rang < (s.f.quand === 'marche' ? marche : rue);
      if (!s.p.visible || s.f.modele === 'marchande') continue;
      const dx = j.x - s.x, dz = j.z - s.z, l = Math.hypot(dx, dz);
      if (l < 60) {
        const [ex, ez] = this.ecarter(s.p.x - s.x, s.p.z - s.z, s.x, s.z, dt);
        s.p.x = s.x + ex;
        s.p.z = s.z + ez;
      }
      if (!s.f.client) continue;
      const g = s.f.clip.startsWith('f.') ? 'f' : 'h';
      foule.jouer(s.p, surMoto && l < 26 && l > 3 ? `${g}.appelle` : `${g}.attente`);
      if (surMoto && l < 26) s.p.cap = tourner(s.p.cap, capVers(dx, dz), dt * 3);
    }
    foule.avancer(dt, camera);
  }

  /** Un piéton laisse passer ce qui arrive : il recule de côté, sans entrer dans un mur, puis revient. */
  private ecarter(ex: number, ez: number, x: number, z: number, dt: number): [number, number] {
    let attend = false;
    for (const d of this.dangers) {
      if (Math.abs(d.x - x - ex) > 18 || Math.abs(d.z - z - ez) > 18) continue;
      const r = this.eviter(ex, ez, x, z, d, dt);
      if (r === 'attend') attend = true;
      else if (r) return r;
    }
    const r = attend ? 1 : Math.exp(-dt * 0.9);
    return [ex * r, ez * r];
  }

  /** Nouvel écart devant ce danger, `attend` s'il vaut mieux ne pas revenir, ou null s'il ne gêne pas. */
  private eviter(ex: number, ez: number, x: number, z: number, j: Danger, dt: number): [number, number] | 'attend' | null {
    const px = x + ex, pz = z + ez;
    const sx = -Math.sin(j.cap) * Math.sign(j.vitesse || 1), sz = -Math.cos(j.cap) * Math.sign(j.vitesse || 1);
    const devant = (px - j.x) * sx + (pz - j.z) * sz;
    const cote = (px - j.x) * -sz + (pz - j.z) * sx;
    const couloir = j.demi;
    const v = Math.abs(j.vitesse);
    if (devant > -1.3 && devant < 1.8 + v * 0.9 && Math.abs(cote) < couloir) {
      const s = (cote >= 0 ? 1 : -1) * dt * (1.4 + v * 0.45);
      for (const k of [s, -s]) {
        const nx = ex - sz * k, nz = ez + sx * k;
        if (marge(x + nx, z + nz) > ESPACE - 0.1) return [nx, nz];
      }
      return 'attend';
    }
    const r = Math.exp(-dt * 0.9);
    const nx = ex * r, nz = ez * r;
    // Revenir dans le passage de la moto n'aurait pas de sens.
    const c2 = (x + nx - j.x) * -sz + (z + nz - j.z) * sx;
    return devant > -1.6 && devant < 4 + v && Math.abs(c2) < couloir + 0.15 ? 'attend' : null;
  }

  /** Gens debout autour d'un point, sous forme d'obstacles ronds pour la circulation et le joueur à pied. */
  autour(x: number, z: number, portee: number): Disque[] {
    const sortie: Disque[] = [];
    const ajouter = (p: Personne) => {
      if (p.visible && Math.abs(p.x - x) < portee && Math.abs(p.z - z) < portee) sortie.push({ x: p.x, z: p.z, r: 0.24, vx: 0, vz: 0, masse: 70 });
    };
    for (const q of this.passants) ajouter(q.p);
    for (const f of this.fixes) ajouter(f.p);
    if (this.vendeur) ajouter(this.vendeur.p);
    return sortie;
  }

  private marcher(q: Passant, j: Joueur, dt: number, foule: Foule): void {
    q.prochaine -= dt;
    if (q.pause > 0) {
      q.pause -= dt;
      if (q.pause <= 0) foule.jouer(q.p, q.marche);
    } else if (q.prochaine <= 0) {
      q.prochaine = 20 + Math.random() * 50;
      q.pause = 3 + Math.random() * 5;
      foule.jouer(q.p, q.arret);
    } else q.d += q.sens * foule.vitesse(q.marche) * q.p.taille * dt;
    const s = surBoucle(q.boucle, q.d);
    // Chacun tient sa droite, pour que ceux qui se croisent ne se traversent pas.
    const dx = Math.cos(s.cap) * q.sens * 0.24, dz = -Math.sin(s.cap) * q.sens * 0.24;
    if (marge(s.x + dx, s.z + dz) > ESPACE - 0.12) {
      s.x += dx;
      s.z += dz;
    }
    [q.ex, q.ez] = this.ecarter(q.ex, q.ez, s.x, s.z, dt);
    q.p.x = s.x + q.ex;
    q.p.z = s.z + q.ez;
    const cap = q.sens > 0 ? s.cap : s.cap + Math.PI;
    q.p.cap = Number.isNaN(q.p.cap) ? cap : tourner(q.p.cap, cap, dt * 5);
    q.p.y = Math.hypot(q.p.x - j.x, q.p.z - j.z) < 25 ? Math.max(-0.05, hauteurEn(q.p.x, q.p.z)) : 0;
  }
}

function tourner(a: number, b: number, k: number): number {
  return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k);
}

const ecart = (b: Boucle, [x, z]: [number, number]) => b.p.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.z - z)), Infinity) - Math.min(40, b.longueur * 0.1);
