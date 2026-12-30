/**
 * What stands around the tray, as big as it is to a dish: cutlery on a napkin, salt and pepper,
 * the cloche that was just lifted, and a glass of water. The model comes from
 * `assets/blender/table/setting.py`, which also says where everything goes.
 */
import * as THREE from 'three';
import { CLOTH_Y } from '../logic/table';
import { palette } from '../palette';
import { finishTexture } from './atlas';
import type { Contact } from './cloth';
import type { Props } from './props';

const GLASS = { x: 3.5, z: -14.6, radius: 2.1, height: 7.4, water: 4.9 } as const;

export function buildSetting(props: Props): THREE.Mesh {
  const finish = finishTexture();
  const material = props.material.clone();
  material.roughness = 1;
  material.metalness = 1;
  material.roughnessMap = finish;
  material.metalnessMap = finish;
  const setting = new THREE.Mesh(props.geometry['table-setting'], material);
  setting.name = 'table-setting';
  setting.position.y = CLOTH_Y;
  setting.castShadow = true;
  setting.receiveShadow = true;
  return setting;
}

/** One see-through body: the glass, and the water in it a little bluer. */
export function buildGlass(): THREE.Mesh {
  const { radius: r, height: h, water } = GLASS;
  const outline = [
    [0, 0.5],
    [r * 0.72, 0.52],
    [r * 0.8, 0.75],
    [r * 0.86, water],
    [r * 0.86, water],
    [0, water],
    [0, water],
    [r * 0.86, water],
    [r * 0.93, h],
    [r, h + 0.03],
    [r * 1.03, h - 0.05],
    [r * 0.88, 0.5],
    [r * 0.84, 0.06],
    [0, 0.02],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geometry = new THREE.LatheGeometry(outline, 48);
  const { position } = geometry.attributes;
  const tint = new Float32Array(position!.count * 3);
  const [clear, blue] = [new THREE.Color(palette.glass), new THREE.Color(palette.sky)];
  for (let i = 0; i < position!.count; i++) {
    (position!.getY(i) <= water ? blue : clear).toArray(tint, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.06,
  });
  material.onBeforeCompile = (shader) => {
    // Clear in the middle, bright on the edges, and a reflection is never see-through.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float edge = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.5);
      float shine = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
      diffuseColor.a = clamp(0.10 + 0.55 * edge + 0.5 * smoothstep(1.0, 3.0, shine), 0.0, 1.0);
      #include <opaque_fragment>`,
    );
  };
  const glass = new THREE.Mesh(geometry, material);
  glass.name = 'glass';
  glass.position.set(GLASS.x, CLOTH_Y, GLASS.z);
  return glass;
}

function disc(x: number, z: number, r: number): Contact {
  return { distance: (px, pz) => Math.hypot(px - x, pz - z) - r, strength: 0.6, reach: 0.7 };
}

function slab(x: number, z: number, w: number, d: number): Contact {
  return {
    distance: (px, pz) =>
      Math.hypot(Math.max(0, Math.abs(px - x) - w / 2), Math.max(0, Math.abs(pz - z) - d / 2)),
    strength: 0.45,
    reach: 0.45,
  };
}

/** Where they touch the cloth: close to the places in the script. */
export const SETTING_CONTACTS: readonly Contact[] = [
  slab(-14.1, 1, 5.3, 10.7),
  slab(17.9, 0.1, 0.8, 14.6),
  slab(21, 0.8, 0.6, 12.4),
  disc(15.6, -17.6, 7.2),
  disc(-14.6, -11.4, 1.1),
  disc(-11.3, -13.4, 1.1),
  disc(GLASS.x, GLASS.z, 1.8),
];
