/**
 * Petite moto utilitaire et son conducteur, modélisés par le code.
 * Modèle volontairement générique : les motos et la tenue réelles des zéms restent à relever sur place.
 * L'avant regarde vers -z, l'origine est au sol, au milieu de l'empattement.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Conducteur } from '../personnages/conducteur';
import { MOTO, type EtatMoto } from './physique';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HAUT = V(0, 1, 0);
const DEMI = MOTO.empattement / 2;
const R = MOTO.rayonRoue;
const CUISSE = 0.434;
const TIBIA = 0.476;
const BRAS = 0.325;
const HANCHE = V(-0.1, 0.88, 0.2);
const CHEVILLE_REPOS = V(-0.18, 0.37, 0.1);
const CHEVILLE_SOL = V(-0.36, 0.1, 0.02);

/** Deux segments dessinés le long de +y, reliés par un genou ou un coude. */
interface Articulation { haut: THREE.Group; bas: THREE.Group; l1: number; l2: number }

/** Relie `a` à `b` en pliant l'articulation du côté indiqué par `sens`. */
function plier(m: Articulation, a: THREE.Vector3, b: THREE.Vector3, sens: THREE.Vector3): void {
  const axe = b.clone().sub(a);
  const d = Math.min(axe.length(), m.l1 + m.l2 - 0.003);
  axe.normalize();
  const long = (m.l1 ** 2 - m.l2 ** 2 + d * d) / (2 * d);
  const ecart = Math.sqrt(Math.max(0, m.l1 ** 2 - long ** 2));
  const cote = sens.clone().addScaledVector(axe, -sens.dot(axe)).normalize();
  const milieu = a.clone().addScaledVector(axe, long).addScaledVector(cote, ecart);
  m.haut.position.copy(a);
  m.haut.quaternion.setFromUnitVectors(HAUT, milieu.clone().sub(a).normalize());
  m.bas.position.copy(milieu);
  m.bas.quaternion.setFromUnitVectors(HAUT, b.clone().sub(milieu).normalize());
}

interface Matieres { [nom: string]: THREE.MeshStandardMaterial }

function creerMatieres(): Matieres {
  const m = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  return {
    peinture: m(0xb3161b, 0.25, 0.15),
    noir: m(0x17181a, 0.55, 0.2),
    pneu: m(0x141414, 0.92),
    chrome: m(0xcfd2d4, 0.2, 1),
    alu: m(0x8e9296, 0.45, 0.8),
    selle: m(0x1e1a18, 0.8),
    peau: m(0x5a3a28, 0.65),
    chemise: m(0xe9b21f, 0.9),
    pantalon: m(0x2b3a55, 0.92),
    casque: m(0x1c4f8f, 0.25, 0.1),
    visiere: m(0x101418, 0.12, 0.3),
    semelle: m(0x3a2a20, 0.85),
    feu: new THREE.MeshStandardMaterial({ color: 0x7a0d0d, emissive: 0xff1a10, emissiveIntensity: 0.25, roughness: 0.3 }),
    phare: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0cc, emissiveIntensity: 0.6, roughness: 0.1 }),
    plaque: m(0xe8e4d8, 0.6),
  };
}

/** Regroupe les pièces par matière : une moto complète tient en une quinzaine d'appels de dessin. */
class Atelier {
  private pieces = new Map<string, THREE.BufferGeometry[]>();

  piece(matiere: string, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): void {
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    const plate = g.index ? g.toNonIndexed() : g;
    const liste = this.pieces.get(matiere) ?? [];
    liste.push(plate);
    this.pieces.set(matiere, liste);
  }

  /** Cylindre arrondi, éventuellement conique, entre deux points. */
  membre(matiere: string, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb = ra, seg = 12): void {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(rb, ra, d.length(), seg, 1);
    const place = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(HAUT, d.normalize()), V(1, 1, 1));
    g.applyMatrix4(place);
    this.piece(matiere, g);
    this.piece(matiere, new THREE.SphereGeometry(ra, seg, 8), a.x, a.y, a.z);
    this.piece(matiere, new THREE.SphereGeometry(rb, seg, 8), b.x, b.y, b.z);
  }

  tube(matiere: string, pts: THREE.Vector3[], r: number, seg = 24): void {
    this.piece(matiere, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 8));
  }

  galbe(matiere: string, x: number, y: number, z: number, l: number, h: number, p: number, rx = 0): void {
    this.piece(matiere, new THREE.SphereGeometry(1, 24, 16).scale(l / 2, h / 2, p / 2), x, y, z, rx);
  }

  monter(matieres: Matieres): THREE.Group {
    const g = new THREE.Group();
    for (const [nom, liste] of this.pieces) {
      const mesh = new THREE.Mesh(mergeGeometries(liste), matieres[nom]);
      mesh.castShadow = true;
      g.add(mesh);
    }
    return g;
  }
}

