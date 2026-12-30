#!/usr/bin/env node
/**
 * Découpe la zone jouable dans le plan complet du quartier.
 *
 *   node outils/preparer-quartier.mjs chemin/vers/quartier.json
 *
 * Entrée : quartier.json (Overture Maps : OpenStreetMap, Google, Microsoft), en mètres,
 * x = est, z = sud, origine au Grand Marché. Sortie : src/assets/quartier.json, sous ODbL.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const ZONE = { x0: -12, x1: 340, z0: -210, z1: 165 };
const DECOR = 60; // bâtiments visibles au-delà de la zone jouable

const q = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const dans = (p, m) => p[0] > ZONE.x0 - m && p[0] < ZONE.x1 + m && p[1] > ZONE.z0 - m && p[1] < ZONE.z1 + m;
const rond = (p) => p.map((c) => Math.round(c * 10) / 10);

/** Retire le point final répété et les sommets presque alignés. */
function simplifier(points) {
  let p = points.map(rond);
  if (p.length > 1 && p[0][0] === p.at(-1)[0] && p[0][1] === p.at(-1)[1]) p.pop();
  p = p.filter((b, i) => {
    const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length];
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    return Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l > 0.25;
  });
  const aire = p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0) / 2;
  // Même sens pour tous : l'extérieur est toujours du même côté des arêtes.
  if (aire < 0) p.reverse();
  return { p, aire: Math.abs(aire) };
}

const batiments = [];
for (const b of q.batiments) {
  if (!b.contour.some((p) => dans(p, DECOR))) continue;
  const { p, aire } = simplifier(b.contour);
  if (p.length < 3 || aire < 9) continue;
  batiments.push({ c: p, ...(b.nom && { nom: b.nom }) });
}
const rues = q.rues
  .filter((r) => r.points.some((p) => dans(p, 40)) || (r.nom === 'Rue Tokmaké' && r.points.some((p) => dans(p, 120))))
  .map((r) => ({ p: r.points.map(rond), type: r.type, ...(r.nom && { nom: r.nom }), ...(r.surface && { surface: r.surface }) }));

// Rues et bâtiments viennent de sources différentes : quelques murs mordent sur l'axe d'une rue.
// On écarte ces bâtiments de la rue, de 2 m au plus puis de 0,5 m si besoin, pour qu'une moto passe partout.
let ecartes = 0;
for (const max of [2, 0.5]) for (const b of batiments) {
  let pire = null;
  for (const r of rues) for (let k = 1; k < r.p.length; k++) {
    const [a, c] = [r.p[k - 1], r.p[k]];
    const n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 1);
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((c[0] - a[0]) * i) / n, z = a[1] + ((c[1] - a[1]) * i) / n;
      let d = 99, dedans = false;
      b.c.forEach((p, j) => {
        const q2 = b.c[(j + 1) % b.c.length], ex = q2[0] - p[0], ez = q2[1] - p[1];
        const t = Math.min(1, Math.max(0, ((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez)));
        d = Math.min(d, Math.hypot(x - p[0] - t * ex, z - p[1] - t * ez));
        if (p[1] > z !== q2[1] > z && x < (ex * (z - p[1])) / ez + p[0]) dedans = !dedans;
      });
      const manque = 1.8 - (dedans ? -d : d);
      if (manque > 0 && (!pire || manque > pire.manque)) pire = { manque, a, c };
    }
  }
  if (!pire) continue;
  const l = Math.hypot(pire.c[0] - pire.a[0], pire.c[1] - pire.a[1]);
  const nx = -(pire.c[1] - pire.a[1]) / l, nz = (pire.c[0] - pire.a[0]) / l;
  const cx = b.c.reduce((s, p) => s + p[0], 0) / b.c.length, cz = b.c.reduce((s, p) => s + p[1], 0) / b.c.length;
  const s = Math.sign((cx - pire.a[0]) * nx + (cz - pire.a[1]) * nz) * Math.min(max, pire.manque);
  b.c = b.c.map((p) => rond([p[0] + nx * s, p[1] + nz * s]));
  ecartes++;
}
console.log(`${ecartes} déplacements de bâtiments mordant sur une rue`);

writeFileSync('src/assets/quartier.json', JSON.stringify({ credit: q.meta.credit, licence: 'ODbL 1.0', source: q.meta.source, zone: ZONE, batiments, rues }));
console.log(`${batiments.length} bâtiments, ${rues.length} tronçons de rue`);
