/** Compose une personne au hasard, mais toujours la même pour une même graine : corps, tête, étoffes, accessoires. */
import { hasard } from '../outils';
import type { NomPiece } from './donnees';
import { CHAUSSURES, CHEMISES, GILETS, NB_TEINTS, pagne, teinte, uni, unie, type Gamme } from './tissus';

export const MODELES = [
  'conducteur', 'homme', 'casquette', 'glacier', 'boubou', 'cadre', 'ancien',
  'marchande', 'porteuse', 'mere', 'jeune', 'dame', 'aieule',
  'garcon', 'ecolier', 'fille', 'ecoliere',
] as const;
export type NomModele = (typeof MODELES)[number];
export type Groupe = 'h' | 'f' | 'g' | 'p';

const GROUPES: Record<NomModele, Groupe> = {
  conducteur: 'h', homme: 'h', casquette: 'h', glacier: 'h', boubou: 'h', cadre: 'h', ancien: 'h',
  marchande: 'f', porteuse: 'f', mere: 'f', jeune: 'f', dame: 'f', aieule: 'f',
  garcon: 'g', ecolier: 'g', fille: 'p', ecoliere: 'p',
};
/** Première lettre des animations de ce modèle : homme, femme, garçon ou petite fille. */
export const groupe = (m: NomModele): Groupe => GROUPES[m];

/** Ce que porte une personne. `accent` est le tissu du foulard, de la casquette ou du sac. */
export interface Allure {
  pieces: { nom: NomPiece; accent: number }[];
  haut: number;
  bas: number;
  teinte: number;
  /** Corpulence, largeur du visage, taille de la tête. */
  corps: [number, number, number];
  /** Cheveux rentrés sous : 0 rien, 1 casque, 2 chapeau, 3 foulard. */
  coiffe: 0 | 1 | 2 | 3;
  /** Taille du corps par rapport au modèle. */
  taille: number;
}

/** Numéros de tenue tout prêts, pour qui veut une allure fixe. Tout autre entier en donne une nouvelle. */
export const TENUES = Object.fromEntries(MODELES.map((m) => [m, Array.from({ length: 12 }, (_, i) => i)])) as Record<NomModele, number[]>;

