/** Mini-carte tournante, grande carte et itinéraire. Tout est dessiné à partir du plan du quartier. */
import { accrocher, itineraire } from '../circulation/reseau';
import { BATIMENTS, bordPlage, rivage, RUES, ZONE, type Point } from '../monde/plan';

const L = ZONE.x1 - ZONE.x0, H = ZONE.z1 - ZONE.z0;
const COULEURS = { cour: '#8f8468', bati: '#5d5340', repere: '#b5562f', rue: '#efe6cf', ruelle: '#d3c7a8', route: '#1b6fd0', bord: '#1d1712', sable: '#e3c98f', mer: '#3f8fae' };
const REPERES: { nom: string; x: number; z: number }[] = BATIMENTS.filter((b) => b.nom).map((b) => ({
  nom: b.nom!, x: b.c.reduce((s, p) => s + p[0], 0) / b.c.length, z: b.c.reduce((s, p) => s + p[1], 0) / b.c.length,
}));

export interface Reperage { x: number; z: number; cap: number; vue: number; vitesse: number; moto: { x: number; z: number } | null }

function chemin(c: CanvasRenderingContext2D, p: readonly Point[]): void {
  c.beginPath();
  p.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)));
}

/** Fond de carte, dessiné une seule fois. */
function fond(): HTMLCanvasElement {
  const k = Math.min(3, 1800 / Math.max(L, H));
  const image = document.createElement('canvas');
  image.width = Math.round(L * k);
  image.height = Math.round(H * k);
  const c = image.getContext('2d')!;
  c.scale(k, k);
  c.translate(-ZONE.x0, -ZONE.z0);
  c.fillStyle = COULEURS.cour;
  c.fillRect(ZONE.x0, ZONE.z0, L, H);
  // Plage et mer, au sud.
  for (const [bord, couleur] of [[bordPlage, COULEURS.sable], [rivage, COULEURS.mer]] as const) {
    c.beginPath();
    c.moveTo(ZONE.x0, ZONE.z1);
    for (let x = ZONE.x0; x < ZONE.x1; x += 10) c.lineTo(x, bord(x));
    c.lineTo(ZONE.x1, bord(ZONE.x1));
    c.lineTo(ZONE.x1, ZONE.z1);
    c.fillStyle = couleur;
    c.fill();
  }
  c.lineCap = c.lineJoin = 'round';
  for (const r of [...RUES].sort((a, b) => a.demi - b.demi)) {
    chemin(c, r.p);
    c.strokeStyle = r.service ? COULEURS.ruelle : COULEURS.rue;
    c.lineWidth = r.demi * 2 + (r.service ? 0 : 2);
    c.stroke();
  }
  for (const b of BATIMENTS) {
    chemin(c, b.c);
    c.closePath();
    c.fillStyle = b.nom ? COULEURS.repere : COULEURS.bati;
    c.fill();
  }
  return image;
}

export class Carte {
  destination: { x: number; z: number } | null = null;
  /** Destination d'une course : le joueur ne peut ni la changer ni l'effacer. */
  private imposee = false;
  clients: readonly { x: number; z: number }[] = [];
  private route: Point[] | null = null;
  private depuisRoute = 9;
  private portee = 60;
  private readonly fond = fond();
  private readonly radar: CanvasRenderingContext2D;
  private readonly grande: CanvasRenderingContext2D;
  private ici: Reperage = { x: 0, z: 0, cap: 0, vue: 0, vitesse: 0, moto: null };
  /** Grande carte : pixels par mètre, et point du quartier au centre. */
  private echelle = 1;
  private centre = { x: 0, z: 0 };

