/** Toutes les textures sont dessinées par le code : rien à télécharger, aucun droit à vérifier. */
import * as THREE from 'three';
import { choisir, hasard, toile } from '../outils';

function grain(c: CanvasRenderingContext2D, l: number, h: number, force: number, graine: number): void {
  const r = hasard(graine);
  const img = c.getImageData(0, 0, l, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const d = (r() - 0.5) * force;
    img.data[i]! += d;
    img.data[i + 1]! += d;
    img.data[i + 2]! += d;
  }
  c.putImageData(img, 0, 0);
}

/** Tache douce répétée sur les bords, pour que le motif se raccorde. */
function tache(c: CanvasRenderingContext2D, t: number, x: number, y: number, r: number, couleur: string): void {
  for (const dx of [-t, 0, t]) for (const dy of [-t, 0, t]) {
    if (x + dx + r < 0 || x + dx - r > t || y + dy + r < 0 || y + dy - r > t) continue;
    const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
    g.addColorStop(0, couleur);
    g.addColorStop(1, couleur.replace(/[\d.]+\)$/, '0)'));
    c.fillStyle = g;
    c.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r);
  }
}

export function texturePaves(): THREE.CanvasTexture {
  return toile(1024, 1024, (c) => {
    const r = hasard(11);
    c.fillStyle = '#6f6253';
    c.fillRect(0, 0, 1024, 1024);
    // Pavés de 20 x 10 cm en quinconce ; le motif couvre 2 m.
    const l = 102.4, h = 51.2;
    for (let j = 0; j < 20; j++) for (let i = -1; i < 10; i++) {
      const decale = j % 2 ? l / 2 : 0;
      const g = 138 + hasard(j * 100 + ((i + 10) % 10))() * 34;
      const chaud = r() * 6;
      const x = i * l + decale, y = j * h;
      c.fillStyle = `rgb(${g + 8 + chaud},${g},${g - 13 - chaud})`;
      c.beginPath();
      c.roundRect(x + 3, y + 3, l - 6, h - 6, 7);
      c.fill();
      c.fillStyle = 'rgba(255,245,225,.16)';
      c.fillRect(x + 8, y + 4, l - 16, 3);
      c.fillStyle = 'rgba(40,25,10,.2)';
      c.fillRect(x + 8, y + h - 8, l - 16, 3);
    }
    grain(c, 1024, 1024, 26, 3);
  }, true);
}

export function textureSable(): THREE.CanvasTexture {
  return toile(512, 512, (c) => {
    const r = hasard(5);
    c.fillStyle = '#b98f63';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 90; i++) {
      tache(c, 512, r() * 512, r() * 512, 20 + r() * 70, choisir(r, ['rgba(150,98,58,.22)', 'rgba(222,190,146,.22)', 'rgba(170,105,62,.18)']));
    }
    for (let i = 0; i < 500; i++) {
      c.fillStyle = choisir(r, ['rgba(90,60,38,.4)', 'rgba(235,215,185,.45)', 'rgba(120,85,60,.4)']);
      c.beginPath();
      c.arc(r() * 512, r() * 512, 0.6 + r() * 1.6, 0, 7);
      c.fill();
    }
    grain(c, 512, 512, 30, 4);
  }, true);
}

export function textureTrou(): THREE.CanvasTexture {
  return toile(256, 256, (c) => {
    const r = hasard(41);
    const contour = (k: number) => {
      c.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * 2 * Math.PI;
        const ra = 112 * k * (1 + 0.07 * Math.sin(3 * a + 1) + 0.05 * Math.sin(7 * a));
        c.lineTo(128 + ra * Math.cos(a), 128 + ra * Math.sin(a));
      }
      c.closePath();
    };
    contour(1);
    c.fillStyle = 'rgba(66,46,30,.55)';
    c.fill();
    contour(0.93);
    c.save();
    c.clip();
    // Fond de terre, ombre du bord côté soleil et bord opposé éclairé : le trou paraît creux.
    const g = c.createLinearGradient(40, 230, 215, 25);
    g.addColorStop(0, '#3d2a1b');
    g.addColorStop(0.35, '#7a5638');
    g.addColorStop(0.8, '#a67a50');
    g.addColorStop(1, '#d0a877');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 70; i++) {
      c.fillStyle = choisir(r, ['rgba(50,34,22,.5)', 'rgba(200,170,130,.5)', 'rgba(130,120,108,.7)']);
      c.beginPath();
      c.arc(r() * 256, r() * 256, 1 + r() * 5, 0, 7);
      c.fill();
    }
    c.restore();
  });
}

