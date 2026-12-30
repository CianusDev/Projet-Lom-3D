/** Heure et météo : ciel, soleil, brume, éclairage de nuit, pluie. */
import * as THREE from 'three';
import { hasard } from '../outils';
import { TEMPS } from './materiaux';
import { POTEAUX } from './plan';
import { soleilA } from './soleil';
import { textureNuages, textureOmbre } from './textures';

/** Une heure de jeu dure une minute. */
const HEURES_PAR_SECONDE = 1 / 60;

/** Couleurs selon la hauteur du soleil en degrés : [hauteur, zénith, horizon, soleil, force du soleil, force du ciel]. */
const PALETTE: [number, number, number, number, number, number][] = [
  [-16, 0x0a1024, 0x24222e, 0xff7a30, 0, 2.3],
  [-7, 0x18244a, 0x70463f, 0xff7a30, 0, 1.9],
  [-1, 0x3d5688, 0xe5844a, 0xff7a30, 0, 1.6],
  [3, 0x5279b0, 0xf6a860, 0xff9548, 1.6, 1.5],
  [10, 0x3088c4, 0xfadcaa, 0xffbf80, 3.2, 1.9],
  [28, 0x1484c4, 0xf0ecd4, 0xffe2b6, 4.2, 2.1],
  [62, 0x0f86c8, 0xe6eee0, 0xfff0d8, 4.5, 2.2],
];

const TETES = { hauteur: 6.35, avancee: 1.7 };
export const LAMPES = POTEAUX.map((p) => new THREE.Vector3(p.x + Math.sin(p.angle) * TETES.avancee, TETES.hauteur, p.z + Math.cos(p.angle) * TETES.avancee));

export class Ambiance {
  heure = 14.5;
  defile = true;
  ilPleut = false;
  /** Intensité de la pluie et eau au sol, de 0 à 1. */
  pluie = 0;
  readonly soleil = new THREE.DirectionalLight();
  readonly vers = new THREE.Vector3(0, 1, 0);
  private readonly cielLumiere = new THREE.HemisphereLight();
  private readonly brume = new THREE.Fog(0xffffff, 60, 760);
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly sceneReflets = new THREE.Scene();
  private readonly pmrem: THREE.PMREMGenerator;
  private reflets: THREE.WebGLRenderTarget | null = null;
  private refletA = { heure: -99, pluie: -1 };
  private readonly gouttes: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly impacts: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly halos: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly flaquesLumiere: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private lampes: THREE.PointLight[] = [];
  private temps = 0;