export function composer(modele: NomModele, graine: number): Allure {
  const g = GROUPES[modele];
  const r = hasard((graine + 1) * 7919 + MODELES.indexOf(modele) * 104729);
  for (let i = 0; i < 4; i++) r();
  const entre = (a: number, b: number) => a + (b - a) * r();
  const parmi = <X>(...l: X[]): X => l[Math.floor(r() * l.length)]!;
  const oui = (p: number) => r() < p;
  const vetement = (...l: Gamme[]) => uni(r, parmi(...l));

  let corps: string, tete: string, haut: number, bas: number;
  let coiffe: Allure['coiffe'] = 0;
  let cheveux = 0;
  let fixe = parmi(...CHAUSSURES);
  let ampleur = entre(-0.06, 0.12);
  let taille = entre(0.95, 1.05);
  const pieces: Allure['pieces'] = [];
  const ajouter = (nom: string, accent: number) => pieces.push({ nom: `${g}.${nom}` as NomPiece, accent });
  const sac = () => vetement('fonce', 'vif', 'pantalon');

  if (g === 'h') {
    tete = parmi('tete1', 'tete2', 'tete3', 'tete1', 'tete2', 'tete4', 'tete7');
    haut = oui(0.45) ? pagne(r, CHEMISES) : oui(0.4) ? pagne(r) : vetement('clair', 'vif', 'fonce');
    bas = vetement('jean', 'pantalon', 'pantalon');
    corps = parmi('chemisette', 'chemisette', 'longue', 'tshirt', 'retroussee', 'ample', 'tshirt');
    if (corps === 'tshirt' && oui(0.7)) haut = oui(0.2) ? pagne(r, ['marin', 'rayuresLarges']) : vetement('vif', 'clair', 'fonce');
    if (oui(0.16)) ampleur = entre(0.16, 0.34);
    if (modele === 'conducteur') {
      corps = 'gilet';
      if (tete === 'tete4') tete = 'tete3';
      coiffe = 1;
      // La graine 0 est le joueur : gilet jaune, chemise claire, casque rouge.
      fixe = graine === 0 ? GILETS[0]! : parmi(...GILETS);
      if (graine === 0) { tete = 'tete1'; haut = unie('clair', 0, 2); bas = unie('jean', 0, 2); ampleur = 0; taille = 1; }
      ajouter('casque', graine === 0 ? unie('casque', 0, 0) : uni(r, 'casque'));
    } else if (modele === 'boubou' || (modele === 'ancien' && oui(0.6))) {
      corps = 'boubou';
      haut = bas = oui(0.3) ? pagne(r, ['noue', 'petitesFleurs', 'ondes', 'feuilles']) : uni(r, 'bazin');
      ampleur = entre(0, 0.25);
      tete = parmi('tete5', 'tete5', 'tete6', 'tete2');
      if (tete === 'tete5') ajouter(tete, oui(0.4) ? haut : uni(r, 'bazin'));
      else if (oui(0.65)) { ajouter('calotte', oui(0.4) ? haut : vetement('bazin', 'fonce')); coiffe = 2; }
    } else if (modele === 'cadre') {
      corps = 'costume';
      haut = bas = vetement('fonce', 'pantalon');
      if (tete === 'tete4') tete = 'tete3';
      if (oui(0.6)) ajouter('sacoche', uni(r, 'fonce'));
    } else {
      // Complet cousu dans un même pagne.
      if (oui(0.16)) { corps = parmi('chemisette', 'ample', 'longue'); haut = bas = pagne(r); }
      if (modele === 'homme' && oui(0.12)) { corps = 'maillot'; haut = oui(0.5) ? pagne(r, ['rayuresLarges']) : uni(r, 'vif'); bas = vetement('clair', 'fonce', 'vif'); }
      else if (modele === 'homme' && oui(0.12)) corps = 'short';
    }
    if (modele === 'casquette' || modele === 'glacier' || (modele === 'homme' && tete !== 'tete4' && oui(0.12))) {
      if (tete === 'tete4') tete = 'tete2';
      ajouter(modele !== 'glacier' && oui(0.2) ? 'paille' : 'casquette', vetement('vif', 'fonce', 'clair'));
      coiffe = 2;
    }
    if (modele === 'glacier') ajouter('chariot', 0);
    if (modele === 'ancien') {
      if (corps !== 'boubou') tete = 'tete6';
      cheveux = parmi(1, 2, 2);
      taille = entre(0.92, 0.98);
      if (oui(0.3)) ajouter('lunettes', 0);
    } else if (oui(0.06)) cheveux = 1;
    if (modele === 'homme' || modele === 'casquette') {
      if (oui(0.13)) ajouter('lunettes', 0);
      if (oui(0.14)) ajouter('sacDos', sac());
      else if (oui(0.2)) ajouter('sacoche', sac());
      if (coiffe === 0 && tete !== 'tete4' && oui(0.05)) ajouter('ecouteurs', 0);
    }
  } else if (g === 'f') {
    tete = parmi('tete1', 'tete2', 'tete3', 'tete4', 'tete5');
    haut = pagne(r);
    // Ensemble cousu dans le même pagne, ou corsage uni, ou deux pagnes différents.
    bas = oui(0.55) ? haut : pagne(r);
    if (bas !== haut && oui(0.75)) haut = vetement('clair', 'vif', 'fonce');
    corps = parmi('pagneLong', 'pagneMi', 'tshirtPagne', 'ample');
    let accent = oui(0.5) ? bas : oui(0.6) ? vetement('vif', 'fonce', 'clair') : pagne(r);
    let foulard: 'foulardHaut' | 'foulardNuque' | 'bandeau' | null = parmi('foulardHaut', 'foulardNuque');
    if (corps === 'tshirtPagne' && oui(0.8)) haut = vetement('clair', 'vif');
    if (corps === 'ample') haut = bas;
    if (modele === 'marchande') {
      ampleur = entre(0.04, 0.4);
      if (oui(0.12)) foulard = null;
      else if (oui(0.12)) { foulard = null; ajouter('paille', accent); coiffe = 2; }
    } else if (modele === 'porteuse') {
      foulard = 'foulardNuque';
      ajouter(parmi('oranges', 'bananes', 'tomates', 'tissus', 'pains', 'sachets'), pagne(r));
      ampleur = entre(-0.02, 0.2);
    } else if (modele === 'mere') {
      if (oui(0.35)) foulard = null;
      ajouter('bebe', oui(0.5) ? bas : pagne(r));
      ampleur = entre(0.02, 0.24);
      if (corps === 'ample') corps = 'pagneLong';
    } else if (modele === 'jeune') {
      corps = parmi('pagneMi', 'tunique', 'tshirt', 'haut', 'chemise', 'tshirtPagne', 'pagneMi');
      if (['tshirt', 'haut', 'chemise', 'tunique'].includes(corps)) {
        haut = oui(0.35) ? pagne(r) : vetement('clair', 'vif', 'fonce');
        bas = corps === 'tunique' && oui(0.6) ? haut : vetement('jean', 'jean', 'pantalon', 'fonce');
        accent = pagne(r);
      }
      foulard = oui(0.22) ? 'bandeau' : oui(0.12) ? 'foulardNuque' : null;
      ampleur = entre(-0.08, 0.14);
      if (oui(0.15)) ajouter('lunettes', 0);
      if (oui(0.18)) ajouter('sacDos', sac()); else if (oui(0.5)) ajouter('sacEpaule', sac()); else if (oui(0.2)) ajouter('sacoche', sac());
    } else {
      corps = parmi('ample', 'ample', 'pagneLong');
      if (corps === 'ample') haut = bas;
      ampleur = entre(0.05, 0.42);
      if (oui(0.5)) ajouter('sacEpaule', sac());
      if (modele === 'aieule') { cheveux = parmi(1, 2); taille = entre(0.9, 0.96); if (oui(0.3)) ajouter('lunettes', 0); }
    }
    if (foulard) {
      // Un bandeau suit la forme d'une seule tête.
      if (foulard === 'bandeau') tete = 'tete3'; else coiffe = 3;
      ajouter(foulard, accent);
    }
    if (modele !== 'aieule' && oui(0.05)) cheveux = 3;
  } else {
    corps = 'corps';
    tete = 'tete';
    taille = entre(0.86, 1.12);
    ampleur = 0;
    const eleve = modele === 'ecolier' || modele === 'ecoliere';
    // Tenue kaki des écoles publiques.
    haut = eleve ? uni(r, 'kaki') : oui(0.4) ? pagne(r) : vetement('vif', 'clair');
    bas = eleve ? haut : g === 'p' && oui(0.6) ? haut : vetement('jean', 'pantalon', 'vif');
    if (eleve || oui(0.12)) ajouter('sacDos', sac());
    if (g === 'p') ajouter(tete, eleve ? vetement('clair', 'kaki') : vetement('clair', 'vif', 'fonce'));
  }
  ajouter(corps, 0);
  if (!pieces.some((p) => p.nom === `${g}.${tete}`)) ajouter(tete, vetement('fonce', 'vif', 'clair'));
  return {
    pieces, haut, bas, coiffe, taille,
    teinte: teinte(Math.floor(r() * NB_TEINTS), cheveux, fixe),
    corps: [ampleur, entre(0.95, 1.06), g === 'g' || g === 'p' ? 1 : entre(0.965, 1.035)],
  };
}
