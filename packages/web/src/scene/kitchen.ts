/**
 * The kitchen itself: a set modelled in Blender (assets/blender), its moving parts, and the rail
 * the tickets hang from. Until the models are there, or when they fail to load, plain counters
 * stand in for them.
 */
import * as THREE from 'three';
import {
  BACK_COUNTER,
  COFFEE_TABLE,
  COFFEE_TABLE_RADIUS,
  ISLAND,
  ISLAND_XS,
  PASS,
  PATIO,
  ROOM,
  type Rect,
} from '../logic/layout';
import { ACTION_OF, type KitchenAction } from '../logic/moves';
import { palette } from '../palette';
import { mergePieces, type Piece } from './bake';
import { Bubbles } from './bubbles';
import { KitchenParts, PLACES } from './kitchenParts';
import { KitchenMaterial } from './kitchenMaterial';
import data from './kitchenParts.json';
import { mat } from './materials';
import type { PropName, Props } from './props';

export const COUNTER_HEIGHT = 0.95;
/** Height of the rail the tickets hang from, above the pass. Also in assets/blender/sets/service.py. */
export const RAIL_Y = 2.45;
export const RAIL_Z = PASS.z + 0.1;

export type StationKind = 'grill' | 'prep' | 'pastry' | 'salad' | 'dishes';
type Hand = Readonly<Record<string, readonly [number, number, number]>>;

/** What a cook finds at a station. Same order as STATIONS in logic/layout.ts. */
export interface KitchenStation {
  kind: StationKind;
  /** Points for the left hand in metres, by name. `rest` is always there. */
  left: Hand;
  right: Hand;
  /** What `play` can do here. */
  actions: readonly KitchenAction[];
  /** Start an action at kitchen time `at`, the time given to `update`. */
  play(action: KitchenAction, at: number): void;
}

export interface Kitchen {
  group: THREE.Group;
  /** Parent for the tickets, positioned at the rail. */
  rail: THREE.Group;
  stations: readonly KitchenStation[];
  /** Fade the walls between the camera and the room (orbit view). */
  fadeWalls(camera: THREE.Vector3, enabled: boolean): void;
  /** Put the models in place, once they are loaded. */
  addProps(props: Props): void;
  /** Animate the bell, the flames, and what `play` started. */
  update(t: number, ringing: boolean): void;
}

/** True when the camera is behind the wall. */
const WALLS: readonly [PropName, (camera: THREE.Vector3) => boolean][] = [
  ['wall-back', (p) => p.z < ROOM.minZ],
  ['wall-left', (p) => p.x < ROOM.minX],
  ['wall-right', (p) => p.x > ROOM.maxX],
];

export function buildKitchen(): Kitchen {
  const group = new THREE.Group();
  group.name = 'kitchen';
  const plain = plainKitchen();
  group.add(plain);
  buildGround(group);
  buildLights(group);
  const rail = new THREE.Group();
  rail.position.set(0, RAIL_Y, RAIL_Z + 0.03);
  group.add(rail);

  let parts: KitchenParts | null = null;
  let surface: KitchenMaterial | null = null;
  const bubbles = new Bubbles();
  let walls: { material: KitchenMaterial; behind(p: THREE.Vector3): boolean; faded: boolean }[] =
    [];

  const stations = data.stations.map(({ kind, left, right }, i): KitchenStation => {
    const roles = PLACES.filter((p) => p.station === i).map((p) => ACTION_OF[p.role ?? '']);
    return {
      kind: kind as StationKind,
      left: left as unknown as Hand,
      right: right as unknown as Hand,
      actions: [...new Set(roles.filter((a) => a !== undefined))],
      play: (action, at) => parts?.play(action, at, i),
    };
  });

  return {
    group,
    rail,
    stations,
    fadeWalls(camera, enabled) {
      for (const wall of walls) {
        const fade = enabled && wall.behind(camera);
        if (fade === wall.faded) continue;
        wall.faded = fade;
        wall.material.transparent = fade;
        wall.material.opacity = fade ? 0.14 : 1;
        wall.material.depthWrite = !fade;
        wall.material.needsUpdate = true;
      }
    },
    addProps(props) {
      surface = props.material;
      parts = new KitchenParts(props);
      const solid = (name: PropName, material: THREE.Material) => {
        const mesh = new THREE.Mesh(props.geometry[name], material);
        mesh.name = name;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      };
      solid('kitchen', surface);
      walls = WALLS.map(([name, behind]) => {
        const material = new KitchenMaterial();
        solid(name, material);
        return { material, behind, faded: false };
      });
      group.add(parts.mesh, bubbles.mesh);
      plain.removeFromParent();
      plain.geometry.dispose();
    },
    update(t, ringing) {
      parts?.update(t, ringing);
      bubbles.update(t);
      if (surface) surface.fire.value = 1 + 0.1 * Math.sin(t * 7) + 0.06 * Math.sin(t * 17 + 1);
    },
  };
}

