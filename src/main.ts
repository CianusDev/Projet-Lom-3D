import * as THREE from 'three';
import './interface/style.css';
import { CameraJeu } from './camera';
import { RenduTrafic } from './circulation/rendu';
import { SonsTrafic } from './circulation/sons';
import { affluence, GABARITS, Trafic } from './circulation/trafic';
import { Pilotage } from './commandes';
import { Carte } from './interface/carte';
import { Courses } from './courses';
import { Avatar } from './joueur/avatar';
import { Joueur, PORTEE_MOTO } from './joueur/joueur';
import { vitessePieton } from './joueur/pieton';
import { Ambiance } from './monde/ambiance';
import { TEMPS } from './monde/materiaux';
import { creerMonde } from './monde/rue';
import { textureOmbre } from './monde/textures';
import { hauteurEn, rueEn, solEn } from './monde/plan';
import { ModeleMoto } from './moto/modele';
import { MOTO, type EtatMoto } from './moto/physique';
import { Traces } from './moto/traces';
import { Personnages, type Danger } from './personnages';
import { Poussiere } from './moto/poussiere';
import { SonMoto } from './son';
import { SonsRue } from './sonsRue';
import { Qualite, type Niveau } from './qualite';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const PAS = 1 / 120;
const VEHICULES: Record<Niveau, number> = { bas: 14, moyen: 26, eleve: 38 };
const IMMOBILE = { gaz: 0, frein: 0, direction: 0 };

