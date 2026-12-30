/** Models made by `npm run assets`, served next to the page. Each one has a row in ASSETS.md. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { atlasTexture } from './atlas';

export const PROP_NAMES = ['stock-pot', 'table-setting'] as const;
export type PropName = (typeof PROP_NAMES)[number];

export interface Props {
  geometry: Record<PropName, THREE.BufferGeometry>;
  /** Shared by every prop. */
  material: THREE.MeshStandardMaterial;
}

/** `read` returns the bytes of a file in `assets/`. */
export async function loadProps(read: (file: string) => Promise<ArrayBuffer>): Promise<Props> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loaded = await Promise.all(
    PROP_NAMES.map(async (name) => {
      const { scene } = await loader.parseAsync(await read(`${name}.glb`), '');
      return [name, singleGeometry(name, scene)] as const;
    }),
  );
  return {
    geometry: Object.fromEntries(loaded) as Props['geometry'],
    material: new THREE.MeshStandardMaterial({
      map: atlasTexture(),
      // White times the shade baked in the model.
      vertexColors: true,
      roughness: 0.7,
    }),
  };
}

export async function fetchAsset(file: string): Promise<ArrayBuffer> {
  const res = await fetch(`${import.meta.env.BASE_URL}assets/${file}`);
  if (!res.ok) throw new Error(`${file} answered ${res.status}`);
  return res.arrayBuffer();
}

/** The pipeline leaves one mesh per model. Its node undoes the quantization: apply it here. */
function singleGeometry(name: string, scene: THREE.Object3D): THREE.BufferGeometry {
  const meshes: THREE.Mesh[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });
  const mesh = meshes[0];
  if (!mesh || meshes.length > 1) throw new Error(`${name} has ${meshes.length} meshes, not one`);
  const geometry = mesh.geometry as THREE.BufferGeometry;
  for (const [key, attribute] of Object.entries(geometry.attributes)) {
    geometry.setAttribute(key, asFloats(attribute as THREE.BufferAttribute));
  }
  if (!geometry.attributes.color) {
    const white = new Float32Array(geometry.attributes.position!.count * 3).fill(1);
    geometry.setAttribute('color', new THREE.BufferAttribute(white, 3));
  }
  return geometry.applyMatrix4(mesh.matrixWorld);
}

/** Small integers can't hold positions in metres. */
function asFloats(a: THREE.BufferAttribute): THREE.BufferAttribute {
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) {
    for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
  }
  return new THREE.BufferAttribute(out, a.itemSize);
}