function creerRoue(m: Matieres): THREE.Group {
  const a = new Atelier();
  const t = Math.PI / 2;
  a.piece('pneu', new THREE.TorusGeometry(R - 0.042, 0.042, 12, 40), 0, 0, 0, 0, t);
  a.piece('chrome', new THREE.TorusGeometry(R - 0.085, 0.014, 8, 40), 0, 0, 0, 0, t);
  a.piece('alu', new THREE.CylinderGeometry(0.055, 0.055, 0.11, 16), 0, 0, 0, 0, 0, t);
  a.piece('alu', new THREE.CylinderGeometry(0.095, 0.095, 0.03, 20), 0.045, 0, 0, 0, 0, t);
  for (let i = 0; i < 20; i++) {
    const an = (i / 20) * 2 * Math.PI;
    const s = i % 2 ? 0.03 : -0.03;
    const g = new THREE.CylinderGeometry(0.0028, 0.0028, R - 0.12, 4);
    a.piece('chrome', g, s * 0.6, Math.cos(an) * (R / 2 - 0.02), Math.sin(an) * (R / 2 - 0.02), an);
  }
  return a.monter(m);
}

function gardeBoue(a: Atelier, matiere: string, y: number, z: number, debut: number, fin: number): void {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const an = debut + ((fin - debut) * i) / 10;
    pts.push(V(0, y + Math.sin(an) * (R + 0.045), z - Math.cos(an) * (R + 0.045)));
  }
  a.piece(matiere, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.03, 8).scale(1.9, 1, 1));
}

export class ModeleMoto {
  readonly racine = new THREE.Group();
  readonly conducteur: THREE.Group;
  private readonly caisse = new THREE.Group();
  private readonly guidon = new THREE.Group();
  private readonly roueAvant: THREE.Group;
  private readonly roueArriere: THREE.Group;
  private readonly matieres = creerMatieres();
  /** Séparée du corps : elle regarde dans les virages et disparaît en vue conducteur. */
  readonly tete = new THREE.Group();
  private readonly jambe: Articulation;
  private readonly bras: (Articulation & { cote: number })[];
  private readonly pied: THREE.Group;
  /** 0 = pied gauche sur le repose-pied, 1 = pied au sol. */
  private appui = 0;
  /** Faux quand la moto est garée sur sa béquille, sans personne dessus. */
  occupee = true;
  readonly phare = new THREE.SpotLight(0xfff0d0, 0, 45, 0.5, 0.65, 1.3);
  private angleRoues = 0;
  private bequille = 0;
  /** Personnage détaillé, chargé après le début : il prend la place du conducteur en formes simples. */
  private personnage: Conducteur | null = null;

  accueillir(p: Conducteur): void {
    this.personnage = p;
    this.conducteur.visible = false;
    this.caisse.add(p.racine);
  }

