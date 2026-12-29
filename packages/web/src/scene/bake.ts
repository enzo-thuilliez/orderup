/** Merge many small meshes into a few, with the palette colours in the vertices: fewer draw calls. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface Piece {
  geometry: THREE.BufferGeometry;
  color: THREE.ColorRepresentation;
  matrix: THREE.Matrix4;
  /** Index of the bone that moves this piece, for skinned meshes. */
  bone?: number;
}

/** One geometry out of many pieces, coloured per vertex. The pieces' own geometry is untouched. */
export function mergePieces(pieces: readonly Piece[]): THREE.BufferGeometry {
  const parts = pieces.map(({ geometry, color, matrix, bone }) => {
    const p = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const name of Object.keys(p.attributes)) {
      if (name !== 'position' && name !== 'normal') p.deleteAttribute(name);
    }
    p.applyMatrix4(matrix);
    const c = new THREE.Color(color);
    const n = p.attributes.position!.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    p.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (bone !== undefined) {
      const index = new Uint16Array(n * 4);
      const weight = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        index[i * 4] = bone;
        weight[i * 4] = 1;
      }
      p.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
      p.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
    }
    return p;
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** Mark an object (and everything under it) as moving or changing: `bakeStatic` leaves it alone. */
export function dynamic<T extends THREE.Object3D>(object: T): T {
  object.userData.dynamic = true;
  return object;
}

/**
 * Replace the static meshes under `group` by one mesh per kind of surface. Meshes merge when
 * they only differ by position, shape and colour. Emissive ones keep their colour's material.
 */
export function bakeStatic(group: THREE.Object3D): void {
  group.updateMatrixWorld(true);
  const toLocal = group.matrixWorld.clone().invert();
  const batches = new Map<string, { sample: THREE.Mesh; pieces: Piece[]; meshes: THREE.Mesh[] }>();

  const visit = (o: THREE.Object3D): void => {
    if (o.userData.dynamic) return;
    for (const child of o.children) visit(child);
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
    const m = o.material as THREE.MeshStandardMaterial;
    const glow = m.emissiveIntensity > 0 ? m.emissive.getHex() : '';
    const surface = [o.castShadow, o.receiveShadow, m.roughness, m.metalness, m.side, glow].join();
    let batch = batches.get(surface);
    if (!batch) batches.set(surface, (batch = { sample: o, pieces: [], meshes: [] }));
    batch.pieces.push({
      geometry: o.geometry as THREE.BufferGeometry,
      color: m.color,
      matrix: toLocal.clone().multiply(o.matrixWorld),
    });
    batch.meshes.push(o);
  };
  for (const child of group.children) visit(child);

  for (const { sample, pieces, meshes } of batches.values()) {
    const material = (sample.material as THREE.MeshStandardMaterial).clone();
    material.color.set(0xffffff);
    material.vertexColors = true;
    const merged = new THREE.Mesh(mergePieces(pieces), material);
    merged.name = 'baked';
    merged.castShadow = sample.castShadow;
    merged.receiveShadow = sample.receiveShadow;
    for (const m of meshes) m.removeFromParent();
    group.add(merged);
  }
}