  constructor(private readonly scene: THREE.Scene, private readonly rendu: THREE.WebGLRenderer) {
    scene.fog = this.brume;
    this.dome = creerDome();
    this.pmrem = new THREE.PMREMGenerator(rendu);
    scene.environmentIntensity = 0.55;

    const o = this.soleil.shadow;
    o.camera.left = o.camera.bottom = -34;
    o.camera.right = o.camera.top = 34;
    o.camera.near = 1;
    o.camera.far = 130;
    o.bias = -0.0004;
    o.normalBias = 0.04;
    scene.add(this.dome, this.soleil, this.soleil.target, this.cielLumiere);

    this.gouttes = creerGouttes();
    this.impacts = creerImpacts();
    const pos = new Float32Array(LAMPES.flatMap((l) => l.toArray()));
    const halo = textureHalo();
    this.halos = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)),
      new THREE.PointsMaterial({ map: halo, color: 0xffb35c, size: 3.2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    this.flaquesLumiere = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: halo, color: 0xffa24a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -18 }),
      LAMPES.length,
    );
    LAMPES.forEach((l, i) => this.flaquesLumiere.setMatrixAt(i, new THREE.Matrix4().makeTranslation(l.x, 0.03, l.z)));
    this.flaquesLumiere.renderOrder = 7;
    scene.add(this.gouttes, this.impacts, this.halos, this.flaquesLumiere);
  }

  /** Nombre de vraies lumières de rue, déplacées vers les lampadaires les plus proches. */
  reglerLampes(n: number): void {
    for (const l of this.lampes) {
      this.scene.remove(l);
      l.dispose();
    }
    this.lampes = Array.from({ length: n }, () => new THREE.PointLight(0xffb15e, 0, 26, 1.6));
    for (const l of this.lampes) this.scene.add(l);
  }

  get mouille(): number {
    return TEMPS.mouille.value;
  }
  get nuit(): number {
    return TEMPS.nuit.value;
  }

  /** `x, z` : position de la moto ; `devant` : point que l'ombre doit couvrir en priorité. */
  avancer(dt: number, camera: THREE.Camera, x: number, z: number, devant: { x: number; z: number }): void {
    this.temps += dt;
    if (this.defile) this.heure = (this.heure + dt * HEURES_PAR_SECONDE) % 24;
    this.pluie += Math.sign(Number(this.ilPleut) - this.pluie) * Math.min(Math.abs(Number(this.ilPleut) - this.pluie), dt / 4);
    const m = TEMPS.mouille;
    m.value = Math.min(1, Math.max(0, m.value + dt * (this.pluie > 0.3 ? this.pluie / 10 : -1 / 70)));

    this.eclairer();
    this.suivre(devant.x, devant.z);
    this.dome.position.set(x, 0, z);
    this.dome.material.uniforms.uTemps!.value = TEMPS.temps.value = this.temps;

    this.gouttes.visible = this.impacts.visible = this.pluie > 0.01;
    for (const p of [this.gouttes, this.impacts]) {
      const u = p.material.uniforms;
      u.uTemps!.value = this.temps;
      u.uCentre!.value.copy(camera.position);
      u.uForce!.value = this.pluie * (0.35 + 0.65 * (1 - this.nuit));
      u.uEcran!.value = this.rendu.domElement.height;
    }

    const allume = this.nuit;
    this.halos.material.opacity = allume;
    this.flaquesLumiere.material.opacity = allume * (this.lampes.length ? 0.16 : 0.42);
    this.halos.visible = this.flaquesLumiere.visible = allume > 0.01;
    const proches = LAMPES.map((l) => ({ l, d: Math.hypot(l.x - devant.x, l.z - devant.z) })).filter((p) => p.d < 90).sort((a, b) => a.d - b.d);
    // Une lumière s'éteint en douceur avant de sauter au lampadaire suivant.
    const limite = proches[this.lampes.length]?.d ?? 99;
    this.lampes.forEach((p, i) => {
      if (!proches[i]) {
        p.intensity = 0;
        return;
      }
      const { l, d } = proches[i];
      p.position.copy(l);
      p.intensity = allume * 75 * Math.min(1, Math.max(0, (limite - d) / 9));
    });
  }

  private eclairer(): void {
    const s = soleilA(this.heure);
    const gris = this.pluie;
    let i = 0;
    while (i < PALETTE.length - 2 && s.hauteur > PALETTE[i + 1]![0]) i++;
    const a = PALETTE[i]!, b = PALETTE[i + 1]!;
    const t = Math.min(1, Math.max(0, (s.hauteur - a[0]) / (b[0] - a[0])));
    const teinte = (k: 1 | 2 | 3) => new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t);
    const force = (k: 4 | 5) => a[k] + (b[k] - a[k]) * t;
    const nuit = 1 - THREE.MathUtils.smoothstep(s.hauteur, -7, 3);
    // Sous la pluie, les boutiques et les lampes s'allument un peu, même en plein jour.
    TEMPS.nuit.value = Math.max(nuit, gris * 0.3);

    const couvrir = (c: THREE.Color, clarte: number) => {
      const l = (c.r * 0.3 + c.g * 0.55 + c.b * 0.15) * clarte;
      return c.lerp(new THREE.Color(l * 0.95, l, l * 1.05), gris * 0.9);
    };
    const zenith = couvrir(teinte(1), 1.5);
    const horizon = couvrir(teinte(2), 0.62);
    const u = this.dome.material.uniforms;
    u.uZenith!.value.copy(zenith);
    u.uHorizon!.value.copy(horizon);
    u.uSoleil!.value.set(s.x, s.y, s.z);
    u.uLueur!.value.copy(teinte(3)).multiplyScalar((1 - gris) * (1 - nuit * 0.8));
    u.uNuit!.value = nuit * (1 - gris);
    u.uCouvert!.value = gris;
    TEMPS.zenith.value.copy(zenith);
    TEMPS.horizon.value.copy(horizon);
    TEMPS.lueur.value.copy(u.uLueur!.value as THREE.Color);
    TEMPS.soleil.value.set(s.x, s.y, s.z);
    this.brume.color.copy(horizon);
    // Une brume de chaleur garde le fond visible, comme un vrai après-midi sec.
    this.brume.near = 45 - 30 * gris;
    this.brume.far = 780 - 480 * gris;

    const plein = force(4);
    if (plein > 0) {
      this.vers.set(s.x, Math.max(0.05, s.y), s.z).normalize();
      this.soleil.color.copy(teinte(3));
      this.soleil.intensity = plein * (1 - 0.9 * gris);
    } else {
      // Après le coucher, la même lumière sert de lune ; elle change de place quand elle est éteinte.
      this.vers.set(0.35, 0.85, 0.4).normalize();
      this.soleil.color.set(0x8aa4dc);
      this.soleil.intensity = 0.55 * THREE.MathUtils.smoothstep(-s.hauteur, 1, 12) * (1 - 0.8 * gris);
    }
    this.cielLumiere.color.copy(zenith).lerp(new THREE.Color(0xffffff), 0.68 * (1 - nuit) + 0.12 + 0.12 * nuit);
    this.cielLumiere.groundColor.copy(horizon).lerp(new THREE.Color(0xb98a5c), 0.5).multiplyScalar(1 - nuit * 0.55);
    this.cielLumiere.intensity = force(5) * (1 - 0.18 * gris);
    this.rendu.toneMappingExposure = 1.08 + 0.12 * nuit;

    // Les reflets du ciel sont recalculés de temps en temps seulement.
    if (Math.abs(this.heure - this.refletA.heure) > 0.3 || Math.abs(gris - this.refletA.pluie) > 0.24) {
      this.refletA = { heure: this.heure, pluie: gris };
      this.sceneReflets.add(this.dome);
      const place = this.dome.position.clone();
      this.dome.position.set(0, 0, 0);
      const suivant = this.pmrem.fromScene(this.sceneReflets, 0, 1, 1000);
      this.dome.position.copy(place);
      this.scene.add(this.dome);
      this.scene.environment = suivant.texture;
      this.reflets?.dispose();
      this.reflets = suivant;
    }
  }

  /** L'ombre suit la moto par pas d'un pixel, sinon ses bords tremblent en roulant. */
  private suivre(x: number, z: number): void {
    const taille = 68 / this.soleil.shadow.mapSize.x;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.vers);
    const p = new THREE.Vector3(x, 0, z).applyQuaternion(q.clone().invert());
    p.x = Math.round(p.x / taille) * taille;
    p.y = Math.round(p.y / taille) * taille;
    p.applyQuaternion(q);
    this.soleil.target.position.copy(p);
    this.soleil.position.copy(p).addScaledVector(this.vers, 65);
  }
}

