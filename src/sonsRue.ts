/**
 * Sons de rue placés dans l'espace : marché, maquis, vendeur de glaces, nuit.
 * Les enregistrements ont été faits au Togo par Colin Verot (CC BY-NC-SA 3.0), voir CREDITS.md.
 */
import type { PerspectiveCamera } from 'three';
import { Vector3 } from 'three';
import { distanceMer, ETALS, PENTE, rivage, RUES, surRue } from './monde/plan';

/** Le vendeur longe le Grand Marché, côté nord. */
const TRAJET_VENDEUR = RUES.filter((r) => r.nom === 'Rue du Grand Marché')
  .sort((a, b) => Math.abs(a.p[0]![0] + a.p.at(-1)![0] - 455) - Math.abs(b.p[0]![0] + b.p.at(-1)![0] - 455))[0]!;

const FICHIERS = import.meta.glob<string>('./assets/sons/*.mp3', { eager: true, query: '?url', import: 'default' });

/** Un point sonore par groupe d'étals voisins, pour que le marché vienne de partout sans se répéter. */
export function pointsDeMarche(): { x: number; z: number }[] {
  const points: { x: number; z: number; n: number }[] = [];
  for (const e of ETALS) {
    const p = points.find((q) => Math.hypot(q.x / q.n - e.x, q.z / q.n - e.z) < 24);
    if (p) {
      p.x += e.x;
      p.z += e.z;
      p.n++;
    } else points.push({ x: e.x, z: e.z, n: 1 });
  }
  // On garde les groupes les plus fournis : un étal isolé ne fait pas un marché.
  return points.sort((a, b) => b.n - a.n).slice(0, 12).map((p) => ({ x: p.x / p.n, z: p.z / p.n }));
}

/** Rampe : 0 avant `a`, 1 après `b`. */
const rampe = (h: number, a: number, b: number) => Math.min(1, Math.max(0, (h - a) / (b - a)));

/** Animation de la rue selon l'heure et la pluie, de 0 à 1. */
export function activite(heure: number, pluie: number): { marche: number; maquis: number; vendeur: number; nuit: number; mer: number } {
  const abri = 1 - 0.6 * pluie;
  return {
    marche: rampe(heure, 5.5, 8) * (1 - 0.75 * rampe(heure, 17.5, 19.5)) * (1 - rampe(heure, 20.5, 22)) * abri,
    maquis: rampe(heure, 10, 12) * (1 - rampe(heure, 22, 23.5)) * (1 - 0.3 * pluie),
    vendeur: rampe(heure, 9, 9.5) * (1 - rampe(heure, 18, 18.5)) * (pluie > 0.3 ? 0 : 1),
    nuit: Math.max(1 - rampe(heure, 5, 6.5), rampe(heure, 18, 20)) * (1 - 0.5 * pluie),
    mer: 1,
  };
}

/** Le fichier peut être une adresse, ou être inclus dans la page en base64. */
async function lire(ctx: BaseAudioContext, url: string): Promise<AudioBuffer> {
  if (!url.startsWith('data:')) return ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
  const brut = atob(url.slice(url.indexOf(',') + 1));
  return ctx.decodeAudioData(Uint8Array.from(brut, (c) => c.charCodeAt(0)).buffer);
}

/** Fond la fin de l'enregistrement dans son début : la boucle ne s'entend pas. */
function boucler(ctx: BaseAudioContext, b: AudioBuffer, fondu = 1.5): AudioBuffer {
  const f = Math.min(Math.floor(fondu * b.sampleRate), b.length >> 2);
  const n = b.length - f;
  const sortie = ctx.createBuffer(b.numberOfChannels, n, b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const e = b.getChannelData(c), s = sortie.getChannelData(c);
    s.set(e.subarray(0, n));
    for (let i = 0; i < f; i++) {
      const t = ((i / f) * Math.PI) / 2;
      s[i] = e[i]! * Math.sin(t) + e[n + i]! * Math.cos(t);
    }
  }
  return sortie;
}

interface Source { gain: GainNode; quoi: 'marche' | 'maquis' | 'nuit' | 'mer'; niveau: number }

export class SonsRue {
  private readonly sources: Source[] = [];
  private trompe: AudioBuffer | null = null;
  /** La mer s'entend au point du rivage le plus proche. */
  private vagues: PannerNode | null = null;
  private readonly vendeur: PannerNode;
  private readonly volumeVendeur: GainNode;
  private trajet = 20;
  private sens = 1;
  private prochaine = 4;
  private readonly devant = new Vector3();
  /** Position du vendeur visible ; sans lui, le son suit un trajet à part. */
  marchandDeGlaces: { x: number; z: number } | null = null;

  constructor(private readonly ctx: BaseAudioContext, private readonly sortie: AudioNode) {
    this.vendeur = this.point(181, -73, 6);
    this.volumeVendeur = ctx.createGain();
    this.volumeVendeur.connect(this.vendeur).connect(sortie);
  }