/** Enduit de façade : presque blanc, multiplié par la couleur de chaque mur. */
export function textureEnduit(): THREE.CanvasTexture {
  return toile(1024, 1024, (c) => {
    const r = hasard(51);
    c.fillStyle = '#f1eee8';
    c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 90; i++) tache(c, 1024, r() * 1024, r() * 1024, 20 + r() * 110, choisir(r, ['rgba(120,100,80,.07)', 'rgba(255,252,244,.16)', 'rgba(140,125,110,.06)']));
    // Fines coulures laissées par la pluie, aux bords fondus.
    for (let i = 0; i < 150; i++) {
      const x = r() * 1000 + 12, y = r() * 700, h = 50 + r() * 260, l = 1 + r() * 5;
      for (const [k, a] of [[2.4, 0.025], [1.4, 0.04], [0.6, 0.05]] as const) {
        const g = c.createLinearGradient(0, y, 0, y + h);
        g.addColorStop(0, `rgba(74,62,50,0)`);
        g.addColorStop(0.12, `rgba(74,62,50,${a})`);
        g.addColorStop(1, 'rgba(74,62,50,0)');
        c.fillStyle = g;
        c.fillRect(x - l * k, y, 2 * l * k, h);
      }
    }
    // Éclats de peinture et fissures.
    for (let i = 0; i < 46; i++) {
      c.fillStyle = choisir(r, ['rgba(120,112,102,.35)', 'rgba(150,120,92,.28)']);
      const x = r() * 1024, y = r() * 1024;
      c.beginPath();
      for (let k = 0; k < 7; k++) c.lineTo(x + Math.cos(k * 0.9) * (2 + r() * 9), y + Math.sin(k * 0.9) * (2 + r() * 7));
      c.fill();
    }
    c.strokeStyle = 'rgba(70,60,50,.3)';
    for (let i = 0; i < 9; i++) {
      let x = r() * 1024, y = r() * 1024;
      c.lineWidth = 0.7 + r() * 0.8;
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 10; k++) c.lineTo((x += (r() - 0.5) * 26), (y += r() * 24));
      c.stroke();
    }
    grain(c, 1024, 1024, 16, 6);
  }, true);
}