  constructor() {
    const m = this.matieres;
    const a = new Atelier();
    // Cadre, moteur, échappement.
    a.tube('noir', [V(0, 0.8, -0.38), V(0, 0.55, -0.28), V(0, 0.3, -0.16), V(0, 0.27, 0.12), V(0, 0.42, 0.24)], 0.022);
    a.tube('noir', [V(0, 0.82, -0.36), V(0, 0.74, 0), V(0, 0.7, 0.3), V(0, 0.74, 0.7)], 0.024);
    a.piece('alu', new THREE.CylinderGeometry(0.11, 0.11, 0.25, 20), 0, 0.36, 0.02, 0, 0, Math.PI / 2);
    a.piece('noir', new THREE.BoxGeometry(0.19, 0.15, 0.3), 0, 0.37, 0.08);
    for (let i = 0; i < 6; i++) a.piece('alu', new THREE.BoxGeometry(0.17, 0.012, 0.16), 0, 0.46 + i * 0.026, -0.05 - i * 0.004, -0.15);
    a.tube('chrome', [V(0.03, 0.54, -0.13), V(0.08, 0.46, -0.24), V(0.11, 0.3, -0.18), V(0.13, 0.26, 0.05), V(0.14, 0.29, 0.3)], 0.017);
    a.membre('chrome', V(0.145, 0.29, 0.26), V(0.155, 0.38, 0.86), 0.03, 0.042, 16);
    // Réservoir, selle, flancs.
    a.galbe('peinture', 0, 0.83, -0.14, 0.27, 0.25, 0.54, 0.12);
    a.piece('chrome', new THREE.CylinderGeometry(0.028, 0.028, 0.02, 16), 0, 0.955, -0.17, 0.12);
    for (const s of [-1, 1]) a.galbe('peinture', s * 0.1, 0.62, 0.24, 0.05, 0.17, 0.3);
    a.galbe('selle', 0, 0.79, 0.4, 0.25, 0.13, 0.86, 0.03);
    a.galbe('peinture', 0, 0.71, 0.66, 0.2, 0.11, 0.34, 0.15);
    gardeBoue(a, 'noir', R, DEMI, Math.PI * 0.42, Math.PI * 0.98);
    // Bras oscillant, amortisseurs, porte-bagages, repose-pieds, béquille.
    for (const s of [-1, 1]) {
      a.membre('noir', V(s * 0.075, 0.34, 0.16), V(s * 0.075, R, DEMI), 0.017);
      a.membre('chrome', V(s * 0.1, 0.36, DEMI - 0.05), V(s * 0.1, 0.7, 0.46), 0.013);
      a.membre('noir', V(s * 0.1, 0.46, DEMI - 0.1), V(s * 0.1, 0.64, 0.49), 0.03);
      a.tube('chrome', [V(s * 0.11, 0.76, 0.6), V(s * 0.11, 0.84, 0.82), V(s * 0.09, 0.85, 1.0)], 0.011, 12);
      a.membre('noir', V(s * 0.08, 0.3, 0.1), V(s * 0.23, 0.3, 0.1), 0.016);
      a.membre('noir', V(s * 0.08, 0.36, 0.42), V(s * 0.2, 0.36, 0.42), 0.014);
      a.galbe('phare', s * 0.17, 0.68, 0.86, 0.06, 0.05, 0.06);
    }
    for (let i = 0; i < 4; i++) a.membre('chrome', V(-0.1, 0.845, 0.84 + i * 0.05), V(0.1, 0.845, 0.84 + i * 0.05), 0.008, 0.008, 6);
    a.piece('feu', new THREE.BoxGeometry(0.13, 0.07, 0.05), 0, 0.73, 0.93);
    a.piece('plaque', new THREE.BoxGeometry(0.18, 0.12, 0.008), 0, 0.58, 0.95, -0.2);

    // Direction : fourche, guidon, phare, compteur, rétroviseurs. Pivot en haut de fourche.
    const d = new Atelier();
    const py = 0.9;
    const pz = -0.4;
    this.guidon.position.set(0, py, pz);
    for (const s of [-1, 1]) {
      d.membre('chrome', V(s * 0.085, R - py, -DEMI - pz), V(s * 0.085, 0.02, 0), 0.016);
      d.membre('alu', V(s * 0.085, R - py, -DEMI - pz), V(s * 0.085, 0.58 - py, -0.13), 0.025);
      d.tube('chrome', [V(0, 0.09, 0), V(s * 0.12, 0.12, -0.01), V(s * 0.24, 0.17, 0.02), V(s * 0.38, 0.15, 0.1)], 0.011, 14);
      d.membre('noir', V(s * 0.27, 0.166, 0.045), V(s * 0.385, 0.15, 0.1), 0.018);
      d.membre('chrome', V(s * 0.24, 0.17, 0.01), V(s * 0.36, 0.13, 0.0), 0.006, 0.006, 6);
      d.membre('noir', V(s * 0.22, 0.17, 0.01), V(s * 0.29, 0.36, -0.02), 0.006, 0.006, 6);
      d.galbe('noir', s * 0.3, 0.39, -0.02, 0.13, 0.085, 0.03);
      d.piece('chrome', new THREE.CircleGeometry(0.05, 20).scale(1.15, 0.75, 1), s * 0.3, 0.39, -0.003);
      d.galbe('phare', s * 0.17, -0.03, -0.1, 0.06, 0.05, 0.06);
    }
    d.piece('noir', new THREE.BoxGeometry(0.22, 0.03, 0.07), 0, 0.03, 0);
    d.piece('noir', new THREE.BoxGeometry(0.2, 0.025, 0.06), 0, -0.1, -0.05);
    d.galbe('peinture', 0, 0.0, -0.12, 0.23, 0.23, 0.17);
    d.piece('phare', new THREE.SphereGeometry(0.088, 20, 10, 0, 2 * Math.PI, 0, 0.9), 0, 0, -0.15, -Math.PI / 2);
    d.piece('noir', new THREE.CylinderGeometry(0.045, 0.045, 0.05, 20), 0, 0.14, -0.05, 0.7);
    gardeBoue(d, 'peinture', R - py, -DEMI - pz, Math.PI * 0.18, Math.PI * 0.86);
    this.guidon.add(d.monter(m));
    this.phare.position.set(0, 0, -0.25);
    this.phare.target.position.set(0, -1.5, -9);
    this.guidon.add(this.phare, this.phare.target);

    // Conducteur assis, mains au guidon.
    const c = new Atelier();
    c.galbe('pantalon', 0, 0.9, 0.24, 0.35, 0.24, 0.32);
    c.piece('chemise', new THREE.CapsuleGeometry(0.15, 0.3, 8, 20).scale(1.12, 1, 0.78), 0, 1.16, 0.15, -0.22);
    c.membre('chemise', V(-0.17, 1.37, 0.09), V(0.17, 1.37, 0.09), 0.072);
    const t = new Atelier();
    const cou = V(0, 1.42, 0.07);
    t.membre('peau', V(0, 1.38, 0.08), V(0, 1.5, 0.05), 0.05);
    t.galbe('peau', 0, 1.57, 0.02, 0.17, 0.23, 0.2);
    t.piece('casque', new THREE.SphereGeometry(0.142, 28, 18, 0, 2 * Math.PI, 0, 1.85).scale(0.95, 1, 1.08), 0, 1.61, 0.03, 0.12);
    t.piece('visiere', new THREE.SphereGeometry(0.146, 20, 8, Math.PI * 1.18, Math.PI * 0.64, 1.25, 0.32).scale(0.95, 1, 1.12), 0, 1.61, 0.025);
    for (const s of [-1, 1]) {
      if (s < 0) continue; // la jambe gauche est articulée, voir plus bas
      const hanche = V(s * 0.1, 0.88, 0.2);
      const genou = V(s * 0.19, 0.74, -0.2);
      const cheville = V(s * 0.18, 0.37, 0.1);
      c.membre('pantalon', hanche, genou, 0.092, 0.066);
      c.membre('pantalon', genou, cheville, 0.064, 0.048);
      c.galbe('semelle', s * 0.18, 0.325, 0.03, 0.095, 0.08, 0.27);
    }
    this.conducteur = c.monter(m);
    const crane = t.monter(m);
    crane.position.copy(cou).negate();
    this.tete.position.copy(cou);
    this.tete.add(crane);
    const segment = (dessin: (j: Atelier) => void) => {
      const j = new Atelier();
      dessin(j);
      const g = j.monter(m);
      this.conducteur.add(g);
      return g;
    };
    this.jambe = {
      haut: segment((j) => j.membre('pantalon', V(0, 0, 0), V(0, CUISSE, 0), 0.092, 0.066)),
      bas: segment((j) => j.membre('pantalon', V(0, 0, 0), V(0, TIBIA, 0), 0.064, 0.048)),
      l1: CUISSE, l2: TIBIA,
    };
    this.bras = [-1, 1].map((cote) => ({
      cote,
      haut: segment((j) => {
        j.membre('chemise', V(0, 0, 0), V(0, BRAS * 0.62, 0), 0.066, 0.058);
        j.membre('peau', V(0, BRAS * 0.55, 0), V(0, BRAS, 0), 0.045, 0.04);
      }),
      bas: segment((j) => {
        j.membre('peau', V(0, 0, 0), V(0, BRAS, 0), 0.04, 0.03);
        j.galbe('peau', 0, BRAS, 0, 0.08, 0.1, 0.07);
      }),
      l1: BRAS, l2: BRAS,
    }));
    const p = new Atelier();
    p.galbe('semelle', 0, -0.045, -0.07, 0.095, 0.08, 0.27);
    this.pied = p.monter(m);
    this.conducteur.add(this.tete, this.pied);

    this.roueAvant = creerRoue(m);
    this.roueArriere = creerRoue(m);
    this.roueArriere.position.set(0, R, DEMI);
    this.caisse.add(a.monter(m), this.guidon, this.conducteur);
    this.racine.add(this.caisse, this.roueArriere);
    this.guidon.add(this.roueAvant);
    this.roueAvant.position.set(0, R - py, -DEMI - pz);
    this.racine.rotation.order = 'YXZ';
  }

