/**
 * Les étoffes : des motifs dessinés par le code et des gammes de couleurs, combinés à l'infini.
 * Un motif ne porte pas de couleurs, seulement quatre zones ; la gamme les remplit au moment du dessin.
 * Motifs inventés, dans l'esprit des pagnes imprimés : aucun dessin de marque n'est copié.
 */
import * as THREE from 'three';

const T = 256;
/** Largeur réelle d'un carreau de motif, en mètres. */
export const CARREAU = 0.26;

type Dessin = (c: CanvasRenderingContext2D) => void;
// Fond = première couleur de la gamme ; A, B et C = les trois suivantes.
const A = '#f00', B = '#0f0', C = '#00f', FOND = '#000';

const rond = (c: CanvasRenderingContext2D, x: number, y: number, r: number, f: string) => {
  c.fillStyle = f;
  // Répété autour du carreau : le motif se raccorde sur les quatre bords.
  for (const dx of [-T, 0, T]) for (const dy of [-T, 0, T]) {
    if (x + dx + r < 0 || x + dx - r > T || y + dy + r < 0 || y + dy - r > T) continue;
    c.beginPath();
    c.arc(x + dx, y + dy, r, 0, 7);
    c.fill();
  }
};
/** Dessine `f` autour de (x, y), avec raccord. */
const tampon = (c: CanvasRenderingContext2D, x: number, y: number, a: number, f: () => void) => {
  for (const dx of [-T, 0, T]) for (const dy of [-T, 0, T]) {
    c.save();
    c.translate(x + dx, y + dy);
    c.rotate(a);
    f();
    c.restore();
  }
};
const forme = (c: CanvasRenderingContext2D, couleur: string, p: number[]) => {
  c.fillStyle = couleur;
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
  c.fill();
};
const petale = (c: CanvasRenderingContext2D, couleur: string, l: number, w: number, debut = 0) => {
  c.fillStyle = couleur;
  c.beginPath();
  c.moveTo(debut, 0);
  c.quadraticCurveTo(debut + (l - debut) * 0.55, -w, l, 0);
  c.quadraticCurveTo(debut + (l - debut) * 0.55, w, debut, 0);
  c.fill();
};
const fleur = (c: CanvasRenderingContext2D, x: number, y: number, n: number, l: number, w: number, f: string, g: string, a0 = 0) =>
  tampon(c, x, y, a0, () => {
    for (let i = 0; i < n; i++) {
      c.rotate((2 * Math.PI) / n);
      petale(c, f, l, w);
      petale(c, g, l * 0.6, w * 0.4, l * 0.15);
    }
  });
const bandes = (c: CanvasRenderingContext2D, l: [string, number, number][], vertical = true) => {
  for (const [f, a, w] of l) {
    c.fillStyle = f;
    if (vertical) c.fillRect(a * T, 0, w * T, T); else c.fillRect(0, a * T, T, w * T);
  }
};

