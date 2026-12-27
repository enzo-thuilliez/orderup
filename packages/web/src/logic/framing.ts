/** Fits the kitchen and its labels to the window. Pure geometry, no three.js. */
import { PASS, PATIO, ROOM } from './layout';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Framing {
  position: Vec3;
  target: Vec3;
}

/** Room for the head, hat and name tag of a cook. */
const COOK_TOP = 2.6;
/** Share of the half-window kept free on each side. */
const MARGIN = 0.06;

/** Everywhere a cook can stop: the stations, the pass and the patio. */
const EXTENT: readonly Vec3[] = [0, COOK_TOP].flatMap((y) => [
  { x: ROOM.minX + 0.6, y, z: ROOM.minZ + 1 },
  { x: ROOM.minX + 0.6, y, z: PASS.z },
  { x: ROOM.maxX - 0.6, y, z: PASS.z },
  { x: PATIO.maxX - 0.6, y, z: PATIO.minZ + 1 },
  { x: PATIO.maxX - 0.6, y, z: PATIO.maxZ },
]);

/** From the kitchen to the camera: the usual three-quarter view, or along the room in a tall window. */
const WIDE_VIEW: Vec3 = { x: 7.2, y: 8.9, z: 13.3 };
const TALL_VIEW: Vec3 = { x: -13, y: 14, z: 6.5 };

/**
 * The overview pose that shows every spot a cook can stand on, as close as possible.
 * `fov` is the vertical field of view in degrees.
 */
export function frameKitchen(aspect: number, fov: number): Framing {
  const back = unit(aspect < 1 ? TALL_VIEW : WIDE_VIEW);
  const right = unit({ x: back.z, y: 0, z: -back.x });
  const up = cross(back, right);
  const tanY = Math.tan((fov * Math.PI) / 360) * (1 - MARGIN);
  const tanX = tanY * aspect;

  // Slide the target sideways and up until the tightest points on both sides sit at the edges.
  let target: Vec3 = { x: 1.8, y: 0.6, z: -0.8 };
  let distance = 0;
  for (let i = 0; i < 12; i++) {
    let [left, rightmost, low, high] = [0, 0, 0, 0];
    for (const p of EXTENT) {
      const v = sub(p, target);
      const depth = dot(v, back);
      left = Math.max(left, depth - dot(v, right) / tanX);
      rightmost = Math.max(rightmost, depth + dot(v, right) / tanX);
      low = Math.max(low, depth - dot(v, up) / tanY);
      high = Math.max(high, depth + dot(v, up) / tanY);
    }
    distance = Math.max(left, rightmost, low, high);
    target = add(target, right, ((rightmost - left) * tanX) / 2);
    target = add(target, up, ((high - low) * tanY) / 2);
  }
  return { position: add(target, back, distance), target };
}

/**
 * How far to move a label of `size` pixels, centred at `at`, so it stays inside a window
 * `available` pixels wide. A label wider than the window keeps its start visible.
 */
export function keepInside(at: number, size: number, available: number, margin = 6): number {
  const start = at - size / 2;
  const end = start + size;
  if (start < margin || size > available - 2 * margin) return margin - start;
  return end > available - margin ? available - margin - end : 0;
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function add(a: Vec3, b: Vec3, k: number): Vec3 {
  return { x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function unit(v: Vec3): Vec3 {
  const n = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / n, y: v.y / n, z: v.z / n };
}
