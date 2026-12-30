/** Reads `cook.glb`. Apart from `model.ts` so that the page starts without the loaders. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ATLAS_SIZE } from '../atlas';
import { CookModel, type BoneRest, type Part } from './model';

/** `read` returns the bytes of a file in `assets/`. */
export async function loadCookModel(
  read: (file: string) => Promise<ArrayBuffer>,
): Promise<CookModel> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(await read('cook.glb'), '');
  scene.updateMatrixWorld(true);
  const parts = new Map<string, Part>();
  let bones: BoneRest[] = [];
  scene.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    if (!bones.length) {
      const joints = o.skeleton.bones;
      bones = joints.map((b) => ({
        name: b.name,
        parent: joints.indexOf(b.parent as THREE.Bone),
        at: new THREE.Vector3().setFromMatrixPosition(b.matrixWorld),
      }));
    }
    parts.set(o.name, readPart(o.geometry as THREE.BufferGeometry));
  });
  return new CookModel(bones, parts);
}

function readPart(geometry: THREE.BufferGeometry): Part {
  const read = (name: string, size: number): Float32Array => {
    const a = geometry.getAttribute(name);
    const out = new Float32Array(a.count * size);
    for (let i = 0; i < a.count; i++) {
      for (let c = 0; c < size; c++) out[i * size + c] = a.getComponent(i, c);
    }
    return out;
  };
  const uv = read('uv', 2);
  const { count } = geometry.getAttribute('position');
  return {
    count,
    position: read('position', 3),
    normal: read('normal', 3),
    shade: read('color', 3),
    slot: Uint8Array.from({ length: count }, (_, i) => Math.floor(uv[i * 2]! * ATLAS_SIZE)),
    bone: Uint8Array.from(read('skinIndex', 4)),
    weight: read('skinWeight', 4),
    index: Uint32Array.from(geometry.index!.array),
  };
}
