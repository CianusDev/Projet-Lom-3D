/**
 * Physique maison de la moto, volontairement simple et réactive.
 *
 * La moto tourne en s'inclinant : la courbure maximale dépend de l'adhérence du
 * sol et de la vitesse, et l'inclinaison découle de la courbure. Chaque roue suit
 * le relief à travers une suspension, d'où les vibrations et les nids-de-poule.
 */
import { DEPART, hauteurEn, marge, solEn, type Sol } from '../monde/plan';
import { avancerMoteur, nouveauMoteur, type EtatMoteur } from './moteur';

export interface Commandes {
  /** 0 à 1 */ gaz: number;
  /** 0 à 1 */ frein: number;
  /** -1 (gauche) à 1 (droite) */ direction: number;
}

export const MOTO = {
  empattement: 1.27,
  rayonRoue: 0.3,
  rayonChoc: 0.5,
  accelerationMax: 4.6,
  /** Puissance par kilo, moto et conducteur, en W/kg. */
  puissance: 38,
  trainee: 0.0045,
  freinMoteur: 0.7,
  vitesseRecul: 1.4,
  /** Demi-tour au pas dans un rayon de 1,5 m, guidon braqué à fond. */
  courbureMax: 1 / 1.5,
} as const;

const G = 9.81;
const SUSPENSION = { pulsation: 2 * Math.PI * 2.3, amortissement: 0.38 };

export interface EtatMoto {
  x: number;
  z: number;
  /** Cap en radians ; 0 = vers le nord (-z), positif vers la gauche. */
  cap: number;
  /** m/s, négatif en marche arrière. */
  vitesse: number;
  /** Direction lissée, -1 à 1. */
  direction: number;
  courbure: number;
  /** Radians, positif vers la gauche. */
  inclinaison: number;
  /** Hauteur de la caisse au-dessus de chaque roue, et vitesse verticale. */
  avant: number;
  vAvant: number;
  arriere: number;
  vArriere: number;
  acceleration: number;
  moteur: EtatMoteur;
  sol: Sol;
  /** Eau au sol, de 0 à 1 : elle réduit l'adhérence et allonge le freinage. */
  mouille: number;
  /** Vitesse du dernier choc pendant ce pas, en m/s ; 0 sinon. */
  choc: number;
  /** Vrai si la moto touchait déjà un obstacle au pas précédent. */
  contact: boolean;
  tempsArret: number;
}

export function nouvelEtat(x = DEPART.x, z = DEPART.z, cap = DEPART.cap): EtatMoto {
  return {
    x, z, cap, vitesse: 0, direction: 0, courbure: 0, inclinaison: 0,
    avant: 0, vAvant: 0, arriere: 0, vArriere: 0, acceleration: 0,
    moteur: nouveauMoteur(),
    sol: solEn(x, z), mouille: 0, choc: 0, contact: false, tempsArret: 0,
  };
}

const lissage = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
const borne = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function avancer(e: EtatMoto, c: Commandes, dt: number): void {
  const sol = (e.sol = solEn(e.x, e.z));
  const v0 = e.vitesse;
  avancerVitesse(e, c, sol, dt);
  e.acceleration += ((e.vitesse - v0) / dt - e.acceleration) * lissage(dt, 0.08);

  // Plus on roule vite, plus la moto met de temps à basculer ; elle se redresse plus vite qu'elle ne penche.
  const v = Math.abs(e.vitesse);
  const relache = Math.abs(c.direction) < Math.abs(e.direction) || c.direction * e.direction < 0;
  e.direction += (c.direction - e.direction) * lissage(dt, relache ? 0.06 + 0.002 * v : 0.08 + 0.004 * v);
  const adherence = sol.adherence * (1 - 0.3 * e.mouille) * (1 - 0.35 * c.frein);
  e.courbure = e.direction * Math.min(MOTO.courbureMax, adherence / Math.max(v * v, 0.01));
  e.cap -= e.vitesse * e.courbure * dt;
  const cible = -Math.atan((e.vitesse * v * e.courbure) / G);
  e.inclinaison += (cible - e.inclinaison) * lissage(dt, 0.07);

  e.x -= Math.sin(e.cap) * e.vitesse * dt;
  e.z -= Math.cos(e.cap) * e.vitesse * dt;
  e.choc = 0;
  resoudreChoc(e, c, dt);
  avancerSuspension(e, dt);
}

