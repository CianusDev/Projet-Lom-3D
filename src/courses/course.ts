/**
 * Règles d'une course de zémidjan : prix, négociation, confort, paiement. Aucune dépendance à three.js.
 * Les prix sont estimés, à corriger par des habitants de Lomé.
 */
import { ARETES, itineraire } from '../circulation/reseau';
import { BATIMENTS, type Point } from '../monde/plan';
import type { EtatMoto } from '../moto/physique';

export interface Lieu { nom: string; x: number; z: number }
export type Etape = 'libre' | 'negociation' | 'montee' | 'trajet' | 'depose';
export type Humeur = 'presse' | 'tranquille' | 'econome';

export const TARIF = { base: 150, parKm: 350, arrondi: 50 } as const;
const REPLIQUES = {
  demande: {
    presse: (l: string) => `Zém ! ${l}, vite s’il te plaît. C’est combien ?`,
    tranquille: (l: string) => `Bonjour ! Je vais ici : ${l}. C’est combien ?`,
    econome: (l: string) => `Bonjour. ${l}, tu me fais un bon prix ?`,
  },
  cher: ['Ah non, c’est trop cher !', 'Hé, tu exagères !', 'À ce prix-là, je marche.'],
  accord: ['D’accord, on y va.', 'Ça marche, allons-y.', 'Bon, d’accord.'],
  secousse: ['Doucement, je vais tomber !', 'Attention aux trous !', 'Hé, freine moins fort !'],
  vite: ['Tu vas trop vite !', 'Doucement, on n’est pas pressés à ce point !'],
  choc: ['Tu veux nous tuer ?', 'Regarde devant toi !'],
  fin: ['Merci, à bientôt !', 'C’est bien, merci.', 'La prochaine fois, doucement.'],
} as const;

const longueur = (p: readonly Point[]) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) : 0), 0);
export const arrondir = (v: number) => Math.max(TARIF.arrondi, Math.round(v / TARIF.arrondi) * TARIF.arrondi);
export const prixJuste = (metres: number) => arrondir(TARIF.base + (TARIF.parKm * metres) / 1000);
export const francs = (v: number) => `${String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, '\u202f')} F`;

/** Destinations possibles : bâtiments connus, et milieu des rues nommées. */
export const LIEUX: Lieu[] = [
  ...BATIMENTS.filter((b) => b.nom).flatMap((b) => {
    const x = b.c.reduce((s, p) => s + p[0], 0) / b.c.length, z = b.c.reduce((s, p) => s + p[1], 0) / b.c.length;
    // On dépose sur la rue, devant le bâtiment.
    let m: Lieu | null = null, d = 90;
    for (const e of ARETES) for (const [px, pz] of e.aller.trace.p) {
      const l = Math.hypot(px - x, pz - z);
      if (l < d) { d = l; m = { nom: b.nom!, x: px, z: pz }; }
    }
    return m ? [m] : [];
  }),
  ...ARETES.filter((e) => e.rue.nom && !e.rue.service && e.trace.longueur > 40).map((e) => {
    const q = e.aller.trace.en(e.aller.trace.longueur / 2);
    return { nom: e.rue.nom!, x: q.x, z: q.z };
  }),
];

export interface Bilan { gagne: number; prix: number; pourboire: number; etoiles: number; aHeure: boolean; confort: number }

export class Course {
  etape: Etape = 'libre';
  humeur: Humeur = 'tranquille';
  destination: Lieu | null = null;
  metres = 0;
  prix = 0;
  /** Prix que le joueur peut demander, du plus bas au plus haut. */
  offres: number[] = [];
  /** Dernier prix proposé par le client, après un refus. */
  contre: number | null = null;
  /** De 100 à 0. */
  confort = 100;
  temps = 0;
  prevu = 0;
  replique = '';
  bilan: Bilan | null = null;
  private maximum = 0;
  private silence = 0;

  constructor(private readonly alea: () => number = Math.random) {}

  private dire(l: readonly string[]): void {
    this.replique = l[Math.floor(this.alea() * l.length)]!;
    this.silence = 3.5;
  }

  /** Un client monte la voix : il choisit où il va. Rend faux si aucun lieu ne convient. */
  aborder(x: number, z: number): boolean {
    if (this.etape !== 'libre') return false;
    const possibles = LIEUX.map((l) => ({ l, d: Math.hypot(l.x - x, l.z - z) })).filter((q) => q.d > 130 && q.d < 650);
    for (let i = 0; i < 12 && possibles.length; i++) {
      // On tire d'abord un nom : une longue avenue en plusieurs morceaux ne revient pas plus souvent.
      const noms = [...new Set(possibles.map((p) => p.l.nom))], nom = noms[Math.floor(this.alea() * noms.length)];
      const memes = possibles.filter((p) => p.l.nom === nom);
      const q = memes[Math.floor(this.alea() * memes.length)];
      possibles.splice(possibles.indexOf(q!), 1);
      const chemin = itineraire(x, z, q!.l.x, q!.l.z);
      if (!chemin) continue;
      this.metres = longueur(chemin);
      if (this.metres > 1300) continue;
      this.destination = q!.l;
      this.humeur = (['presse', 'tranquille', 'econome'] as const)[Math.floor(this.alea() * 3)]!;
      const juste = prixJuste(this.metres);
      const marge = { presse: 1.35, tranquille: 1.1, econome: 0.95 }[this.humeur] + this.alea() * 0.4;
      this.maximum = Math.max(juste, juste * marge);
      this.offres = [juste, arrondir(juste * 1.3 + 25), arrondir(juste * 1.7 + 50)];
      this.contre = null;
      this.bilan = null;
      this.replique = REPLIQUES.demande[this.humeur](q!.l.nom);
      this.etape = 'negociation';
      return true;
    }
    return false;
  }

