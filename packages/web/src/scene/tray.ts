/** The white enamel tray with its blue rim, and the few chips that show it has been used. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLOTH_Y, TRAY, TRAY_CENTER, TRAY_LIP, TRAY_RADIUS, TRAY_Y } from '../logic/table';
import { palette } from '../palette';

/** From the foot, over the rim, to the flat: metres in from the outer edge, height, colour. */
const PROFILE: readonly (readonly [inset: number, y: number, color: number])[] = [
  [0.62, CLOTH_Y, palette.enamel],
  [0.5, CLOTH_Y + 0.06, palette.enamel],
  [0.3, CLOTH_Y + 0.42, palette.enamel],
  [0.13, 0.02, palette.enamel],
  [0.1, 0.09, palette.enamel],
  [0.1, 0.09, palette.blueDeep],
  [0.02, 0.15, palette.blueDeep],
  [0, 0.22, palette.blueDeep],
  [0.03, 0.285, palette.blueDeep],
  [0.1, TRAY_LIP, palette.blueDeep],
  [0.19, TRAY_LIP, palette.blueDeep],
  [0.27, 0.28, palette.blueDeep],
  [0.33, 0.2, palette.blueDeep],
  [0.33, 0.2, palette.enamel],
  [0.46, 0.02, palette.enamel],
  [0.62, -0.11, palette.enamel],
  [0.82, -0.18, palette.enamel],
  [1.05, TRAY_Y, palette.enamel],
  [1.3, TRAY_Y, palette.enamel],
];
const CORNER_STEPS = 14;

/** Where the enamel has gone, by angle around the tray, with a size. */
const CHIPS = [
  { x: 6.4, z: TRAY.maxZ - 0.14, size: 0.13 },
  { x: 6.62, z: TRAY.maxZ - 0.1, size: 0.07 },
  { x: TRAY.minX + 0.12, z: 2.9, size: 0.1 },
  { x: TRAY.maxX - 0.14, z: 4.3, size: 0.12 },
] as const;

export function buildTray(): THREE.Mesh {
  const chips = CHIPS.map(({ x, z, size }) => {
    const chip = new THREE.IcosahedronGeometry(size, 1).scale(1.3, 0.36, 0.9);
    chip.rotateY(x * 3 + z).translate(x, TRAY_LIP - size * 0.16, z);
    chip.deleteAttribute('uv');
    return paint(chip, palette.darkSteel);
  });
  const tray = new THREE.Mesh(
    mergeGeometries([sweep().toNonIndexed(), ...chips]),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22 }),
  );
  tray.name = 'tray';
  tray.receiveShadow = true;
  return tray;
}

function sweep(): THREE.BufferGeometry {
  const outline = roundedOutline();
  const n = outline.length;
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  PROFILE.forEach(([inset, y, hex], row) => {
    const [out, up] = profileNormal(row);
    c.setHex(hex);
    for (const p of outline) {
      position.push(p.x - p.nx * inset, y, p.z - p.nz * inset);
      normal.push(p.nx * out, up, p.nz * out);
      color.push(c.r, c.g, c.b);
    }
    if (!row) return;
    for (let i = 0; i < n; i++) {
      const [a, b] = [(row - 1) * n + i, (row - 1) * n + ((i + 1) % n)];
      index.push(a, b, a + n, b, b + n, a + n);
    }
  });
  // The flat, as a fan: its outline has no hollow.
  const middle = position.length / 3;
  position.push(TRAY_CENTER.x, TRAY_Y, TRAY_CENTER.z);
  normal.push(0, 1, 0);
  color.push(c.r, c.g, c.b);
  const last = (PROFILE.length - 1) * n;
  for (let i = 0; i < n; i++) index.push(last + i, last + ((i + 1) % n), middle);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return geometry.setIndex(index);
}

/** Points on the outer edge with their outward direction, clockwise from above. */
function roundedOutline() {
  const points: { x: number; z: number; nx: number; nz: number }[] = [];
  for (let quarter = 0; quarter < 4; quarter++) {
    for (let i = 0; i <= CORNER_STEPS; i++) {
      const a = -(quarter + i / CORNER_STEPS) * (Math.PI / 2);
      const [nx, nz] = [Math.cos(a), Math.sin(a)];
      // The middle of the quarter tells which corner this is, even where a side meets it.
      const m = -(quarter + 0.5) * (Math.PI / 2);
      points.push({
        x: (Math.cos(m) > 0 ? TRAY.maxX - TRAY_RADIUS : TRAY.minX + TRAY_RADIUS) + nx * TRAY_RADIUS,
        z: (Math.sin(m) > 0 ? TRAY.maxZ - TRAY_RADIUS : TRAY.minZ + TRAY_RADIUS) + nz * TRAY_RADIUS,
        nx,
        nz,
      });
    }
  }
  return points;
}

/** Outward and upward parts of the normal of a row, smooth across a change of colour. */
function profileNormal(row: number): [number, number] {
  const at = (i: number) => PROFILE[Math.min(PROFILE.length - 1, Math.max(0, i))]!;
  const same = (i: number, j: number) => at(i)[0] === at(j)[0] && at(i)[1] === at(j)[1];
  let before = row - 1;
  let after = row + 1;
  while (before > 0 && same(before, row)) before--;
  while (after < PROFILE.length - 1 && same(after, row)) after++;
  const [din, dy] = [at(after)[0] - at(before)[0], at(after)[1] - at(before)[1]];
  const n = Math.hypot(din, dy) || 1;
  return [dy / n, din / n];
}

function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const c = new THREE.Color(hex);
  const count = flat.attributes.position!.count;
  const colors = Array.from({ length: count }, () => [c.r, c.g, c.b]).flat();
  return flat.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}