/** Enseignes inventées, dans l'esprit des enseignes peintes à la main. La première est réservée au marché. */
const ENSEIGNES: [string, string][] = [
  ['Grand Marché de Lomé', 'Adawlato'], ['Quincaillerie La Grâce', 'Fer · Ciment · Peinture'], ['Akofa Couture', 'Dames & Messieurs'],
  ['Coiffure Dieu Merci', 'Tresses · Mèches · Soins'], ['Chez Tanti Afi', 'Ici bon riz, pâte, sauce'], ['Boutique Espoir', 'Alimentation générale'],
  ['Mécanique Moto Kossi', 'Vulcanisation · Vidange'], ['Pagnes Élégance', 'Gros et détail'], ['Télé Service Mawuli', 'Réparation · Accessoires'],
  ['Pharma Santé Plus', 'Dépôt et conseils'], ['Menuiserie Le Rabot', 'Lits · Portes · Salons'], ['Cafétéria du Carrefour', 'Café · Omelette · Spaghetti'],
  ['Studio Photo Lumière', 'Identité · Mariage · Baptême'], ['Wax & Bazin Chez Dédé', 'Tissus de fête'], ['Mèches Belle Reine', 'Perruques · Cosmétiques'],
  ['Chaussures Le Pas Sûr', 'Homme · Femme · Enfant'], ['Alimentation La Paix', 'Boissons fraîches'], ['Sacs et Valises Yao', 'Voyage · École'],
  ['Friperie Bon Choix', 'Arrivage chaque semaine'], ['Électro Vision', 'Ventilateurs · Radios · Lampes'], ['Bijouterie Sika', 'Or · Argent · Perles'],
  ['Ustensiles Maman Ama', 'Marmites · Bassines · Plats'], ['Librairie du Savoir', 'Cahiers · Livres · Photocopie'], ['Restaurant Le Baobab', 'Fufu · Akoumé · Poisson braisé'],
  ['Pressing Net & Blanc', 'Lavage · Repassage'], ['Cyber Horizon', 'Internet · Impression · Saisie'], ['Vitrerie Clair Jour', 'Miroirs · Alu · Cadres'],
  ['Plomberie Eau Vive', 'Tuyaux · Robinets · WC'], ['Bar Le Repos', 'Bien frais, bien servi'], ['Soudure Le Forgeron', 'Portails · Grilles · Antivols'],
  ['Auto-École La Prudence', 'Code et conduite'], ['Cordonnerie Koffi', 'Réparation minute'], ['Boulangerie Bon Matin', 'Pain chaud · Gâteaux'],
  ['Pièces Autos Sans Souci', 'Neuf et occasion'], ['Tapisserie Royale', 'Rideaux · Fauteuils'], ['Dépôt Ciment Le Roc', 'Livraison rapide'],
  ['Salon Chez Afi Star', 'Manucure · Coiffure · Maquillage'], ['Horlogerie Le Temps', 'Montres · Piles · Bracelets'], ['Poissonnerie La Marée', 'Frais · Fumé · Congelé'],
  ['Maison du Matelas', 'Mousse et ressorts'], ['Optique Bon Œil', 'Lunettes · Verres'], ['Imprimerie du Golfe', 'Cartes · Affiches · Tampons'],
  ['Moulin Miawoé', 'Maïs · Piment · Manioc'], ['Atelier Froid Polaire', 'Frigos · Climatiseurs'], ['Peinture Arc-en-Ciel', 'Bâtiment et auto'],
  ['Buvette La Détente', 'Grillades le soir'], ['Tôles et Pointes Edem', 'Toiture · Charpente'], ['Cosmétiques Beauté Noire', 'Savons · Laits · Parfums'],
];
export const NB_ENSEIGNES = ENSEIGNES.length;
const DUOS: [string, string][] = [
  ['#0f6b4a', '#ffd640'], ['#f4c534', '#8c1d18'], ['#1f6f5c', '#fff3d6'], ['#d8437a', '#fffbe9'], ['#c9321f', '#ffe45c'], ['#1d4f9e', '#ffffff'], ['#f2f0e6', '#b3261e'],
  ['#6b2a7a', '#ffd95a'], ['#ffffff', '#0b7a3b'], ['#8a5a2b', '#fff0cf'], ['#ef7d1a', '#2b1408'], ['#223a70', '#ffd23f'], ['#2a1a2e', '#ff9ec4'], ['#e9e2d0', '#1d3f73'],
  ['#2c7a8c', '#fff5d8'], ['#fff7e0', '#c04a12'], ['#142b52', '#7fe0ff'], ['#5a1616', '#f6cf6a'], ['#6fae3a', '#17320c'], ['#fbe36a', '#1c4a2c'], ['#3b2415', '#ffc46b'],
];
/** Petits panneaux carrés : chevalets, affiches de mur, enseignes en drapeau. Textes et marques inventés. */
const PANNEAUX: [string, string, string, string, string][] = [
  ['ESSENCE', 'ici', 'goutte', '#fff4d6', '#b3261e'], ['CRÉDIT', 'recharge · transfert', 'telephone', '#ffd21f', '#123a7a'], ['COIFFURE', 'hommes', 'tete', '#8fd0ea', '#1a2338'],
  ['EAU FRAÎCHE', 'sachets · glace', 'goutte', '#1f78c8', '#ffffff'], ['PHOTOCOPIE', 'plastification', 'feuille', '#ffffff', '#b3261e'], ['VULCA', 'gonflage pneus', 'roue', '#f2f0e6', '#1c1c1c'],
  ['RIZ', 'pâte · haricots', 'assiette', '#f6d9a0', '#7a2114'], ['COUTURE', 'retouches', 'ciseaux', '#f7c6d9', '#5b1a4a'],
  ['MIAWOÉ CASH', 'dépôt · retrait', 'telephone', '#0d8a4f', '#ffffff'], ['À LOUER', 'chambre · boutique', 'maison', '#ffffff', '#1d4f9e'], ['CAFÉ', 'pain · omelette', 'tasse', '#5a2f1a', '#ffe6bd'],
  ['LAVAGE', 'motos · autos', 'roue', '#2a9fc9', '#ffffff'], ['SOLEIL COLA', 'bien glacé !', 'bouteille', '#d6231c', '#ffffff'], ['TAILLEUR', 'chemises · pagnes', 'ciseaux', '#fbe36a', '#1c4a2c'],
  ['BIÈRE LAGUNE', 'la fraîcheur', 'bouteille', '#0f4f3a', '#ffd640'], ['RADIO GOLFE FM', '98.8', 'onde', '#2b1b5a', '#ffb43a'],
];
export const NB_PANNEAUX = PANNEAUX.length;
const COLS = 3, RANGS = NB_ENSEIGNES / COLS, PART = 0.75;