  /** Le joueur annonce un prix, ou accepte celui du client. */
  proposer(prix: number): boolean {
    if (this.etape !== 'negociation') return false;
    if (prix <= this.maximum || prix === this.contre) {
      this.prix = prix;
      this.dire(REPLIQUES.accord);
      this.etape = 'montee';
      this.confort = 100;
      this.temps = 0;
      // Allure moyenne avec la circulation, mesurée autour de 5,4 m/s.
      const allure = { presse: 6.5, tranquille: 5, econome: 5 }[this.humeur];
      this.prevu = Math.round((this.humeur === 'presse' ? 12 : 20) + this.metres / allure);
      return true;
    }
    this.dire(REPLIQUES.cher);
    // Il propose un peu moins que ce qu'il accepterait ; insister le fait partir.
    if (this.contre === null) this.contre = arrondir(Math.min(this.maximum, prix * 0.8));
    else this.annuler();
    return false;
  }

  /** Le client est installé. */
  partir(): void {
    if (this.etape === 'montee') this.etape = 'trajet';
  }

  annuler(): void {
    this.etape = 'libre';
    this.destination = null;
  }

  /** À chaque pas de temps du trajet. `choc` : vitesse du dernier choc, m/s. */
  avancer(dt: number, e: Pick<EtatMoto, 'x' | 'z' | 'vitesse' | 'acceleration' | 'vAvant' | 'vArriere' | 'inclinaison'>, choc: number): void {
    this.silence = Math.max(0, this.silence - dt);
    if (this.etape !== 'negociation' && this.silence === 0) this.replique = '';
    if (this.etape !== 'trajet') return;
    this.temps += dt;
    const perdre = (v: number, l: readonly string[]) => {
      this.confort = Math.max(0, this.confort - v);
      if (this.silence === 0) this.dire(l);
    };
    if (choc > 1.5) perdre(Math.min(35, choc * 4), REPLIQUES.choc);
    const secousse = Math.max(Math.abs(e.vAvant), Math.abs(e.vArriere));
    if (secousse > 0.4) perdre((secousse - 0.4) * 45 * dt, REPLIQUES.secousse);
    if (e.acceleration < -5.5) perdre(9 * dt, REPLIQUES.secousse);
    const limite = this.humeur === 'presse' ? 17 : 13.5;
    if (e.vitesse > limite) perdre((e.vitesse - limite) * 1.6 * dt, REPLIQUES.vite);
    const d = this.destination!;
    if (Math.hypot(d.x - e.x, d.z - e.z) < 10 && Math.abs(e.vitesse) < 0.6) this.finir();
  }

  private finir(): void {
    const aHeure = this.temps <= this.prevu;
    const bon = this.confort >= 75, mauvais = this.confort < 35;
    const pourboire = aHeure && bon ? Math.max(25, Math.round((this.prix * (0.1 + 0.2 * this.alea())) / 25) * 25) : 0;
    const prix = mauvais ? arrondir(this.prix * 0.75) : this.prix;
    const etoiles = Math.max(1, Math.min(5, Math.round(1 + (this.confort / 100) * 3 + (aHeure ? 1 : 0))));
    this.bilan = { gagne: prix + pourboire, prix, pourboire, etoiles, aHeure, confort: Math.round(this.confort) };
    this.replique = REPLIQUES.fin[mauvais || !aHeure ? 2 : bon ? 0 : 1]!;
    this.silence = 4;
    this.etape = 'depose';
  }

  /** Le client est descendu : place au suivant. */
  liberer(): void {
    this.annuler();
  }
}

export interface Partie { argent: number; courses: number; etoiles: number }
const CLE = 'lome3d.partie';
export function lirePartie(): Partie {
  try {
    const p = JSON.parse(localStorage.getItem(CLE) ?? '') as Partie;
    if ([p.argent, p.courses, p.etoiles].every((v) => Number.isFinite(v) && v >= 0)) return p;
  } catch { /* première partie, ou stockage indisponible */ }
  return { argent: 0, courses: 0, etoiles: 0 };
}
export function garderPartie(p: Partie): void {
  try { localStorage.setItem(CLE, JSON.stringify(p)); } catch { /* l'argent vaut pour cette partie */ }
}