  constructor(radar: HTMLCanvasElement, private readonly page: HTMLDialogElement, grande: HTMLCanvasElement, effacer: HTMLElement, plus: HTMLElement, moins: HTMLElement) {
    this.radar = radar.getContext('2d')!;
    this.grande = grande.getContext('2d')!;
    this.brancherGrande(grande);
    plus.addEventListener('click', () => this.zoomer(1.5));
    moins.addEventListener('click', () => this.zoomer(1 / 1.5));
    effacer.addEventListener('click', () => {
      if (this.imposee) return;
      this.destination = this.route = null;
      this.dessinerGrande();
    });
    addEventListener('resize', () => { if (page.open) this.dessinerGrande(); });
  }

  get ouverte(): boolean {
    return this.page.open;
  }

  basculer(): void {
    if (this.page.open) this.page.close();
    else {
      document.exitPointerLock?.();
      this.page.showModal();
      this.centre = { x: this.ici.x, z: this.ici.z };
      this.echelle = Math.min(this.grande.canvas.clientWidth, this.grande.canvas.clientHeight) / 200;
      this.zoomer(1);
      this.dessinerGrande();
    }
  }

  /** Agrandit autour d'un point de l'écran, compté depuis le centre de la carte. */
  private zoomer(facteur: number, x = 0, y = 0): void {
    const { clientWidth: l, clientHeight: h } = this.grande.canvas;
    const avant = this.echelle;
    this.echelle = Math.min(6, Math.max(Math.min(l / L, h / H), avant * facteur));
    this.deplacer(x / avant - x / this.echelle, y / avant - y / this.echelle);
  }

  private deplacer(dx: number, dz: number): void {
    const { clientWidth: l, clientHeight: h } = this.grande.canvas;
    const borner = (v: number, a: number, b: number, demi: number) => (b - a < 2 * demi ? (a + b) / 2 : Math.min(b - demi, Math.max(a + demi, v)));
    this.centre.x = borner(this.centre.x + dx, ZONE.x0, ZONE.x1, l / 2 / this.echelle);
    this.centre.z = borner(this.centre.z + dz, ZONE.z0, ZONE.z1, h / 2 / this.echelle);
    this.dessinerGrande();
  }

