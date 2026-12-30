/** Traces de pneu laissées par un freinage appuyé ; les plus anciennes sont réutilisées. */
import * as THREE from 'three';

const NOMBRE = 180;
const LONG = 0.34;

export class Traces {
  readonly objet: THREE.InstancedMesh;
  private i = 0;
  private x = 0;
  private z = 0;
  private actif = false;
  private readonly m = new THREE.Matrix4();

  constructor() {
    this.objet = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.075, LONG * 1.06).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x15110d, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -14 }),
      NOMBRE,
    );
    this.objet.count = 0;
    this.objet.frustumCulled = false;
    this.objet.renderOrder = 5;
  }

  /** `x, z` : point de contact de la roue arrière. */
  avancer(x: number, z: number, glisse: boolean): void {
    if (!glisse) { this.actif = false; return; }
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    if (!this.actif || d > 2) {
      this.actif = true;
      this.x = x;
      this.z = z;
      return;
    }
    const a = Math.atan2(dx, dz);
    for (let s = LONG; s <= d; s += LONG) {
      this.m.makeRotationY(a).setPosition(this.x + Math.sin(a) * LONG * 0.5, 0.013, this.z + Math.cos(a) * LONG * 0.5);
      this.objet.setMatrixAt(this.i, this.m);
      this.i = (this.i + 1) % NOMBRE;
      this.objet.count = Math.min(NOMBRE, this.objet.count + 1);
      this.x += Math.sin(a) * LONG;
      this.z += Math.cos(a) * LONG;
      this.objet.instanceMatrix.needsUpdate = true;
    }
  }
}
