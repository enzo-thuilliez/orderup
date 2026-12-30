/** What `motions.ts` and `benchActs.ts` share: the acts, what an act shows, and its small curves. */
import type { Carry as AnimCarry, Motion } from './anim';
import type { Bench } from './bench';
import type { Mood } from './face';
import type { KitchenAction } from './moves';
import { COOK_SCALE, type HandPose, type Pose, type Vec } from './pose';

/** Finer than `Motion`: what the hands really do. */
export type Act =
  | Motion
  | 'drawer' // prep: looks for something in the drawer
  | 'mix' // salad: tosses the bowl
  | 'flip' // grill: turns the patties with the tongs
  | 'turn' // griddle: the same with a turner
  | 'basket' // griddle: shakes the chips
  | 'roll' // pastry
  | 'mixer'
  | 'scrub' // dishes
  | 'rinse'
  | 'peel' // bakery: has a look at the bread
  | 'fridge'
  | 'toss' // range: flips the pan
  | 'simmer' // lifts the lid, smells what is in the pot
  | 'oven' // bends down to look in
  | 'ticket' // takes the order from the rail
  | 'serve' // puts the plate down on the pass
  | 'cheer' // order up!
  | 'give' // commis: hands an ingredient over
  | 'take' // chef: takes it, with a nod
  | 'chat' // on a break, with someone
  | 'clink'
  | 'proud' // the plate is on the pass
  | 'dizzy' // the turn failed
  | 'sorry' // it still has
  | 'wave'
  | 'bow'
  | 'thumbs';

export type HeldProp =
  'knife' | 'ladle' | 'spoon' | 'mug' | 'ticket' | 'tray' | 'pot' | 'plate' | 'card' | 'tomato';

/** What a cook brings along when it walks. */
export type Carry = AnimCarry | 'ticket';

/** Something that is not fixed to a hand. Missing numbers are 0, and 1 for the sizes. */
export interface Placed {
  x?: number;
  y?: number;
  z?: number;
  pitch?: number;
  yaw?: number;
  roll?: number;
  /** Size, and size of the height alone. */
  scale?: number;
  tall?: number;
  /** It has been put down: it no longer moves with the cook. */
  down?: boolean;
  /** Follows the middle of both palms, or the right one, instead of standing at x, y, z. */
  by?: 'both' | 'right' | 'left';
}

export interface Played {
  pose: Pose;
  mood: Mood;
  props: Partial<Record<HeldProp, Placed>>;
  /** Where the eyes look: to the left and up, -1 to 1. Wandering when missing. */
  eyes?: { x: number; y: number };
  /** What the hands move in the kitchen: seconds into its action. */
  drive?: { action: KitchenAction; since: number };
}

/** Height of the counters (`scene/kitchen.ts`), in the size of the cook. */
export const TOP = 0.95 / COOK_SCALE;
export const TAU = Math.PI * 2;

export const DOWN: Vec = [0, -1, 0];

export function wave(t: number, period: number, phase = 0): number {
  return Math.sin((t / period + phase) * TAU);
}

/** 0 to 1 and back, `share` of the period long, then still. */
export function pulse(t: number, period: number, share = 1, phase = 0): number {
  const c = ((((t / period + phase) % 1) + 1) % 1) / share;
  return c < 1 ? Math.sin(c * Math.PI) : 0;
}

export function ease(x: number): number {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
}

/** Piecewise curve through [time, value], eased in and out of every key. */
export function keys(t: number, points: readonly (readonly [number, number])[]): number {
  let [t0, v0] = points[0]!;
  if (t <= t0) return v0;
  for (const [t1, v1] of points) {
    if (t < t1) return v0 + (v1 - v0) * ease((t - t0) / (t1 - t0));
    [t0, v0] = [t1, v1];
  }
  return v0;
}

export function hand(pose: Pose, side: 'right' | 'left', next: Partial<HandPose>): void {
  Object.assign(pose[side], next);
}

export function both(pose: Pose, next: Partial<HandPose>): void {
  hand(pose, 'right', next);
  hand(pose, 'left', next);
}

/** Weight going from one leg to the other, and breathing: nobody stands like a post. */
export function alive(pose: Pose, t: number, much = 1): void {
  const sway = wave(t, 5.2) * much;
  const breath = wave(t, 3.1);
  pose.hips.x += sway * 0.016;
  pose.hips.roll += sway * 0.018;
  pose.spine.roll -= sway * 0.03;
  pose.head.roll += sway * 0.02;
  pose.spine.pitch -= breath * 0.012;
  pose.hips.y += breath * 0.002;
  pose.head.pitch += wave(t, 3.1, -0.12) * 0.012;
}

/** Leaning over a counter: closer to it, knees soft, eyes on the hands. */
export function atCounter(out: Played, lean = 0.12): void {
  const { pose } = out;
  out.eyes = { x: 0, y: -0.9 };
  pose.step = 0.2;
  pose.hips.y = -0.012;
  pose.hips.z = -0.02;
  pose.spine.pitch = lean;
  // Mostly the eyes look down: from above, the face has to stay in sight.
  pose.head.pitch = 0.13;
  pose.rightFoot.z = -0.03;
  pose.leftFoot.z = 0.03;
}

export interface Stage {
  t: number;
  /** The station it works at. Without one it works on what it holds, as the short helpers do. */
  bench?: Bench | null;
  /** Metres per second over the size of the cook: how fast the ground goes by. */
  speed?: number;
  /** Carries the finished plate, or its mug. */
  carry?: Carry;
}

export type Player = (out: Played, t: number, stage: Stage) => void;
