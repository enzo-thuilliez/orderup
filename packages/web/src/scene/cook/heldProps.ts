/**
 * What the cooks hold, for the whole kitchen: one instanced mesh per kind of prop, so twenty
 * cooks with a knife cost one draw call. Between `begin` and `end`, each cook adds its own.
 */
import * as THREE from 'three';
import { PROP_KINDS, type CookModel, type PropKind } from './model';

/** Cooks and commis holding the same thing at once. */
const MAX = 48;

export class HeldProps {
  readonly object = new THREE.Group();
  private readonly pools = new Map<string, THREE.InstancedMesh>();

  constructor(model: CookModel) {
    this.object.name = 'held-props';
    for (const kind of PROP_KINDS) {
      for (const { bone, geometry } of model.props[kind]) {
        const pool = new THREE.InstancedMesh(geometry, model.material, MAX);
        pool.name = `prop-${bone}`;
        pool.castShadow = true;
        pool.receiveShadow = true;
        pool.frustumCulled = false;
        pool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        pool.count = 0;
        pool.visible = false;
        this.pools.set(bone, pool);
        this.object.add(pool);
      }
    }
  }

  begin(): void {
    for (const pool of this.pools.values()) pool.count = 0;
  }

  /** `bone` moves the prop: its place in the world, and nothing if its size is zero. */
  add(bone: string, matrix: THREE.Matrix4): void {
    const pool = this.pools.get(bone);
    if (pool && pool.count < MAX) pool.setMatrixAt(pool.count++, matrix);
  }

  end(): void {
    for (const pool of this.pools.values()) {
      pool.visible = pool.count > 0;
      if (pool.visible) pool.instanceMatrix.needsUpdate = true;
    }
  }
}

/** The bones to draw for a prop. The pan comes with its food, the bell with its button. */
export function bonesOf(model: CookModel, kind: PropKind): string[] {
  return model.props[kind].map((piece) => piece.bone);
}