const MOTIFS: Record<string, Dessin> = {
  uni: () => {},
  medaillons(c) {
    for (const [x, y] of [[64, 64], [192, 192]] as const) {
      rond(c, x, y, 58, A);
      fleur(c, x, y, 12, 52, 9, B, B);
      rond(c, x, y, 30, FOND);
      fleur(c, x, y, 6, 27, 12, A, C);
      rond(c, x, y, 7, C);
    }
    for (const [x, y] of [[192, 64], [64, 192]] as const) for (let i = 0; i < 10; i++) rond(c, x + 34 * Math.cos(i * 0.628), y + 34 * Math.sin(i * 0.628), 6, i % 2 ? C : B);
  },
  eventails(c) {
    for (let j = -1; j < 5; j++) for (let i = -1; i < 3; i++) {
      const x = i * 128 + (j & 1 ? 64 : 0), y = j * 64 + 64;
      [[62, A], [52, FOND], [44, B], [32, FOND], [24, C], [11, A]].forEach(([r, f]) => {
        c.fillStyle = f as string;
        c.beginPath();
        c.arc(x, y, r as number, Math.PI, 0);
        c.fill();
      });
    }
  },
  feuilles(c) {
    [[50, 50, 0.7, A], [178, 50, 2.3, B], [50, 178, 2.3, B], [178, 178, 0.7, A], [114, 114, 0, C], [242, 242, 1.57, C]].forEach(([x, y, a, f]) =>
      tampon(c, x as number, y as number, a as number, () => {
        c.translate(-48, 0);
        petale(c, f as string, 96, 30);
        c.fillStyle = FOND;
        c.fillRect(6, -1.5, 80, 3);
        for (let k = 1; k < 6; k++) forme(c, FOND, [k * 14, 0, k * 14 + 11, -13, k * 14 + 14, -12, k * 14 + 4, 0, k * 14 + 14, 12, k * 14 + 11, 13]);
      }));
    rond(c, 242, 114, 9, B);
    rond(c, 114, 242, 9, A);
  },
  losanges(c) {
    for (const [x, y] of [[64, 64], [192, 192], [64, 192], [192, 64]] as const) tampon(c, x, y, 0, () => {
      for (const [r, f] of [[62, A], [50, FOND], [38, B], [20, C]] as const) forme(c, f, [0, -r, r * 0.95, 0, 0, r, -r * 0.95, 0]);
    });
  },
  madras(c) {
    c.globalAlpha = 0.55;
    const l: [string, number, number][] = [[A, 0.05, 0.2], [B, 0.32, 0.05], [C, 0.45, 0.13], [A, 0.66, 0.03], [B, 0.76, 0.16]];
    bandes(c, l);
    bandes(c, l, false);
    c.globalAlpha = 1;
  },
  rayuresFines(c) {
    for (let k = 0; k < 8; k++) bandes(c, [[k % 2 ? A : B, k / 8 + 0.04, 0.03]]);
  },
  rayuresLarges(c) {
    bandes(c, [[A, 0, 0.22], [B, 0.27, 0.04], [C, 0.5, 0.22], [B, 0.77, 0.04]]);
  },
  marin(c) {
    for (let k = 0; k < 6; k++) bandes(c, [[A, k / 6 + 0.02, 0.07]], false);
  },
  pois(c) {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) rond(c, i * 64 + (j % 2 ? 32 : 0), j * 64 + 32, 13, [A, B, A, C][(i + j) % 4]!);
  },
  disques(c) {
    for (const [x, y, k] of [[70, 70, 1], [198, 198, 1], [198, 70, 0.55], [70, 198, 0.55]] as const) {
      for (let r = 62, n = 0; r > 6; r -= 9, n++) rond(c, x, y, r * k, [A, FOND, B, FOND, A, FOND, C][n % 7]!);
    }
  },
  spirales(c) {
    c.lineCap = 'round';
    for (const [x, y, f, a] of [[64, 64, A, 0], [192, 64, B, 2], [64, 192, C, 4], [192, 192, A, 1]] as const) tampon(c, x, y, a, () => {
      c.strokeStyle = f;
      c.lineWidth = 9;
      c.beginPath();
      for (let t = 0; t < 15; t += 0.2) c.lineTo(Math.cos(t) * (4 + t * 3.5), Math.sin(t) * (4 + t * 3.5));
      c.stroke();
    });
  },
  oiseaux(c) {
    for (const [x, y, f, a] of [[60, 60, A, -0.5], [188, 100, B, 0.3], [80, 190, C, 0.2], [214, 222, A, -0.9]] as const) tampon(c, x, y, a, () => {
      c.fillStyle = f;
      c.beginPath();
      c.moveTo(48, -4);
      c.quadraticCurveTo(20, -16, 4, -6);
      c.quadraticCurveTo(-10, -46, -34, -48);
      c.quadraticCurveTo(-18, -18, -20, 0);
      c.lineTo(-54, 14);
      c.lineTo(-30, 12);
      c.lineTo(-48, 28);
      c.quadraticCurveTo(0, 24, 48, -4);
      c.fill();
      c.fillStyle = FOND;
      c.fillRect(-22, -4, 30, 3);
    });
    for (const [x, y] of [[128, 20], [20, 130], [140, 150], [250, 160]] as const) rond(c, x, y, 7, B);
  },
  zigzag(c) {
    for (let k = -1; k < 5; k++) {
      const y = k * 64;
      [[A, 0], [B, 16], [C, 30]].forEach(([f, d], i) => {
        c.strokeStyle = f as string;
        c.lineWidth = [12, 7, 4][i]!;
        c.beginPath();
        for (let x = -32; x <= T + 32; x += 32) c.lineTo(x, y + (d as number) + ((x / 32) & 1 ? 30 : 0));
        c.stroke();
      });
    }
  },
  hibiscus(c) {
    fleur(c, 70, 80, 5, 66, 30, A, C);
    rond(c, 70, 80, 9, B);
    fleur(c, 196, 200, 5, 56, 26, B, C, 0.5);
    rond(c, 196, 200, 8, A);
    for (const [x, y, a] of [[190, 60, 0.8], [220, 110, 2], [60, 200, 2.6], [100, 230, 0.3]] as const) tampon(c, x, y, a, () => petale(c, C, 48, 13));
  },
  petitesFleurs(c) {
    [[32, 40], [104, 84], [176, 28], [232, 100], [56, 150], [140, 180], [212, 196], [24, 226], [110, 240]].forEach(([x, y], i) => {
      fleur(c, x!, y!, 5, 19, 10, [A, B][i % 2]!, C, i);
      rond(c, x!, y!, 4, C);
    });
  },
  fenetres(c) {
    bandes(c, [[A, 0, 0.03], [A, 0.5, 0.03], [B, 0.25, 0.018], [B, 0.75, 0.018]]);
    bandes(c, [[A, 0, 0.03], [A, 0.5, 0.03], [B, 0.25, 0.018], [B, 0.75, 0.018]], false);
  },
  vichy(c) {
    c.globalAlpha = 0.5;
    for (let k = 0; k < 4; k++) {
      bandes(c, [[A, k / 4, 0.125]]);
      bandes(c, [[A, k / 4, 0.125]], false);
    }
    c.globalAlpha = 1;
  },
  cauris(c) {
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) tampon(c, i * 64 + (j % 2 ? 32 : 0) + 16, j * 85.33 + 42, (i + j) % 2 ? 0.4 : -0.4, () => {
      c.fillStyle = [A, B][j % 2]!;
      c.beginPath();
      c.ellipse(0, 0, 17, 27, 0, 0, 7);
      c.fill();
      c.fillStyle = C;
      c.fillRect(-2.5, -20, 5, 40);
      for (let k = -2; k < 3; k++) c.fillRect(-7, k * 8 - 1, 14, 2);
    });
  },
  plumes(c) {
    for (const [x, y, a, f] of [[64, 64, 0.5, A], [192, 64, -0.5, B], [64, 192, -0.5, B], [192, 192, 0.5, A]] as const) tampon(c, x, y, a, () => {
      c.rotate(-Math.PI / 2);
      c.translate(-56, 0);
      petale(c, f, 118, 48);
      petale(c, FOND, 112, 32, 34);
      petale(c, C, 106, 22, 48);
    });
  },
  etoiles(c) {
    [[60, 60, 42, A], [190, 50, 24, B], [180, 180, 42, C], [50, 190, 24, B], [120, 122, 16, A]].forEach(([x, y, r, f], n) =>
      tampon(c, x as number, y as number, n * 0.4, () => {
        const p: number[] = [];
        for (let i = 0; i < 16; i++) p.push(Math.cos(i * Math.PI / 8) * (r as number) * (i % 2 ? 0.45 : 1), Math.sin(i * Math.PI / 8) * (r as number) * (i % 2 ? 0.45 : 1));
        forme(c, f as string, p);
      }));
  },
  bandesTissees(c) {
    // Bandes étroites cousues bord à bord, chaque bande décalée.
    for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) {
      const x = i * 64, y = j * 32, k = (j + i * 3) % 8;
      if (k < 3) for (let q = 0; q < 4; q++) { c.fillStyle = [A, B][q % 2]!; c.fillRect(x + 2, y + q * 8, 60, 8); }
      else if (k === 4) { c.fillStyle = C; c.fillRect(x + 2, y, 60, 32); forme(c, A, [x + 32, y + 2, x + 54, y + 16, x + 32, y + 30, x + 10, y + 16]); }
      else if (k === 6) for (let q = 0; q < 6; q++) { c.fillStyle = q % 2 ? A : C; c.fillRect(x + 2 + q * 10, y, 10, 32); }
    }
  },
  ecailles(c) {
    for (let j = -1; j < 9; j++) for (let i = -1; i < 5; i++) {
      const x = i * 64 + (j & 1 ? 32 : 0), y = 256 - j * 32;
      for (const [r, f] of [[33, C], [28, [A, B][j & 1]!], [14, FOND]] as const) {
        c.fillStyle = f;
        c.beginPath();
        c.arc(x, y - 32, r, 0, Math.PI);
        c.fill();
      }
    }
  },
  ondes(c) {
    for (let k = 0; k < 8; k++) {
      c.strokeStyle = [A, B, A, C][k % 4]!;
      c.lineWidth = k % 2 ? 6 : 12;
      for (const d of [-T, 0, T]) {
        c.beginPath();
        for (let x = -8; x <= T + 8; x += 8) c.lineTo(x, k * 32 + d + 16 + 13 * Math.sin((x / T) * 4 * Math.PI));
        c.stroke();
      }
    }
  },
  ramages(c) {
    c.lineWidth = 6;
    c.strokeStyle = B;
    for (const d of [0, 128]) {
      c.beginPath();
      for (let y = -8; y <= T + 8; y += 8) c.lineTo(d + 64 + 26 * Math.sin((y / T) * 2 * Math.PI + d), y);
      c.stroke();
      for (let k = 0; k < 6; k++) {
        const y = k * 42.67 + 10, x = d + 64 + 26 * Math.sin((y / T) * 2 * Math.PI + d), s = k % 2 ? 1 : -1;
        tampon(c, x, y, s > 0 ? -0.5 : Math.PI + 0.5, () => petale(c, B, 40, 14));
        rond(c, x + s * 40, y + 14, 9, k % 3 ? A : C);
        rond(c, x + s * 40, y + 14, 3.5, FOND);
      }
    }
  },
  triangles(c) {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = i * 64, y = j * 64;
      forme(c, [A, B, C][(i + j * 2) % 3]!, [x + 4, y + 58, x + 32, y + 6, x + 60, y + 58]);
      forme(c, FOND, [x + 20, y + 50, x + 32, y + 28, x + 44, y + 50]);
    }
  },
  oeil(c) {
    for (const [x, y] of [[64, 64], [192, 192]] as const) tampon(c, x, y, 0, () => {
      c.translate(-60, 0);
      petale(c, A, 120, 66);
      petale(c, FOND, 106, 46, 14);
      c.translate(60, 0);
      for (const [r, f] of [[22, B], [13, C], [5, FOND]] as const) { c.fillStyle = f; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); }
    });
    for (const [x, y] of [[192, 64], [64, 192]] as const) fleur(c, x, y, 8, 40, 9, C, B);
  },
  chevrons(c) {
    for (let k = -2; k < 5; k++) for (let i = 0; i < 2; i++) {
      const x = i * 128, y = k * 64;
      forme(c, [A, C][i]!, [x, y, x + 64, y + 64, x + 128, y, x + 128, y + 30, x + 64, y + 94, x, y + 30]);
    }
    bandes(c, [[B, 0, 0.02], [B, 0.5, 0.02]]);
  },
  noue(c) {
    // Teinture à la réserve : auréoles floues.
    for (const [x, y, r] of [[70, 80, 74], [200, 190, 66], [200, 40, 40], [50, 212, 36]] as const) tampon(c, x, y, 0, () => {
      for (const [k, f] of [[1, A], [0.72, B], [0.45, A], [0.22, C]] as const) {
        c.strokeStyle = f;
        c.lineWidth = 9;
        c.globalAlpha = 0.8;
        c.beginPath();
        for (let t = 0; t <= 6.3; t += 0.1) { const q = r * k * (1 + 0.09 * Math.sin(t * 9 + k * 9) + 0.05 * Math.sin(t * 17)); c.lineTo(Math.cos(t) * q, Math.sin(t) * q); }
        c.stroke();
      }
      c.globalAlpha = 1;
    });
  },
  taches(c) {
    let g = 7;
    const r = () => (g = (g * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 90; k++) tampon(c, r() * T, r() * T, r() * 6, ((f, l, w) => () => petale(c, f, l, w))([A, B, C][k % 3]!, 12 + r() * 26, 4 + r() * 9));
  },
  croix(c) {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) tampon(c, i * 64 + 32, j * 64 + 32, (i + j) % 2 ? Math.PI / 4 : 0, () => {
      c.fillStyle = [A, B, C][(i + 2 * j) % 3]!;
      c.fillRect(-24, -6, 48, 12);
      c.fillRect(-6, -24, 12, 48);
    });
  },
};