function lancer(): void {
  const rendu = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('jeu'), antialias: true, powerPreference: 'high-performance' });
  rendu.shadowMap.enabled = true;
  rendu.shadowMap.type = THREE.PCFShadowMap;
  rendu.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const monde = creerMonde(scene, rendu);
  const ambiance = new Ambiance(scene, rendu);
  const modele = new ModeleMoto();
  const personnages = new Personnages(scene);
  const poussiere = new Poussiere();
  const camera = new CameraJeu();
  const joueur = new Joueur();
  const avatar = new Avatar();
  const trafic = new Trafic();
  const renduTrafic = new RenduTrafic(scene);
  const traces = new Traces();
  const carte = new Carte($<HTMLCanvasElement>('radar'), $<HTMLDialogElement>('carte'), $<HTMLCanvasElement>('plan'), $('effacer'), $('plus'), $('moins'));
  const balise = creerBalise();
  scene.add(modele.racine, poussiere.points, traces.objet, balise);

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
  const qualite = new Qualite(rendu, ambiance.soleil, (n, lampes) => {
    ambiance.reglerLampes(lampes);
    personnages.regler(n);
    boutonsQualite.forEach((b) => (b.checked = b.value === n));
    ombre.material.opacity = n === 'bas' ? 1 : 0.6;
    redimensionner();
  });
  addEventListener('resize', redimensionner);
  boutonsQualite.forEach((b) => b.addEventListener('change', () => {
    qualite.choisir(b.value as Niveau);
    b.blur();
  }));

  personnages.charger(modele).catch((erreur: unknown) => console.warn('Jeu lancé sans personnages', erreur));

  // Le voisinage immédiat est construit avant l'accueil, le reste en roulant.
  camera.objet.far = 2200;
  monde.troncons.avancer(joueur.moto.x, joueur.moto.z, 900);
  let avant = { ...joueur.moto };
  const image = { ...joueur.moto };
  const pied = { x: 0, z: 0 };
  const recommencer = () => {
    courses.recommencer();
    joueur.recommencer(ambiance.mouille);
    avant = { ...joueur.moto };
    camera.replacer(joueur.moto.cap);
  };
  const changerVue = () => {
    camera.vue = camera.vue === 'poursuite' ? 'conducteur' : 'poursuite';
    modele.tete.visible = camera.vue === 'poursuite';
  };
  // Le navigateur n'autorise le son qu'après un geste : tout est créé au clic de départ.
  let audio: AudioContext | null = null;
  let son: SonMoto | null = null;
  let rue: SonsRue | null = null;
  let sonsTrafic: SonsTrafic | null = null;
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
  const curseurHeure = $<HTMLInputElement>('heure');
  const casePluie = $<HTMLInputElement>('pluie');
  const caseDefile = $<HTMLInputElement>('defile');
  curseurHeure.addEventListener('input', () => (ambiance.heure = Number(curseurHeure.value)));
  curseurHeure.addEventListener('change', () => curseurHeure.blur());
  const basculerPluie = () => (ambiance.ilPleut = casePluie.checked);
  casePluie.addEventListener('change', () => {
    basculerPluie();
    casePluie.blur();
  });
  caseDefile.addEventListener('change', () => {
    ambiance.defile = caseDefile.checked;
    caseDefile.blur();
  });
  const agir = () => {
    // Sans personnage chargé, il n'y aurait personne à voir marcher.
    if (!personnages.foule) return;
    if (courses.occupee) { if (joueur.vitesse < 1) courses.demanderAbandon(); } else joueur.agir();
  };
  const basculerCarte = () => {
    pilotage.relacher();
    carte.basculer();
  };
  $('agir').addEventListener('click', () => {
    agir();
    $('agir').blur();
  });
  for (const id of ['ouvrir-carte', 'fermer']) $(id).addEventListener('click', basculerCarte);
  const pilotage = new Pilotage({ KeyP: () => {
    casePluie.checked = !casePluie.checked;
    basculerPluie();
  }, KeyT: () => (ambiance.heure = (ambiance.heure + 1) % 24), KeyR: recommencer, KeyC: changerVue, KeyM: basculerSon, KeyG: basculerCarte, KeyF: agir, Enter: agir,
    Digit1: () => courses.choisir(courses.course.contre === null ? 0 : 3), Digit2: () => courses.choisir(1), Digit3: () => courses.choisir(2), KeyX: () => courses.choisir(4) }, (actif) => {
    if (joueur.enSelle || !actif) son?.klaxon(actif);
  }, () => joueur.sauter());
  pilotage.brancherRegard($('jeu'), (dx, dy) => camera.regarder(dx, dy));
  pilotage.brancherTactile($('direction'), $('curseur'), $('gaz'), $('frein'), $('klaxon'));
  $('vue').addEventListener('click', changerVue);
  $('replacer').addEventListener('click', recommencer);
  for (const id of ['vue', 'replacer']) $(id).addEventListener('click', () => $(id).blur());
  $('demarrer').addEventListener('click', () => {
    document.body.classList.add('en-jeu');
    $('accueil').inert = true;
    pilotage.actif = true;
    camera.replacer(joueur.moto.cap);
    try {
      audio = new AudioContext();
      son = new SonMoto(audio);
      rue = new SonsRue(audio, son.sortie);
      void rue.charger();
      sonsTrafic = new SonsTrafic(audio, son.tamponMoteur, son.sortie);
      reglerSon();
    } catch (erreur) {
      console.warn('Jeu lancé sans son', erreur);
    }
  });
  document.addEventListener('visibilitychange', () => {
    void (document.hidden ? audio?.suspend() : audio?.resume());
  });
  // Les boutons tactiles apparaissent dès le premier contact, même sur un ordinateur à écran tactile.
  addEventListener('pointerdown', (e) => {
    // Pas sur l'accueil : le bouton se déplacerait sous le doigt pendant l'appui.
    if (pilotage.actif) document.body.classList.toggle('tactile', e.pointerType === 'touch');
  });
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('tactile');

  const vitesse = $('vitesse');
  const arc = $('arc');
  const fluidite = $('fluidite');
  const horloge = $('horloge');
  const rueAffichee = $('rue');
  let precedent = performance.now();
  let reserve = 0;
  let affiche = 0;
  let depuisCarte = 1;
  const regard = new THREE.Vector3();
  const actions = { moto: 'Descendre', arret: 'Rester', approche: 'Annuler', pied: 'Monter', montee: '', descente: '' };
  const agirBouton = $('agir');
  let finAnnonce = 0;
  const annoncer = (texte: string, detail = '') => {
    $('annonce-titre').textContent = texte;
    $('annonce-detail').textContent = detail;
    finAnnonce = performance.now() + (detail ? 4200 : 2600);
  };
  const courses = new Courses(personnages, carte, annoncer);

  rendu.setAnimationLoop((maintenant: number) => {
    const reel = Math.max(0, (maintenant - precedent) / 1000);
    precedent = maintenant;
    const dt = Math.min(reel, 0.1);
    if (reel < 0.5) qualite.mesurer(reel);
    const etat = joueur.moto;
    pilotage.aPied = !joueur.enSelle;
    const commandes = joueur.enSelle && !courses.immobile ? pilotage.lire() : { ...IMMOBILE };
    // À deux, la moto relance moins fort.
    if (courses.occupee) commandes.gaz *= 0.85;
    const marche = pilotage.lirePied();

    // Circulation : une étape par image suffit, chaque véhicule prévoit sa trajectoire.
    const place = { x: joueur.x, z: joueur.z };
    const gens = personnages.autour(place.x, place.z, 90);
    camera.objet.getWorldDirection(regard);
    const oeil = camera.objet.position;
    const champ = Math.cos(Math.min(1.5, Math.atan(Math.tan((camera.objet.fov * Math.PI) / 360) * camera.objet.aspect) + 0.15));
    trafic.avancer(Math.min(dt, 0.06), Math.round(VEHICULES[qualite.niveau] * affluence(ambiance.heure, ambiance.pluie)), place, [...joueur.obstacles(), ...gens],
      (x, z) => (x - oeil.x) * regard.x + (z - oeil.z) * regard.z > champ * Math.hypot(x - oeil.x, z - oeil.z) * Math.hypot(regard.x, regard.z));

    const disques = trafic.vehicules.filter((v) => Math.hypot(v.x - place.x, v.z - place.z) < 14).flatMap((v) => v.disques);
    if (!joueur.enSelle) for (const g of gens) if (Math.hypot(g.x - place.x, g.z - place.z) < 4) disques.push(g);

    etat.mouille = ambiance.mouille;
    reserve += dt;
    let chocImage = 0;
    const avantPied = { x: joueur.pieton.x, z: joueur.pieton.z };
    while (reserve >= PAS) {
      Object.assign(avant, etat);
      avantPied.x = joueur.pieton.x;
      avantPied.z = joueur.pieton.z;
      joueur.avancer(PAS, commandes, marche, camera.direction, disques);
      let choc = joueur.enSelle ? etat.choc : 0;
      for (const c of joueur.chocs) {
        choc = Math.max(choc, c.force);
        if (c.disque.de) trafic.heurter(c.disque.de, c.nx, c.nz);
      }
      chocImage = Math.max(chocImage, choc);
      if (choc > 1.5) {
        camera.choc(choc);
        son?.choc(choc);
      }
      reserve -= PAS;
    }
    interpoler(image, avant, etat, reserve / PAS);
    // Un saut de position, au moment de descendre, ne s'interpole pas.
    const suite = Math.hypot(joueur.pieton.x - avantPied.x, joueur.pieton.z - avantPied.z) < 0.3 ? reserve / PAS : 1;
    pied.x = avantPied.x + (joueur.pieton.x - avantPied.x) * suite;
    pied.z = avantPied.z + (joueur.pieton.z - avantPied.z) * suite;

    const d = MOTO.empattement / 2;
    const fx = Math.sin(image.cap) * d;
    const fz = Math.cos(image.cap) * d;
    const freinage = joueur.mode === 'arret' ? 1 : commandes.frein;
    const glisse = joueur.enSelle && freinage > 0.8 && image.vitesse > 3.5 && image.acceleration < -3;
    if (son) son.coupe = !joueur.enSelle;
    son?.avancer(etat, commandes.gaz, dt, ambiance.pluie, glisse ? Math.min(1, image.vitesse / 9) : 0);
    traces.avancer(image.x + fx, image.z + fz, glisse && image.sol.nom !== 'terre');
    modele.occupee = joueur.enSelle;
    modele.poser(image, hauteurEn(image.x - fx, image.z - fz), hauteurEn(image.x + fx, image.z + fz), freinage, ambiance.nuit, dt);
    poussiere.avancer(ambiance.mouille, 1 - ambiance.nuit, dt, image.x, image.z, image.cap, image.vitesse, image.sol.nom === 'terre', rendu.domElement.height * 0.9);
    ombre.position.set(image.x, 0.02, image.z);
    ombre.rotation.y = image.cap;

    // Tout ce qui suit le joueur : sa moto, ou lui-même à pied.
    const p = joueur.pieton;
    const sujet: Danger = joueur.enSelle || joueur.enTransition
      ? { x: image.x, z: image.z, cap: image.cap, vitesse: image.vitesse, demi: 1.15 }
      : { x: pied.x, z: pied.z, cap: p.cap, vitesse: vitessePieton(p), demi: 0.6 };
    // Seulement les carrosseries : une moto ne cache presque rien.
    camera.obstacles = joueur.enSelle ? [] : disques.filter((o) => o.r > 0.7);
    if (!pilotage.actif) presenter(camera.objet, image, maintenant / 1000);
    else if (joueur.enSelle) camera.suivreMoto(image, dt);
    else camera.suivrePied({ ...sujet, y: joueur.enTransition ? 0 : p.y * 0.6 }, dt);

    const dangers: Danger[] = [sujet];
    for (const v of trafic.vehicules) if (Math.hypot(v.x - sujet.x, v.z - sujet.z) < 60) dangers.push({ x: v.x, z: v.z, cap: v.cap, vitesse: v.vitesse, demi: GABARITS[v.sorte].largeur / 2 + 0.5 });
    renduTrafic.poser(trafic.vehicules, personnages.foule, camera.objet.position, ambiance.nuit);
    if (personnages.foule) avatar.poser(personnages.foule, joueur, pied.x, pied.z, dt, (force) => son?.pas(force, solEn(pied.x, pied.z).nom === 'terre'));
    courses.avancer(dt, personnages.foule, joueur, image, modele.assise, chocImage, disques);
    personnages.avancer(dt, camera.objet, sujet, ambiance.heure, ambiance.pluie, dangers, joueur.enSelle);
    if (rue) rue.marchandDeGlaces = personnages.glacier;
    rue?.avancer(camera.objet, ambiance.heure, ambiance.pluie, dt);
    sonsTrafic?.avancer(trafic.vehicules, sujet.x, sujet.z, dt);
    for (const k of trafic.klaxons) if (Math.hypot(k.x - sujet.x, k.z - sujet.z) < 80) sonsTrafic?.klaxonner(k.x, k.z, k.sorte);
    trafic.klaxons.length = 0;
    // L'ombre couvre surtout ce qui est devant la caméra.
    const portee = pilotage.actif ? (joueur.enSelle ? 16 : 13) : 6;
    const vers = pilotage.actif ? camera.direction : image.cap;
    ambiance.avancer(dt, camera.objet, sujet.x, sujet.z, { x: sujet.x - Math.sin(vers) * portee, z: sujet.z - Math.cos(vers) * portee });
    monde.troncons.avancer(sujet.x, sujet.z);
    monde.animaux.avancer(dt, sujet, dangers, ambiance.nuit);
    monde.lueurs.opacity = ambiance.nuit * 0.75;
    monde.lueurs.visible = ambiance.nuit > 0.01;
    monde.eau.opacity = Math.min(0.92, ambiance.mouille * 1.4);
    monde.eau.visible = ambiance.mouille > 0.01;

    depuisCarte += dt;
    if (pilotage.actif && depuisCarte > 1 / 30) {
      if (carte.avancer({ x: sujet.x, z: sujet.z, cap: sujet.cap, vue: camera.direction, vitesse: Math.abs(sujet.vitesse), moto: joueur.enSelle ? null : etat }, depuisCarte)) annoncer('Tu es arrivé');
      depuisCarte = 0;
    }
    balise.visible = !!carte.destination;
    if (carte.destination) {
      balise.position.set(carte.destination.x, 0, carte.destination.z);
      balise.material.opacity = 0.4 + 0.12 * Math.sin(maintenant / 260);
    }

    affiche += dt;
    if (affiche > 0.1) {
      affiche = 0;
      document.body.classList.toggle('a-pied', !joueur.enSelle);
      // Descendre n'est proposé qu'à l'arrêt ; en roulant, la touche F freine d'abord.
      const possible = !!personnages.foule && (joueur.mode === 'moto' ? Math.abs(image.vitesse) < 1 : joueur.mode === 'pied' ? joueur.distanceMoto < PORTEE_MOTO : !joueur.enTransition);
      const action = courses.occupee ? 'Déposer ici' : actions[joueur.mode];
      agirBouton.hidden = !possible || courses.immobile;
      if (possible && agirBouton.dataset.texte !== action) $('agir-texte').textContent = agirBouton.dataset.texte = action;
      if (finAnnonce && maintenant > finAnnonce) { $('annonce-titre').textContent = $('annonce-detail').textContent = ''; finAnnonce = 0; }
      const kmh = Math.abs(image.vitesse * 3.6);
      vitesse.textContent = String(Math.round(kmh));
      arc.style.strokeDashoffset = String(100 - Math.min(100, (kmh / 80) * 100));
      const h = Math.floor(ambiance.heure);
      horloge.textContent = `${h} h ${String(Math.floor((ambiance.heure - h) * 60)).padStart(2, '0')}`;
      if (document.activeElement !== curseurHeure) curseurHeure.value = String(ambiance.heure);
      const ici = rueEn(sujet.x, sujet.z);
      if (ici && ici !== rueAffichee.textContent) rueAffichee.textContent = ici;
      fluidite.textContent = `${qualite.ips} images/s`;
    }
    rendu.render(scene, camera.objet);
  });

  if (import.meta.env.DEV) Object.assign(window, { lome: { courses, joueur, trafic, renduTrafic, carte, rendu, scene, camera, qualite, ambiance, TEMPS, pilotage, personnages, monde } });
}

