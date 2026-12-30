/**
 * The cook's face: a few numbers per expression, blinks and glances. Pure. The model has one
 * piece per feature (`assets/blender/cook/head.py`); a feature nobody sees has a size of zero.
 */
import { hashString } from './cook';

export type Mood = 'calm' | 'focused' | 'calling' | 'happy' | 'sleepy' | 'dizzy' | 'upset';

export interface Face {
  /** Open eyes: 0 is hidden, 1 is normal. */
  eye: number;
  /** Closed eyes that smile, that sleep, and squeezed shut. */
  arc: number;
  sleep: number;
  wince: number;
  /** Eyebrows: up in metres, and their angle. Positive looks worried, negative stern. */
  brow: number;
  worry: number;
  smile: number;
  grin: number;
  oh: number;
  wobble: number;
  tongue: number;
  /** Turns the smile upside down when negative. */
  curve: number;
}

const CALM: Face = {
  eye: 1,
  arc: 0,
  sleep: 0,
  wince: 0,
  brow: 0,
  worry: 0,
  smile: 1,
  grin: 0,
  oh: 0,
  wobble: 0,
  tongue: 0,
  curve: 1,
};

export const FACES: Record<Mood, Face> = {
  calm: CALM,
  focused: { ...CALM, eye: 0.93, brow: -0.018, worry: -0.2, smile: 0.62, tongue: 1 },
  calling: { ...CALM, eye: 1.1, brow: 0.03, worry: 0.38, smile: 0, oh: 1 },
  happy: { ...CALM, eye: 0, arc: 1, brow: 0.022, worry: 0.1, smile: 0, grin: 1 },
  sleepy: { ...CALM, eye: 0, sleep: 1, brow: 0.008, worry: 0.16, smile: 0.72 },
  dizzy: { ...CALM, eye: 0, wince: 1, brow: -0.004, worry: 0.3, smile: 0, wobble: 1 },
  upset: { ...CALM, eye: 1, brow: 0.018, worry: 0.45, smile: 0.7, curve: -0.8 },
};

/** Seconds a blink takes, and about how often one comes. */
const BLINK = 0.15;
const BLINK_EVERY = 3.4;

/** How open the eyes are, 0 to 1. Each cook blinks at its own times, sometimes twice in a row. */
export function blink(seed: number, t: number): number {
  const n = Math.floor(t / BLINK_EVERY);
  const h = hashString(`blink:${seed}:${n}`);
  const age = t - n * BLINK_EVERY - ((h % 1000) / 1000) * (BLINK_EVERY - 3 * BLINK);
  const twice = h % 5 === 0 ? BLINK * 1.5 : 0;
  const one = (a: number) => (a > 0 && a < BLINK ? Math.sin((a / BLINK) * Math.PI) : 0);
  return 1 - Math.max(one(age), twice ? one(age - twice) : 0);
}

export interface Glance {
  /** -1 to 1: to its right or left, down or up. */
  x: number;
  y: number;
}

const GLANCE_EVERY = 2.3;

/** Where the eyes wander: quick jumps, then still. Mostly straight ahead. */
export function glance(seed: number, t: number): Glance {
  const at = (n: number): Glance => {
    const h = hashString(`look:${seed}:${n}`);
    if (h % 3 !== 0) return { x: 0, y: 0 };
    return { x: ((h >>> 4) % 200) / 100 - 1, y: (((h >>> 12) % 100) / 100 - 0.4) * 0.7 };
  };
  const n = Math.floor(t / GLANCE_EVERY);
  const k = Math.min(1, (t - n * GLANCE_EVERY) / 0.12);
  const [a, b] = [at(n - 1), at(n)];
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}