  /** Charge les sons en arrière-plan ; un fichier absent ou illisible laisse simplement un silence. */
  async charger(): Promise<void> {
    const sons = new Map<string, AudioBuffer>();
    await Promise.all(Object.entries(FICHIERS).map(async ([chemin, url]) => {
      const nom = chemin.replace(/^.*\/|\.mp3$/g, '');
      try {
        sons.set(nom, await lire(this.ctx, url));
      } catch (erreur) {
        console.warn(`Son de rue ignoré : ${nom}`, erreur);
      }
    }));
    const marches = ['marche-1', 'marche-2'].flatMap((n) => sons.get(n) ?? []).map((b) => boucler(this.ctx, b));
    if (marches.length) pointsDeMarche().forEach((p, i) => {
      // Chaque point démarre ailleurs dans l'enregistrement, pour ne pas s'entendre en double.
      this.boucle(marches[i % marches.length]!, 'marche', 0.85, this.point(p.x, p.z, 6), i * 0.37);
    });
    const maquis = sons.get('maquis');
    if (maquis) this.boucle(boucler(this.ctx, maquis), 'maquis', 0.9, this.point(128, -57, 5));
    const mer = sons.get('mer');
    if (mer) this.boucle(boucler(this.ctx, mer), 'mer', 0.8, (this.vagues = this.point(0, 420, 14)));
    const nuit = sons.get('nuit');
    if (nuit) this.boucle(boucler(this.ctx, nuit), 'nuit', 0.55, null);
    this.trompe = sons.get('fan-milk') ?? null;
  }

  private point(x: number, z: number, proche: number): PannerNode {
    return new PannerNode(this.ctx, {
      panningModel: 'equalpower', distanceModel: 'inverse', refDistance: proche, rolloffFactor: 1.5,
      positionX: x, positionY: 1.4, positionZ: z,
    });
  }

  private boucle(tampon: AudioBuffer, quoi: Source['quoi'], niveau: number, place: PannerNode | null, decalage = 0): void {
    const s = this.ctx.createBufferSource();
    s.buffer = tampon;
    s.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    s.connect(gain);
    (place ? gain.connect(place) : gain).connect(this.sortie);
    s.start(0, (decalage % 1) * tampon.duration);
    this.sources.push({ gain, quoi, niveau });
  }

  avancer(camera: PerspectiveCamera, heure: number, pluie: number, dt: number): void {
    const t = this.ctx.currentTime;
    const l = this.ctx.listener;
    const p = camera.position;
    if (this.vagues) {
      // Le point du rivage en face du joueur, la côte étant oblique.
      const e = Math.max(0, distanceMer(p.x, p.z)), x = p.x + e * Math.sqrt(1 - PENTE * PENTE);
      this.vagues.positionX.setTargetAtTime(x, t, 0.1);
      this.vagues.positionZ.setTargetAtTime(rivage(x), t, 0.1);
    }
    camera.getWorldDirection(this.devant);
    const d = this.devant;
    if (l.positionX) {
      const vers = (a: AudioParam, v: number) => a.setTargetAtTime(v, t, 0.03);
      vers(l.positionX, p.x);
      vers(l.positionY, p.y);
      vers(l.positionZ, p.z);
      vers(l.forwardX, d.x);
      vers(l.forwardY, 0);
      vers(l.forwardZ, d.z);
    } else {
      // Anciens navigateurs.
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(d.x, 0, d.z, 0, 1, 0);
    }

    const a = activite(heure, pluie);
    for (const s of this.sources) s.gain.gain.setTargetAtTime(a[s.quoi] * s.niveau, t, 0.4);

    // Le vendeur remonte et redescend le trottoir à pied, et sonne de temps en temps.
    this.trajet += this.sens * 1.1 * dt;
    if (this.trajet < 2 || this.trajet > 100) this.sens = this.trajet < 2 ? 1 : -1;
    const ici = surRue(TRAJET_VENDEUR, this.trajet);
    if (this.marchandDeGlaces) {
      this.vendeur.positionX.setTargetAtTime(this.marchandDeGlaces.x, t, 0.05);
      this.vendeur.positionZ.setTargetAtTime(this.marchandDeGlaces.z, t, 0.05);
    } else if (ici) {
      const e = TRAJET_VENDEUR.demi + 0.6;
      this.vendeur.positionX.setTargetAtTime(ici.x - ici.dz * e, t, 0.05);
      this.vendeur.positionZ.setTargetAtTime(ici.z + ici.dx * e, t, 0.05);
    }
    this.prochaine -= dt;
    if (this.prochaine <= 0) {
      this.prochaine = 11 + Math.random() * 14;
      if (this.trompe && a.vendeur > 0) {
        this.volumeVendeur.gain.value = a.vendeur;
        const s = this.ctx.createBufferSource();
        s.buffer = this.trompe;
        s.connect(this.volumeVendeur);
        s.start();
      }
    }
  }
}
