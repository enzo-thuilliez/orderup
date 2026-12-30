/** The table the kitchen is served on: where the tray and the cloth are. Pure, no three.js. */
import { PATIO, ROOM, type Point, type Rect } from './layout';

/** Outside of the enamel tray, around the room, the patio and where cooks come in. */
export const TRAY: Rect = {
  minX: ROOM.minX - 1.7,
  maxX: PATIO.maxX + 1.9,
  minZ: ROOM.minZ - 1.7,
  maxZ: ROOM.maxZ + 1.7,
};
export const TRAY_RADIUS = 2.6;
/** Height of the flat of the tray, just under the floor of the room. */
export const TRAY_Y = -0.2;
/** Height of the top of its rim. */
export const TRAY_LIP = 0.32;
export const CLOTH_Y = -0.95;

export const TRAY_CENTER: Point = {
  x: (TRAY.minX + TRAY.maxX) / 2,
  z: (TRAY.minZ + TRAY.maxZ) / 2,
};
export const TRAY_HALF: Point = {
  x: (TRAY.maxX - TRAY.minX) / 2,
  z: (TRAY.maxZ - TRAY.minZ) / 2,
};

/** Distance from the edge of the tray, negative on the tray. */
export function outsideTray(p: Point): number {
  const qx = Math.abs(p.x - TRAY_CENTER.x) - TRAY_HALF.x + TRAY_RADIUS;
  const qz = Math.abs(p.z - TRAY_CENTER.z) - TRAY_HALF.z + TRAY_RADIUS;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - TRAY_RADIUS;
}

/** The spot on the edge of the tray closest to a cook: their side of the table. */
export function sideOf(p: Point): Point {
  const x = Math.min(TRAY.maxX, Math.max(TRAY.minX, p.x));
  const z = Math.min(TRAY.maxZ, Math.max(TRAY.minZ, p.z));
  const gaps = [
    { d: x - TRAY.minX, at: { x: TRAY.minX, z } },
    { d: TRAY.maxX - x, at: { x: TRAY.maxX, z } },
    { d: TRAY.maxZ - z, at: { x, z: TRAY.maxZ } },
    { d: z - TRAY.minZ, at: { x, z: TRAY.minZ } },
  ];
  return gaps.reduce((best, gap) => (gap.d < best.d ? gap : best)).at;
}
