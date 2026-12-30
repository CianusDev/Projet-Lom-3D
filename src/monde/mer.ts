/** Golfe de Guinée : houle, rouleaux et écume sur la plage. Le rivage est celui de plan.ts. */
import * as THREE from 'three';
import { TEMPS } from './materiaux';
import { PENTE, rivage } from './plan';
import { textureFlaques } from './textures';

export function creerMer(): THREE.Mesh {
  // Les rangées de points suivent la côte, serrées près du bord et larges au loin.
  const rangs = [6, 4, 2, 0, -1.5, -3, -4.5, -6, -7.5, -9, -10.5, -12, -13.5, -15, -17, -19, -21, -23, -25, -27.5, -30, -33, -36, -40, -45, -52, -62, -78, -105, -150, -230, -400, -800, -1500];
  const N = 220, X = 1500;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  rangs.forEach((d, j) => {
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * 2 - 1, x = X * t * (0.35 + 0.65 * t * t);
      pos.push(x, 0, rivage(x) - d / PENTE);
      uv.push(x, d);
      if (j && i) {
        const a = (j - 1) * (N + 1) + i - 1, b = a + 1, c = a + N + 1, e = c + 1;
        idx.push(a, c, b, b, c, e);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTemps: TEMPS.temps, uZenith: TEMPS.zenith, uHorizon: TEMPS.horizon, uLueur: TEMPS.lueur, uSoleil: TEMPS.soleil, uNuit: TEMPS.nuit, uBruit: { value: textureFlaques() },
    },
    vertexShader: `
      uniform float uTemps; varying vec2 vC; varying vec3 vP; varying float vH, vCrete;
      #include <fog_pars_vertex>
      void main() {
        vC = uv;
        float d = -uv.y;
        // Rouleaux : ils avancent vers la plage, montent, puis s'écrasent.
        float ph = d / 15. + uTemps * .23 + sin(uv.x * .021) * .5 + sin(uv.x * .053 + 1.) * .16;
        float f = fract(ph);
        float cr = exp(-pow((f - .5) * (f < .5 ? 9. : 5.), 2.));
        float force = smoothstep(2., 9., d) * smoothstep(60., 20., d) * (.65 + .35 * sin(uv.x * .034 + floor(ph) * 2.4));
        vCrete = cr * force;
        vH = vCrete * 1.05 + smoothstep(20., 90., d) * .22 * (sin(d * .11 + uTemps * .8) + sin(uv.x * .06 + d * .05 - uTemps * .6));
        vec3 transformed = vec3(position.x, .04 + max(0., vH) + .75 * smoothstep(1., 70., d), position.z);
        vP = transformed;
        vec4 mvPosition = viewMatrix * vec4(transformed, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTemps, uNuit; uniform vec3 uZenith, uHorizon, uLueur, uSoleil; uniform sampler2D uBruit;
      varying vec2 vC; varying vec3 vP; varying float vH, vCrete;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float d = -vC.y;
        float b1 = texture2D(uBruit, vP.xz / 11. + vec2(.03, .021) * uTemps).r, b2 = texture2D(uBruit, vP.xz / 4.3 - vec2(.024, .035) * uTemps).r;
        float gros = texture2D(uBruit, vP.xz / 47. + .008 * uTemps).r;
        // La dernière vague monte sur le sable et se retire.
        float va = 2.6 + 2.2 * sin(uTemps * .55 + vC.x * .045) + 1.1 * sin(vC.x * .17 + uTemps * .2) + (b2 - .5) * 1.4;
        float recouvre = smoothstep(0., .5, d + va);
        if (recouvre < .01) discard;
        vec3 n = normalize(vec3((b1 - .5) * .5 + (b2 - .5) * .35, 1., (b2 - .5) * .5 + (b1 - gros) * .4));
        n = normalize(mix(vec3(0., 1., 0.), n, exp(-length(vP - cameraPosition) / 260.) * .8 + .2));
        vec3 v = normalize(cameraPosition - vP);
        float fr = .03 + .97 * pow(1. - max(0., dot(n, v)), 5.);
        float jour = max(.06, dot(uZenith, vec3(.4)));
        vec3 fond = mix(vec3(.42, .43, .30), vec3(.07, .37, .37), smoothstep(0., 22., d));
        fond = mix(fond, vec3(.015, .16, .27), smoothstep(20., 160., d)) * jour * 1.7;
        fond += vec3(.10, .26, .20) * vCrete * jour;
        vec3 r = reflect(-v, n);
        vec3 c = mix(fond, mix(uHorizon, uZenith, clamp(r.y * 1.5, 0., 1.)), fr * .6);
        c += uLueur * pow(max(0., dot(r, normalize(uSoleil))), 160.) * 2.2 * (1. - uNuit);
        float ec = smoothstep(.72, 1.02, vCrete + (b2 - .5) * .7) + smoothstep(.58, .85, b1 * .55 + b2 * .45 + vCrete * .25) * smoothstep(24., 4., d) * .7;
        ec = max(ec, smoothstep(1.5, .1, d + va) * (.5 + b2));
        c = mix(c, vec3(.95, .97, .97) * (uHorizon * .55 + uZenith * .35 + uLueur * .28 + .015), clamp(ec, 0., .93));
        gl_FragColor = vec4(c, recouvre * mix(.42, 1., smoothstep(-2., 8., d)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, .8 * smoothstep(fogNear, fogFar * 1.6, vFogDepth));
      }`,
  });
  const mer = new THREE.Mesh(g, m);
  mer.frustumCulled = false;
  mer.renderOrder = 3;
  return mer;
}
