/** Point d'entrée des personnages : le jeu crée `Personnages`, appelle `charger`, puis `avancer` à chaque image. */
import * as THREE from 'three';
import type { Disque } from '../circulation/trafic';
import { hauteurEn, marge, RUES } from '../monde/plan';
import type { ModeleMoto } from '../moto/modele';
import type { Niveau } from '../qualite';
import { Conducteur } from './conducteur';
import { chargerDonnees, chargerPeaux, type NomClip } from './donnees';
import { groupe, type Groupe, type NomModele } from './garderobe';
import { Foule, type Personne } from './foule';
import { BOUCLES, capVers, ESPACE, FIXES, surBoucle, TABOURETS, type Boucle, type Fixe } from './peuplement';

const PASSANTS: Record<Niveau, number> = { bas: 26, moyen: 46, eleve: 72 };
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
  /** Point de la boucle à rejoindre d'abord, en ligne droite. */
  rejoint?: { x: number; z: number } | null;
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

const parmi = <X>(l: readonly X[]): X => l[Math.floor(Math.random() * l.length)]!;
const GESTES = {
  h: {
    marche: ['h.marche', 'h.marche', 'h.cool', 'h.presse', 'h.flane', 'h.lent'],
    pause: ['h.telephone', 'h.message', 'h.regarde', 'h.gratte', 'h.etire', 'h.epoussette', 'h.patiente'],
    parle: ['h.parle', 'h.discute', 'h.anime'], ecoute: ['h.ecoute', 'h.rit', 'h.attente', 'h.ecoute'],
    attend: ['h.attente', 'h.patiente', 'h.message', 'h.regarde'],
    vend: ['h.vend', 'h.vend', 'h.discute', 'h.attente', 'h.message', 'h.regarde'],
  },
  f: {
    marche: ['f.marche', 'f.marche', 'f.cool', 'f.presse', 'f.flane', 'f.lent'],
    pause: ['f.telephone', 'f.message', 'f.regarde', 'f.cheveux', 'f.patiente'],
    parle: ['f.parle', 'f.discute', 'f.anime'], ecoute: ['f.ecoute', 'f.rit', 'f.attente', 'f.ecoute'],
    attend: ['f.attente', 'f.patiente', 'f.message', 'f.regarde'],
    vend: ['f.vend', 'f.vend', 'f.vend', 'f.discute', 'f.attente', 'f.anime', 'f.regarde'],
  },
  g: { marche: ['g.marche'], pause: ['g.signe', 'g.rit', 'g.attente'], parle: ['g.parle'], ecoute: ['g.rit', 'g.attente'], attend: ['g.attente', 'g.danse', 'g.parle'], vend: ['g.attente'] },
  p: { marche: ['p.marche'], pause: ['p.signe', 'p.rit', 'p.attente'], parle: ['p.parle'], ecoute: ['p.rit', 'p.attente'], attend: ['p.attente', 'p.danse', 'p.parle'], vend: ['p.attente'] },
} as const satisfies Record<Groupe, Record<string, readonly NomClip[]>>;

/** Qui se promène, selon l'heure : les élèves aux heures d'école, moins d'enfants la nuit. */
function auHasard(heure: number): NomModele {
  const ecole = (heure > 6 && heure < 8.2) || (heure > 11.8 && heure < 15) || (heure > 16.8 && heure < 18.5);
  const t = Math.random();
  if (ecole && t < 0.2) return parmi(['ecolier', 'ecoliere']);
  if (!ecole && heure > 7 && heure < 19.5 && t < 0.07) return parmi(['garcon', 'fille']);
  return parmi<NomModele>(['homme', 'homme', 'homme', 'casquette', 'boubou', 'cadre', 'ancien', 'jeune', 'jeune', 'jeune', 'dame', 'dame', 'mere', 'porteuse', 'porteuse', 'aieule']);
}

/** Les gens fixes n'existent dans la foule que près du joueur ; plus loin, ce ne sont que des données. */
const APPARAIT = 100, DISPARAIT = 115;

interface Installe { f: Fixe; rang: number; p: Personne | null; prochain: number; angle: number; absent?: number }

const tirer = () => 1 + Math.floor(Math.random() * 1e6);

function choisirMarche(q: Passant): void {
  const m = q.p.modele;
  q.marche = m === 'porteuse' ? 'f.porte' : m === 'glacier' ? 'h.pousse' : m === 'ancien' ? 'h.lent' : m === 'aieule' ? 'f.lent'
    : groupe(m) === 'g' && Math.random() < 0.3 ? 'g.court' : groupe(m) === 'p' && Math.random() < 0.3 ? 'p.court' : parmi(GESTES[groupe(m)].marche);
  q.p.cadence = 0.93 + Math.random() * 0.14;
  q.p.clip = q.marche;
  q.p.fondu = 1;
}