function creerDome(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uLueur: { value: new THREE.Color() },
      uSoleil: { value: new THREE.Vector3() }, uNuit: { value: 0 }, uCouvert: { value: 0 }, uTemps: { value: 0 },
      uNuages: { value: textureNuages() },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uZenith, uHorizon, uLueur, uSoleil; uniform float uNuit, uCouvert, uTemps; uniform sampler2D uNuages;
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.);
        vec3 c = mix(uHorizon, uZenith, pow(min(1., h * 1.4), .42));
        float s = max(0., dot(d, uSoleil));
        c += uLueur * (pow(s, 5.) * .16 * (1. - h) + pow(s, 60.) * .3 + smoothstep(.99965, .9998, s) * 6.);
        // Nuages plats, plaqués sur un plafond : ils s'écrasent naturellement vers l'horizon.
        vec2 p = d.xz / (h + .12);
        float n = texture2D(uNuages, p * .11 + uTemps * .0012).r * .65 + texture2D(uNuages, p * .27 - uTemps * .0008).r * .35;
        float voile = smoothstep(mix(.55, .2, uCouvert), mix(.72, .62, uCouvert), n) * smoothstep(.015, .16, h);
        vec3 blanc = mix(uHorizon * 1.12 + uLueur * .1, uHorizon * (.55 + .6 * n), uCouvert);
        c = mix(c, blanc, voile * mix(.75, .9, uCouvert) * (1. - uNuit * .8));
        vec3 g = floor(d * 170.);
        float e = fract(sin(dot(g, vec3(12.99, 78.23, 37.72))) * 43758.5);
        c += vec3(.9, .95, 1.) * smoothstep(.9975, 1., e) * uNuit * smoothstep(.06, .4, h) * (1. - voile);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 20), m);
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  return dome;
}

