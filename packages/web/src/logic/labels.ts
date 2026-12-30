/**
 * Where the labels above the cooks go, so none covers another one. Pure: pixels in, pixels out.
 *
 * Each label is a small flag on a pick. The most important cook chooses first. A flag that finds no
 * room moves a little, then loses its ticket and keeps the name, then becomes a dot. What a label
 * did last time is tried first, and growing back takes more room than staying: no flicker.
 */
export type LabelLevel = 'full' | 'name' | 'dot' | 'none';

export interface Size {
  width: number;
  height: number;
}

export interface LabelItem {
  id: string;
  /** Top of the cook's head on screen. */
  x: number;
  y: number;
  /** Lower chooses first: see `labelRank`. */
  rank: number;
  full: Size;
  /** Null: this one has nothing shorter to say. */
  name: Size | null;
  /** The most it may show: far cooks keep to their name or their dot. */
  max: LabelLevel;
}

export interface LabelPlace {
  level: LabelLevel;
  /** From the head to the bottom centre of the flag. */
  dx: number;
  dy: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const DOT = 22;
/** Between two labels. */
const GAP = 3;
/** Extra room asked of a label that wants to say more than before. */
const GROW = 8;
/** The pick lifts the flag over its neighbours (px), never far from its cook. */
const LIFTS = [0, 14, 28, 42];
/** And the flag slides along its edge (share of its width): still over its own cook. */
const SLIDES = [0, -0.24, 0.24, -0.42, 0.42];
/** Two cooks can stand behind each other: their dots line up instead (in dots). */
const DOT_SPOTS = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [-1, -1],
  [1, -1],
  [0, 1],
  [-2, 0],
  [2, 0],
  [-1, 1],
  [1, 1],
  [0, -2],
] as const;

export function labelRank(
  state: 'working' | 'waiting' | 'done' | 'idle',
  focused: boolean,
  helper = false,
): number {
  if (helper) return 9;
  if (focused) return 0;
  return { waiting: 1, done: 2, working: 3, idle: 4 }[state];
}

export function labelBox(item: LabelItem, place: LabelPlace): Box | null {
  const size = sizeAt(item, place.level);
  if (!size) return null;
  const x = item.x + place.dx;
  const bottom = item.y + place.dy;
  return {
    left: x - size.width / 2,
    right: x + size.width / 2,
    top: bottom - size.height,
    bottom,
  };
}

export function overlaps(a: Box, b: Box, gap = 0): boolean {
  return (
    a.left < b.right + gap &&
    b.left < a.right + gap &&
    a.top < b.bottom + gap &&
    b.top < a.bottom + gap
  );
}

export function placeLabels(
  items: readonly LabelItem[],
  previous: ReadonlyMap<string, LabelPlace>,
  view: Size,
  /** Space at the edges the page covers. */
  edges: { top: number; right: number; bottom: number } = { top: 0, right: 0, bottom: 0 },
): Map<string, LabelPlace> {
  const places = new Map<string, LabelPlace>();
  const taken: Box[] = [];
  const order = [...items].sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : 1));
  for (const item of order) {
    const before = previous.get(item.id);
    const place = choose(item, before, taken, view, edges);
    places.set(item.id, place);
    const box = labelBox(item, place);
    if (box) taken.push(box);
  }
  return places;
}

const DEPTH: Record<LabelLevel, number> = { full: 3, name: 2, dot: 1, none: 0 };

function choose(
  item: LabelItem,
  before: LabelPlace | undefined,
  taken: readonly Box[],
  view: Size,
  edges: { top: number; right: number; bottom: number },
): LabelPlace {
  const free = (place: LabelPlace, gap: number) => {
    const box = labelBox(item, place);
    return box !== null && !taken.some((other) => overlaps(box, other, gap));
  };
  for (const level of ['full', 'name'] as const) {
    if (DEPTH[level] > DEPTH[item.max]) continue;
    const size = sizeAt(item, level);
    if (!size) continue;
    const stays = before && before.level === level;
    if (stays) {
      const same = inside(item, before, size, view, edges);
      if (free(same, 0)) return same;
    }
    const gap = !before || DEPTH[before.level] >= DEPTH[level] ? GAP : GROW;
    for (const lift of LIFTS) {
      for (const slide of SLIDES) {
        const wanted = { level, dx: slide * size.width, dy: -lift };
        const place = inside(item, wanted, size, view, edges);
        if (free(place, gap)) return place;
      }
    }
  }
  if (item.name === null) return { level: 'none', dx: 0, dy: 0 };
  for (const [x, y] of DOT_SPOTS) {
    const place: LabelPlace = { level: 'dot', dx: x * (DOT + GAP), dy: y * (DOT + GAP) };
    if (free(place, 0)) return place;
  }
  return { level: 'none', dx: 0, dy: 0 };
}

function sizeAt(item: LabelItem, level: LabelLevel): Size | null {
  if (level === 'full') return item.full;
  if (level === 'name') return item.name;
  return level === 'dot' ? { width: DOT, height: DOT } : null;
}

/** Slides a flag back into the window. */
function inside(
  item: LabelItem,
  place: LabelPlace,
  size: Size,
  view: Size,
  edges: { top: number; right: number; bottom: number },
): LabelPlace {
  const half = size.width / 2;
  const x = item.x + place.dx;
  // A cook behind the list keeps their flag there: pushed out, it would point at nobody.
  const end = view.width - edges.right;
  const right = (item.x < end ? end : view.width) - GAP - half;
  const y = item.y + place.dy;
  const top = (item.y > edges.top ? edges.top : 0) + GAP + size.height;
  return {
    level: place.level,
    dx: Math.max(half + GAP, Math.min(right, x)) - item.x,
    dy: Math.min(view.height - edges.bottom - GAP, Math.max(top, y)) - item.y,
  };
}

const TINY = 20;

/** The end of a path or the start of a command, for the smallest ticket there is. */
export function tinyTarget(target: string | null): string | null {
  const text = target?.trim().replace(/\s+/g, ' ');
  if (!text) return null;
  const short = text.includes(' ') ? text : (text.split('/').filter(Boolean).pop() ?? text);
  return short.length > TINY ? `${short.slice(0, TINY - 1).trimEnd()}…` : short;
}
