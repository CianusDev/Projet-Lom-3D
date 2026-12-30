import * as THREE from 'three';
import './interface/style.css';
import { CameraMoto } from './camera';
import { Pilotage } from './commandes';
import { DIRECTION_SOLEIL, creerMonde, suivreSoleil } from './monde/rue';
import { hauteurEn } from './monde/plan';
import { textureOmbre } from './monde/textures';
import { ModeleMoto } from './moto/modele';
import { avancer, MOTO, nouvelEtat, type EtatMoto } from './moto/physique';
import { Poussiere } from './moto/poussiere';
import { SonMoto } from './son';
import { Qualite, type Niveau } from './qualite';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const PAS = 1 / 120;

function lancer(): void {
  const rendu = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('jeu'), antialias: true, powerPreference: 'high-performance' });
  rendu.shadowMap.enabled = true;
  rendu.shadowMap.type = THREE.PCFShadowMap;
  rendu.toneMapping = THREE.ACESFilmicToneMapping;
  rendu.toneMappingExposure = 0.82;

  const scene = new THREE.Scene();
  const monde = creerMonde(scene, rendu);
  const modele = new ModeleMoto();
  const poussiere = new Poussiere();
  const camera = new CameraMoto();
  scene.add(modele.racine, poussiere.points);

  // Ombre de contact sous la moto, plus marquée quand les ombres portées sont coupées.
  const ombre = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 2.5).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: textureOmbre(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 }),
  );
  ombre.position.y = 0.02;
  ombre.renderOrder = 6;
  scene.add(ombre);

  const boutonsQualite = document.querySelectorAll<HTMLInputElement>('input[name=qualite]');
  const redimensionner = () => {
    rendu.setSize(innerWidth, innerHeight, false);
    camera.objet.aspect = innerWidth / innerHeight;
    camera.objet.updateProjectionMatrix();
  };
  const qualite = new Qualite(rendu, monde.soleil, (n) => {
    boutonsQualite.forEach((b) => (b.checked = b.value === n));
    ombre.material.opacity = n === 'bas' ? 1 : 0.6;
    redimensionner();
  });
  addEventListener('resize', redimensionner);
  boutonsQualite.forEach((b) => b.addEventListener('change', () => {
    qualite.choisir(b.value as Niveau);
    b.blur();
  }));

  let etat = nouvelEtat();
  let avant = { ...etat };
  const image = { ...etat };
  const recommencer = () => {
    etat = nouvelEtat();
    avant = { ...etat };
    camera.replacer(etat);
  };
  const changerVue = () => {
    camera.vue = camera.vue === 'poursuite' ? 'conducteur' : 'poursuite';
    modele.tete.visible = camera.vue === 'poursuite';
  };
  // Le navigateur n'autorise le son qu'après un geste : tout est créé au clic de départ.
  let audio: AudioContext | null = null;
  let son: SonMoto | null = null;
  let muet = false;
  const reglerSon = () => {
    if (son) son.sortie.gain.setTargetAtTime(muet ? 0 : 0.7, son.ctx.currentTime, 0.05);
    $('son').textContent = muet ? 'Son coupé' : 'Son';
    $('son').setAttribute('aria-pressed', String(!muet));
  };
  const basculerSon = () => {
    muet = !muet;
    reglerSon();
  };
  $('son').addEventListener('click', () => {
    basculerSon();
    $('son').blur();
  });
  const pilotage = new Pilotage({ KeyR: recommencer, KeyC: changerVue, KeyM: basculerSon }, (actif) => son?.klaxon(actif));
  pilotage.brancherTactile($('direction'), $('curseur'), $('gaz'), $('frein'), $('klaxon'));
  $('vue').addEventListener('click', changerVue);
  $('replacer').addEventListener('click', recommencer);
  for (const id of ['vue', 'replacer']) $(id).addEventListener('click', () => $(id).blur());
  $('demarrer').addEventListener('click', () => {
    document.body.classList.add('en-jeu');
    $('accueil').inert = true;
    pilotage.actif = true;
    camera.replacer(etat);
    try {
      audio = new AudioContext();
      son = new SonMoto(audio);
    } catch (erreur) {
      console.warn('Jeu lancé sans son', erreur);
    }
  });
  document.addEventListener('visibilitychange', () => {
    void (document.hidden ? audio?.suspend() : audio?.resume());
  });
  // Les boutons tactiles apparaissent dès le premier contact, même sur un ordinateur à écran tactile.
  addEventListener('pointerdown', (e) => {
    document.body.classList.toggle('tactile', e.pointerType === 'touch');
  });
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('tactile');

  const vitesse = $('vitesse');
  const arc = $('arc');
  const fluidite = $('fluidite');
  let precedent = performance.now();
  let reserve = 0;
  let affiche = 0;

  rendu.setAnimationLoop((maintenant: number) => {
    const reel = Math.max(0, (maintenant - precedent) / 1000);
    precedent = maintenant;
    const dt = Math.min(reel, 0.1);
    if (reel < 0.5) qualite.mesurer(reel);
    const commandes = pilotage.lire();

    reserve += dt;
    while (reserve >= PAS) {
      Object.assign(avant, etat);
      avancer(etat, commandes, PAS);
      if (etat.choc > 1.5) {
        camera.choc(etat.choc);
        son?.choc(etat.choc);
      }
      reserve -= PAS;
    }
    interpoler(image, avant, etat, reserve / PAS);
    son?.avancer(etat, commandes.gaz, dt);

    const d = MOTO.empattement / 2;
    const fx = Math.sin(image.cap) * d;
    const fz = Math.cos(image.cap) * d;
    modele.poser(image, hauteurEn(image.x - fx, image.z - fz), hauteurEn(image.x + fx, image.z + fz), commandes.frein, dt);
    poussiere.avancer(dt, image.x, image.z, image.cap, image.vitesse, image.sol.nom === 'terre', rendu.domElement.height * 0.9);
    ombre.position.set(image.x - DIRECTION_SOLEIL.x * 0.1, 0.02, image.z - DIRECTION_SOLEIL.z * 0.1);
    ombre.rotation.y = image.cap;

    if (pilotage.actif) camera.avancer(image, dt);
    else presenter(camera.objet, image, maintenant / 1000);
    suivreSoleil(monde, image.x, image.z - (pilotage.actif ? Math.cos(image.cap) * 16 : 8));

    affiche += dt;
    if (affiche > 0.1) {
      affiche = 0;
      const kmh = Math.abs(image.vitesse * 3.6);
      vitesse.textContent = String(Math.round(kmh));
      arc.style.strokeDashoffset = String(100 - Math.min(100, (kmh / 80) * 100));
      fluidite.textContent = `${qualite.ips} images/s`;
    }
    rendu.render(scene, camera.objet);
  });

  if (import.meta.env.DEV) Object.assign(window, { lome: { etat: () => etat, rendu, scene, camera, qualite, pilotage } });
}

function interpoler(sortie: EtatMoto, a: EtatMoto, b: EtatMoto, t: number): void {
  Object.assign(sortie, b);
  // Le cap n'est jamais ramené entre -π et π, donc une interpolation simple suffit.
  for (const k of ['x', 'z', 'cap', 'inclinaison', 'avant', 'arriere', 'courbure', 'direction'] as const) sortie[k] = a[k] + (b[k] - a[k]) * t;
}

/** Plan d'accueil : la caméra dérive lentement devant la moto à l'arrêt. */
function presenter(c: THREE.PerspectiveCamera, e: EtatMoto, t: number): void {
  const a = 0.62 + Math.sin(t * 0.18) * 0.22;
  const d = c.aspect < 1 ? 4.6 : 3.7;
  c.position.set(e.x - Math.sin(a) * d, 1.15, e.z + Math.cos(a) * d);
  c.lookAt(e.x - (c.aspect < 1 ? 0 : 0.9), c.aspect < 1 ? -0.35 : 0.95, e.z - 0.3);
  c.fov = 48;
  c.updateProjectionMatrix();
}

try {
  lancer();
} catch (erreur) {
  console.error(erreur);
  $('panne').hidden = false;
  $('demarrer').hidden = true;
}
