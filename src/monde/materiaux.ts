/** Matériaux qui réagissent à la nuit et à la pluie, à travers des réglages partagés. */
import * as THREE from 'three';
import { textureFlaques } from './textures';

export const TEMPS = {
  /** 0 = jour, 1 = nuit noire. */ nuit: { value: 0 },
  /** 0 = sec, 1 = détrempé. */ mouille: { value: 0 },
};

/**
 * Façades et décor. L'attribut `eclat` d'un sommet dit combien il s'illumine la nuit :
 * les boutiques ouvertes et les fenêtres habitées éclairent sans coûter de vraie lumière.
 */
export function materiauDecor(options: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...options });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNuit = TEMPS.nuit;
    s.uniforms.uMouille = TEMPS.mouille;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float eclat; varying float vEclat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEclat = eclat;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNuit; uniform float uMouille; varying float vEclat;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vEclat * uNuit * vec3(1., .74, .45);
        diffuseColor.rgb *= 1. - .16 * uMouille;`);
  };
  m.customProgramCacheKey = () => 'decor';
  return m;
}

/** Sol : s'assombrit sous la pluie, puis brille là où l'eau s'accumule. */
export function materiauSol(options: THREE.MeshStandardMaterialParameters, absorbe: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...options });
  const flaques = { value: textureFlaques() };
  m.onBeforeCompile = (s) => {
    s.uniforms.uMouille = TEMPS.mouille;
    s.uniforms.uFlaques = flaques;
    s.uniforms.uAbsorbe = { value: absorbe };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSol;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSol = (modelMatrix * vec4(transformed, 1.)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uMouille; uniform float uAbsorbe; uniform sampler2D uFlaques; varying vec2 vSol;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float creux = texture2D(uFlaques, vSol / 13.).r * .7 + texture2D(uFlaques, vSol / 4.7 + .3).r * .3;
        float seuil = mix(1., .56 + .05 * uAbsorbe, uMouille);
        float flaque = smoothstep(seuil, seuil + .05, creux) * step(.02, uMouille);
        diffuseColor.rgb *= mix(1., mix(.6, .34, flaque), uMouille);`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = mix(1., mix(mix(.42, .8, uAbsorbe), .05, flaque), uMouille);`)
      // Un sol sec ne reflète pas le ciel ; une flaque, beaucoup.
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        radiance *= uMouille * mix(.7, 1.8, flaque);`);
  };
  m.customProgramCacheKey = () => 'sol';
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
