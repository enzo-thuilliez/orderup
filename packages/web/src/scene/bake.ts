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
