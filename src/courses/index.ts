/** Relie les règles d'une course au monde : client dans la rue, itinéraire, argent et affichage. */
import type { Disque } from '../circulation/trafic';
import type { Carte } from '../interface/carte';
import type { Joueur } from '../joueur/joueur';
import type { Foule, Personne } from '../personnages/foule';
import type { Personnages } from '../personnages';
import { Client } from './client';
import { Course, francs, garderPartie, lirePartie } from './course';

const $ = (id: string) => document.getElementById(id)!;
/** Distance à laquelle on peut parler à un client depuis la moto. */
const PORTEE = 5;

export class Courses {
  readonly course = new Course();
  readonly partie = lirePartie();
  client: Client | null = null;
  private refus = new WeakMap<Personne, number>();
  private temps = 0;
  private confirme = -9;
  private depuisAffichage = 1;
  private offres = '';
  private aide = 0;

  constructor(private readonly personnages: Personnages, private readonly carte: Carte, private readonly annoncer: (t: string, detail?: string) => void) {
    $('offres').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-choix]');
      if (b) this.choisir(Number(b.dataset.choix));
    });
  }

  /** Un client est à bord ou en train de monter : on ne descend pas de la moto. */
  get occupee(): boolean {
    return this.client !== null && this.client.pose !== 'debout' && this.client.pose !== 'approche';
  }
  /** Le client monte ou descend : la moto ne bouge pas. */
  get immobile(): boolean {
    return this.client?.pose === 'monte' || this.client?.pose === 'descend';
  }
  get negocie(): boolean {
    return this.course.etape === 'negociation';
  }

  /** 0 à 2 : un des prix ; 3 : le prix du client ; 4 : refuser. */
  choisir(n: number): void {
    if (!this.negocie || !this.client) return;
    const c = this.course;
    if (n === 4) { this.abandonner(); return; }
    const prix = n === 3 ? c.contre : c.contre === null ? c.offres[n] : undefined;
    if (prix == null) return;
    if (c.proposer(prix)) {
      this.client.venir();
      this.personnages.prendre(this.client.p);
    } else if (c.etape === 'libre') this.oublier();
    this.depuisAffichage = 1;
  }

  /** Fin sans paiement. Le client s'en va, et ne rappelle pas tout de suite. */
  abandonner(): void {
    if (this.occupee) {
      if (this.client!.pose === 'assis') this.client!.descendre();
    } else this.oublier();
    this.course.annuler();
    this.carte.imposer(null);
  }

  private oublier(): void {
    if (this.client) {
      this.refus.set(this.client.p, this.temps + 40);
      if (this.client.pose !== 'debout') this.personnages.rendre(this.client.p, this.client.p);
    }
    this.client = null;
  }

  /** Le joueur veut descendre de moto pendant la course : il doit confirmer. */
  demanderAbandon(): void {
    if (this.temps - this.confirme < 4) { this.confirme = -9; this.abandonner(); return; }
    this.confirme = this.temps;
    this.annoncer('Abandonner la course ?', 'Appuie encore une fois pour déposer le client ici, sans être payé.');
  }

  /** « Départ » : la moto change de place, le client ne peut pas suivre. */
  recommencer(): void {
    if (this.client && this.client.pose !== 'debout') {
      const p = this.client.p;
      p.porte = false;
      this.personnages.foule?.retirer(p);
      this.personnages.oublier(p);
    }
    this.client = null;
    this.course.annuler();
    this.carte.imposer(null);
  }

  avancer(dt: number, foule: Foule | null, j: Joueur, moto: { x: number; z: number; cap: number; vitesse: number; inclinaison: number }, sol: number, choc: number, voisins: readonly Disque[]): void {
    this.temps += dt;
    if (!foule) return;
    const c = this.course, e = j.moto;
    const arrete = j.mode === 'moto' && Math.abs(e.vitesse) < 0.8;
    const loin = this.client ? Math.hypot(this.client.p.x - e.x, this.client.p.z - e.z) : 0;

    if (c.etape === 'libre' && !this.client && arrete) {
      let mieux: Personne | null = null, d = PORTEE;
      for (const p of this.personnages.clients()) {
        const l = Math.hypot(p.x - e.x, p.z - e.z);
        if (l < d && (this.refus.get(p) ?? 0) < this.temps) { d = l; mieux = p; }
      }
      if (mieux && c.aborder(e.x, e.z)) this.client = new Client(mieux, foule);
    } else if (c.etape === 'negociation' && (loin > PORTEE + 2.5 || !j.enSelle || !this.client?.p.visible)) this.abandonner();
    else if (c.etape === 'montee') {
      if (this.client!.pose === 'approche' && (loin > 14 || !j.enSelle)) {
        this.abandonner();
        this.annoncer('Client perdu', 'Attends qu’il monte avant de repartir.');
      } else if (this.client!.pose === 'assis') {
        c.partir();
        this.carte.imposer(c.destination);
      }
    }

    c.avancer(dt, e, choc);
    if (c.etape === 'depose' && this.client?.pose === 'assis') {
      const b = c.bilan!;
      this.partie.argent += b.gagne;
      this.partie.courses++;
      this.partie.etoiles += b.etoiles;
      garderPartie(this.partie);
      this.carte.imposer(null);
      this.client.descendre();
      this.annoncer(`+ ${francs(b.gagne)}`, `${'★'.repeat(b.etoiles)}${'☆'.repeat(5 - b.etoiles)}  ${b.pourboire ? `dont ${francs(b.pourboire)} de pourboire` : b.prix < c.prix ? 'le client a payé moins : trop secoué' : b.aHeure ? 'course payée' : 'course payée, mais en retard'}`);
    }
    // Pendant la négociation, la foule garde la main sur le client : il se tourne déjà vers le joueur.
    if (this.client && this.client.pose !== 'debout') this.client.avancer(dt, moto, sol, voisins);
    this.personnages.interlocuteur = this.client?.pose === 'debout' ? this.client.p : null;
    if (this.client?.pose === 'descendu') {
      this.personnages.rendre(this.client.p, moto);
      this.client = null;
      if (c.etape === 'depose') c.liberer();
    }
    this.carte.clients = this.client ? [] : this.personnages.clients();

    this.depuisAffichage += dt;
    if (this.depuisAffichage > 0.15) { this.depuisAffichage = 0; this.afficher(j); }
  }

  private afficher(j: Joueur): void {
    const c = this.course;
    const texte = (id: string, t: string) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
    texte('argent', francs(this.partie.argent));
    const encours = c.etape === 'trajet';
    $('trajet').hidden = !encours;
    if (encours) {
      texte('vers', c.destination!.nom);
      const r = Math.ceil(c.prevu - c.temps);
      texte('reste', r >= 0 ? `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` : 'En retard');
      $('reste').classList.toggle('alerte', r < 10);
      texte('prix', francs(c.prix));
      $('confort').style.width = `${c.confort}%`;
      $('confort').classList.toggle('alerte', c.confort < 35);
    }
    let dit = c.replique;
    if (c.etape === 'montee') dit ||= 'Attends, je monte.';
    // Rappel, tant qu'aucune course n'a été faite.
    if (!dit && c.etape === 'libre' && !this.partie.courses && j.enSelle && (this.aide += 0.15) < 14) dit = 'Arrête-toi près d’un client qui fait signe, marqué C sur la mini-carte.';
    texte('replique', dit);
    const cle = this.negocie ? `${c.destination!.nom}${c.offres}${c.contre}` : '';
    if (cle !== this.offres) {
      this.offres = cle;
      const bouton = (n: number, touche: string, t: string) => `<button type="button" data-choix="${n}"><kbd>${touche}</kbd>${t}</button>`;
      $('offres').innerHTML = !cle ? '' : (c.contre === null
        ? c.offres.map((o, i) => bouton(i, String(i + 1), francs(o))).join('')
        : bouton(3, '1', 'Accepter')) + bouton(4, 'X', 'Refuser');
      texte('distance', !cle ? '' : c.contre === null ? `Course de ${Math.round(c.metres / 50) * 50} m. Annonce ton prix.` : `Le client propose ${francs(c.contre)} pour ${Math.round(c.metres / 50) * 50} m.`);
    }
    document.body.classList.toggle('negocie', this.negocie);
  }
}
