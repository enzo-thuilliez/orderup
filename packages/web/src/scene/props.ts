/** Models made by `npm run assets`, served next to the page. Each one has a row in ASSETS.md. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { KitchenMaterial } from './kitchenMaterial';

/** One mesh each. */
export const PROP_NAMES = [
  'kitchen',
  'wall-back',
  'wall-left',
  'wall-right',
  'table-setting',
] as const;
export type PropName = (typeof PROP_NAMES)[number];

/** Its parts move on their own: one mesh per named node, around its pivot. */
export const PARTS_FILE = 'parts';

export interface Props {
  geometry: Record<PropName, THREE.BufferGeometry>;
  parts: Map<string, THREE.BufferGeometry>;
  /** The surface of every prop. */
  material: KitchenMaterial;
}

/** `read` returns the bytes of a file in `assets/`. */
export async function loadProps(read: (file: string) => Promise<ArrayBuffer>): Promise<Props> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const load = async (name: string) =>
    (await loader.parseAsync(await read(`${name}.glb`), '')).scene;
  const [moving, ...still] = await Promise.all([PARTS_FILE, ...PROP_NAMES].map(load));
  const geometry = {} as Props['geometry'];
  PROP_NAMES.forEach((name, i) => {
    const [only, ...more] = [...geometries(still[i]!).values()];
    if (!only || more.length) throw new Error(`${name} has ${more.length + 1} meshes, not one`);
    geometry[name] = only;
  });
  return { geometry, parts: geometries(moving!), material: new KitchenMaterial() };
}

export async function fetchAsset(file: string): Promise<ArrayBuffer> {
  const res = await fetch(`${import.meta.env.BASE_URL}assets/${file}`);
  if (!res.ok) throw new Error(`${file} answered ${res.status}`);
  return res.arrayBuffer();
}

/** The geometry of each mesh, by the name of its node, which also undoes the quantization. */
function geometries(scene: THREE.Object3D): Map<string, THREE.BufferGeometry> {
  const found = new Map<string, THREE.BufferGeometry>();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const geometry = o.geometry as THREE.BufferGeometry;
    for (const [key, attribute] of Object.entries(geometry.attributes)) {
      const own = attribute as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
      geometry.setAttribute(key, key === 'position' ? asFloats(own) : alone(own));
    }
    if (!geometry.attributes.color) {
      const white = new Uint8Array(geometry.attributes.position!.count * 3).fill(255);
      geometry.setAttribute('color', new THREE.BufferAttribute(white, 3, true));
    }
    found.set(o.name, geometry.applyMatrix4(o.matrixWorld));
  });
  return found;
}

/** Small integers can't hold positions in metres. */
function asFloats(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) {
    for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
  }
  return new THREE.BufferAttribute(out, a.itemSize);
}

/** The same small numbers, out of the buffer they share with others. */
function alone(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  if (!('data' in a)) return a;
  const { array, stride } = a.data;
  const out = new (array.constructor as Uint8ArrayConstructor)(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) {
    for (let c = 0; c < a.itemSize; c++)
      out[i * a.itemSize + c] = array[i * stride + a.offset + c]!;
  }
  return new THREE.BufferAttribute(out, a.itemSize, a.normalized);
}