function avancerVitesse(e: EtatMoto, c: Commandes, sol: Sol, dt: number): void {
  let v = e.vitesse;
  const couple = avancerMoteur(e.moteur, v, c.gaz, dt);
  if (v < 0 || (v < 0.05 && c.frein > 0 && c.gaz === 0)) {
    // À l'arrêt, garder le frein fait reculer à la vitesse du pas.
    e.tempsArret += dt;
    const cible = c.frein > 0 && c.gaz === 0 && e.tempsArret > 0.3 ? -MOTO.vitesseRecul * c.frein : 0;
    v += borne(cible - v, -2.5 * dt, 5 * dt);
    e.vitesse = v;
    return;
  }
  e.tempsArret = 0;
  const moteur = couple * c.gaz * Math.min(MOTO.accelerationMax, MOTO.puissance / Math.max(v, 0.1));
  const pertes =
    sol.resistance + sol.resistanceVitesse * v + MOTO.trainee * v * v +
    MOTO.freinMoteur * (1 - c.gaz) + sol.freinage * (1 - 0.35 * e.mouille) * c.frein;
  // Les pertes arrêtent la moto mais ne la font jamais reculer.
  e.vitesse = Math.max(0, v + (moteur - pertes) * dt);
}

function resoudreChoc(e: EtatMoto, c: Commandes, dt: number): void {
  const m = marge(e.x, e.z);
  if (m >= MOTO.rayonChoc) {
    // Petite tolérance : frotter un mur ne compte pas comme une série de chocs.
    if (m > MOTO.rayonChoc + 0.08) e.contact = false;
    return;
  }
  const h = 0.02;
  let nx = marge(e.x + h, e.z) - marge(e.x - h, e.z);
  let nz = marge(e.x, e.z + h) - marge(e.x, e.z - h);
  const n = Math.hypot(nx, nz) || 1;
  nx /= n;
  nz /= n;
  e.x += nx * (MOTO.rayonChoc - m);
  e.z += nz * (MOTO.rayonChoc - m);

  const fx = -Math.sin(e.cap);
  const fz = -Math.cos(e.cap);
  const face = fx * nx + fz * nz; // -1 = droit dans le mur
  const versMur = -face * e.vitesse;
  if (versMur <= 0) return;
  if (!e.contact) {
    // Premier contact : seule la vitesse le long du mur est conservée.
    e.choc = versMur;
    e.vitesse *= Math.sqrt(Math.max(0, 1 - face * face)) * (1 - 0.2 * Math.abs(face));
  } else {
    e.vitesse *= 1 - Math.min(1, 5 * Math.abs(face) * dt);
  }
  e.contact = true;

  // La moto se réaligne le long du mur, pour ne jamais rester coincée.
  if (c.gaz > 0 || Math.abs(e.vitesse) > 1) {
    const cote = nx * fz - nz * fx; // > 0 : la sortie est à gauche
    const sens = Math.abs(cote) < 0.15 && Math.abs(c.direction) > 0.1
      ? -Math.sign(c.direction)
      : cote > 0 ? 1 : -1;
    e.cap += sens * Math.min(1, -face * 2.5) * 2.6 * dt * Math.sign(e.vitesse || 1);
  }
}

function avancerSuspension(e: EtatMoto, dt: number): void {
  const d = MOTO.empattement / 2;
  const fx = -Math.sin(e.cap) * d;
  const fz = -Math.cos(e.cap) * d;
  const { pulsation: w, amortissement: a } = SUSPENSION;
  // Transfert de charge : l'avant plonge au freinage, l'arrière s'écrase à l'accélération.
  const transfert = borne(e.acceleration, -7, 5) * 0.0065;
  const hAvant = hauteurEn(e.x + fx, e.z + fz) + transfert;
  const hArriere = hauteurEn(e.x - fx, e.z - fz) - transfert;
  e.vAvant += ((hAvant - e.avant) * w * w - 2 * a * w * e.vAvant) * dt;
  e.vArriere += ((hArriere - e.arriere) * w * w - 2 * a * w * e.vArriere) * dt;
  e.avant += e.vAvant * dt;
  e.arriere += e.vArriere * dt;
}