/** Cadre un panneau long sur l'enseigne `i` de la planche. */
export function uvEnseigne(uv: THREE.BufferAttribute, i: number): void {
  for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % COLS) + uv.getX(k)) / COLS, 1 - ((Math.floor(i / COLS) + 1 - uv.getY(k)) / RANGS) * PART);
}
/** Cadre un carré sur le petit panneau `i`, rangés sur huit colonnes en bas de la planche. */
export function uvPanneau(uv: THREE.BufferAttribute, i: number): void {
  for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % 8) + uv.getX(k)) / 8, (1 - PART) * (1 - (Math.floor(i / 8) + 1 - uv.getY(k)) / 2));
}

function dessin(c: CanvasRenderingContext2D, nom: string, x: number, y: number, t: number): void {
  c.save();
  c.translate(x, y);
  c.scale(t / 100, t / 100);
  c.lineWidth = 11;
  c.lineCap = 'round';
  c.strokeStyle = c.fillStyle;
  const rond = (a: number, b: number, r: number, plein = false) => {
    c.beginPath();
    c.arc(a, b, r, 0, 7);
    if (plein) c.fill();
    else c.stroke();
  };
  const trait = (...p: number[]) => {
    c.beginPath();
    for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
    c.stroke();
  };
  if (nom === 'roue') { rond(0, 0, 42); rond(0, 0, 15); for (let a = 0; a < 6; a++) trait(Math.cos(a) * 15, Math.sin(a) * 15, Math.cos(a) * 40, Math.sin(a) * 40); }
  else if (nom === 'telephone') { c.fillRect(-26, -48, 52, 96); c.globalAlpha = 0.35; c.fillStyle = '#fff'; c.fillRect(-20, -36, 40, 62); }
  else if (nom === 'goutte') { c.beginPath(); c.moveTo(0, -50); c.quadraticCurveTo(44, 8, 30, 28); c.arc(0, 18, 33, 0.3, Math.PI - 0.3); c.quadraticCurveTo(-44, 8, 0, -50); c.fill(); }
  else if (nom === 'tete') { rond(0, 6, 34, true); c.fillRect(-14, 34, 28, 18); c.beginPath(); c.arc(0, -8, 40, Math.PI, 0); c.fill(); }
  else if (nom === 'feuille') { c.strokeRect(-32, -44, 64, 88); for (const v of [-20, 0, 20]) trait(-16, v, 16, v); }
  else if (nom === 'assiette') { rond(0, 0, 44); rond(0, 0, 24, true); }
  else if (nom === 'ciseaux') { rond(-22, 32, 15); rond(22, 32, 15); trait(-14, 20, 20, -46); trait(14, 20, -20, -46); }
  else if (nom === 'maison') { trait(-44, 0, 0, -42, 44, 0); c.strokeRect(-30, 0, 60, 44); }
  else if (nom === 'tasse') { c.fillRect(-34, -16, 56, 46); rond(28, 6, 14); trait(-16, -30, -10, -46); trait(6, -30, 12, -46); }
  else if (nom === 'bouteille') { c.fillRect(-18, -12, 36, 60); c.fillRect(-8, -48, 16, 40); }
  else for (const q of [14, 28, 42]) { c.beginPath(); c.arc(-24, 0, q, -0.8, 0.8); c.stroke(); }
  c.restore();
}

