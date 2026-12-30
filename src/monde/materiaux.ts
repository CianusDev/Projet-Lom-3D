/** Matériaux qui réagissent à la nuit et à la pluie, à travers des réglages partagés. */
import * as THREE from 'three';
import { champBitume, champMurs, champPaves, NX, NZ, ZONE } from './plan';
import { textureBitume, textureFlaques, texturePaves, textureSable } from './textures';

export const TEMPS = {
  /** 0 = jour, 1 = nuit noire. */ nuit: { value: 0 },
  /** 0 = sec, 1 = détrempé. */ mouille: { value: 0 },
};

/**
 * Façades et décor. L'attribut `aspect` d'un sommet porte deux réglages.
 * Lueur : combien il s'illumine la nuit ; les boutiques éclairent ainsi sans vraie lumière.
 * Motif : lames de volet ou claustras dessinés par le calcul, au lieu de milliers de petites pièces.
 */
export function materiauDecor(options: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...options });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNuit = TEMPS.nuit;
    s.uniforms.uMouille = TEMPS.mouille;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aspect; varying vec2 vAspect; varying vec2 vMetres;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAspect = aspect; vMetres = uv * 4.;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNuit; uniform float uMouille; varying vec2 vAspect; varying vec2 vMetres;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vAspect.y > 90.) {
          // Briques en quinconce, joints clairs.
          vec2 q = vMetres * vec2(3., 7.);
          float rang = floor(q.y);
          q.x += .5 * mod(rang, 2.);
          vec2 g = abs(fract(q) - .5);
          float net = 1. - smoothstep(.25, .8, max(fwidth(q.x), fwidth(q.y)));
          float joint = max(smoothstep(.45, .48, g.x), smoothstep(.38, .45, g.y)) * net;
          float ton = fract(sin(dot(vec2(floor(q.x), rang), vec2(12.99, 78.23))) * 43758.5);
          diffuseColor.rgb *= mix(1., .82 + .36 * ton, net);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .4, .3), .45 * joint);
        } else if (vAspect.y > 50.) {
          vec2 q = vMetres * (vAspect.y - 50.);
          vec2 g = abs(fract(q) - .5);
          float net = 1. - smoothstep(.25, .8, max(fwidth(q.x), fwidth(q.y)));
          float trou = (1. - smoothstep(.24, .3, max(g.x, g.y))) * net + .3 * (1. - net);
          diffuseColor.rgb *= 1. - .82 * trou;
        } else if (vAspect.y > 0.) {
          float q = vMetres.y * vAspect.y;
          float net = 1. - smoothstep(.25, .8, fwidth(q));
          diffuseColor.rgb *= 1. - .42 * mix(.35, smoothstep(.55, .95, fract(q)), net);
        }
        totalEmissiveRadiance += diffuseColor.rgb * vAspect.x * uNuit * vec3(1., .74, .45);
        diffuseColor.rgb *= 1. - .16 * uMouille;`);
  };
  m.customProgramCacheKey = () => 'decor';
  return m;
}

/** Barreaux verticaux de rambarde, dessinés par transparence sur un seul panneau. */
export function materiauGrille(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aspect; varying vec2 vMetres;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMetres = uv * 4.;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMetres;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float q = vMetres.x * 6.5;
        float f = fwidth(q);
        diffuseColor.a = mix(1. - smoothstep(.09, .09 + f, abs(fract(q) - .5)), .2, smoothstep(.35, 1., f));`);
  };
  m.customProgramCacheKey = () => 'grille';
  return m;
}

/**
 * Sol du quartier, en une seule surface. Une carte indique la distance aux bords des chaussées
 * et aux murs ; les bords irréguliers, le sable et la poussière au pied des murs en découlent.
 */
