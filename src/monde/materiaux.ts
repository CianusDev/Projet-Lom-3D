/** Matériaux qui réagissent à la nuit et à la pluie, à travers des réglages partagés. */
import * as THREE from 'three';
import { distanceMer, distanceMurs, distancePlage, distancesSols, ZONE } from './plan';
import { COTE, type Fabrique } from './troncons';
import { textureBitume, textureFlaques, texturePaves, textureSable } from './textures';

export const TEMPS = {
  /** 0 = jour, 1 = nuit noire. */ nuit: { value: 0 },
  /** 0 = sec, 1 = détrempé. */ mouille: { value: 0 },
  /** Horloge et couleurs du ciel, pour la mer. */ temps: { value: 0 },
  zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, lueur: { value: new THREE.Color() }, soleil: { value: new THREE.Vector3(0, 1, 0) },
};

/** Usure des murs, posée dans l'espace : la même façade n'a jamais deux fois les mêmes taches. */
const PATINE = `
        vec2 pan = vec2(vLieu.x + vLieu.z * 1.3, vLieu.y);
        float ta = texture2D(uTaches, pan / 13.).r, tb = texture2D(uTaches, pan / vec2(3.1, 5.3) + .37).r;
        float droit = 1. - smoothstep(.3, .7, vLieu.w);
        diffuseColor.rgb *= mix(1., .8 + .36 * ta, .8);
        // Poussière rouge projetée au pied des murs, au bord irrégulier.
        float boue = smoothstep(.95, .05, vLieu.y + (tb - .5) * 1.3) * droit;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.86, .62, .43) + vec3(.03, .015, .0), boue * .62);
        diffuseColor.rgb *= 1. - .3 * smoothstep(.6, .82, tb * .6 + ta * .4) * droit;`;
let taches: THREE.Texture | null = null;
const tachesMurs = () => (taches ??= textureFlaques());

/**
 * Façades et décor. L'attribut `aspect` d'un sommet porte deux réglages.
 * Lueur : combien il s'illumine la nuit ; les boutiques éclairent ainsi sans vraie lumière.
 * Motif : lames de volet ou claustras dessinés par le calcul, au lieu de milliers de petites pièces.
 */
