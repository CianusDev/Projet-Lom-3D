/** Régime du moteur et boîte automatique à quatre rapports. Valeurs plausibles pour une petite 125, à affiner. */
export const MOTEUR = {
  ralenti: 1400,
  regimeMax: 8200,
  /** Vitesse en m/s à 8 000 tr/min sur chaque rapport. */
  rapports: [7, 11, 15.5, 21],
  dureePassage: 0.2,
} as const;

export interface EtatMoteur {
  regime: number;
  /** Indice du rapport, à partir de 0. */
  rapport: number;
  /** Temps restant du passage de rapport ; le couple est coupé pendant ce temps. */
  passage: number;
}

export const nouveauMoteur = (): EtatMoteur => ({ regime: MOTEUR.ralenti, rapport: 0, passage: 0 });

const regimeSur = (rapport: number, v: number) => (8000 * v) / MOTEUR.rapports[rapport]!;

/** Fait évoluer le régime et renvoie la part de couple transmise à la roue, de 0 à 1. */
export function avancerMoteur(m: EtatMoteur, vitesse: number, gaz: number, dt: number): number {
  const v = Math.abs(vitesse);
  m.passage = Math.max(0, m.passage - dt);
  if (m.passage === 0) {
    const r = regimeSur(m.rapport, v);
    // Les seuils sont écartés, pour ne pas hésiter entre deux rapports.
    if (r > 5200 + 2000 * gaz && m.rapport < MOTEUR.rapports.length - 1) {
      m.rapport++;
      m.passage = MOTEUR.dureePassage;
    } else if (m.rapport > 0 && regimeSur(m.rapport - 1, v) < 3700 + 1500 * gaz) {
      m.rapport--;
      m.passage = MOTEUR.dureePassage / 2;
    }
  }
  // Au démarrage l'embrayage patine : le moteur monte avant la roue.
  const embrayage = MOTEUR.ralenti + 2300 * gaz;
  let cible = Math.max(embrayage, regimeSur(m.rapport, v));
  if (m.passage > 0) cible *= 0.85;
  m.regime += (Math.min(MOTEUR.regimeMax, cible) - m.regime) * (1 - Math.exp(-dt / 0.07));
  return m.passage > 0 ? 0.25 : 1;
}
