/** Déplacement à pied : marche, course, glissement le long des murs. Aucune dépendance à three.js. */
import type { Disque } from '../circulation/trafic';
import { hauteurEn, marge } from '../monde/plan';

export interface CommandesPieton {
  /** Vers la droite et vers l'avant de l'écran, longueur 1 au plus. */ x: number;
  y: number;
  courir: boolean;
}

export const PIETON = { rayon: 0.28, marche: 1.75, course: 4.6, acceleration: 9, freinage: 14, gravite: 11, saut: 3.4 } as const;

export interface EtatPieton {
  x: number;
  z: number;
  /** Hauteur des pieds au-dessus du sol pendant un saut. */
  y: number;
  vy: number;
  /** Même convention que la moto : 0 regarde vers -z. */
  cap: number;
  vx: number;
  vz: number;
}

export const nouveauPieton = (x: number, z: number, cap: number): EtatPieton => ({ x, z, y: 0, vy: 0, cap, vx: 0, vz: 0 });
export const vitessePieton = (p: EtatPieton) => Math.hypot(p.vx, p.vz);

const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** `vue` : cap de la caméra ; avancer veut dire « dans la direction où l'on regarde ». */
export function avancerPieton(p: EtatPieton, c: CommandesPieton, vue: number, disques: Disque[], dt: number): void {
  const force = Math.min(1, Math.hypot(c.x, c.y));
  const cible = force * (c.courir ? PIETON.course : PIETON.marche);
  const fx = -Math.sin(vue), fz = -Math.cos(vue);
  let wx = 0, wz = 0;
  if (force > 0.05) {
    const l = Math.hypot(c.x, c.y);
    wx = ((fx * c.y - fz * c.x) / l) * cible;
    wz = ((fz * c.y + fx * c.x) / l) * cible;
  }
  const ex = wx - p.vx, ez = wz - p.vz, e = Math.hypot(ex, ez);
  const pas = (p.y > 0 ? 2.5 : force > 0.05 ? PIETON.acceleration : PIETON.freinage) * dt;
  const k = e > pas ? pas / e : 1;
  p.vx += ex * k;
  p.vz += ez * k;
  const v = vitessePieton(p);
  if (force > 0.05 && v > 0.15) {
    const d = angle(Math.atan2(-p.vx, -p.vz) - p.cap);
    p.cap += d * (1 - Math.exp(-dt * (v > 2.5 ? 9 : 12)));
  }
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  if (p.y > 0 || p.vy > 0) {
    p.vy -= PIETON.gravite * dt;
    p.y = Math.max(0, p.y + p.vy * dt);
    if (p.y === 0) p.vy = 0;
  }

  for (const o of disques) {
    const dx = p.x - o.x, dz = p.z - o.z, l = Math.hypot(dx, dz), m = o.r + PIETON.rayon;
    if (l >= m) continue;
    const nx = l > 1e-4 ? dx / l : 1, nz = l > 1e-4 ? dz / l : 0;
    p.x += nx * (m - l);
    p.z += nz * (m - l);
    const vers = (p.vx - o.vx) * nx + (p.vz - o.vz) * nz;
    if (vers < 0) { p.vx -= vers * nx; p.vz -= vers * nz; }
  }
  // Deux passes, pour ressortir proprement d'un coin.
  for (let i = 0; i < 2; i++) {
    const m = marge(p.x, p.z);
    if (m >= PIETON.rayon) break;
    const h = 0.03;
    let nx = marge(p.x + h, p.z) - marge(p.x - h, p.z), nz = marge(p.x, p.z + h) - marge(p.x, p.z - h);
    const n = Math.hypot(nx, nz) || 1;
    nx /= n;
    nz /= n;
    p.x += nx * (PIETON.rayon - m);
    p.z += nz * (PIETON.rayon - m);
    const vers = p.vx * nx + p.vz * nz;
    if (vers < 0) { p.vx -= vers * nx; p.vz -= vers * nz; }
  }
}

export function sauter(p: EtatPieton): void {
  if (p.y === 0 && p.vy === 0) p.vy = PIETON.saut;
}

export const solPieton = (p: EtatPieton) => Math.max(-0.05, hauteurEn(p.x, p.z)) + p.y;
