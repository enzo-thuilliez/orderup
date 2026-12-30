/**
 * What a cook finds at its station, in its own axes: x to its left, y up, z ahead, from where it
 * stands, in the size of the cook. Hands and kitchen are drawn from the same numbers, so a hand on a
 * handle stays on it while the door opens. Pure.
 */
import data from '../scene/kitchenParts.json';
import { BACK_COUNTER, ISLAND, STATIONS } from './layout';
import { movePose } from './moves';
import type { Act } from './played';
import { COOK_SCALE } from './pose';

export type StationKind =
  'prep' | 'soup' | 'salad' | 'grill' | 'pastry' | 'dishes' | 'bakery' | 'range' | 'griddle';

type Triple = [number, number, number];

/** Where a part of the kitchen rests. Written by assets/blender/build.py. */
export interface Place {
  model: string;
  /** Metres. */
  at: Triple;
  /** Around y, in radians. */
  turn: number;
  /** Its whole rotation, when it lies or leans. */
  quat?: [number, number, number, number];
  role?: string;
  /** Index in STATIONS of who uses it. */
  station?: number;
}

export const PLACES = data.places as unknown as readonly Place[];
const POINTS = data.stations as unknown as readonly {
  kind: StationKind;
  points: Record<string, Triple>;
}[];

export interface P {
  x: number;
  y: number;
  z: number;
}

/** What a cook takes in a hand. */
export type Tool = 'knife' | 'ladle' | 'tongs' | 'turner' | 'sponge' | 'dish';

export interface Bench {
  slot: number;
  kind: StationKind;
  /** How far ahead its counter begins. */
  edge: number;
  /** Something that doesn't move, by name (assets/blender/sets). */
  point(name: string): P;
  /** A point of a moving part, given in the part's own axes in metres, `since` into its action. */
  on(role: string, at: Triple, since?: number, i?: number): P;
  /** Where the palm goes to take a tool, or to put it back. */
  tool(tool: Tool): P;
}

export function stationKind(slot: number): StationKind {
  return POINTS[slot % POINTS.length]!.kind;
}

const benches = new Map<number, Bench>();

/** Null for the second cook of a shared station: one knife, one user. */
export function benchOf(slot: number): Bench | null {
  if (slot >= STATIONS.length) return null;
  let bench = benches.get(slot);
  if (!bench) benches.set(slot, (bench = makeBench(slot)));
  return bench;
}

/** Where it steams during an act, in metres in the kitchen, or null: only over hot things. */
export function steamAt(slot: number, act: Act, clock: number): P | null {
  const bench = benchOf(slot);
  if (!bench) return null;
  const at = hotSpot(bench, act, clock);
  if (!at) return null;
  const spot = STATIONS[slot]!;
  const c = Math.cos(spot.facing);
  const s = Math.sin(spot.facing);
  return {
    x: spot.x + (at.x * c + at.z * s) * COOK_SCALE,
    y: at.y * COOK_SCALE,
    z: spot.z + (at.z * c - at.x * s) * COOK_SCALE,
  };
}

function hotSpot(bench: Bench, act: Act, clock: number): P | null {
  switch (act) {
    case 'stir':
    case 'taste':
      return bench.point('pot');
    case 'flip':
    case 'turn':
      return bench.on('patty', [0, 0.03, 0], 0, 0);
    case 'toss':
      return bench.on('pan', [0, 0.06, 0]);
    case 'simmer':
      return bench.on('lid', [0, 0, 0]);
    case 'basket':
      return bench.on('basket', [0, 0.05, 0]);
    case 'scrub':
    case 'rinse':
      return bench.point('sink');
    case 'peel':
      return bench.on('peel', [0, 0.05, -0.3]);
    case 'oven':
      // Only while the door is open.
      return clock > 0.5 && clock < 2.6 ? bench.on('oven-door', [0, 0.45, 0]) : null;
    default:
      return null;
  }
}

function makeBench(slot: number): Bench {
  const { kind, points } = POINTS[slot]!;
  const part = (role: string, i: number) => {
    const place = PLACES.filter((p) => p.station === slot && p.role === role)[i];
    if (!place) throw new Error(`station ${slot} has no ${role} ${i}`);
    return place;
  };
  const front =
    STATIONS[slot]!.facing === 0
      ? ISLAND.z - ISLAND.depth / 2
      : BACK_COUNTER.z + BACK_COUNTER.depth / 2;
  return {
    slot,
    kind,
    edge: Math.abs(front - STATIONS[slot]!.z) / COOK_SCALE,
    point(name) {
      const at = points[name];
      if (!at) throw new Error(`station ${slot} has no point ${name}`);
      return seenFrom(slot, at);
    },
    on(role, at, since = 0, i = 0) {
      const place = part(role, i);
      const pose = movePose(role, since, i);
      const [x, y, z] = turned(at, pose.rx, pose.ry, pose.rz);
      return seenFrom(slot, inPlace(place, [x + pose.x, y + pose.y, z + pose.z]));
    },
    tool(tool) {
      const place = part(tool, 0);
      if (tool === 'sponge' || tool === 'dish') return seenFrom(slot, place.at);
      // The middle of the handle, from above.
      const [x, y, z] = inPlace(place, [0, -0.033, 0]);
      return seenFrom(slot, [x, y + 0.036, z]);
    },
  };
}

/** From the world to the axes of the cook at a station. */
function seenFrom(slot: number, [x, y, z]: Triple): P {
  const spot = STATIONS[slot]!;
  const dx = (x - spot.x) / COOK_SCALE;
  const dz = (z - spot.z) / COOK_SCALE;
  const c = Math.cos(spot.facing);
  const s = Math.sin(spot.facing);
  return { x: dx * c - dz * s, y: y / COOK_SCALE, z: dx * s + dz * c };
}

function inPlace({ at, turn, quat }: Place, p: Triple): Triple {
  const [x, y, z] = quat ? byQuaternion(p, quat) : turned(p, 0, turn, 0);
  return [x + at[0], y + at[1], z + at[2]];
}

/** Around z, then y, then x: the order of a three.js Euler. */
function turned([x, y, z]: Triple, rx: number, ry: number, rz: number): Triple {
  let [c, s] = [Math.cos(rz), Math.sin(rz)];
  [x, y] = [x * c - y * s, x * s + y * c];
  [c, s] = [Math.cos(ry), Math.sin(ry)];
  [x, z] = [x * c + z * s, z * c - x * s];
  [c, s] = [Math.cos(rx), Math.sin(rx)];
  [y, z] = [y * c - z * s, y * s + z * c];
  return [x, y, z];
}

function byQuaternion([x, y, z]: Triple, [a, b, c, w]: readonly number[]): Triple {
  const tx = 2 * (b! * z - c! * y);
  const ty = 2 * (c! * x - a! * z);
  const tz = 2 * (a! * y - b! * x);
  return [
    x + w! * tx + b! * tz - c! * ty,
    y + w! * ty + c! * tx - a! * tz,
    z + w! * tz + a! * ty - b! * tx,
  ];
}
