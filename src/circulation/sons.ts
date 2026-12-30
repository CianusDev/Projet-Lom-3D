/** Sons de la circulation : les moteurs les plus proches et les klaxons, placés dans l'espace. */
import { GABARITS, type Sorte, type Vehicule } from './trafic';

const VOIX = 5;
const HAUTEUR: Record<Sorte, number> = { zem: 1, tricycle: 0.8, berline: 0.62, break: 0.56, camionnette: 0.48, minibus: 0.5, triporteur: 0.85, taxi: 0.6, compacte: 0.66, quatreQuatre: 0.46, camion: 0.38 };
/** Deux notes par klaxon, en hertz. */
const KLAXON: Record<Sorte, [number, number]> = {
  zem: [440, 447], tricycle: [410, 418], berline: [392, 494], break: [370, 466], camionnette: [330, 415], minibus: [349, 440], triporteur: [430, 438], taxi: [392, 494], compacte: [420, 530], quatreQuatre: [340, 428], camion: [220, 277],
};

interface Voix { source: AudioBufferSourceNode; gain: GainNode; place: PannerNode; de: Vehicule | null; d: number }

export class SonsTrafic {
  private readonly voix: Voix[];

  constructor(private readonly ctx: BaseAudioContext, tampon: AudioBuffer, private readonly sortie: AudioNode) {
    this.voix = Array.from({ length: VOIX }, (_, i) => {
      const source = ctx.createBufferSource();
      source.buffer = tampon;
      source.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const place = this.point(0, 0);
      source.connect(gain).connect(place).connect(sortie);
      source.start(0, i * 0.13);
      return { source, gain, place, de: null, d: 0 };
    });
  }

  private point(x: number, z: number): PannerNode {
    return new PannerNode(this.ctx, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 4, rolloffFactor: 1.6, positionX: x, positionY: 0.6, positionZ: z });
  }

  avancer(vehicules: readonly Vehicule[], x: number, z: number, dt: number): void {
    const t = this.ctx.currentTime;
    const distance = (v: Vehicule) => Math.hypot(v.x - x, v.z - z);
    const proches = vehicules.filter((v) => distance(v) < 60).sort((a, b) => distance(a) - distance(b)).slice(0, VOIX);
    for (const o of this.voix) if (o.de && !proches.includes(o.de)) o.de = null;
    for (const v of proches) {
      let o = this.voix.find((q) => q.de === v);
      if (!o) {
        o = this.voix.find((q) => !q.de);
        if (!o) continue;
        o.de = v;
        o.d = distance(v);
        o.gain.gain.cancelScheduledValues(t);
        o.gain.gain.setValueAtTime(0, t);
        o.place.positionX.setValueAtTime(v.x, t);
        o.place.positionZ.setValueAtTime(v.z, t);
      }
      const d = distance(v);
      // Effet Doppler : plus aigu en approchant, plus grave en s'éloignant.
      const approche = Math.max(-20, Math.min(20, (o.d - d) / Math.max(dt, 0.004)));
      o.d = d;
      const effort = Math.max(0, v.acceleration) / GABARITS[v.sorte].acceleration;
      const regime = 0.42 + 0.55 * ((v.vitesse % 5.5) / 5.5) + Math.min(0.25, v.vitesse * 0.02) + 0.12 * effort;
      o.source.playbackRate.setTargetAtTime(regime * HAUTEUR[v.sorte] * (340 / (340 - approche)), t, 0.06);
      o.gain.gain.setTargetAtTime(0.2 + 0.25 * effort, t, 0.1);
      o.place.positionX.setTargetAtTime(v.x, t, 0.03);
      o.place.positionZ.setTargetAtTime(v.z, t, 0.03);
    }
    for (const o of this.voix) if (!o.de) o.gain.gain.setTargetAtTime(0, t, 0.1);
  }

  klaxonner(x: number, z: number, sorte: Sorte): void {
    const t = this.ctx.currentTime;
    const place = this.point(x, z);
    const filtre = this.ctx.createBiquadFilter();
    filtre.type = 'bandpass';
    filtre.frequency.value = sorte === 'zem' ? 1700 : 1000;
    filtre.Q.value = 0.6;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    filtre.connect(g).connect(place).connect(this.sortie);
    // Un ou deux coups brefs, comme pour prévenir.
    let fin = t;
    for (let i = 0; i < (Math.random() < 0.6 ? 2 : 1); i++) {
      const duree = 0.09 + Math.random() * 0.12;
      g.gain.setValueAtTime(0, fin);
      g.gain.linearRampToValueAtTime(0.5, fin + 0.01);
      g.gain.setValueAtTime(0.5, fin + duree);
      g.gain.linearRampToValueAtTime(0, fin + duree + 0.03);
      fin += duree + 0.1;
    }
    KLAXON[sorte].forEach((f, i, l) => {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(filtre);
      o.start(t);
      o.stop(fin + 0.05);
      if (i === l.length - 1) o.onended = () => place.disconnect();
    });
  }
}