export type NomMotif = string;
export const NOMS_MOTIFS: readonly string[] = Object.keys(MOTIFS);
/** Motifs de pagne, motifs de chemise, motifs sobres. */
export const PAGNES = ['medaillons', 'eventails', 'feuilles', 'losanges', 'disques', 'spirales', 'oiseaux', 'zigzag', 'hibiscus', 'cauris', 'plumes', 'etoiles', 'bandesTissees', 'ecailles', 'ondes', 'ramages', 'triangles', 'oeil', 'chevrons', 'noue', 'taches', 'croix', 'pois', 'petitesFleurs'];
export const CHEMISES = ['madras', 'rayuresFines', 'rayuresLarges', 'fenetres', 'vichy', 'petitesFleurs', 'pois'];

/** Gammes de pagne : fond, puis trois couleurs. */
const GAMMES = `
1c3f7a f6d24a d9541e f3ecd8|d9541e f6d24a 1c3f7a f3ecd8|123f73 f1e6c8 e2a321 a8242a|1d6b46 f0c330 d5452c f3ecd8
5b1f5e f3b63a e8e0cb d4452f|0f6d78 f3ecd8 d6602a f0c948|a01f3c f2c94c 17375e f3ecd8|0e7a72 f5d565 e25a2b f3ecd8
f3ecd8 1b4b8a d8472b e8a92b|f0d9a8 7a2130 1f5a48 d98a1f|16181d f4c430 d7263d 2f9e6e|16181d e86a1c f3ecd8 2c7fb8
7a2130 e6a92c f0e2bd 2a5d4a|2b2f77 ec4f7b f7d04a f3ecd8|e8a51c 1a1a1f b3261e f3ecd8|e8a51c 14527a f3ecd8 b3261e
0b4f3c 9bd14b f6e27a f3ecd8|3d1f12 e07b27 f2d7a0 7fb7a3|8c2f14 f0b24a f7ead0 2d4d3a|c22a55 fbe0c8 f0a32e 3a1b4a
205a9e 9fd3ea f3ecd8 f08a24|4a1240 e33f8d f3c13a 7fd0c5|006b5f f58f29 f3ecd8 4a154b|f2b705 0d5c63 d64933 f3ecd8
b5305c f3ecd8 2a2f5b f0a830|e9d8b4 3a2a1c a4431f 6b7f3a|213a2b c9d36b e4572e f3ecd8|2a1b5f 8e7bdc f3c74f f3ecd8
0a3d62 38ada9 f6b93b e55039|6a1b1b e8c07d f3ecd8 0f4c5c|dfe8e6 1f6f8b e07a5f 3d405b|11324d f3ecd8 6cb4d9 c44536
512b10 f3ecd8 d98f2b 2b6777|c8553d f3ecd8 283044 f2b880|1f2a44 ff9f1c 2ec4b6 f3ecd8|f3ecd8 6a1b4d 2a9d8f e9c46a
3b5d1e f7f0d2 e0b01f a63a1e|78290f ffecd1 15616d ff7d00|ece2d0 a23b2a 2f4858 86bbd8|1a1a2e e94560 f5d782 0f9d8a`.trim().split(/[|\n]/).map((g) => g.split(' '));

