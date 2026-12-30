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

/** Variation large et douce, multipliée au sol pour casser la répétition. */
export function textureUsure(): THREE.CanvasTexture {
  return toile(256, 1024, (c) => {
    const r = hasard(23);
    c.clearRect(0, 0, 256, 1024);
    for (let i = 0; i < 150; i++) {
      const x = r() * 256, y = r() * 1024, ra = 10 + r() * 50;
      const g = c.createRadialGradient(x, y, 0, x, y, ra);
      const k = choisir(r, ['178,132,88', '178,132,88', '70,55,42']);
      g.addColorStop(0, `rgba(${k},${0.12 + r() * 0.22})`);
      g.addColorStop(1, `rgba(${k},0)`);
      c.fillStyle = g;
      c.fillRect(x - ra, y - ra, 2 * ra, 2 * ra);
    }
  });
}

/** Ruban de sable aux bords irréguliers, opaque au centre (u) et répété en longueur (v). */
export function textureBordSable(): THREE.CanvasTexture {
  const t = toile(256, 1024, (c) => {
    const r = hasard(31);
    c.fillStyle = '#b98f63';
    c.fillRect(0, 0, 256, 1024);
    for (let i = 0; i < 260; i++) {
      c.fillStyle = choisir(r, ['rgba(150,98,58,.2)', 'rgba(222,190,146,.2)']);
      c.beginPath();
      c.arc(r() * 256, r() * 1024, 4 + r() * 22, 0, 7);
      c.fill();
    }
    grain(c, 256, 1024, 30, 9);
    const img = c.getImageData(0, 0, 256, 1024);
    for (let y = 0; y < 1024; y++) {
      const a = (y / 1024) * 2 * Math.PI;
      const bord = 118 + 34 * Math.sin(3 * a) + 22 * Math.sin(7 * a + 1) + 12 * Math.sin(17 * a + 2);
      for (let x = 0; x < 256; x++) {
        const k = (bord - x) / 60 + (r() - 0.5) * 0.35;
        img.data[(y * 256 + x) * 4 + 3] = 255 * Math.min(1, Math.max(0, k));
      }
    }
    c.putImageData(img, 0, 0);
  });
  t.wrapT = THREE.RepeatWrapping;
  return t;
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
  return toile(512, 512, (c) => {
    const r = hasard(51);
    c.fillStyle = '#f1eee8';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 40; i++) tache(c, 512, r() * 512, r() * 512, 25 + r() * 80, 'rgba(120,100,80,.1)');
    for (let i = 0; i < 70; i++) {
      const x = r() * 512, y = r() * 300, h = 40 + r() * 170;
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, 'rgba(70,58,46,.16)');
      g.addColorStop(1, 'rgba(70,58,46,0)');
      c.fillStyle = g;
      c.fillRect(x, y, 2 + r() * 9, h);
    }
    grain(c, 512, 512, 14, 6);
  }, true);
}

/** Enseignes inventées, dans l'esprit des enseignes peintes à la main. */
const ENSEIGNES: [string, string, string, string][] = [
  ['Quincaillerie La Grâce', 'Fer · Ciment · Peinture', '#f4c534', '#8c1d18'],
  ['Akofa Couture', 'Dames & Messieurs', '#1f6f5c', '#fff3d6'],
  ['Coiffure Dieu Merci', 'Tresses · Mèches · Soins', '#d8437a', '#fffbe9'],
  ['Chez Tanti Afi', 'Ici bon riz, pâte, sauce', '#c9321f', '#ffe45c'],
  ['Boutique Espoir', 'Alimentation générale', '#1d4f9e', '#ffffff'],
  ['Mécanique Moto Kossi', 'Vulcanisation · Vidange', '#f2f0e6', '#b3261e'],
  ['Pagnes Élégance', 'Gros et détail', '#6b2a7a', '#ffd95a'],
  ['Télé Service Mawuli', 'Réparation · Accessoires', '#12805c', '#fff16b'],
  ['Pharma Santé Plus', 'Dépôt et conseils', '#ffffff', '#0b7a3b'],
  ['Menuiserie Le Rabot', 'Lits · Portes · Salons', '#8a5a2b', '#fff0cf'],
  ['Cafétéria du Carrefour', 'Café · Omelette · Spaghetti', '#ef7d1a', '#2b1408'],
  ['Studio Photo Lumière', 'Identité · Mariage · Baptême', '#223a70', '#ffd23f'],
];
export const NB_ENSEIGNES = ENSEIGNES.length;

export function textureEnseignes(): THREE.CanvasTexture {
  const h = 2048 / NB_ENSEIGNES;
  return toile(1024, 2048, (c) => {
    const r = hasard(61);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    ENSEIGNES.forEach(([nom, detail, fond, encre], i) => {
      const y = i * h;
      c.fillStyle = fond;
      c.fillRect(0, y, 1024, h);
      c.strokeStyle = encre;
      c.lineWidth = 5;
      c.strokeRect(12, y + 11, 1000, h - 22);
      let t = 84;
      do c.font = `900 ${(t -= 2)}px "Arial Narrow", "Roboto Condensed", Impact, sans-serif`;
      while (c.measureText(nom).width > 930);
      c.fillStyle = 'rgba(0,0,0,.28)';
      c.fillText(nom, 516, y + h * 0.42 + 4);
      c.fillStyle = encre;
      c.fillText(nom, 512, y + h * 0.42);
      c.font = 'italic 700 34px Georgia, serif';
      c.fillText(detail, 512, y + h * 0.77);
      for (let k = 0; k < 26; k++) {
        c.fillStyle = `rgba(95,65,40,${r() * 0.16})`;
        c.fillRect(r() * 1024, y + r() * h, r() * 90, 1 + r() * 5);
      }
    });
  });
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

/** Dégradé sombre au pied des façades : opaque côté mur (haut), transparent côté rue. */
export function texturePiedMur(): THREE.CanvasTexture {
  return toile(4, 64, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(38,22,10,.62)');
    g.addColorStop(0.3, 'rgba(38,22,10,.28)');
    g.addColorStop(1, 'rgba(38,22,10,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 4, 64);
  });
}
