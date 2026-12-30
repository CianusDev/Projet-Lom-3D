/** Découpe le décor en carrés, pour ne dessiner que ceux qui sont proches et dans le champ de vision. */
import * as THREE from 'three';

const COTE = 48;
export const cleTroncon = (x: number, z: number) => `${Math.floor(x / COTE)},${Math.floor(z / COTE)}`;

export class Troncons {
  readonly racine = new THREE.Group();
  private readonly groupes = new Map<string, { groupe: THREE.Group; x: number; z: number }>();
  /** Au-delà, la brume cache tout. */
  portee = 230;

  /** `de` et `a` : distances, en mètres, entre lesquelles l'objet se dessine. */
  ajouter(cle: string, objet: THREE.Object3D, de = 0, a = Infinity): void {
    let g = this.groupes.get(cle);
    if (!g) {
      const [i, j] = cle.split(',').map(Number) as [number, number];
      g = { groupe: new THREE.Group(), x: (i + 0.5) * COTE, z: (j + 0.5) * COTE };
      this.groupes.set(cle, g);
      this.racine.add(g.groupe);
    }
    objet.userData = { de, a };
    g.groupe.add(objet);
  }

  /** Répartit des objets répétés : une instance par élément, un lot par carré. */
  instances<T extends { x: number; z: number }>(
    liste: readonly T[], forme: THREE.BufferGeometry, materiau: THREE.Material,
    pose: (t: T) => THREE.Matrix4, regler?: (m: THREE.InstancedMesh, ici: T[]) => void, de = 0, a = Infinity,
  ): void {
    const parCle = new Map<string, T[]>();
    for (const t of liste) {
      const k = cleTroncon(t.x, t.z);
      parCle.set(k, [...(parCle.get(k) ?? []), t]);
    }
    for (const [k, ici] of parCle) {
      const m = new THREE.InstancedMesh(forme, materiau, ici.length);
      ici.forEach((t, i) => m.setMatrixAt(i, pose(t)));
      m.computeBoundingSphere();
      regler?.(m, ici);
      this.ajouter(k, m, de, a);
    }
  }

  avancer(x: number, z: number): void {
    for (const g of this.groupes.values()) {
      const d = Math.hypot(Math.max(0, Math.abs(g.x - x) - COTE / 2), Math.max(0, Math.abs(g.z - z) - COTE / 2));
      g.groupe.visible = d < this.portee;
      if (g.groupe.visible) for (const o of g.groupe.children) o.visible = d >= o.userData.de && d < o.userData.a;
    }
  }
}

export const ombres = (m: THREE.Mesh) => {
  m.castShadow = m.receiveShadow = true;
};
