/**
 * Sons de la moto, fabriqués par le code : aucun enregistrement, aucun droit à vérifier.
 * Le moteur mélange trois boucles calculées à des régimes différents, pour que le timbre
 * reste naturel du ralenti à la zone rouge.
 */
import { hasard } from './outils';
import type { EtatMoto } from './moto/physique';

const REGIMES = [1700, 3600, 6600] as const;
const CYCLES = 24;

/** Monocylindre quatre temps : une explosion tous les deux tours, dans un pot qui résonne. */
function boucleMoteur(ctx: BaseAudioContext, regime: number, graine: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const cycle = (sr * 120) / regime;
  const n = Math.round(cycle * CYCLES);
  const tampon = ctx.createBuffer(1, n, sr);
  const s = tampon.getChannelData(0);
  const r = hasard(graine);
  // Résonances : fréquence en Hz, niveau, amortissement en 1/s.
  const modes = [[82, 1, 34], [168, 0.7, 48], [315, 0.42, 75], [640, 0.2, 130], [1350, 0.09, 260]] as const;
  for (let c = 0; c < CYCLES; c++) {
    const debut = Math.round(c * cycle + (r() - 0.5) * cycle * 0.012);
    const force = 0.86 + r() * 0.28;
    const duree = Math.round(sr * 0.13);
    let bruit = 0;
    for (let i = 0; i < duree; i++) {
      const t = i / sr;
      let v = 0;
      for (const [f, a, d] of modes) v += a * Math.exp(-d * t) * Math.sin(2 * Math.PI * f * t);
      bruit += (r() * 2 - 1 - bruit) * 0.35;
      v += bruit * (0.55 * Math.exp(-t * 95) + 0.05 * Math.exp(-t * 22));
      const j = (((debut + i) % n) + n) % n;
      s[j]! += v * force * Math.min(1, i / 12);
    }
    // Cliquetis des soupapes, au milieu du cycle.
    const clic = Math.round(debut + cycle * 0.52);
    for (let i = 0; i < sr * 0.006; i++) s[(((clic + i) % n) + n) % n]! += (r() - 0.5) * 0.16 * Math.exp((-i / sr) * 700);
  }
  let moyenne = 0;
  for (const v of s) moyenne += v / n;
  let max = 0;
  for (let i = 0; i < n; i++) max = Math.max(max, Math.abs((s[i]! -= moyenne)));
  // Légère saturation : elle ajoute des harmoniques, audibles même sur le petit haut-parleur d'un téléphone.
  for (let i = 0; i < n; i++) s[i] = Math.tanh((3 * s[i]!) / max) * 0.8;
  return tampon;
}

function boucleBruit(ctx: BaseAudioContext): AudioBuffer {
  const n = ctx.sampleRate * 2;
  const t = ctx.createBuffer(1, n, ctx.sampleRate);
  const s = t.getChannelData(0);
  const r = hasard(7);
  for (let i = 0; i < n; i++) s[i] = r() * 2 - 1;
  return t;
}

export class SonMoto {
  readonly sortie: GainNode;
  private readonly boucles: { source: AudioBufferSourceNode; gain: GainNode; ref: number }[];
  private readonly filtre: BiquadFilterNode;
  private readonly moteur: GainNode;
  private readonly roulement: GainNode;
  private readonly filtreSol: BiquadFilterNode;
  private readonly vent: GainNode;
  private readonly averse: GainNode;
  private readonly ruissellement: GainNode;
  readonly bruit: AudioBuffer;
  /** Moto garée, moteur coupé. */
  coupe = false;
  private readonly crissement: GainNode;
  private charge = 0;
  private repos = 0;

  constructor(readonly ctx: BaseAudioContext) {
    const compresseur = ctx.createDynamicsCompressor();
    compresseur.threshold.value = -14;
    compresseur.ratio.value = 5;
    this.sortie = ctx.createGain();
    this.sortie.gain.value = 0.7;
    this.sortie.connect(compresseur).connect(ctx.destination);

    this.moteur = ctx.createGain();
    this.moteur.gain.value = 0;
    this.filtre = ctx.createBiquadFilter();
    this.filtre.type = 'lowpass';
    this.filtre.Q.value = 0.8;
    this.filtre.connect(this.moteur).connect(this.sortie);
    this.boucles = REGIMES.map((ref, i) => {
      const source = ctx.createBufferSource();
      source.buffer = boucleMoteur(ctx, ref, 300 + i);
      source.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = i ? 0 : 1;
      source.connect(gain).connect(this.filtre);
      // Départ simultané : les explosions des trois boucles restent alignées.
      source.start(0);
      return { source, gain, ref };
    });

    this.bruit = boucleBruit(ctx);
    [this.roulement, this.filtreSol] = this.souffle('bandpass', 400);
    [this.crissement] = this.souffle('bandpass', 1500);
    [this.vent] = this.souffle('lowpass', 500);
    [this.averse] = this.souffle('highpass', 2600);
    [this.ruissellement] = this.souffle('bandpass', 700);
  }