function interpoler(sortie: EtatMoto, a: EtatMoto, b: EtatMoto, t: number): void {
  Object.assign(sortie, b);
  // Le cap n'est jamais ramené entre -π et π, donc une interpolation simple suffit.
  for (const k of ['x', 'z', 'cap', 'inclinaison', 'avant', 'arriere', 'courbure', 'direction'] as const) sortie[k] = a[k] + (b[k] - a[k]) * t;
}

/** Colonne de lumière à la destination choisie sur la carte. */
function creerBalise(): THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial> {
  const g = new THREE.CylinderGeometry(1.5, 1.5, 9, 28, 1, true).translate(0, 4.5, 0);
  const p = g.attributes.position!;
  // Blanc au pied, transparent en haut.
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => [1, 1, 1, p.getY(i) > 1 ? 0 : 1]).flat(), 4));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x3f9bff, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
}

/** Plan d'accueil : la caméra dérive lentement à côté de la moto à l'arrêt. */
function presenter(c: THREE.PerspectiveCamera, e: EtatMoto, t: number): void {
  const a = e.cap + 0.62 + Math.sin(t * 0.18) * 0.22;
  const d = c.aspect < 1 ? 4.6 : 3.7;
  const cote = c.aspect < 1 ? 0 : 0.9;
  c.position.set(e.x + Math.sin(a) * d, 1.15, e.z + Math.cos(a) * d);
  c.lookAt(e.x - Math.cos(a) * cote, c.aspect < 1 ? -0.35 : 0.95, e.z + Math.sin(a) * cote);
  c.fov = 48;
  c.updateProjectionMatrix();
}

try {
  lancer();
  $<HTMLButtonElement>('demarrer').disabled = false;
  $('demarrer').textContent = 'Prendre la moto';
} catch (erreur) {
  console.error(erreur);
  $('panne').hidden = false;
  $('demarrer').hidden = true;
}
