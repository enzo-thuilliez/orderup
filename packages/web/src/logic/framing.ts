/** Fits the kitchen and its labels to the window. Pure geometry, no three.js. */
import { PASS, PATIO, ROOM, WALL_HEIGHT, type Rect } from './layout';
import { TRAY, TRAY_LIP, TRAY_RADIUS } from './table';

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

/** Share of the window kept free on each side, for what is written there. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const WIDE_INSETS: Insets = { top: 0.045, right: 0.03, bottom: 0.05, left: 0.03 };
/** The header and the list of cooks take the top and the bottom of a phone. */
const TALL_INSETS: Insets = { top: 0.13, right: 0.03, bottom: 0.14, left: 0.03 };

/** What the overview has to show: the tray, the walls, and a cook at the far ends. */
const EXTENT: readonly Vec3[] = [
  ...rounded(TRAY, TRAY_RADIUS, TRAY_LIP),
  ...corners(ROOM.minX, ROOM.maxX, ROOM.minZ, PASS.z, WALL_HEIGHT),
  ...corners(PATIO.minX, PATIO.maxX - 0.6, PATIO.minZ + 0.6, PATIO.maxZ, COOK_TOP),
];

/** From the kitchen to the camera, as one looks at a dish. Along the room in a tall window. */
const WIDE_VIEW: Vec3 = { x: 0.31, y: 0.79, z: 0.95 };
const TALL_VIEW: Vec3 = { x: -0.95, y: 1.5, z: 0.2 };
/** Height of the point the camera turns around: a cook's chest. */
const PIVOT_Y = 0.8;

/**
 * The overview pose that shows the whole tray between the insets, as close as possible.
 * `fov` is the vertical field of view in degrees.
 */
export function frameKitchen(
  aspect: number,
  fov: number,
  insets: Insets = aspect < 1 ? TALL_INSETS : WIDE_INSETS,
): Framing {
  const back = unit(aspect < 1 ? TALL_VIEW : WIDE_VIEW);
  const right = unit({ x: back.z, y: 0, z: -back.x });
  const up = cross(back, right);
  const tanY = Math.tan((fov * Math.PI) / 360);
  const tanX = tanY * aspect;
  const x = fit(right, back, tanX * (2 * insets.left - 1), tanX * (1 - 2 * insets.right));
  const y = fit(up, back, tanY * (2 * insets.bottom - 1), tanY * (1 - 2 * insets.top));
  const distance = Math.max(x.distance, y.distance);
  const origin: Vec3 = { x: 0, y: 0, z: 0 };
  const position = add(
    add(add(origin, right, x.shift(distance)), up, y.shift(distance)),
    back,
    distance,
  );
  return { position, target: add(position, back, (PIVOT_Y - position.y) / back.y) };
}

/** How far back, and how far along `axis`, the camera must be to see EXTENT between two slopes. */
function fit(axis: Vec3, back: Vec3, low: number, high: number) {
  let max = -Infinity;
  let min = Infinity;
  for (const p of EXTENT) {
    const along = dot(p, axis);
    const depth = dot(p, back);
    max = Math.max(max, along + high * depth);
    min = Math.min(min, along + low * depth);
  }
  return {
    distance: (max - min) / (high - low),
    shift: (distance: number) => (max - high * distance + min - low * distance) / 2,
  };
}

function corners(minX: number, maxX: number, minZ: number, maxZ: number, top: number): Vec3[] {
  return [minX, maxX].flatMap((x) => [minZ, maxZ].map((z) => ({ x, y: top, z })));
}

/** Points along the corners of a rounded rectangle. */
function rounded(r: Rect, radius: number, y: number): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    points.push({
      x: (c > 0 ? r.maxX - radius : r.minX + radius) + c * radius,
      y,
      z: (s > 0 ? r.maxZ - radius : r.minZ + radius) + s * radius,
    });
  }
  return points;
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
