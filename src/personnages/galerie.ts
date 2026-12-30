/** Page à part pour regarder les personnages de près, sans lancer le jeu : `npm run dev`, puis /galerie.html. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ModeleMoto } from '../moto/modele';
import { nouvelEtat } from '../moto/physique';
import { Conducteur } from './conducteur';
import { chargerDonnees, chargerPeaux, type NomClip } from './donnees';
import type { NomModele } from './garderobe';
import { Foule } from './foule';

/** Chaque scène tire de nouvelles allures : « Autres personnes » en montre d'autres à l'infini. */
const SCENES: { nom: string; gens: [NomModele, NomClip][]; moto?: boolean }[] = [
  { nom: 'Conducteur', gens: [], moto: true },
  { nom: 'Hommes', gens: [['homme', 'h.marche'], ['homme', 'h.discute'], ['casquette', 'h.rit'], ['homme', 'h.cool'], ['homme', 'h.message'], ['casquette', 'h.flane'], ['homme', 'h.regarde'], ['cadre', 'h.presse']] },
  { nom: 'Femmes', gens: [['jeune', 'f.marche'], ['dame', 'f.discute'], ['jeune', 'f.message'], ['jeune', 'f.cheveux'], ['dame', 'f.lent'], ['jeune', 'f.rit'], ['jeune', 'f.cool'], ['dame', 'f.ecoute']] },
  { nom: 'Marchandes', gens: [['marchande', 'f.vend'], ['marchande', 'f.parle'], ['marchande', 'f.vend'], ['marchande', 'f.attente'], ['marchande', 'f.anime'], ['marchande', 'f.vend']] },
  { nom: 'Porteuses', gens: [['porteuse', 'f.porte'], ['porteuse', 'f.porteAttente'], ['porteuse', 'f.porte'], ['porteuse', 'f.porte'], ['porteuse', 'f.porteAttente'], ['porteuse', 'f.porte']] },
  { nom: 'Mères et enfants', gens: [['mere', 'f.marche'], ['garcon', 'g.court'], ['mere', 'f.attente'], ['ecoliere', 'p.marche'], ['ecolier', 'g.marche'], ['fille', 'p.rit'], ['garcon', 'g.danse']] },
  { nom: 'Anciens', gens: [['ancien', 'h.lent'], ['boubou', 'h.discute'], ['ancien', 'h.attente'], ['aieule', 'f.lent'], ['boubou', 'h.ecoute'], ['aieule', 'f.attente']] },
  { nom: 'Zémidjans', gens: [['conducteur', 'h.attente'], ['conducteur', 'h.discute'], ['conducteur', 'h.court'], ['conducteur', 'h.gratte'], ['conducteur', 'h.saute'], ['conducteur', 'h.telephone']] },
  { nom: 'Vendeur de glaces', gens: [['glacier', 'h.pousse']] },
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
  foule.habiller(await chargerPeaux(640));
  scene.add(foule.racine);
  const moto = new ModeleMoto();
  moto.accueillir(new Conducteur(donnees, foule));
  scene.add(moto.racine);
  const etat = nouvelEtat();
  etat.x = etat.z = 0;
  etat.cap = 0;

  const nav = document.querySelector('#choix')!;
  let fixe = false, actuelle = 0;
  const montrer = (i: number) => {
    const s = SCENES[i]!;
    foule.personnes.length = 0;
    const file = Math.min(4, s.gens.length);
    s.gens.forEach(([modele, clip], k) => {
      const derriere = k >= file, n = derriere ? s.gens.length - file : file;
      foule.ajouter({ modele, clip, tenue: 1 + Math.floor(Math.random() * 1e6), x: ((k % file) - (n - 1) / 2) * -1.05, z: derriere ? 1.5 : 0, cap: 0 });
    });
    moto.racine.visible = !!s.moto;
    const large = Math.max(1.9, file * 1.05 + 0.5);
    const d = Math.max(4.4, large / (2 * Math.tan((16 * Math.PI) / 180) * camera.aspect));
    orbite.target.set(0, s.moto ? 0.95 : 1.02, 0);
    const biais = s.moto || s.gens[0]?.[0] === 'glacier';
    camera.position.set(biais ? -d * 0.72 : -d * 0.12, 1.5, biais ? -d * 0.8 : -d);
    actuelle = i;
    nav.querySelectorAll('button:not(.autres)').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  };
  SCENES.forEach((s, i) => {
    const b = document.createElement('button');
    b.textContent = s.nom;
    b.addEventListener('click', () => montrer(i));
    nav.append(b);
  });
  const autres = document.createElement('button');
  autres.textContent = 'Autres personnes ↻';
  autres.className = 'autres';
  autres.addEventListener('click', () => montrer(actuelle || 1));
  nav.prepend(autres);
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
    if (!fixe) image(Math.max(0, Math.min(0.1, (t - avant) / 1000)));
    avant = t;
  });
  if (import.meta.env.DEV) Object.assign(window, { galerie: { montrer, foule, camera, orbite, etat, moto, rendu, image, figer: () => (fixe = true) } });
}

lancer().catch((e: unknown) => {
  console.error(e);
  document.querySelector('#etat')!.textContent = 'Les personnages n’ont pas pu être chargés. Recharge la page.';
});