  private souffle(type: BiquadFilterType, f: number): [GainNode, BiquadFilterNode] {
    const s = this.ctx.createBufferSource();
    s.buffer = this.bruit;
    s.loop = true;
    const filtre = this.ctx.createBiquadFilter();
    filtre.type = type;
    filtre.frequency.value = f;
    filtre.Q.value = 0.5;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    s.connect(filtre).connect(g).connect(this.sortie);
    s.start();
    return [g, filtre];
  }

  /** Boucle de moteur au ralenti rapide, reprise pour les véhicules de la circulation. */
  get tamponMoteur(): AudioBuffer {
    return this.boucles[1]!.source.buffer!;
  }

  /** `glisse` : 0 à 1, pneus bloqués au freinage. */
  avancer(e: EtatMoto, gaz: number, dt: number, pluie = 0, glisse = 0): void {
    const t = this.ctx.currentTime;
    const vers = (p: AudioParam, v: number, tau = 0.03) => p.setTargetAtTime(v, t, tau);
    const { regime, passage } = e.moteur;
    this.charge += ((passage > 0 ? 0.15 : gaz) - this.charge) * (1 - Math.exp(-dt / 0.06));

    REGIMES.forEach((ref, i) => {
      const b = this.boucles[i]!;
      vers(b.source.playbackRate, regime / ref, 0.015);
      vers(b.gain.gain, poids(regime, i));
    });
    const haut = regime / 8000;
    vers(this.filtre.frequency, 500 + 900 * haut + 3200 * this.charge * (0.4 + haut));
    vers(this.moteur.gain, this.coupe ? 0 : 0.34 + 0.1 * haut + 0.22 * this.charge, this.coupe ? 0.12 : 0.03);
    vers(this.crissement.gain, glisse * (e.sol.nom === 'terre' ? 0.05 : 0.16) * (1 - 0.6 * e.mouille), 0.04);

    const v = Math.abs(e.vitesse);
    const terre = e.sol.nom === 'terre';
    vers(this.filtreSol.frequency, terre ? 750 + v * 25 : 210 + v * 14, 0.08);
    vers(this.roulement.gain, Math.min(0.3, v * (terre ? 0.018 : 0.014)), 0.08);
    vers(this.vent.gain, Math.min(0.22, v * v * 0.0006), 0.15);

    vers(this.averse.gain, 0.075 * pluie, 0.2);
    vers(this.ruissellement.gain, 0.1 * pluie + Math.min(0.12, v * 0.008) * e.mouille, 0.2);

    // Coup sourd quand une suspension se comprime vite : nid-de-poule, ralentisseur.
    this.repos -= dt;
    const secousse = Math.max(Math.abs(e.vAvant), Math.abs(e.vArriere));
    if (secousse > 0.34 && this.repos <= 0) {
      this.coup(Math.min(0.5, secousse * 0.6), 85);
      this.repos = 0.22;
    }
  }

  /** Choc contre un obstacle, à `vitesse` m/s. */
  choc(vitesse: number): void {
    this.coup(Math.min(0.9, vitesse * 0.12), 120);
    this.eclat(Math.min(0.5, vitesse * 0.06), 1800, 0.12);
  }

  /** Bruit d'un pas ; `force` de 0 à 1. */
  pas(force: number, terre: boolean): void {
    this.eclat(0.05 + 0.1 * force, terre ? 420 + Math.random() * 120 : 820 + Math.random() * 260, terre ? 0.09 : 0.05);
    if (force > 0.5) this.coup(0.05 * force, 90);
  }

  private coup(niveau: number, f: number): void {
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
    g.gain.setValueAtTime(niveau, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(this.sortie);
    o.start(t);
    o.stop(t + 0.2);
    this.eclat(niveau * 0.35, 500, 0.07);
  }

  private eclat(niveau: number, f: number, duree: number): void {
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.bruit;
    const filtre = this.ctx.createBiquadFilter();
    filtre.type = 'bandpass';
    filtre.frequency.value = f;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(niveau, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duree);
    s.connect(filtre).connect(g).connect(this.sortie);
    s.start(t, Math.random());
    s.stop(t + duree);
  }

  private avertisseur: { g: GainNode; sources: OscillatorNode[] } | null = null;

  klaxon(actif: boolean): void {
    const t = this.ctx.currentTime;
    if (actif && !this.avertisseur) {
      const g = this.ctx.createGain();
      const filtre = this.ctx.createBiquadFilter();
      filtre.type = 'bandpass';
      filtre.frequency.value = 1500;
      filtre.Q.value = 0.7;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.012);
      const sources = [415, 421].map((f) => {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.connect(filtre);
        o.start(t);
        return o;
      });
      filtre.connect(g).connect(this.sortie);
      this.avertisseur = { g, sources };
    } else if (!actif && this.avertisseur) {
      const { g, sources } = this.avertisseur;
      g.gain.setTargetAtTime(0, t, 0.015);
      for (const o of sources) o.stop(t + 0.12);
      this.avertisseur = null;
    }
  }
}

/** Part de chaque boucle à un régime donné ; la somme vaut 1, car les explosions sont alignées. */
export function poids(regime: number, i: number): number {
  const [a, b, c] = REGIMES;
  const t1 = Math.min(1, Math.max(0, (regime - a) / (b - a)));
  const t2 = Math.min(1, Math.max(0, (regime - b) / (c - b)));
  return i === 0 ? 1 - t1 : i === 1 ? t1 - t2 : t2;
}