  /** Un doigt déplace, deux doigts ou la molette agrandissent, un appui bref choisit la destination. */
  private brancherGrande(el: HTMLCanvasElement): void {
    const doigts = new Map<number, { x: number; y: number }>();
    let bouge = 0;
    const local = (e: MouseEvent) => {
      const b = el.getBoundingClientRect();
      return { x: e.clientX - b.left - b.width / 2, y: e.clientY - b.top - b.height / 2 };
    };
    el.addEventListener('pointerdown', (e) => {
      if (!doigts.size) bouge = 0;
      doigts.set(e.pointerId, local(e));
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      const a = doigts.get(e.pointerId);
      if (!a) return;
      const b = local(e);
      const autre = [...doigts].find(([id]) => id !== e.pointerId)?.[1];
      bouge += Math.hypot(b.x - a.x, b.y - a.y);
      doigts.set(e.pointerId, b);
      if (autre) {
        bouge = 99;
        this.zoomer(Math.hypot(b.x - autre.x, b.y - autre.y) / Math.max(1, Math.hypot(a.x - autre.x, a.y - autre.y)), (b.x + autre.x) / 2, (b.y + autre.y) / 2);
      } else if (bouge > 6) this.deplacer((a.x - b.x) / this.echelle, (a.y - b.y) / this.echelle);
    });
    el.addEventListener('pointerup', (e) => {
      const p = doigts.get(e.pointerId);
      doigts.delete(e.pointerId);
      if (!p || doigts.size || bouge > 6 || this.imposee) return;
      const x = this.centre.x + p.x / this.echelle, z = this.centre.z + p.y / this.echelle;
      if (x < ZONE.x0 || x > ZONE.x1 || z < ZONE.z0 || z > ZONE.z1) return;
      // La destination se pose sur la rue la plus proche : on peut toujours y aller.
      const a = accrocher(x, z);
      const q = a?.arete.trace.en(a.s);
      this.destination = q ? { x: q.x, z: q.z } : { x, z };
      this.tracer();
      this.dessinerGrande();
    });
    el.addEventListener('pointercancel', (e) => doigts.delete(e.pointerId));
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = local(e);
      this.zoomer(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
    }, { passive: false });
  }

  /** Fixe la destination pendant une course ; null la retire. */
  imposer(d: { x: number; z: number } | null): void {
    if (!d && !this.imposee) return;
    this.imposee = !!d;
    this.destination = d;
    this.route = null;
    this.tracer();
  }

  private tracer(): void {
    const d = this.destination;
    this.route = d && itineraire(this.ici.x, this.ici.z, d.x, d.z);
    this.depuisRoute = 0;
  }

  /** À appeler une dizaine de fois par seconde. Rend vrai à l'arrivée. */
  avancer(ici: Reperage, dt: number): boolean {
    this.ici = ici;
    let arrive = false;
    if (this.destination) {
      this.depuisRoute += dt;
      if (!this.imposee && Math.hypot(this.destination.x - ici.x, this.destination.z - ici.z) < 9) {
        this.destination = this.route = null;
        arrive = true;
      } else if (this.depuisRoute > 0.7) this.tracer();
    }
    this.portee += (55 + Math.min(45, ici.vitesse * 3.2) - this.portee) * Math.min(1, dt * 1.5);
    this.dessinerRadar();
    return arrive;
  }

  private dessinerRadar(): void {
    const c = this.radar, el = c.canvas;
    const cote = Math.round(el.clientWidth * Math.min(2, devicePixelRatio));
    if (!cote) return;
    if (el.width !== cote) el.width = el.height = cote;
    const { x, z, vue, cap, moto } = this.ici;
    const k = cote / 2 / this.portee, r = cote / 2;
    // Le joueur est un peu sous le centre : on voit mieux ce qui arrive.
    const cy = r * 1.25;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#6f6750';
    c.fillRect(0, 0, cote, cote);
    c.translate(r, cy);
    c.rotate(vue);
    c.scale(k, k);
    c.translate(-x, -z);
    c.imageSmoothingEnabled = true;
    c.drawImage(this.fond, ZONE.x0, ZONE.z0, L, H);
    this.dessinerRoute(c, 3.4 + 1.6 / k);
    c.setTransform(1, 0, 0, 1, 0, 0);

    const u = cote / 150;
    /** Position à l'écran, ramenée au bord si le point est hors de la mini-carte. */
    const place = (px: number, pz: number): [number, number] => {
      const dx = (px - x) * k, dz = (pz - z) * k;
      let ex = dx * Math.cos(vue) - dz * Math.sin(vue), ey = dx * Math.sin(vue) + dz * Math.cos(vue);
      const m = 12 * u;
      const t = Math.min(1, (r - m) / Math.max(1e-6, Math.abs(ex)), ey < 0 ? (cy - m) / Math.max(1e-6, -ey) : (cote - cy - m) / Math.max(1e-6, ey));
      ex *= t;
      ey *= t;
      return [r + ex, cy + ey];
    };
    for (const q of this.clients) if (Math.hypot(q.x - x, q.z - z) < this.portee * 1.2) {
      const [px, py] = place(q.x, q.z);
      this.pastille(c, px, py, 6 * u, '#12805c', 'C');
    }
    if (moto) this.pastille(c, ...place(moto.x, moto.z), 6.5 * u, '#c9321f', 'M');
    if (this.destination) this.pastille(c, ...place(this.destination.x, this.destination.z), 7 * u, COULEURS.route, '★');
    const nord = place(x, z - 1e4);
    this.pastille(c, nord[0], nord[1], 7.5 * u, COULEURS.bord, 'N');
    this.fleche(c, r, cy, vue - cap, 8 * u);
  }

  private dessinerRoute(c: CanvasRenderingContext2D, largeur: number): void {
    if (!this.route) return;
    c.lineCap = c.lineJoin = 'round';
    chemin(c, this.route);
    c.strokeStyle = '#fff';
    c.lineWidth = largeur * 1.5;
    c.stroke();
    c.strokeStyle = COULEURS.route;
    c.lineWidth = largeur;
    c.stroke();
  }

  private pastille(c: CanvasRenderingContext2D, x: number, y: number, r: number, couleur: string, lettre: string): void {
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fillStyle = couleur;
    c.fill();
    c.strokeStyle = '#fff6dc';
    c.lineWidth = r * 0.22;
    c.stroke();
    c.fillStyle = '#fff6dc';
    c.font = `900 ${r * 1.35}px Arial, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(lettre, x, y + r * 0.08);
  }

  private fleche(c: CanvasRenderingContext2D, x: number, y: number, a: number, r: number): void {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.beginPath();
    c.moveTo(0, -r * 1.15);
    c.lineTo(r * 0.8, r * 0.85);
    c.lineTo(0, r * 0.4);
    c.lineTo(-r * 0.8, r * 0.85);
    c.closePath();
    c.fillStyle = '#ffd640';
    c.strokeStyle = COULEURS.bord;
    c.lineWidth = r * 0.3;
    c.lineJoin = 'round';
    c.stroke();
    c.fill();
    c.restore();
  }

  private dessinerGrande(): void {
    const c = this.grande, el = c.canvas;
    const e = this.echelle;
    const d = Math.min(2, devicePixelRatio);
    el.width = Math.round(el.clientWidth * d);
    el.height = Math.round(el.clientHeight * d);
    c.scale(d, d);
    c.translate(el.clientWidth / 2 - (this.centre.x - ZONE.x0) * e, el.clientHeight / 2 - (this.centre.z - ZONE.z0) * e);
    c.drawImage(this.fond, 0, 0, L * e, H * e);
    c.save();
    c.scale(e, e);
    c.translate(-ZONE.x0, -ZONE.z0);
    this.dessinerRoute(c, 4 / e);
    c.restore();
    const en = (x: number, z: number): [number, number] => [(x - ZONE.x0) * e, (z - ZONE.z0) * e];

    // Un nom par rue, sur son morceau le plus long, s'il y a la place.
    const longs = new Map<string, { a: Point; b: Point; l: number }>();
    for (const r of RUES) if (r.nom) for (let i = 1; i < r.p.length; i++) {
      const borner = ([x, z]: Point): Point => [Math.min(ZONE.x1, Math.max(ZONE.x0, x)), Math.min(ZONE.z1, Math.max(ZONE.z0, z))];
      const a = borner(r.p[i - 1]!), b = borner(r.p[i]!), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > (longs.get(r.nom)?.l ?? 0)) longs.set(r.nom, { a, b, l });
    }
    const taille = Math.max(10, Math.min(15, 5 * e));
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.font = `700 ${taille}px "Arial Narrow", Arial, sans-serif`;
    const ecrire = (t: string, x: number, y: number, a: number, encre: string) => {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.strokeStyle = 'rgb(255 246 220 / .9)';
      c.lineWidth = 3.5;
      c.strokeText(t, 0, 0);
      c.fillStyle = encre;
      c.fillText(t, 0, 0);
      c.restore();
    };
    for (const [nom, { a, b, l }] of longs) {
      if (c.measureText(nom).width > l * e * 1.25) continue;
      let t = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (Math.abs(t) > Math.PI / 2) t += Math.PI;
      ecrire(nom, ...en((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), t, '#1b4a8c');
    }
    for (const r of REPERES) ecrire(r.nom, ...en(r.x, r.z), 0, '#7f1b10');
    if (this.ici.moto) this.pastille(c, ...en(this.ici.moto.x, this.ici.moto.z), 9, '#c9321f', 'M');
    if (this.destination) this.pastille(c, ...en(this.destination.x, this.destination.z), 10, COULEURS.route, '★');
    this.fleche(c, ...en(this.ici.x, this.ici.z), -this.ici.cap, 11);
  }
}