/** Boxes where the furniture goes, enough to follow the cooks. */
function plainKitchen(): THREE.Mesh {
  const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const pieces: Piece[] = [];
  const box = (r: Rect, y: number, h: number, color: number) => {
    const size = new THREE.Vector3(r.maxX - r.minX, h, r.maxZ - r.minZ);
    const at = new THREE.Vector3((r.minX + r.maxX) / 2, y, (r.minZ + r.maxZ) / 2);
    const matrix = new THREE.Matrix4().compose(at, new THREE.Quaternion(), size);
    pieces.push({ geometry: unit, color, matrix });
  };
  const counter = (r: Rect, h = COUNTER_HEIGHT) => {
    box(r, 0, h - 0.06, palette.counter);
    box(r, h - 0.06, 0.06, palette.counterTop);
  };
  const around = (x: number, z: number, w: number, d: number): Rect => ({
    minX: x - w / 2,
    maxX: x + w / 2,
    minZ: z - d / 2,
    maxZ: z + d / 2,
  });
  box(ROOM, -0.2, 0.2, palette.floorTile);
  box(PATIO, -0.2, 0.2, palette.patio);
  const { z, depth, minX, maxX } = BACK_COUNTER;
  counter(around((minX + maxX) / 2, z, maxX - minX, depth));
  counter(around((PASS.minX + PASS.maxX) / 2, PASS.z, PASS.maxX - PASS.minX, PASS.depth));
  for (const x of ISLAND_XS) counter(around(x, ISLAND.z, ISLAND.width, ISLAND.depth));
  const { x, z: tableZ } = COFFEE_TABLE;
  counter(around(x, tableZ, COFFEE_TABLE_RADIUS * 2, COFFEE_TABLE_RADIUS * 2), 0.9);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(mergePieces(pieces), material);
  unit.dispose();
  mesh.name = 'plain-kitchen';
  mesh.receiveShadow = true;
  return mesh;
}

function buildGround(group: THREE.Group): void {
  const grass = new THREE.Mesh(new THREE.CircleGeometry(40, 24), mat(palette.grass));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.21;
  grass.receiveShadow = true;
  group.add(grass);
}

function buildLights(group: THREE.Group): void {
  group.add(new THREE.HemisphereLight(palette.ambient, palette.night, 1.3));
  const sun = new THREE.DirectionalLight(palette.lampLight, 1.6);
  sun.position.set(-6, 12, 8);
  sun.target.position.set(1, 0, -1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -14;
  c.right = 14;
  c.top = 12;
  c.bottom = -12;
  c.near = 1;
  c.far = 40;
  sun.shadow.bias = -0.0005;
  group.add(sun, sun.target);
  for (const [x, y, z, i] of [
    [-3, 2.2, 0, 14],
    [3, 2.2, 0, 14],
    [0, 1.9, 3.8, 10],
    [10.5, 2.3, -3.5, 10],
  ] as const) {
    const p = new THREE.PointLight(palette.lampLight, i, 9, 1.6);
    p.position.set(x, y, z);
    group.add(p);
  }
}