  /** `e` est l'état interpolé pour l'image courante ; les hauteurs de sol sont celles sous chaque roue. */
  /** Hauteur dont la selle a bougé, pour y asseoir un passager. */
  get assise(): number { return this.caisse.position.y; }

  poser(e: EtatMoto, solAvant: number, solArriere: number, frein: number, nuit: number, dt: number): void {
    const milieu = (e.avant + e.arriere) / 2;
    const tangage = Math.atan2(e.avant - e.arriere, MOTO.empattement);
    this.racine.position.set(e.x, 0, e.z);
    // À l'arrêt, le pied gauche se pose et la moto s'appuie un peu de ce côté.
    const arret = Math.abs(e.vitesse) < 0.9 ? 1 : 0;
    this.appui += (arret - this.appui) * (1 - Math.exp(-dt * 9));
    this.bequille += (Number(!this.occupee) - this.bequille) * (1 - Math.exp(-dt * 7));
    this.racine.rotation.set(0, e.cap, e.inclinaison + this.appui * 0.05 + this.bequille * 0.1);
    this.conducteur.visible = this.occupee && !this.personnage;
    if (this.personnage) this.personnage.racine.visible = this.occupee;
    this.tete.rotation.set(0, -e.direction * 0.4, -e.inclinaison * 0.45);
    this.caisse.position.y = milieu;
    this.caisse.rotation.x = tangage;
    this.roueArriere.position.y = R + solArriere;
    this.roueAvant.position.y = R - 0.9 + (solAvant - e.avant);
    // Le guidon affiché braque plus que l'angle physique, minuscule dès 30 km/h, pour que le geste se voie.
    const braquage = e.direction * (0.2 + 0.46 * Math.exp(-Math.abs(e.vitesse) / 7));
    this.guidon.rotation.y = -braquage;
    if (this.personnage) {
      const poignee = (cote: number) => V(cote * 0.325, 0.16, 0.075).applyAxisAngle(HAUT, this.guidon.rotation.y).add(this.guidon.position);
      this.personnage.poser({
        poignees: [poignee(-1), poignee(1)], guidon: this.guidon.rotation.y, appui: this.appui,
        regard: this.tete.rotation.y, penche: -this.tete.rotation.z, teteVisible: this.tete.visible,
      });
      this.personnage.racine.rotation.z = -e.inclinaison * 0.16;
    } else this.poserMembres();
    this.conducteur.rotation.set(0, 0, -e.inclinaison * 0.16);
    this.angleRoues -= (e.vitesse * dt) / R;
    this.roueAvant.rotation.x = this.roueArriere.rotation.x = this.angleRoues;
    this.matieres.feu!.emissiveIntensity = frein > 0 ? 3 : 0.25 + 0.9 * nuit;
    this.matieres.phare!.emissiveIntensity = 0.6 + (this.occupee ? 1.6 * nuit : 0);
    this.phare.intensity = this.occupee ? 95 * nuit : 0;
  }

  private poserMembres(): void {
    const cheville = CHEVILLE_REPOS.clone().lerp(CHEVILLE_SOL, this.appui);
    plier(this.jambe, HANCHE, cheville, V(-0.25, 0.3, -1));
    this.pied.position.copy(cheville);

    // Les mains restent sur les poignées ; l'épaule avance quand le guidon s'éloigne.
    for (const b of this.bras) {
      const main = V(b.cote * 0.325, 0.185, 0.075).applyAxisAngle(HAUT, this.guidon.rotation.y).add(this.guidon.position);
      const epaule = V(b.cote * 0.19, 1.36, 0.09);
      const vers = main.clone().sub(epaule);
      const manque = Math.min(0.1, Math.max(0, vers.length() - 2 * BRAS * 0.985));
      epaule.addScaledVector(vers.normalize(), manque);
      plier(b, epaule, main, V(b.cote * 0.9, -0.7, 0.3));
    }
  }
}