export function materiauDecor(options: THREE.MeshLambertMaterialParameters = {}, patine = false): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...options });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNuit = TEMPS.nuit;
    s.uniforms.uMouille = TEMPS.mouille;
    s.uniforms.uHorizon = TEMPS.horizon;
    s.uniforms.uZenith = TEMPS.zenith;
    s.uniforms.uTaches = { value: patine ? tachesMurs() : null };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aspect; varying vec2 vAspect; varying vec2 vMetres; varying vec4 vLieu;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAspect = aspect; vMetres = uv * 4.; vLieu = vec4(position, abs(normal.y));');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNuit; uniform float uMouille; uniform vec3 uHorizon; uniform vec3 uZenith; varying vec2 vAspect; varying vec2 vMetres; varying vec4 vLieu; uniform sampler2D uTaches;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${patine ? PATINE : ''}
        if (vAspect.y > 190.) {
          // Vitre : le ciel, et la silhouette d'en face, s'y reflètent quand on la regarde de biais.
          vec3 vers = normalize(vViewPosition);
          vec3 re = (vec4(reflect(-vers, normal), 0.) * viewMatrix).xyz;
          float ville = .16 + .1 * sin(re.x * 9. + vLieu.z * .3) + .06 * sin(re.z * 23. + vLieu.x * .5);
          vec3 ciel = mix(uHorizon, uZenith, smoothstep(.05, .7, re.y));
          float f = .16 + .84 * pow(1. - clamp(dot(vers, normal), 0., 1.), 3.);
          float cadre = smoothstep(.0, .02, abs(fract(vMetres.x * .9) - .5));
          totalEmissiveRadiance += mix(vec3(.05, .045, .04) * (1. - uNuit), ciel, smoothstep(ville - .02, ville + .02, re.y)) * f * .75 * cadre;
        } else if (vAspect.y > 90.) {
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
        } else if (vAspect.y > 29.) {
          // Tôle ondulée ou lames verticales.
          float q = vMetres.x * (vAspect.y - 30.);
          float net = 1. - smoothstep(.25, .8, fwidth(q));
          diffuseColor.rgb *= 1. - .34 * mix(.5, .5 + .5 * sin(q * 6.283), net);
        } else if (vAspect.y > 0.) {
          float q = vMetres.y * vAspect.y;
          float net = 1. - smoothstep(.25, .8, fwidth(q));
          diffuseColor.rgb *= 1. - .42 * mix(.35, smoothstep(.55, .95, fract(q)), net);
        }
        totalEmissiveRadiance += diffuseColor.rgb * vAspect.x * uNuit * vec3(1., .74, .45);
        diffuseColor.rgb *= 1. - .16 * uMouille;`);
  };
  m.customProgramCacheKey = () => `decor${patine}`;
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
 * Carte du sol, 1 point par mètre : distance aux bords des pavés, du bitume, aux murs et à la mer.
 * D'abord grossière partout, elle s'affine avec chaque morceau de ville chargé.
 */
export class CarteSol {
  readonly l = ZONE.x1 - ZONE.x0 + 1;
  readonly h = ZONE.z1 - ZONE.z0 + 1;
  readonly texture: THREE.DataTexture;

  constructor(private readonly rendu: THREE.WebGLRenderer) {
    const PAS = 3;
    const donnees = new Uint8Array(this.l * this.h * 4);
    for (let j = 0; j < this.h; j += PAS) for (let i = 0; i < this.l; i += PAS) {
      const point = this.lire(ZONE.x0 + i, ZONE.z0 + j, 9);
      for (let b = j; b < Math.min(j + PAS, this.h); b++) for (let a = i; a < Math.min(i + PAS, this.l); a++) donnees.set(point, (b * this.l + a) * 4);
    }
    this.texture = this.creer(donnees, this.l, this.h);
    rendu.initTexture(this.texture);
  }

  private creer(d: Uint8Array, l: number, h: number): THREE.DataTexture {
    const t = new THREE.DataTexture(d, l, h, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  private lire(x: number, z: number, murs: number): [number, number, number, number] {
    const s = distancesSols(x, z);
    const octet = (d: number) => 128 + Math.max(-1, Math.min(1, d / 4)) * 127;
    return [octet(s.paves), octet(s.bitume), Math.max(0, Math.min(1, murs / 4)) * 255, distancePlage(x, z) > 0 ? Math.max(0, Math.min(170, distanceMer(x, z))) * 1.35 : 255];
  }

  readonly fabrique: Fabrique = (function* (this: CarteSol, morceau) {
    const i0 = morceau.x0 - ZONE.x0, j0 = morceau.z0 - ZONE.z0;
    const l = Math.min(COTE, this.l - i0), h = Math.min(COTE, this.h - j0);
    const d = new Uint8Array(l * h * 4);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < l; i++) d.set(this.lire(morceau.x0 + i, morceau.z0 + j, distanceMurs(morceau.x0 + i, morceau.z0 + j)), (j * l + i) * 4);
      if (j % 12 === 11) yield;
    }
    const t = this.creer(d, l, h);
    this.rendu.copyTextureToTexture(t, this.texture, null, new THREE.Vector2(i0, j0));
    t.dispose();
  } as Fabrique).bind(this);
}

/** Sol de la ville, en une seule surface : tout vient de la carte ci-dessus et de textures répétées. */
export function materiauSol(carte: CarteSol): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, map: textureSable() });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uMouille: TEMPS.mouille,
      uFlaques: { value: textureFlaques() },
      uCarte: { value: carte.texture },
      uPaves: { value: texturePaves() },
      uBitume: { value: textureBitume() },
      uZone: { value: new THREE.Vector4(ZONE.x0 - 0.5, ZONE.z0 - 0.5, carte.l, carte.h) },
      uTemps: TEMPS.temps,
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSol;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSol = (modelMatrix * vec4(transformed, 1.)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uMouille, uTemps; uniform sampler2D uFlaques, uCarte, uPaves, uBitume; uniform vec4 uZone; varying vec2 vSol;`)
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
        vec3 sable = mix(texture2D(map, vSol / 4.).rgb, texture2D(map, mat2(.8, .6, -.6, .8) * vSol / 10.7).rgb, .5) * mix(.88, 1.1, grand);
        // Les pavés suivent la direction dominante des rues.
        mat2 tour = mat2(.956, .292, -.292, .956);
        vec3 cPave = texture2D(uPaves, tour * vSol / 2.).rgb;
        vec3 cBitume = texture2D(uBitume, vSol / 5.).rgb;
        cPave = mix(cPave, sable, smoothstep(.5, .72, creux * .6 + grand * .4) * .75);
        cBitume = mix(cBitume, sable, smoothstep(.52, .74, creux * .5 + grand * .5) * .5);
        vec3 c = mix(sable, cPave, pave);
        c = mix(c, cBitume, bitume);
        // Plage : sable plus clair, puis lissé et sombre là où la mer vient de passer.
        float mer = carte.a * 255. / 1.35;
        float plage = smoothstep(.985, .93, carte.a) * dedans;
        vec3 cPlage = texture2D(map, vSol / 6.3 + .4).rgb * mix(vec3(1.2, 1.28, 1.36), vec3(1.34, 1.42, 1.5), smoothstep(.2, .8, grand) * .6 + .2);
        float trempe = smoothstep(9., 4.5, mer + creux * 2.5) * plage;
        cPlage = mix(cPlage, cPlage * vec3(.55, .56, .58), trempe);
        c = mix(c, cPlage, plage * (1. - max(pave, bitume)));
        c *= mix(.58, 1., smoothstep(-.05, .42, carte.b));
        // Traces de roues et d'huile : la chaussée n'a jamais une teinte uniforme.
        c *= mix(1., .86 + .28 * texture2D(uFlaques, vSol / vec2(7.7, 9.1) + .17).r, max(pave, bitume));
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