export function textureEnseignes(): THREE.CanvasTexture {
  const T = 2048, l = T / COLS, h = (T * PART) / RANGS;
  return toile(T, T, (c) => {
    const r = hasard(61);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const usure = (x: number, y: number, lx: number, ly: number, n: number) => {
      for (let k = 0; k < n; k++) {
        c.fillStyle = `rgba(95,65,40,${r() * 0.17})`;
        c.fillRect(x + r() * lx * 0.9, y + r() * (ly - 5), r() * lx * 0.1, 1 + r() * 4);
      }
    };
    const polices = ['900 %px "Arial Narrow", "Roboto Condensed", Impact, sans-serif', 'italic 800 %px Georgia, "Noto Serif", serif', '800 %px Verdana, "DejaVu Sans", sans-serif', '900 %px Impact, "Arial Black", sans-serif'];
    ENSEIGNES.forEach(([nom, detail], i) => {
      const x = (i % COLS) * l, y = Math.floor(i / COLS) * h;
      let [fond, encre] = DUOS[(i * 5) % DUOS.length]!;
      if (i === 0) [fond, encre] = DUOS[0]!;
      const style = i === 0 ? 0 : i % 5;
      if (style === 4) [fond, encre] = [encre, fond];
      c.save();
      c.beginPath();
      c.rect(x, y, l, h);
      c.clip();
      c.fillStyle = fond;
      c.fillRect(x, y, l, h);
      const milieu = style === 2 ? x + l * 0.57 : x + l / 2;
      const large = style === 2 ? l * 0.78 : l * 0.92;
      if (style === 0) {
        c.strokeStyle = encre;
        c.lineWidth = 4;
        c.strokeRect(x + 8, y + 7, l - 16, h - 14);
      } else if (style === 1) {
        // Bandeau du bas dans la seconde couleur.
        c.fillStyle = encre;
        c.fillRect(x, y + h * 0.66, l, h * 0.34);
      } else if (style === 2) {
        c.fillStyle = encre;
        dessin(c, ['ciseaux', 'roue', 'assiette', 'telephone', 'bouteille', 'maison', 'tasse', 'goutte'][i % 8]!, x + l * 0.085, y + h / 2, h * 0.78);
      } else if (style === 3) {
        c.fillStyle = encre;
        c.globalAlpha = 0.28;
        c.beginPath();
        c.moveTo(x, y + h);
        c.lineTo(x + l * 0.32, y);
        c.lineTo(x, y);
        c.moveTo(x + l, y);
        c.lineTo(x + l * 0.76, y + h);
        c.lineTo(x + l, y + h);
        c.fill();
        c.globalAlpha = 1;
      }
      const texte = i % 3 === 1 ? nom.toUpperCase() : nom;
      let t = 60;
      do c.font = polices[i % 4]!.replace('%', String((t -= 1)));
      while (c.measureText(texte).width > large);
      const haut = y + h * (style === 1 ? 0.36 : 0.4);
      c.fillStyle = 'rgba(0,0,0,.28)';
      c.fillText(texte, milieu + 2, haut + 3);
      c.fillStyle = encre;
      c.fillText(texte, milieu, haut);
      c.font = '700 23px Arial, sans-serif';
      c.fillStyle = style === 1 ? fond : encre;
      c.fillText(detail, milieu, y + h * 0.82);
      usure(x, y, l, h, 18);
      c.restore();
    });
    PANNEAUX.forEach(([titre, detail, icone, fond, encre], i) => {
      const x = (i % 8) * 256, y = T * PART + Math.floor(i / 8) * 256;
      c.save();
      c.beginPath();
      c.rect(x, y, 256, 256);
      c.clip();
      c.fillStyle = fond;
      c.fillRect(x, y, 256, 256);
      c.fillStyle = encre;
      if (i % 3 === 0) c.fillRect(x, y + 196, 256, 60);
      if (i % 3 === 1) {
        c.strokeStyle = encre;
        c.lineWidth = 7;
        c.strokeRect(x + 10, y + 10, 236, 236);
      }
      dessin(c, icone, x + 128, y + 128, 104);
      let t = 56;
      do c.font = `900 ${(t -= 2)}px "Arial Narrow", Impact, sans-serif`;
      while (c.measureText(titre).width > 222);
      c.fillText(titre, x + 128, y + 44);
      c.font = '700 25px Arial, sans-serif';
      if (i % 3 === 0) c.fillStyle = fond;
      c.fillText(detail, x + 128, y + 222);
      usure(x, y, 256, 256, 22);
      c.restore();
    });
  });
}

