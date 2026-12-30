/** Poussière soulevée par la roue arrière sur la terre et le sable. */
import * as THREE from 'three';

const N = 90;

export class Poussiere {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(N * 3);
  private readonly etat = new Float32Array(N * 2); // taille, opacité
  private readonly vit = new Float32Array(N * 3);
  private readonly age = new Float32Array(N).fill(9);
  private suivant = 0;
  private reste = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('etat', new THREE.BufferAttribute(this.etat, 2));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { echelle: { value: 600 }, teinte: { value: new THREE.Color() } },
      vertexShader: `attribute vec2 etat; varying float a; uniform float echelle;
        void main() { a = etat.y; vec4 p = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * p; gl_PointSize = min(220., etat.x * echelle / max(.5, -p.z)); }`,
      fragmentShader: `uniform vec3 teinte; varying float a; void main() {
        float d = length(gl_PointCoord - .5) * 2.;
        gl_FragColor = vec4(teinte, a * pow(max(0., 1. - d), 1.4));
        #include <colorspace_fragment>
      }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }

  /** `mouille` : au-delà de 0,4, la roue projette de l'eau au lieu de la poussière. `jour` règle la clarté. */
  avancer(mouille: number, jour: number, dt: number, x: number, z: number, cap: number, vitesse: number, actif: boolean, hauteurEcran: number): void {
    (this.points.material as THREE.ShaderMaterial).uniforms.echelle!.value = hauteurEcran;
    const eau = mouille > 0.4;
    (this.points.material as THREE.ShaderMaterial).uniforms.teinte!.value.set(eau ? 0xc9d2d8 : 0xe8d0b0).multiplyScalar(0.12 + 0.88 * jour);
    if (eau ? vitesse > 5 : actif && vitesse > 2) {
      this.reste += dt * Math.min(55, vitesse * 5);
      while (this.reste > 1) {
        this.reste--;
        const i = this.suivant++ % N;
        this.age[i] = 0;
        const j = i * 3;
        this.pos[j] = x + Math.sin(cap) * 0.7 + (Math.random() - 0.5) * 0.2;
        this.pos[j + 1] = 0.08;
        this.pos[j + 2] = z + Math.cos(cap) * 0.7 + (Math.random() - 0.5) * 0.2;
        this.vit[j] = Math.sin(cap) * vitesse * 0.12 + (Math.random() - 0.5) * 0.9 + 0.3;
        this.vit[j + 1] = 0.35 + Math.random() * 0.7;
        this.vit[j + 2] = Math.cos(cap) * vitesse * 0.12 + (Math.random() - 0.5) * 0.9;
      }
    }
    for (let i = 0; i < N; i++) {
      const t = (this.age[i]! += dt) / 1.5;
      this.etat[i * 2] = 0.35 + t * 1.5;
      this.etat[i * 2 + 1] = t < 1 ? 0.3 * (1 - t) : 0;
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k;
        this.vit[j]! *= Math.exp(-dt * 1.6);
        this.pos[j]! += this.vit[j]! * dt;
      }
    }
    this.points.geometry.attributes.position!.needsUpdate = true;
    this.points.geometry.attributes.etat!.needsUpdate = true;
  }
}