/** Couleurs unies : quatre voisines par ligne, le tirage en choisit une. */
const UNIS = {
  jean: '2f4568 3f5f86 24344f 5d7ea6|1e2b44 4a6a94 6f93b8 2b3c5c',
  pantalon: '2b2d33 4a4238 6b5a3f 8b7650|1c1d22 5a5f66 7c7366 3a3f2f|22304a 9a8a68 b7a582 4b2f22',
  clair: 'e9e6dc f4f2ec cfd8df d9cba8|e3c9c4 c5d6c1 bcd0e6 efe0a6',
  vif: 'c92a2a 1f7a4d 1c5fb0 e8a21a|e8641c 7a2e8c 0f8b8d d63a73|14527a 8bbf3d f2c230 5b1f3a',
  fonce: '1a1b20 2a1f3d 1d3a2f 4a1620|2f3338 13294b 3c2415 23404a',
  bazin: '8fb3cf ece5d2 5a7fb5 d9c27a|3b6ea5 f3efe6 7b4a8c 2f7f6f|c9a24a 9b2d3f b9cfc0 23405e',
  kaki: 'a98f5c b39a68 9d8452 b0965f',
  casque: 'b8170f 1a1a1e d8d8d4 1b4aa0|e0a10f 5d6066 0f6b3f 7a1020',
} as const;
export type Gamme = keyof typeof UNIS;
const LIGNES_UNIES = {} as Record<Gamme, [number, number]>;