export function textureBitume(): THREE.CanvasTexture {
  return toile(512, 512, (c) => {
    const r = hasard(37);
    c.fillStyle = '#85807a';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 60; i++) tache(c, 512, r() * 512, r() * 512, 20 + r() * 80, choisir(r, ['rgba(70,66,62,.2)', 'rgba(165,154,140,.2)']));
    for (let i = 0; i < 1600; i++) {
      c.fillStyle = choisir(r, ['rgba(150,144,134,.35)', 'rgba(38,36,34,.4)']);
      c.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2);
    }
    // Fissures et rustines.
    c.strokeStyle = 'rgba(35,32,30,.55)';
    for (let i = 0; i < 5; i++) {
      let x = 60 + r() * 390, y = 60 + r() * 390;
      c.lineWidth = 1 + r() * 1.5;
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 9; k++) c.lineTo((x = Math.min(500, Math.max(12, x + (r() - 0.5) * 60))), (y = Math.min(500, Math.max(12, y + (r() - 0.4) * 44))));
      c.stroke();
    }
    c.fillStyle = 'rgba(48,46,44,.5)';
    c.fillRect(90, 300, 120, 74);
    grain(c, 512, 512, 22, 12);
  }, true);
}

/** Touffe de feuilles à fond transparent. */
export function textureFeuillage(): THREE.CanvasTexture {
  return toile(256, 256, (c) => {
    const r = hasard(71);
    for (let i = 0; i < 130; i++) {
      const a = r() * 7, d = Math.sqrt(r()) * 100;
      c.save();
      c.translate(128 + d * Math.cos(a), 128 + d * Math.sin(a));
      c.rotate(a + (r() - 0.5) * 1.6);
      const v = 90 + r() * 80;
      c.fillStyle = `rgb(${v * 0.62},${v},${v * 0.3})`;
      c.beginPath();
      c.ellipse(0, 0, 21, 6.5, 0, 0, 7);
      c.fill();
      c.strokeStyle = 'rgba(220,235,150,.35)';
      c.beginPath();
      c.moveTo(-18, 0);
      c.lineTo(18, 0);
      c.stroke();
      c.restore();
    }
  });
}

/** Bruit doux qui se raccorde, contrasté entre 0 et 1. */
function bruitDoux(taille: number, graine: number, taches: number, rMin: number, rMax: number): THREE.CanvasTexture {
  const t = toile(taille, taille, (c) => {
    const r = hasard(graine);
    c.fillStyle = '#808080';
    c.fillRect(0, 0, taille, taille);
    for (let i = 0; i < taches; i++) {
      const v = r() < 0.5 ? 255 : 0;
      tache(c, taille, r() * taille, r() * taille, rMin + r() ** 2 * (rMax - rMin), `rgba(${v},${v},${v},.16)`);
    }
  }, true);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
let nuages: THREE.CanvasTexture | null = null;
let flaques: THREE.CanvasTexture | null = null;
export const textureNuages = () => (nuages ??= bruitDoux(512, 81, 1500, 7, 95));
export const textureFlaques = () => (flaques ??= bruitDoux(256, 87, 420, 8, 60));

/** Lumière d'une boutique au sol : forte au pied de la façade, puis diffuse. Fond noir, pour un mélange additif. */
export function textureLueur(): THREE.CanvasTexture {
  return toile(64, 64, (c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, 64, 64);
    c.scale(1, 2);
    const g = c.createRadialGradient(32, 2, 0, 32, 2, 30);
    g.addColorStop(0, 'rgb(170,170,170)');
    g.addColorStop(0.5, 'rgb(60,60,60)');
    g.addColorStop(1, '#000');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 32);
  });
}

/** Tache sombre et floue, pour les ombres de contact. */
export function textureOmbre(): THREE.CanvasTexture {
  return toile(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(24,15,8,.72)');
    g.addColorStop(0.45, 'rgba(24,15,8,.42)');
    g.addColorStop(1, 'rgba(24,15,8,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
}
