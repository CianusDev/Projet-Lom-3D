/**
 * Ville vue de loin : tous les bâtiments et les arbres du plan en formes très simples, en trois appels
 * de dessin. Chaque élément s'efface dès que son morceau détaillé est prêt (voir troncons.ts).
 */
import * as THREE from 'three';
import { hasard, Lot } from '../outils';
import { STYLES, toitPlat } from './batiments';
import { TEMPS } from './materiaux';
import { ARBRES, BATIMENTS, distancePlage, ZONE } from './plan';
import { centreDe } from './style';
import { COTE, type Troncons } from './troncons';

function materiau(troncons: Troncons, instancie: boolean): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: instancie ? THREE.DoubleSide : THREE.FrontSide });
  const { width: ni, height: nj } = troncons.masque.image;
  m.onBeforeCompile = (s) => {
    s.uniforms.uNuit = TEMPS.nuit;
    s.uniforms.uMasque = { value: troncons.masque };
    s.uniforms.uGrille = { value: new THREE.Vector4(ZONE.x0, ZONE.z0, ni * COTE, nj * COTE) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uMasque; uniform vec4 uGrille; ${instancie ? '' : 'attribute vec3 centre;'} varying vec3 vMur;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec2 c = ${instancie ? 'instanceMatrix[3].xz' : 'centre.xy'};
        vMur = vec3(uv, ${instancie ? '0.' : 'centre.z'});
        vec2 q = (c - uGrille.xy) / uGrille.zw;
        if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1. && texture2D(uMasque, q).r > .5) gl_Position = vec4(2., 2., 2., 1.);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNuit; varying vec3 vMur;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vMur.z > 0.) {
          // Fenêtres suggérées, une par travée et par étage ; quelques-unes s'allument la nuit.
          vec2 q = vMur.xy / vec2(3., 3.15);
          vec2 f = abs(fract(q) - .5);
          float net = 1. - smoothstep(.2, .7, max(fwidth(q.x), fwidth(q.y)));
          float vitre = step(f.x, .2) * step(f.y, .22) * step(vMur.y, vMur.z - .6);
          float hasard = fract(sin(dot(floor(q) + floor(vMur.z + .37), vec2(12.99, 78.23))) * 43758.5);
          vitre *= step(.3, hasard);
          diffuseColor.rgb *= 1. - .62 * mix(.13, vitre, net);
          totalEmissiveRadiance += vec3(1., .72, .4) * uNuit * .75 * mix(.05, vitre * step(.66, hasard), net);
        }`);
  };
  m.customProgramCacheKey = () => `lointain${instancie}`;
  return m;
}

export function creerLointain(troncons: Troncons): THREE.Object3D[] {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], cen: number[] = [];
  const pied = new THREE.Color(), haut = new THREE.Color();
  const bloc = (c: [number, number][], h: number, mur: number, toit: number, fenetres = true) => {
    const [cx, cz] = centreDe(c);
    haut.set(mur);
    pied.set(mur).multiplyScalar(0.72);
    c.forEach((a, i) => {
      const b = c[(i + 1) % c.length]!, dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      if (l < 0.4) return;
      for (const [p, y, u] of [[a, 0, 0], [a, h, 0], [b, h, l], [a, 0, 0], [b, h, l], [b, 0, l]] as const) {
        pos.push(p[0], y, p[1]);
        nor.push(dz / l, 0, -dx / l);
        const k = y ? haut : pied;
        col.push(k.r, k.g, k.b);
        uv.push(u, y);
        cen.push(cx, cz, fenetres ? h : 0);
      }
    });
    const g = toitPlat(c).toNonIndexed(), p = g.attributes.position!;
    haut.set(toit);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), h, p.getZ(i));
      nor.push(0, 1, 0);
      col.push(haut.r, haut.g, haut.b);
      uv.push(0, 0);
      cen.push(cx, cz, 0);
    }
  };
  BATIMENTS.forEach((b, i) => {
    const s = STYLES[i]!;
    if (b.nom === 'Grand Marché') bloc(b.c, 17.8, 0xb9b0a0, 0xb7b0a4);
    else if (b.nom?.startsWith('Cathédrale')) bloc(b.c, 9, 0xc79a86, 0x4d8a58, false);
    else bloc(b.c, s.h, s.mur, s.toit);
  });
  // Clochers, visibles de tout le quartier.
  for (const d of [-5.4, 5.4]) {
    const x = 101.3 + d * 0.954 + 0.75, z = 59 - d * 0.3 + 2.4, t = 2.3;
    bloc([[x - t, z - t], [x + t, z - t], [x + t, z + t], [x - t, z + t]], 19, 0xb98472, 0x8a4a38, false);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + 0.78, b = a + Math.PI / 2;
      haut.set(0x8a4a38);
      for (const p of [[x + Math.cos(b) * 1.8, 19, z + Math.sin(b) * 1.8], [x + Math.cos(a) * 1.8, 19, z + Math.sin(a) * 1.8], [x, 34, z]]) {
        pos.push(...(p as [number, number, number]));
        nor.push(Math.cos(a + 0.78), 0.1, Math.sin(a + 0.78));
        col.push(haut.r, haut.g, haut.b);
        uv.push(0, 0);
        cen.push(101.3, 70, 0);
      }
    }
  }
  // Au-delà des données : silhouettes inventées, pour que la ville ne s'arrête pas net.
  const r = hasard(515);
  for (let k = 0; k < 1500; k++) {
    const x = ZONE.x0 - 480 + r() * (ZONE.x1 - ZONE.x0 + 960), z = ZONE.z0 - 480 + r() * 1300;
    if ((x > ZONE.x0 - 12 && x < ZONE.x1 + 12 && z > ZONE.z0 - 12) || distancePlage(x, z) > -28) continue;
    const l = 5 + r() * 9, p = 5 + r() * 9, a = -0.3 + (r() - 0.5) * 0.1, c = Math.cos(a), n = Math.sin(a);
    const coin = (u: number, v: number): [number, number] => [x + c * u * l + n * v * p, z - n * u * l + c * v * p];
    bloc([coin(-1, -1), coin(1, -1), coin(1, 1), coin(-1, 1)], 3.4 + Math.floor(r() * r() * 5) * 3.1, [0xefe4c8, 0xe3cb7e, 0xd8cdb6, 0xa8a196, 0xe4b7a4][Math.floor(r() * 5)]!, [0x8a4f38, 0x93989a, 0xa39c90][Math.floor(r() * 3)]!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('centre', new THREE.Float32BufferAttribute(cen, 3));
  const ville = new THREE.Mesh(g, materiau(troncons, false));
  ville.frustumCulled = false;

  const manguier = new Lot(), cocotier = new Lot();
  manguier.boite(0, 2, 0, 0.7, 4, 0.7, 0x6b5442);
  manguier.ajouter(new THREE.IcosahedronGeometry(3.9, 1).scale(1, 0.62, 1), new THREE.Matrix4().makeTranslation(0, 6, 0), 0x55803a, 0x3a5c2a);
  cocotier.boite(0.5, 6.7, 0, 0.3, 13.4, 0.3, 0x8c7860);
  for (let k = 0; k < 7; k++) cocotier.ajouter(new THREE.PlaneGeometry(4, 0.8).translate(2, 0, 0).rotateX(-1.2).rotateZ(-0.35 - (k % 3) * 0.25), new THREE.Matrix4().makeRotationY(k * 0.9).setPosition(1.25, 13.4, 0), 0x5f8a34);
  const arbres = ([['manguier', manguier], ['cocotier', cocotier]] as const).map(([sorte, lot]) => {
    const ici = ARBRES.filter((a) => a.sorte === sorte);
    const m = new THREE.InstancedMesh(lot.geometrie(), materiau(troncons, true), ici.length);
    ici.forEach((a, i) => m.setMatrixAt(i, new THREE.Matrix4().makeRotationY(a.x * 3).scale(new THREE.Vector3(a.taille, a.taille, a.taille)).setPosition(a.x, 0, a.z)));
    m.frustumCulled = false;
    return m;
  });
  return [ville, ...arbres];
}
