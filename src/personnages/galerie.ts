/** Page à part pour regarder les personnages de près, sans lancer le jeu : `npm run dev`, puis /galerie.html. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ModeleMoto } from '../moto/modele';
import { nouvelEtat } from '../moto/physique';
import { Conducteur } from './conducteur';
import { chargerDonnees, chargerTenues, TENUES, type NomClip, type NomModele } from './donnees';
import { Foule } from './foule';

const SCENES: { nom: string; gens: [NomModele, NomClip, number][]; moto?: boolean }[] = [
  { nom: 'Conducteur', gens: [], moto: true },
  { nom: 'Marchandes', gens: [['marchande', 'f.vend', 0], ['marchande', 'f.parle', 1], ['marchande', 'f.assis', 2]] },
  { nom: 'Porteuses', gens: [['porteuse', 'f.porte', 1], ['porteuse', 'f.porteAttente', 2], ['porteuse', 'f.porte', 0]] },
  { nom: 'Mères', gens: [['mere', 'f.marche', 0], ['mere', 'f.attente', 1]] },
  { nom: 'Clients', gens: [['homme', 'h.appelle', 0], ['jeune', 'f.appelle', 0], ['casquette', 'h.telephone', 1]] },
  { nom: 'Passants', gens: [['homme', 'h.marche', 1], ['homme', 'h.flane', 3], ['jeune', 'f.marche', 1], ['casquette', 'h.marche', 2], ['homme', 'h.parle', 4]] },
  { nom: 'Vendeur de glaces', gens: [['glacier', 'h.pousse', 0]] },
  { nom: 'Boubous', gens: [['boubou', 'h.attente', 0], ['boubou', 'h.marche', 1], ['boubou', 'h.assis', 0]] },
];

async function lancer(): Promise<void> {
  const rendu = new THREE.WebGLRenderer({ canvas: document.querySelector<HTMLCanvasElement>('#vue')!, antialias: true });
  rendu.setPixelRatio(Math.min(2, devicePixelRatio));
  rendu.shadowMap.enabled = true;
  rendu.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xd9cdb8);
  scene.add(new THREE.HemisphereLight(0xdfeaf5, 0xb08f68, 2.2));
  const soleil = new THREE.DirectionalLight(0xfff0d8, 3.2);
  soleil.position.set(-3, 6, -5);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(2048, 2048);
  Object.assign(soleil.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
  soleil.shadow.normalBias = 0.02;
  scene.add(soleil);
  const sol = new THREE.Mesh(new THREE.CircleGeometry(7, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xbfa27c }));
  sol.receiveShadow = true;
  scene.add(sol);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  const orbite = new OrbitControls(camera, rendu.domElement);
  orbite.enableDamping = true;
  orbite.maxPolarAngle = 1.62;
  orbite.minDistance = 1;
  orbite.maxDistance = 12;

  const donnees = await chargerDonnees();
  const foule = new Foule(donnees);
  foule.niveau = 'eleve';
  foule.habiller(await chargerTenues(1024));
  scene.add(foule.racine);
  const moto = new ModeleMoto();
  moto.accueillir(await Conducteur.charger(donnees));
  scene.add(moto.racine);
  const etat = nouvelEtat();
  etat.x = etat.z = 0;
  etat.cap = 0;

  const nav = document.querySelector('#choix')!;
  let fixe = false;
  const montrer = (i: number) => {
    const s = SCENES[i]!;
    foule.personnes.length = 0;
    s.gens.forEach(([modele, clip, t], k) => foule.ajouter({ modele, clip, tenue: TENUES[modele][t % TENUES[modele].length]!, x: (k - (s.gens.length - 1) / 2) * -1.05, z: 0, cap: 0 }));
    moto.racine.visible = !!s.moto;
    const large = Math.max(1.9, s.gens.length * 1.05 + 0.4);
    const d = Math.max(4.4, large / (2 * Math.tan((16 * Math.PI) / 180) * camera.aspect));
    orbite.target.set(0, s.moto ? 0.95 : 1.02, 0);
    const biais = s.moto || s.gens[0]?.[0] === 'glacier';
    camera.position.set(biais ? -d * 0.72 : -d * 0.12, 1.5, biais ? -d * 0.8 : -d);
    nav.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  };
  SCENES.forEach((s, i) => {
    const b = document.createElement('button');
    b.textContent = s.nom;
    b.addEventListener('click', () => montrer(i));
    nav.append(b);
  });
  const redimensionner = () => {
    rendu.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', redimensionner);
  redimensionner();
  montrer(0);
  document.querySelector('#etat')!.textContent = 'Fais glisser pour tourner autour, pince ou roule pour zoomer.';
  let avant = performance.now();
  const image = (dt: number) => {
    orbite.update();
    if (moto.racine.visible) moto.poser(etat, 0, 0, 0, 0, dt);
    foule.avancer(dt, camera);
    rendu.render(scene, camera);
  };
  rendu.setAnimationLoop((t: number) => {
    if (!fixe) image(Math.min(0.1, (t - avant) / 1000));
    avant = t;
  });
  if (import.meta.env.DEV) Object.assign(window, { galerie: { montrer, foule, camera, orbite, etat, moto, rendu, image, figer: () => (fixe = true) } });
}

lancer().catch((e: unknown) => {
  console.error(e);
  document.querySelector('#etat')!.textContent = 'Les personnages n’ont pas pu être chargés. Recharge la page.';
});