export class Personnages {
  readonly racine = new THREE.Group();
  /** Le vendeur de glaces, pour y accrocher le son de sa trompe. Null tant qu'il n'est pas là. */
  glacier: { x: number; z: number } | null = null;
  /** Null tant que les personnages ne sont pas chargés. */
  foule: Foule | null = null;
  /** Dangers proches de la personne en cours, réutilisé pour ne rien allouer. */
  private dangers: readonly Danger[] = [];
  private passants: Passant[] = [];
  private fixes: Installe[] = [];
  private readonly orateurs = new Map<number, { qui: Installe | null; fin: number }>();
  private revue = 0;
  /** Clients pris en charge par une course. */
  private readonly invites: Personne[] = [];
  /** Celui qui discute du prix avec le joueur. */
  interlocuteur: Personne | null = null;
  private vendeur: Passant | null = null;
  private tailleTenues = 0;
  private niveau: Niveau = 'moyen';
  private temps = 0;
  /** Trottoirs proches du joueur, recalculés quand il a avancé. */
  private ici: ReturnType<typeof alentours> & { x: number; z: number } = { x: NaN, z: NaN, morceaux: [], total: 0 };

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
    moto.accueillir(new Conducteur(donnees, foule));
    foule.niveau = this.niveau;

    this.fixes = FIXES.map((f) => ({ f, rang: Math.random(), p: null, prochain: 0, angle: f.ronde?.angle ?? 0 }));
    const passant = (modele: NomModele, rang: number): Passant => {
      const p = foule.ajouter({ modele, tenue: tirer(), x: 0, z: 0, cap: 0, clip: 'h.marche', visible: false });
      const q: Passant = { p, boucle: BOUCLES[0]!, d: 0, sens: 1, ex: 0, ez: 0, pause: 0, prochaine: 5 + Math.random() * 40, rang, marche: 'h.marche' };
      choisirMarche(q);
      return q;
    };
    for (let i = 0; i < PASSANTS.eleve; i++) this.passants.push(passant(auHasard(12), i));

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
    this.tailleTenues = this.niveau === 'eleve' ? 640 : 384;
    return chargerPeaux(this.tailleTenues);
  }

  regler(niveau: Niveau): void {
    this.niveau = niveau;
    if (!this.foule) return;
    this.foule.niveau = niveau;
    if ((niveau === 'eleve') !== (this.tailleTenues === 640)) void this.tenues().then((t) => this.foule!.habiller(t));
  }

  /** Remet un passant quelque part autour du joueur, hors de sa vue proche. */
  private placer(q: Passant, j: Joueur, debut: boolean, heure: number): boolean {
    if (!(Math.hypot(this.ici.x - j.x, this.ici.z - j.z) < 12)) this.ici = { x: j.x, z: j.z, ...alentours(j) };
    const { morceaux, total } = this.ici;
    for (let essai = 0; essai < 10 && morceaux.length; essai++) {
      let t = Math.random() * total;
      const { b, points } = morceaux.find((x) => (t -= x.poids) <= 0) ?? morceaux[0]!;
      const d = b.cumul[parmi(points)]!;
      const s = surBoucle(b, d);
      const l = Math.hypot(s.x - j.x, s.z - j.z);
      if (l > BULLE || l < (debut ? 4 : 42)) continue;
      Object.assign(q, { boucle: b, d, sens: Math.random() < 0.5 ? 1 : -1, ex: 0, ez: 0, pause: 0 });
      // Ce n'est jamais la même personne qui revient.
      this.foule!.changer(q.p, auHasard(heure), tirer());
      choisirMarche(q);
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
    for (const q of [...this.passants]) {
      const loin = Math.hypot(q.p.x - j.x, q.p.z - j.z);
      if (q.rang === Infinity && loin > 45) {
        // Ancien client, déjà loin : il ne reviendra pas.
        foule.retirer(q.p);
        this.passants.splice(this.passants.indexOf(q), 1);
        continue;
      }
      if (q.rang !== Infinity && q.rang >= nombre) {
        // On ne fait disparaître quelqu'un que loin du joueur.
        if (loin > 40) q.p.visible = false;
        if (!q.p.visible) continue;
      } else if (q.rang !== Infinity && (!q.p.visible || loin > BULLE + 8)) {
        q.p.visible = this.placer(q, j, debut, heure);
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
    this.revue -= dt;
    if (this.revue <= 0) {
      this.revue = 0.5;
      for (const s of this.fixes) {
        const l = Math.hypot(s.f.x - j.x, s.f.z - j.z), la = s.rang < (s.f.quand === 'marche' ? marche : rue) && !(s.absent && this.temps < s.absent);
        if (!s.p && la && l < APPARAIT) {
          s.p = foule.ajouter({ modele: s.f.modele, tenue: s.f.tenue, x: s.f.x, z: s.f.z, y: hauteurEn(s.f.x, s.f.z), cap: s.f.cap, clip: s.f.clip, cadence: 0.9 + Math.random() * 0.2 });
          s.prochain = 2 + Math.random() * 8;
        } else if (s.p && (!la || l > DISPARAIT)) {
          foule.retirer(s.p);
          s.p = null;
        }
      }
    }
    for (const s of this.fixes) if (s.p) this.vivre(s, s.p, j, dt, foule, surMoto);
    foule.avancer(dt, camera);
  }

  /** Les gestes de ceux qui restent sur place : vendre, causer, attendre, jouer. */
  private vivre(s: Installe, p: Personne, j: Joueur, dt: number, foule: Foule, surMoto: boolean): void {
    const f = s.f, g = groupe(f.modele), gestes = GESTES[g];
    const dx = j.x - f.x, dz = j.z - f.z, l = Math.hypot(dx, dz);
    if (l > 60) return;
    let x = f.x, z = f.z;
    if (f.ronde) {
      // Ils se courent après, en rond.
      s.angle += (foule.vitesse(f.clip) * p.cadence * p.allure.taille * dt) / f.ronde.rayon;
      x += Math.cos(s.angle) * f.ronde.rayon;
      z += Math.sin(s.angle) * f.ronde.rayon;
      p.cap = capVers(-Math.sin(s.angle), Math.cos(s.angle));
    }
    const vend = f.quand === 'marche' && !f.client;
    if (l < 30 && f.modele !== 'marchande' && !f.assis) {
      const [ex, ez] = this.ecarter(p.x - x, p.z - z, x, z, dt);
      p.x = x + ex;
      p.z = z + ez;
    } else {
      p.x = x;
      p.z = z;
    }
    if (f.ronde) return;
    if (f.client && surMoto && l < 26) {
      p.cap = tourner(p.cap, capVers(dx, dz), dt * 3);
      if (l > 3 || p === this.interlocuteur) {
        foule.jouer(p, p === this.interlocuteur ? (g === 'f' ? 'f.parle' : 'h.parle') : g === 'f' ? 'f.appelle' : 'h.appelle');
        s.prochain = this.temps + 1;
        return;
      }
    }
    if (this.temps < s.prochain) return;
    // On laisse finir le geste en cours avant d'en choisir un autre.
    if (f.groupe !== undefined) {
      const o = this.orateurs.get(f.groupe) ?? { qui: null, fin: 0 };
      if (this.temps > o.fin || !o.qui?.p) {
        const autres = this.fixes.filter((q) => q.f.groupe === f.groupe && q.p && q !== o.qui);
        o.qui = autres.length ? parmi(autres) : s;
        o.fin = this.temps + 4 + Math.random() * 6;
        for (const q of this.fixes) if (q.f.groupe === f.groupe) q.prochain = Math.min(q.prochain, this.temps + Math.random() * 1.2);
        this.orateurs.set(f.groupe, o);
      }
      foule.jouer(p, parmi(o.qui === s ? gestes.parle : gestes.ecoute));
      s.prochain = o.fin + Math.random();
      return;
    }
    const clip = f.gestes ? parmi(f.gestes) : f.assis ? parmi(['f.assis', 'f.assis', 'f.assiseRegarde'] as const) : parmi(vend ? (f.clip.endsWith('vend') || f.modele === 'marchande' ? gestes.vend : gestes.parle) : gestes.attend);
    foule.jouer(p, clip);
    s.prochain = this.temps + foule.duree(clip) * (1 + Math.floor(Math.random() * 2)) / p.cadence;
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
    for (const p of this.invites) if (!p.porte) ajouter(p);
    for (const f of this.fixes) if (f.p) ajouter(f.p);
    if (this.vendeur) ajouter(this.vendeur.p);
    return sortie;
  }

  /** Clients visibles autour du joueur, pour la mini-carte et pour s'arrêter près d'eux. */
  clients(): Personne[] {
    return this.fixes.flatMap((s) => (s.f.client && s.p?.visible ? [s.p] : []));
  }

  /** Sort un client de la rue : la course s'occupe de lui, quelqu'un d'autre prendra sa place plus tard. */
  prendre(p: Personne): void {
    const s = this.fixes.find((q) => q.p === p);
    if (!s) return;
    s.p = null;
    s.absent = this.temps + 150 + Math.random() * 120;
    s.f = { ...s.f, tenue: tirer() };
    this.invites.push(p);
  }

  /** Client retiré sans passer par la rue. */
  oublier(p: Personne): void {
    const i = this.invites.indexOf(p);
    if (i >= 0) this.invites.splice(i, 1);
  }

  /** La course est finie : il rejoint la boucle de passants la plus proche et s'éloigne à pied. */
  rendre(p: Personne, moto: { x: number; z: number; cap: number }): void {
    this.oublier(p);
    p.porte = false;
    p.roulis = 0;
    let mieux: { b: Boucle; d: number; x: number; z: number; l: number } | null = null;
    for (const b of BOUCLES) for (let d = 0; d < b.longueur; d += 2) {
      const s = surBoucle(b, d), a = Math.hypot(s.x - p.x, s.z - p.z);
      // Descendu à gauche, il évite de retraverser la moto.
      const droite = (s.x - moto.x) * Math.cos(moto.cap) - (s.z - moto.z) * Math.sin(moto.cap) > -0.4;
      const l = a + (droite ? 8 : 0);
      if (l < (mieux?.l ?? 60)) mieux = { b, d, x: s.x, z: s.z, l };
    }
    if (!mieux) { this.foule?.retirer(p); return; }
    const q: Passant = { p, boucle: mieux.b, d: mieux.d, sens: Math.random() < 0.5 ? 1 : -1, ex: 0, ez: 0, pause: 0, prochaine: 30, rang: Infinity, marche: 'h.marche', rejoint: { x: mieux.x, z: mieux.z } };
    choisirMarche(q);
    this.passants.push(q);
  }

  private marcher(q: Passant, j: Joueur, dt: number, foule: Foule): void {
    if (q.rejoint) {
      const dx = q.rejoint.x - q.p.x, dz = q.rejoint.z - q.p.z, l = Math.hypot(dx, dz);
      const v = foule.vitesse(q.marche) * q.p.cadence * q.p.taille * q.p.allure.taille * dt;
      foule.jouer(q.p, q.marche);
      if (l > v + 0.05) {
        q.p.x += (dx / l) * v;
        q.p.z += (dz / l) * v;
        q.p.cap = tourner(q.p.cap, capVers(dx, dz), dt * 6);
        q.p.y = Math.max(-0.05, hauteurEn(q.p.x, q.p.z));
        return;
      }
    }
    q.prochaine -= dt;
    if (q.pause > 0) {
      q.pause -= dt;
      if (q.pause <= 0) foule.jouer(q.p, q.marche);
    } else if (q.prochaine <= 0) {
      q.prochaine = 20 + Math.random() * 50;
      const arret: NomClip = q.p.modele === 'porteuse' ? 'f.porteAttente' : q.p.modele === 'glacier' ? 'h.attente' : parmi(GESTES[groupe(q.p.modele)].pause);
      q.pause = Math.min(9, foule.duree(arret) * (foule.duree(arret) < 4 ? 2 : 1));
      foule.jouer(q.p, arret);
    } else q.d += q.sens * foule.vitesse(q.marche) * q.p.cadence * q.p.taille * q.p.allure.taille * dt;
    const s = surBoucle(q.boucle, q.d);
    // Chacun tient sa droite, pour que ceux qui se croisent ne se traversent pas.
    const dx = Math.cos(s.cap) * q.sens * 0.24, dz = -Math.sin(s.cap) * q.sens * 0.24;
    if (marge(s.x + dx, s.z + dz) > ESPACE - 0.12) {
      s.x += dx;
      s.z += dz;
    }
    if (q.rejoint) {
      // Il glisse peu à peu vers sa place dans la file.
      q.ex = q.p.x - s.x;
      q.ez = q.p.z - s.z;
      q.rejoint = null;
    }
    [q.ex, q.ez] = this.ecarter(q.ex, q.ez, s.x, s.z, dt);
    q.p.x = s.x + q.ex;
    q.p.z = s.z + q.ez;
    const cap = q.sens > 0 ? s.cap : s.cap + Math.PI;
    q.p.cap = Number.isNaN(q.p.cap) ? cap : tourner(q.p.cap, cap, dt * 5);
    q.p.y = Math.hypot(q.p.x - j.x, q.p.z - j.z) < 25 ? Math.max(-0.05, hauteurEn(q.p.x, q.p.z)) : 0;
  }
}

/** Parties des boucles situées dans la bulle du joueur. */
function alentours(j: { x: number; z: number }) {
  const morceaux: { b: Boucle; points: number[]; poids: number }[] = [];
  let total = 0;
  for (const b of BOUCLES) {
    const points: number[] = [];
    b.p.forEach((p, i) => { if (Math.abs(p.x - j.x) < BULLE && Math.hypot(p.x - j.x, p.z - j.z) < BULLE) points.push(i); });
    if (!points.length) continue;
    const poids = (b.poids * points.length) / b.p.length;
    morceaux.push({ b, points, poids });
    total += poids;
  }
  return { morceaux, total };
}

function tourner(a: number, b: number, k: number): number {
  return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k);
}

const ecart = (b: Boucle, [x, z]: [number, number]) => b.p.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.z - z)), Infinity) - Math.min(40, b.longueur * 0.1);
