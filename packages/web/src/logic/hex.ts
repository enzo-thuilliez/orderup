/**
 * Hexagon grid maths, shared by the scene and the overlay (ADR-021). Pointy-top cells in axial
 * coordinates; `size` is the distance from the centre to a corner. Pure.
 */
export interface Cell {
  q: number;
  r: number;
}

const SQRT3 = Math.sqrt(3);

/** Centre of a cell. `y` grows downwards on the page and is `z` on the floor. */
export function cellCenter({ q, r }: Cell, size: number): { x: number; y: number } {
  return { x: size * SQRT3 * (q + r / 2), y: size * 1.5 * r };
}

/** Steps between two cells. */
export function cellDistance(a: Cell, b: Cell): number {
  const q = a.q - b.q;
  const r = a.r - b.r;
  return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
}

/** The cell a point falls in. */
export function cellAt(x: number, y: number, size: number): Cell {
  const r = y / (size * 1.5);
  const q = x / (size * SQRT3) - r / 2;
  const s = -q - r;
  let [rq, rr] = [Math.round(q), Math.round(r)];
  const rs = Math.round(s);
  const [dq, dr, ds] = [Math.abs(rq - q), Math.abs(rr - r), Math.abs(rs - s)];
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  // No -0.
  return { q: rq + 0, r: rr + 0 };
}

const STEPS: readonly Cell[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

/** The `6 × radius` cells at that distance from the middle, clockwise. One cell for 0. */
export function ring(radius: number): Cell[] {
  if (radius <= 0) return [{ q: 0, r: 0 }];
  const cells: Cell[] = [];
  let cell = { q: 0, r: -radius };
  for (const step of STEPS) {
    for (let i = 0; i < radius; i++) {
      cells.push(cell);
      cell = { q: cell.q + step.q, r: cell.r + step.r };
    }
  }
  return cells;
}

/** The first `count` cells going round from the middle: a comb that grows evenly. */
export function spiral(count: number): Cell[] {
  const cells: Cell[] = [];
  for (let radius = 0; cells.length < count; radius++) cells.push(...ring(radius));
  return cells.slice(0, count);
}

/** Corners of a cell for an SVG `points`, clockwise from the top. */
export function hexPoints(cx: number, cy: number, size: number): string {
  const w = (size * SQRT3) / 2;
  const h = size / 2;
  const corners: [number, number][] = [
    [cx, cy - size],
    [cx + w, cy - h],
    [cx + w, cy + h],
    [cx, cy + size],
    [cx - w, cy + h],
    [cx - w, cy - h],
  ];
  return corners.map(([x, y]) => `${round(x)},${round(y)}`).join(' ');
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