const TEINTS = '4d3125 5a3929 6d4733 83583d 5f3c2b 442a20 764e38 94674a'.split(' ');
const CHEVEUX = '16120f 5d5852 b9b5ad 3a1d12'.split(' ');
const FIXES = '9c8a76 b9b2a8 c07a3a 5b4a3c e8a21a e2571c 7fbf2a 2f6fc0 c9252b f0c419 1f8a5b d9d9d2'.split(' ');
export const NB_TEINTS = TEINTS.length;
/** Rangs dans `FIXES` : chaussures d'abord, gilets de conducteur ensuite. */
export const CHAUSSURES = [0, 1, 2, 3], GILETS = [4, 5, 6, 7, 8, 9, 10, 11];

const HAUTEUR = 96, L_TEINTS = 80, L_CHEVEUX = 84, L_FIXES = 85;

export function textureGammes(): THREE.DataTexture {
  const px = new Uint8Array(4 * HAUTEUR * 4);
  const mettre = (n: number, h: string) => px.set([0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(255), n * 4);
  lignes((ligne, couleurs) => couleurs.forEach((h, i) => mettre(ligne * 4 + i, h)));
  TEINTS.forEach((h, i) => mettre(L_TEINTS * 4 + i, h));
  CHEVEUX.forEach((h, i) => mettre(L_CHEVEUX * 4 + i, h));
  FIXES.forEach((h, i) => mettre(L_FIXES * 4 + i, h));
  const t = new THREE.DataTexture(px, 4, HAUTEUR, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.needsUpdate = true;
  return t;
}

function lignes(f: (ligne: number, couleurs: readonly string[]) => void): void {
  let n = 0;
  for (const g of GAMMES) f(n++, g);
  for (const [nom, v] of Object.entries(UNIS)) {
    const l = v.split('|');
    LIGNES_UNIES[nom as Gamme] = [n, l.length];
    for (const g of l) f(n++, g.split(' '));
  }
}
lignes(() => {});

export function textureMotifs(): THREE.DataArrayTexture {
  const n = NOMS_MOTIFS.length, pas = T * T * 4;
  const px = new Uint8Array(pas * n);
  const toile = document.createElement('canvas');
  toile.width = toile.height = T;
  const c = toile.getContext('2d', { willReadFrequently: true })!;
  NOMS_MOTIFS.forEach((nom, i) => {
    c.globalAlpha = 1;
    c.fillStyle = FOND;
    c.fillRect(0, 0, T, T);
    MOTIFS[nom]!(c);
    px.set(c.getImageData(0, 0, T, T).data, i * pas);
  });
  const t = new THREE.DataArrayTexture(px, T, T, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Un tissu tient en un nombre : motif, gamme, ordre des couleurs, taille du dessin. */
export function tissu(motif: NomMotif, ligne: number, ordre: number, echelle: number): number {
  return NOMS_MOTIFS.indexOf(motif) | (ligne << 6) | ((ordre & 3) << 13) | ((echelle & 7) << 15);
}
type Hasard = () => number;
const parmi = <X>(r: Hasard, l: readonly X[]): X => l[Math.floor(r() * l.length)]!;
export const uni = (r: Hasard, g: Gamme): number => tissu('uni', LIGNES_UNIES[g][0] + Math.floor(r() * LIGNES_UNIES[g][1]), Math.floor(r() * 4), 0);
export const unie = (g: Gamme, ligne: number, ordre: number): number => tissu('uni', LIGNES_UNIES[g][0] + ligne, ordre, 0);
export const pagne = (r: Hasard, motifs: readonly string[] = PAGNES): number => tissu(parmi(r, motifs), Math.floor(r() * GAMMES.length), Math.floor(r() * 4), Math.floor(r() * 8));
/** Teint, cheveux et couleur propre (chaussures ou gilet), en un seul nombre. */
export const teinte = (teint: number, cheveux: number, fixe: number): number => teint | (cheveux << 4) | (fixe << 7);
export const NB_TISSUS = PAGNES.length * GAMMES.length * 4;

/** Fragment : couleur d'un point selon la matière, commun à la foule et au conducteur. */
export const COULEUR_PARS = /* glsl */ `
uniform mediump sampler2DArray uPeaux; uniform mediump sampler2DArray uMotifs; uniform sampler2D uGammes; uniform float uMouille;
varying vec3 vUvPiece; varying vec3 vCoul; flat varying float vMatiere; flat varying highp vec4 vLook;
vec3 gamme(int n) { return texelFetch(uGammes, ivec2(n & 3, n >> 2), 0).rgb; }
vec3 tissu(highp float code, vec2 metres) {
  int c = int(code + .5);
  int l = ((c >> 6) & 127) * 4, o = (c >> 13) & 3;
  vec3 w = texture(uMotifs, vec3(metres / (${CARREAU.toFixed(3)} * (.55 + .12 * float((c >> 15) & 7))), float(c & 63))).rgb;
  return gamme(l + o) * max(0., 1. - w.r - w.g - w.b) + gamme(l + ((o + 1) & 3)) * w.r + gamme(l + ((o + 2) & 3)) * w.g + gamme(l + ((o + 3) & 3)) * w.b;
}
vec3 couleurPiece() {
  vec2 u = vUvPiece.xy;
  int t = int(vLook.w + .5);
  vec3 c;
  if (vMatiere < 1.5) {
    vec4 w = texture(uPeaux, vUvPiece);
    bool tete = vMatiere > .5;
    vec3 fixe = tete ? vec3(1., .97, .93) : gamme(${L_FIXES * 4} + ((t >> 7) & 31));
    c = 2. * w.r * gamme(${L_TEINTS * 4} + (t & 15)) + w.a * mix(fixe, vec3(.95, .96, .95), smoothstep(.76, .84, w.a)) * (tete ? 1. : 1.5 - .5 * smoothstep(.7, .84, w.a));
    if (tete) c += 2. * w.g * tissu(vLook.z, u * .7) + 2. * w.b * gamme(${L_CHEVEUX * 4} + ((t >> 4) & 7));
    else c += 2. * w.g * tissu(vLook.x, u * 1.75) + 2. * w.b * tissu(vLook.y, u * 1.75);
  } else if (vMatiere < 2.5) {
    // Pagne noué : plis, ourlet, et bord rabattu sur le devant gauche.
    float pli = 1. + .10 * sin(u.x * 57. + 2. * sin(u.y * 3.)) * u.y + .07 * sin(u.x * 23. + 1.) * u.y;
    pli *= 1. - .45 * exp(-pow((u.x - .085 - .02 * u.y) / .006, 2.));
    pli *= (1. - .25 * step(.975, u.y)) * (.86 + .14 * smoothstep(0., .12, u.y));
    c = tissu(vLook.y, u * vec2(1.35, .82)) * pli * vCoul;
  } else if (vMatiere < 3.5) c = tissu(vLook.z, u * vec2(.75, .42)) * (1. + .13 * sin(u.y * 40. + 3. * sin(u.x * 9.))) * vCoul;
  else if (vMatiere < 4.5) c = vCoul;
  else c = tissu(vLook.z, u * .5) * vCoul;
  return pow(clamp(c, 0., 1.), vec3(2.2)) * (1. - .16 * uMouille);
}
`;