function textureHalo(): THREE.Texture {
  const t = textureOmbre();
  const c = (t.image as HTMLCanvasElement).getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.12, 'rgb(150,150,150)');
  g.addColorStop(0.45, 'rgb(45,45,45)');
  g.addColorStop(1, '#000');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  t.needsUpdate = true;
  return t;
}

const uniformesPluie = () => ({
  uTemps: { value: 0 }, uCentre: { value: new THREE.Vector3() }, uForce: { value: 0 }, uEcran: { value: 700 },
});

/** Traits de pluie, recyclés dans une boîte qui suit la caméra : tout le calcul est sur la carte graphique. */
function creerGouttes(): THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const n = 1500;
  const r = hasard(131);
  const graines = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) {
    const g = [r(), r(), r()];
    graines.set([...g, 0, ...g, 1], i * 8);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
  g.setAttribute('graine', new THREE.BufferAttribute(graines, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: uniformesPluie(),
    vertexShader: `attribute vec4 graine; uniform float uTemps; uniform vec3 uCentre; varying float a;
      void main() {
        vec3 boite = vec3(22., 11., 22.);
        vec3 chute = vec3(1.1, -11., .5);
        vec3 p = graine.xyz * boite + chute * uTemps * (.85 + .3 * graine.x);
        p = mod(p - uCentre + boite * .5, boite) - boite * .5 + uCentre;
        p -= chute * .035 * graine.w;
        a = 1. - graine.w * .8;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: 'uniform float uForce; varying float a; void main() { gl_FragColor = vec4(.82, .87, .93, a * .42 * uForce); }',
  });
  const l = new THREE.LineSegments(g, m);
  l.frustumCulled = false;
  l.renderOrder = 20;
  return l;
}

/** Petites couronnes d'éclaboussure au sol. */
function creerImpacts(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const n = 420;
  const r = hasard(137);
  const graines = new Float32Array(n * 3).map(() => r());
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(graines, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: uniformesPluie(),
    vertexShader: `uniform float uTemps, uEcran; uniform vec3 uCentre; varying float t;
      void main() {
        float phase = uTemps * 2.6 + position.z * 9.;
        t = fract(phase);
        vec2 q = fract(position.xy + floor(phase) * vec2(.618, .387)) * 24.;
        q = mod(q - uCentre.xz + 12., 24.) - 12. + uCentre.xz;
        vec4 p = viewMatrix * vec4(q.x, .03, q.y, 1.);
        gl_Position = projectionMatrix * p;
        gl_PointSize = min(26., (.05 + .12 * t) * uEcran / max(1., -p.z));
      }`,
    fragmentShader: `uniform float uForce; varying float t;
      void main() {
        vec2 q = (gl_PointCoord - .5) * vec2(2., 4.2);
        float d = length(q);
        gl_FragColor = vec4(.9, .94, 1., smoothstep(.45, .7, d) * smoothstep(1., .75, d) * (1. - t) * .55 * uForce);
      }`,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = 8;
  return p;
}

export { TETES };