export function materiauSol(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, map: textureSable() });
  const donnees = new Uint8Array(NX * NZ * 4);
  for (let i = 0; i < NX * NZ; i++) {
    donnees[i * 4] = 128 + Math.max(-1, Math.min(1, champPaves[i]! / 4)) * 127;
    donnees[i * 4 + 1] = 128 + Math.max(-1, Math.min(1, champBitume[i]! / 4)) * 127;
    donnees[i * 4 + 2] = Math.max(0, Math.min(1, champMurs[i]! / 4)) * 255;
    donnees[i * 4 + 3] = 255;
  }
  const carte = new THREE.DataTexture(donnees, NX, NZ, THREE.RGBAFormat);
  carte.magFilter = carte.minFilter = THREE.LinearFilter;
  carte.needsUpdate = true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uMouille: TEMPS.mouille,
      uFlaques: { value: textureFlaques() },
      uCarte: { value: carte },
      uPaves: { value: texturePaves() },
      uBitume: { value: textureBitume() },
      uZone: { value: new THREE.Vector4(ZONE.x0, ZONE.z0, ZONE.x1 - ZONE.x0, ZONE.z1 - ZONE.z0) },
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSol;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSol = (modelMatrix * vec4(transformed, 1.)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uMouille; uniform sampler2D uFlaques, uCarte, uPaves, uBitume; uniform vec4 uZone; varying vec2 vSol;`)
      .replace('#include <map_fragment>', `
        vec2 uvZ = (vSol - uZone.xy) / uZone.zw;
        float dedans = step(0., uvZ.x) * step(uvZ.x, 1.) * step(0., uvZ.y) * step(uvZ.y, 1.);
        vec4 carte = mix(vec4(0., 0., 1., 1.), texture2D(uCarte, uvZ), dedans);
        float creux = texture2D(uFlaques, vSol / 13.).r * .7 + texture2D(uFlaques, vSol / 4.7 + .3).r * .3;
        float grand = texture2D(uFlaques, vSol / 31. + .6).r;
        // Le bord de la chaussée ondule de quelques dizaines de centimètres.
        float bord = (creux - .53) * 5. + .25;
        float pave = smoothstep(-.12, .3, (carte.r - .502) * 8. - bord);
        float bitume = smoothstep(-.1, .12, (carte.g - .502) * 8. - bord * .7);
        vec3 sable = texture2D(map, vSol / 4.).rgb * mix(.86, 1.1, grand);
        // Les pavés suivent la direction dominante des rues.
        mat2 tour = mat2(.956, .292, -.292, .956);
        vec3 cPave = texture2D(uPaves, tour * vSol / 2.).rgb;
        vec3 cBitume = texture2D(uBitume, vSol / 5.).rgb;
        cPave = mix(cPave, sable, smoothstep(.5, .72, creux * .6 + grand * .4) * .75);
        cBitume = mix(cBitume, sable, smoothstep(.52, .74, creux * .5 + grand * .5) * .5);
        vec3 c = mix(sable, cPave, pave);
        c = mix(c, cBitume, bitume);
        c *= mix(.58, 1., smoothstep(-.05, .42, carte.b));
        float absorbe = 1. - max(pave, bitume);
        float seuil = mix(1., .56 + .04 * absorbe, uMouille);
        float flaque = smoothstep(seuil, seuil + .05, creux) * step(.02, uMouille);
        diffuseColor.rgb *= c * mix(1., mix(.6, .34, flaque), uMouille);`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = mix(1., mix(mix(.42, .8, absorbe), .05, flaque), uMouille);`)
      // Un sol sec ne reflète pas le ciel ; une flaque, beaucoup.
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        radiance *= uMouille * mix(.7, 1.8, flaque);`);
  };
  return m;
}

/** Couches minces posées sur le sol : elles foncent seulement. */
export function materiauCouche(options: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial(options);
  m.onBeforeCompile = (s) => {
    s.uniforms.uMouille = TEMPS.mouille;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uMouille;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 1. - .42 * uMouille;');
  };
  m.customProgramCacheKey = () => 'couche';
  return m;
}
