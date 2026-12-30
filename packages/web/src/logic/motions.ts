/**
 * How a cook moves: the pose for each act at a time, in seconds. Pure. `logic/anim.ts` and
 * `logic/acts.ts` decide what to play; `scene/figure.ts` blends from one pose to the next, so an
 * act may start anywhere in its loop.
 *
 * Every loop is built the same way: anticipate, act, settle. Body parts don't move together: the
 * hips lead, the chest and the head follow, the hands come last.
 */
import type { Carry as AnimCarry, Motion } from './anim';
import { BELL_PERIOD } from './anim';
import type { Mood } from './face';
import { COOK_SCALE, standing, type HandPose, type Pose, type Vec } from './pose';

/** Finer than `Motion`: what the hands really do. */
export type Act =
  | Motion
  | 'scrape' // prep: pushes the slices aside with the knife
  | 'toss' // grill: flips the pan
  | 'knead' // pastry
  | 'roll'
  | 'mix' // salad: turns the bowl over
  | 'scrub' // dishes
  | 'stack'
  | 'fridge' // looks into the fridge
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
  | 'knife'
  | 'ladle'
  | 'spoon'
  | 'mug'
  | 'pan'
  | 'sponge'
  | 'ticket'
  | 'tray'
  | 'dish'
  | 'veg'
  | 'pot'
  | 'bowl'
  | 'dough'
  | 'pin'
  | 'plate'
  | 'card'
  | 'tomato'
  | 'bell';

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
  /** Follows the middle of both palms, or the right one, instead of standing at x, y, z. */
  by?: 'both' | 'right' | 'left';
}

export interface Played {
  pose: Pose;
  mood: Mood;
  props: Partial<Record<HeldProp, Placed>>;
  /** The food in the pan: height above it and turn. */
  toss?: { y: number; z: number; turn: number };
  /** Where the eyes look: to the left and up, -1 to 1. Wandering when missing. */
  eyes?: { x: number; y: number };
  /** How far the bell's button is pressed, 0 to 1. */
  press?: number;
}

/** Height of the counters (`scene/kitchen.ts`), in the size of the cook. */
const TOP = 0.95 / COOK_SCALE;
const TAU = Math.PI * 2;

const DOWN: Vec = [0, -1, 0];

function wave(t: number, period: number, phase = 0): number {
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

function hand(pose: Pose, side: 'right' | 'left', next: Partial<HandPose>): void {
  Object.assign(pose[side], next);
}

function both(pose: Pose, next: Partial<HandPose>): void {
  hand(pose, 'right', next);
  hand(pose, 'left', next);
}

/** Weight going from one leg to the other, and breathing: nobody stands like a post. */
function alive(pose: Pose, t: number, much = 1): void {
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
function atCounter(out: Played, lean = 0.12): void {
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

/** `commis` helpers are too short for the counter: they work on what they hold. */
export interface Stage {
  t: number;
  commis?: boolean;
  /** Metres per second over the size of the cook: how fast the ground goes by. */
  speed?: number;
  /** Carries the finished plate, or its mug. */
  carry?: Carry;
}

export function play(act: Act, stage: Stage): Played {
  const pose = standing();
  const out: Played = { pose, mood: 'calm', props: {} };
  ACTS[act](out, stage.t, stage);
  if (!stage.commis) for (const kind of IN_THE_KITCHEN) delete out.props[kind];
  return out;
}

/** What the stations and the pass already have: a cook doesn't bring a second one. */
const IN_THE_KITCHEN: readonly HeldProp[] = ['veg', 'pot', 'bowl', 'dough', 'pin', 'bell'];

/** The moment of an act to hold when nothing may move (prefers-reduced-motion). */
export const STILL: Partial<Record<Act, number>> = {
  taste: 1.3,
  ticket: 2,
  wave: 0.9,
  bow: 0.9,
  thumbs: 1,
  cheer: 1.3,
  give: 0.7,
  take: 1,
  clink: 0.8,
  direct: 0.3,
};

type Player = (out: Played, t: number, stage: Stage) => void;

const ACTS: Record<Act, Player> = {
  walk(out, t, { speed = 2.3, carry }) {
    const { pose } = out;
    const gait = walkCycle(t, speed);
    pose.hips.y = gait.lift - 0.055;
    pose.hips.pitch = 0.09;
    pose.hips.yaw = gait.twist * 0.22;
    pose.hips.roll = gait.twist * 0.05;
    pose.hips.x = -gait.twist * 0.012;
    pose.spine.pitch = 0.07;
    pose.spine.yaw = -gait.twist * 0.4;
    pose.spine.roll = -gait.twist * 0.06;
    pose.head.roll = gait.twist * 0.05;
    pose.head.pitch = -0.02 + gait.lift * 0.6;
    pose.squash = gait.squash;
    Object.assign(pose.rightFoot, gait.right);
    Object.assign(pose.leftFoot, gait.left);
    // Elbows bent, like someone who has an order to bring.
    for (const [side, s] of [
      ['right', -gait.twist],
      ['left', gait.twist],
    ] as const) {
      hand(pose, side, {
        out: 0.36 - Math.max(0, s) * 0.1,
        y: 0.7 + Math.max(0, s) * 0.12,
        z: 0.09 + s * 0.2,
        fingers: [0.1 - Math.max(0, s) * 0.5, -0.55 + s * 0.65, 0.75],
        palm: [-1, 0, 0],
        elbow: 0.5,
      });
    }
    if (carry === 'plate') {
      carryPlate(out, 0);
      pose.spine.yaw *= 0.3;
      out.mood = 'happy';
    }
    if (carry === 'mug') holdMug(out, 0);
    if (carry === 'ticket') {
      hand(pose, 'right', {
        out: 0.2,
        y: 0.9,
        z: 0.33,
        fingers: [-0.3, 1, 0.45],
        palm: [-0.35, 0, -0.8],
      });
      out.props = { ticket: {} };
    }
  },

  chop(out, t, { commis }) {
    const { pose } = out;
    // Four cuts, then the carrot moves on.
    const beat = t / 0.27;
    const cut = Math.abs(Math.sin(beat * Math.PI));
    const down = 1 - cut;
    const round = (beat % 6) / 6;
    const along = round < 0.86 ? 0 : Math.sin(((round - 0.86) / 0.14) * Math.PI);
    const y = commis ? 0.86 : TOP;
    const z = commis ? 0.4 : 0.51;
    if (!commis) atCounter(out, 0.16);
    else {
      pose.head.pitch = 0.12;
      out.eyes = { x: 0, y: -0.9 };
    }
    alive(pose, t, 0.4);
    pose.hips.y -= down * 0.006;
    pose.spine.pitch += down * 0.02;
    pose.spine.yaw = 0.1;
    pose.head.pitch += down * 0.02;
    pose.head.roll = 0.07;
    pose.head.yaw = 0.06;
    hand(pose, 'right', {
      out: 0.045,
      y: y + 0.092 + cut * 0.075,
      z: z - 0.165,
      fingers: [0.24, -0.06 + cut * 0.24, 1],
      palm: DOWN,
      elbow: 0.75,
      hold: 1,
    });
    hand(pose, 'left', {
      out: 0.135 + along * 0.02,
      y: y + 0.092 + along * 0.02,
      z: z - 0.015,
      fingers: [-0.75, -0.35, 0.75],
      palm: [-0.2, -1, 0.1],
      elbow: 0.6,
      hold: 1,
    });
    out.props = { knife: {}, veg: { x: 0.03 - along * 0.015, y, z } };
    if (commis) {
      // The board is a tray on its left hand.
      hand(pose, 'left', { out: 0.03, y: y - 0.035, z, fingers: [-1, 0, 0.5], palm: [0, 1, 0] });
      out.props = { knife: {}, tray: {} };
      pose.right.y += 0.04;
    }
    out.mood = 'focused';
  },

  scrape(out, t) {
    const { pose } = out;
    atCounter(out, 0.16);
    const k = wave(t, 0.9);
    pose.spine.yaw = -0.08 + k * 0.1;
    pose.head.yaw = k * 0.08;
    hand(pose, 'right', {
      out: 0.12 + k * 0.1,
      y: TOP + 0.085,
      z: 0.355,
      fingers: [0.1, -0.1, 1],
      palm: [0.75, -0.65, 0],
      elbow: 0.7,
      hold: 1,
    });
    hand(pose, 'left', {
      out: 0.16,
      y: TOP + 0.09,
      z: 0.49,
      fingers: [-0.75, -0.3, 0.75],
      palm: DOWN,
      elbow: 0.6,
      hold: 1,
    });
    out.props = { knife: {}, veg: { x: 0.03, y: TOP, z: 0.51 } };
    out.mood = 'focused';
  },

  stir(out, t, { commis }) {
    const { pose } = out;
    const a = (t / 1.25) * TAU;
    const y = commis ? 0.72 : TOP;
    const z = commis ? 0.4 : 0.535;
    if (!commis) atCounter(out, 0.1);
    else {
      pose.head.pitch = 0.12;
      out.eyes = { x: 0, y: -0.9 };
    }
    pose.hips.x = Math.sin(a - 0.9) * 0.014;
    pose.hips.yaw = Math.sin(a - 0.9) * 0.05;
    pose.spine.yaw = 0.08 + Math.sin(a - 0.5) * 0.06;
    pose.spine.roll = Math.cos(a - 0.5) * 0.03;
    pose.head.roll = wave(t, 2.5) * 0.06;
    hand(pose, 'right', {
      out: 0.055 + Math.sin(a) * 0.032,
      y: y + 0.265,
      z: z - 0.035 + Math.cos(a) * 0.032,
      fingers: [-0.55 + Math.sin(a) * 0.1, -0.1 + Math.cos(a) * 0.12, 0.8],
      palm: [-0.8, 0, -0.55],
      elbow: 0.95,
      hold: 1,
    });
    hand(pose, 'left', {
      out: 0.225,
      y: y + 0.085,
      z: z - 0.085,
      fingers: [-0.45, -0.1, 0.9],
      palm: [-0.55, -0.8, 0],
      elbow: 0.55,
      hold: 1,
    });
    out.props = { ladle: {}, pot: { x: 0, y, z, yaw: 0.35 + Math.sin(a) * 0.015 } };
    out.mood = 'calm';
  },

  toss(out, t) {
    const { pose } = out;
    // Two shakes, then the flip.
    const period = 2.1;
    const c = t % period;
    const shake = c < 1.0 ? Math.sin(c * TAU * 2) : 0;
    const dip = keys(c, [
      [0.95, 0],
      [1.12, 1],
      [1.24, -1.1],
      [1.62, 0.55],
      [1.85, 0],
    ]);
    const air = Math.min(1, Math.max(0, (c - 1.22) / 0.42));
    pose.step = 0.05;
    pose.hips.y = -0.012 - Math.max(0, dip) * 0.03;
    pose.squash = dip * 0.03;
    pose.spine.pitch = 0.06 + dip * 0.05;
    pose.spine.yaw = -0.16;
    out.eyes = { x: -0.4, y: air > 0 && air < 1 ? 0.9 : -0.8 };
    pose.head.pitch = 0.1 - (air > 0 && air < 1 ? 0.24 * Math.sin(air * Math.PI) : 0);
    pose.head.yaw = -0.18;
    hand(pose, 'right', {
      out: 0.21,
      y: TOP + 0.12 - dip * 0.055,
      z: 0.33 + shake * 0.03 - Math.abs(dip) * 0.02,
      fingers: [-0.18, 0.02 - dip * 0.22, 1],
      palm: DOWN,
      elbow: 0.5,
      hold: 1,
    });
    hand(pose, 'left', {
      out: 0.33,
      y: 0.74,
      z: 0.13,
      fingers: [-0.75, 0.05, 0.4],
      palm: [-0.5, 0, -0.9],
      elbow: 1,
    });
    out.props = { pan: {} };
    const up = Math.sin(air * Math.PI);
    out.toss = { y: up * 0.24, z: shake * 0.012, turn: air > 0 && air < 1 ? ease(air) * TAU : 0 };
    out.mood = up > 0.1 ? 'happy' : 'focused';
  },

  knead(out, t) {
    const { pose } = out;
    const push = 0.5 - 0.5 * Math.cos((t / 1.15) * TAU);
    const late = 0.5 - 0.5 * Math.cos((t / 1.15 - 0.1) * TAU);
    atCounter(out, 0.12 + push * 0.15);
    pose.hips.z = -0.03 + push * 0.035;
    pose.hips.y = -0.01 - push * 0.018;
    pose.head.pitch = 0.16;
    pose.head.roll = wave(t, 4.6) * 0.08;
    both(pose, {
      out: 0.075,
      y: TOP + 0.115 - late * 0.03,
      z: 0.44 + late * 0.1,
      fingers: [-0.3, -0.35, 1],
      palm: [0, -1, 0.35],
      elbow: 0.75,
      hold: 1,
    });
    pose.left.y += 0.012;
    out.props = {
      dough: { y: TOP, z: 0.53 + late * 0.03, tall: 1.15 - late * 0.4, scale: 1 + late * 0.12 },
    };
    out.mood = 'focused';
  },

  roll(out, t) {
    const { pose } = out;
    const k = wave(t, 1.3);
    atCounter(out, 0.17 + k * 0.07);
    pose.hips.z = -0.02 + k * 0.02;
    pose.head.pitch = 0.16;
    both(pose, {
      out: 0.185,
      y: TOP + 0.092,
      z: 0.5 + k * 0.07,
      fingers: [-0.25, -0.1 - k * 0.1, 1],
      palm: DOWN,
      elbow: 0.8,
      hold: 1,
    });
    out.props = {
      dough: { y: TOP, z: 0.52, tall: 0.42, scale: 1.4 },
      pin: { by: 'both', y: -0.028, pitch: k * 2.4 },
    };
    out.mood = 'calm';
  },

  mix(out, t) {
    const { pose } = out;
    // The bowl goes round, then up: the leaves jump.
    const period = 1.9;
    const c = (t % period) / period;
    const jump = c > 0.62 ? Math.sin(((c - 0.62) / 0.38) * Math.PI) : 0;
    const a = c * TAU * 2;
    const round = 1 - ease((c - 0.5) / 0.12) + ease((c - 0.94) / 0.06);
    pose.step = 0.08;
    pose.hips.y = -0.01 + jump * 0.012;
    pose.spine.pitch = 0.05 - jump * 0.06;
    pose.spine.roll = Math.sin(a) * 0.04 * round;
    out.eyes = { x: 0, y: -0.8 };
    pose.head.pitch = 0.14 - jump * 0.12;
    both(pose, {
      out: 0.155,
      y: 1.0 + jump * 0.09,
      z: 0.37 + Math.cos(a) * 0.02 * round,
      fingers: [-0.25, 0.1, 1],
      palm: [-0.9, 0.45, 0],
      elbow: 0.7,
      hold: 1,
    });
    pose.right.out -= Math.sin(a) * 0.022 * round;
    pose.left.out += Math.sin(a) * 0.022 * round;
    out.props = {
      bowl: { by: 'both', y: -0.03, roll: Math.sin(a) * 0.12 * round, pitch: -jump * 0.25 },
    };
    out.mood = jump > 0.3 ? 'happy' : 'calm';
  },

  scrub(out, t) {
    const { pose } = out;
    const a = (t / 0.62) * TAU;
    pose.step = 0.06;
    pose.hips.x = Math.sin(a) * 0.006;
    pose.spine.pitch = 0.06;
    pose.spine.yaw = 0.1;
    pose.spine.roll = Math.sin(a) * 0.02;
    out.eyes = { x: 0.4, y: -0.8 };
    pose.head.pitch = 0.14;
    pose.head.roll = -0.1;
    // The plate lies on one open hand, the sponge goes round on it.
    hand(pose, 'left', {
      out: 0.1,
      y: 0.83,
      z: 0.27,
      fingers: [-1, 0, 0.25],
      palm: [0, 1, -0.3],
      elbow: 0.5,
      hold: 1,
    });
    hand(pose, 'right', {
      out: -0.04 + Math.cos(a) * 0.05,
      y: 0.985 + Math.sin(a) * 0.012,
      z: 0.4 + Math.sin(a) * 0.045,
      fingers: [-0.6, -0.1, 0.8],
      palm: [0, -1, -0.3],
      elbow: 0.9,
      hold: 1,
    });
    out.props = { sponge: {}, dish: {} };
    out.mood = 'calm';
  },

  stack(out, t) {
    const { pose } = out;
    // Lifts a clean plate, sets it on the pile.
    const c = t % 2.2;
    const k = keys(c, [
      [0, 0],
      [0.7, 1],
      [1.0, 1],
      [1.45, 0],
      [2.2, 0],
    ]);
    atCounter(out, 0.14 - k * 0.06);
    pose.spine.yaw = 0.2 - k * 0.3;
    pose.head.yaw = 0.12 - k * 0.2;
    both(pose, {
      out: 0.15,
      y: TOP + 0.09 + k * 0.17,
      z: 0.45 - k * 0.05,
      fingers: [-0.3, 0, 1],
      palm: [-0.7, 0.75, 0],
      elbow: 0.7,
      hold: 1,
    });
    out.props = { plate: { by: 'both', y: -0.03 } };
    out.mood = 'calm';
  },

  taste(out, t, { commis }) {
    const { pose } = out;
    const c = t % 3.2;
    const up = keys(c, [
      [0.35, 0],
      [0.95, 1],
      [1.75, 1],
      [2.35, 0],
    ]);
    const sip = keys(c, [
      [0.9, 0],
      [1.1, 1],
      [1.35, 0],
    ]);
    // The verdict: a small nod, eyes closed.
    const nod = c > 1.35 && c < 2.3 ? Math.sin((c - 1.35) * 9) * 0.06 : 0;
    const y = commis ? 0.72 : TOP;
    const z = commis ? 0.4 : 0.535;
    if (!commis) atCounter(out, 0.1);
    if (up > 0.3) delete out.eyes;
    alive(pose, t, 0.4);
    pose.spine.pitch -= up * 0.1;
    pose.head.pitch = 0.13 - up * 0.17 - sip * 0.1 + nod;
    pose.head.roll = up * 0.08;
    pose.head.yaw = -up * 0.1;
    hand(pose, 'right', {
      out: 0.07 + up * 0.14,
      y: y + 0.2 + up * (commis ? 0.29 : 0.045),
      z: z - 0.03 - up * (commis ? -0.02 : 0.07),
      fingers: up > 0.5 ? [-0.5, 0.35, 0.75] : [-0.6, -0.1, 0.8],
      palm: up > 0.5 ? [-0.55, -0.7, 0.2] : [-0.7, 0, -0.6],
      elbow: 0.75 + up * 0.2,
      hold: 1,
    });
    hand(pose, 'left', {
      out: 0.225,
      y: y + 0.085,
      z: z - 0.085,
      fingers: [-0.45, -0.1, 0.9],
      palm: [-0.55, -0.8, 0],
      elbow: 0.55,
      hold: 1,
    });
    out.props = { spoon: {}, pot: { y, z, yaw: 0.35 } };
    out.mood = c > 1.1 && c < 2.3 ? 'happy' : 'calm';
  },

  read(out, t) {
    const { pose } = out;
    alive(pose, t, 0.8);
    // The eyes go down the card, line after line.
    const line = (t % 4.5) / 4.5;
    pose.step = 0.04;
    pose.spine.pitch = 0.02;
    out.eyes = { x: Math.sin(line * TAU * 4) * 0.7, y: -0.5 - line * 0.5 };
    pose.head.pitch = 0.1 + line * 0.08;
    pose.head.yaw = Math.sin(line * TAU * 4) * 0.05;
    pose.head.roll = wave(t, 6.4) * 0.05;
    both(pose, {
      out: 0.135,
      y: 0.955 + wave(t, 3.1) * 0.005,
      z: 0.375,
      fingers: [-0.55, 0.45, 0.6],
      palm: [-0.55, 0.05, -0.75],
      elbow: 0.45,
    });
    out.props = { card: { by: 'both', y: 0.075, z: 0.035, pitch: 0.42, yaw: Math.PI } };
    out.mood = 'focused';
  },

  fridge(out, t) {
    const { pose } = out;
    // One hand on the door, bent down, looking left and right.
    const look = wave(t, 2.6);
    pose.step = 0.1;
    pose.hips.y = -0.05;
    pose.hips.z = -0.05;
    pose.hips.pitch = 0.1;
    pose.spine.pitch = 0.3;
    pose.spine.yaw = look * 0.12;
    pose.head.pitch = 0.1 + pulse(t, 3.7, 0.5) * 0.15;
    pose.head.yaw = look * 0.4;
    pose.head.roll = look * 0.1;
    hand(pose, 'left', {
      out: 0.33,
      y: 1.06,
      z: 0.33,
      fingers: [0, 0.7, 0.7],
      palm: [-0.3, -0.4, 0.8],
      elbow: 0.9,
      hold: 1,
    });
    hand(pose, 'right', {
      out: 0.2,
      y: 0.86,
      z: 0.36 + pulse(t, 2.6, 0.5) * 0.06,
      fingers: [-0.2, 0.05, 1],
      palm: DOWN,
      elbow: 0.6,
      hold: 1,
    });
    out.mood = 'focused';
  },

  direct(out, t) {
    const { pose } = out;
    alive(pose, t, 1.3);
    // Points at the job, then opens the hand: over to you.
    const beat = pulse(t, 1.1, 0.55);
    const side = ease(wave(t, 4.4) * 1.6 + 0.5);
    pose.spine.yaw = -0.18 + side * 0.36;
    pose.head.yaw = -0.24 + side * 0.48;
    pose.head.pitch = 0.06 + beat * 0.06;
    pose.hips.y += beat * 0.006;
    hand(pose, 'right', {
      out: 0.3,
      y: 0.98 + beat * 0.07,
      z: 0.33 + beat * 0.03,
      fingers: [0.25, 0.25 + beat * 0.3, 1],
      palm: [-0.7, 0.7 - beat, 0],
      elbow: 0.6,
    });
    hand(pose, 'left', {
      out: 0.31,
      y: 0.72,
      z: 0.13,
      fingers: [-0.75, 0.05, 0.4],
      palm: [-0.5, 0, -0.9],
      elbow: 1,
    });
    out.mood = beat > 0.4 ? 'calling' : 'calm';
  },

  ticket(out, t) {
    const { pose } = out;
    // Reaches up for the order, pulls it down and reads it.
    const c = t % 2.6;
    const up = keys(c, [
      [0, 0],
      [0.45, 1],
      [0.7, 1],
      [1.2, 0],
    ]);
    const has = c > 0.6;
    pose.hips.y = up * 0.02;
    pose.squash = -up * 0.03;
    pose.rightFoot.pitch = pose.leftFoot.pitch = up * 0.3;
    pose.rightFoot.y = pose.leftFoot.y = up * 0.035;
    pose.spine.pitch = -up * 0.1;
    pose.head.pitch = 0.24 - up * 0.6;
    hand(pose, 'right', {
      out: 0.16 + up * 0.1,
      y: 0.92 + up * 0.42,
      z: 0.36 - up * 0.08,
      fingers: [-0.3 * (1 - up), 1, 0.45],
      palm: [-0.35, 0, up > 0.5 ? 0.8 : -0.8],
      elbow: 0.5 + up * 0.4,
    });
    hand(pose, 'left', { out: 0.33, y: 0.7, z: 0.12 });
    if (has) out.props = { ticket: {} };
    out.mood = c > 1.2 ? 'focused' : 'calm';
  },

  bell(out, t, { commis }) {
    const { pose } = out;
    // Two taps, then a look around: anybody there?
    const c = t % BELL_PERIOD;
    const tap = c < 0.5 ? Math.abs(Math.sin(c * TAU)) : 0;
    const call = c > 0.5 ? Math.sin(((c - 0.5) / (BELL_PERIOD - 0.5)) * Math.PI) : 0;
    const side = Math.floor(t / BELL_PERIOD) % 2 ? 1 : -1;
    alive(pose, t, 0.5);
    pose.step = commis ? 0 : 0.17;
    pose.spine.pitch = 0.07 + tap * 0.05;
    pose.spine.yaw = 0.12;
    pose.head.pitch = 0.05 - call * 0.17;
    pose.head.yaw = -0.1 + call * side * 0.28;
    pose.head.roll = call * side * 0.07;
    hand(pose, 'right', {
      out: 0.17,
      y: TOP + 0.265 - tap * 0.095,
      z: 0.455,
      fingers: [-0.1, -0.15 - tap * 0.2, 1],
      palm: DOWN,
      elbow: 0.7,
      hold: 1,
    });
    // The other hand calls.
    hand(pose, 'left', {
      out: 0.33 - call * 0.06,
      y: 0.68 + call * 0.42,
      z: 0.12 + call * 0.2,
      fingers: [-0.1, -0.6 + call * 1.6, 0.5],
      palm: [-0.6, 0, 0.75],
      elbow: 0.6,
    });
    if (!commis) out.props = { bell: { x: -0.17, y: TOP, z: 0.49 } };
    out.press = tap;
    out.mood = 'calling';
  },

  plate(out, t) {
    const { pose } = out;
    alive(pose, t);
    // Holds the dish out, proud of it.
    const beat = pulse(t, 1.7, 0.6);
    carryPlate(out, beat * 0.035);
    pose.hips.y += beat * 0.008;
    pose.spine.pitch -= 0.05;
    pose.head.pitch = -0.06 + beat * 0.05;
    pose.head.roll = wave(t, 3.4) * 0.09;
    out.mood = 'happy';
  },

  serve(out, t) {
    const { pose } = out;
    // From the chest down to the pass, then the hands let go. Plays once.
    const down = keys(t, [
      [0, 0],
      [0.18, -0.12],
      [0.62, 1],
    ]);
    const back = keys(t, [
      [0.75, 0],
      [1.15, 1],
    ]);
    pose.step = 0.17 * Math.max(0, down) * (1 - back);
    pose.spine.pitch = 0.2 * Math.max(0, down) * (1 - back);
    pose.head.pitch = 0.3 * Math.max(0, down) * (1 - back);
    both(pose, {
      out: 0.155 + back * 0.2,
      y: 1.03 - down * 0.02 - back * 0.3,
      z: 0.38 + down * 0.1 - back * 0.35,
      fingers: [-0.25, 0.05 - back, 1 - back * 0.8],
      palm: [-0.8, 0.6 * (1 - back), 0],
      elbow: 0.6,
      hold: 1 - back,
    });
    out.props = {
      plate: back > 0 ? { y: TOP, z: 0.54 - pose.step } : { by: 'both', y: -0.03 - down * 0.04 },
    };
    out.mood = 'happy';
  },

  cheer(out, t) {
    const { pose } = out;
    out.props = { plate: { y: TOP, z: 0.54 } };
    // Down, up in the air, land, and two pumps of the fist.
    const crouch = keys(t, [
      [0, 0],
      [0.16, 1],
      [0.3, 0],
      [0.62, 0],
      [0.72, 0.8],
      [0.95, 0],
    ]);
    const air = t > 0.24 && t < 0.66 ? Math.sin(((t - 0.24) / 0.42) * Math.PI) : 0;
    const arms = keys(t, [
      [0.05, 0],
      [0.16, -0.3],
      [0.36, 1],
      [1.5, 1],
      [1.8, 0.2],
    ]);
    const pump = t > 0.7 ? Math.abs(Math.sin((t - 0.7) * 7)) * 0.07 : 0;
    pose.hips.y = air * 0.17 - crouch * 0.075;
    pose.squash = crouch * 0.07 - air * 0.05;
    pose.rightFoot.y = pose.leftFoot.y = air * 0.14;
    pose.rightFoot.pitch = pose.leftFoot.pitch = air * 0.5;
    pose.rightFoot.out = pose.leftFoot.out = 0.115 + air * 0.05;
    pose.spine.pitch = crouch * 0.14 - arms * 0.1;
    pose.head.pitch = crouch * 0.1 - arms * 0.12;
    both(pose, {
      out: 0.36 + arms * 0.1,
      y: 0.68 + arms * 0.56 + pump,
      z: 0.12 + arms * 0.06,
      fingers: [0.15, -0.6 + arms * 1.6, 0.25],
      palm: [-0.8, 0, 0.5],
      elbow: 0.6 + arms * 0.4,
    });
    out.mood = 'happy';
  },

  proud(out, t) {
    const { pose } = out;
    // Hands on the hips; now and then an open hand shows the plate.
    const c = t % 6.5;
    const show = keys(c, [
      [2.6, 0],
      [3.1, 1],
      [4.6, 1],
      [5.2, 0],
    ]);
    alive(pose, t, 1.2);
    pose.spine.pitch -= 0.06 - show * 0.1;
    pose.spine.yaw = -show * 0.12;
    pose.head.pitch = -0.04 + show * 0.12;
    pose.head.roll = wave(t, 3.4) * 0.07;
    both(pose, {
      out: 0.33,
      y: 0.73,
      z: 0.13,
      fingers: [-0.75, 0.05, 0.4],
      palm: [-0.5, 0, -0.9],
      elbow: 1,
    });
    hand(pose, 'right', {
      out: 0.33 - show * 0.05,
      y: 0.73 + show * 0.34,
      z: 0.13 + show * 0.24,
      fingers: [-0.75 + show * 0.65, 0.05, 0.4 + show * 0.6],
      palm: [-0.5 + show * 0.3, show, -0.9 + show * 0.9],
      elbow: 1 - show * 0.5,
    });
    out.props = { plate: { y: TOP, z: 0.54 } };
    out.mood = 'happy';
  },

  sorry(out, t) {
    const { pose } = out;
    // Shoulders down, a hand behind the head: it needs you.
    const rub = Math.sin(t * 5) * pulse(t, 3.6, 0.6);
    alive(pose, t, 0.7);
    pose.hips.y -= 0.015;
    pose.spine.pitch = 0.09;
    pose.spine.roll += 0.05;
    pose.head.pitch = 0.05 + wave(t, 4.2) * 0.04;
    pose.head.yaw = wave(t, 5.4) * 0.22;
    pose.head.roll = 0.11;
    hand(pose, 'right', {
      out: 0.4,
      y: 1.24 + rub * 0.015,
      z: -0.02,
      fingers: [-0.5, 0.8, -0.35],
      palm: [-0.9, -0.3, 0],
      elbow: 1,
    });
    out.mood = 'upset';
  },

  sip(out, t) {
    const { pose } = out;
    alive(pose, t, 1.4);
    const c = t % 4.2;
    const up = keys(c, [
      [0.3, 0],
      [0.95, 1],
      [1.7, 1],
      [2.3, 0],
    ]);
    const tip = keys(c, [
      [0.9, 0],
      [1.2, 1],
      [1.6, 1],
      [1.8, 0],
    ]);
    holdMug(out, up, tip);
    pose.head.pitch = 0.05 - up * 0.02 - tip * 0.16;
    pose.spine.pitch -= tip * 0.05;
    // Ahh.
    out.mood = c > 0.8 && c < 3.0 ? 'sleepy' : 'calm';
  },

  gaze(out, t, { carry }) {
    const { pose } = out;
    alive(pose, t, 1.5);
    const look = wave(t, 5.6);
    pose.spine.yaw = look * 0.12;
    pose.head.yaw = Math.sin(look * 1.3) * 0.4;
    pose.head.pitch = -0.08 + wave(t, 3.9) * 0.05;
    if (carry === 'mug') holdMug(out, 0);
    out.mood = 'calm';
  },

  stretch(out, t, { carry }) {
    const { pose } = out;
    const c = t % 4.4;
    const up = keys(c, [
      [0.1, 0],
      [0.4, -0.12],
      [1.2, 1],
      [2.1, 1],
      [2.7, -0.05],
      [3.0, 0],
    ]);
    const k = Math.max(0, up);
    alive(pose, t, 1 - k);
    pose.squash = -k * 0.045 + Math.max(0, -up) * 0.1;
    pose.hips.y = k * 0.012;
    pose.rightFoot.pitch = pose.leftFoot.pitch = k * 0.35;
    pose.rightFoot.y = pose.leftFoot.y = k * 0.04;
    pose.spine.pitch = -k * 0.2;
    pose.spine.roll = Math.sin(c * 2.2) * 0.1 * k;
    pose.head.pitch = -k * 0.22;
    pose.head.roll = Math.sin(c * 2.2) * 0.12 * k;
    if (carry === 'mug') holdMug(out, 0);
    hand(pose, 'left', {
      out: 0.33 + k * 0.1,
      y: 0.6 + k * 0.72,
      z: 0.05 - k * 0.02,
      fingers: [0.25, -1 + k * 2, 0.1],
      palm: [-1 + k * 0.6, 0, k],
      elbow: 0.5 + k * 0.5,
    });
    if (carry !== 'mug') hand(pose, 'right', { ...pose.left });
    out.mood = k > 0.3 ? 'sleepy' : 'calm';
  },

  chat(out, t) {
    const { pose } = out;
    alive(pose, t, 1.4);
    // Talks with the free hand, then listens and nods.
    const c = t % 5;
    const talk = keys(c, [
      [0, 0],
      [0.4, 1],
      [2.4, 1],
      [2.9, 0],
    ]);
    const beat = Math.sin(t * 6.4);
    pose.head.yaw = 0.18;
    pose.head.pitch = talk * beat * 0.03 + (1 - talk) * pulse(t, 0.8) * 0.08;
    pose.head.roll = talk * wave(t, 1.6) * 0.07;
    holdMug(out, 0);
    hand(pose, 'left', {
      out: 0.35 - talk * 0.04,
      y: 0.62 + talk * (0.3 + beat * 0.04),
      z: 0.06 + talk * 0.25,
      fingers: [0.1, -1 + talk * 1.2, 0.2 + talk * 0.8],
      palm: [-0.8, talk * 0.9, 0],
      elbow: 0.5,
    });
    out.mood = talk > 0.5 ? (beat > 0.2 ? 'calling' : 'calm') : 'happy';
  },

  clink(out, t) {
    const { pose } = out;
    const c = t % 2.4;
    const go = keys(c, [
      [0.1, 0],
      [0.3, -0.15],
      [0.62, 1],
      [0.74, 0.86],
      [1.0, 0.92],
      [1.5, 0],
    ]);
    alive(pose, t);
    holdMug(out, 0);
    pose.spine.pitch = go * 0.02;
    pose.head.roll = go * 0.1;
    hand(pose, 'right', {
      out: 0.2 - go * 0.06,
      y: 0.92 + go * 0.13,
      z: 0.28 + go * 0.17,
      fingers: [-0.25, 0.1, 1],
    });
    out.mood = go > 0.4 ? 'happy' : 'calm';
  },

  help(out, t) {
    const { pose } = out;
    alive(pose, t);
    // Brings the tray up, looks at its chef: need anything?
    const lift = pulse(t, 2.4, 0.6);
    pose.head.pitch = -0.1 - lift * 0.1;
    pose.head.roll = wave(t, 2.4) * 0.08;
    pose.spine.pitch = -0.03;
    hand(pose, 'left', {
      out: 0.09,
      y: 0.84 + lift * 0.07,
      z: 0.35,
      fingers: [-0.9, 0.05, 0.55],
      palm: [0, 1, 0.05],
      elbow: 0.6,
    });
    hand(pose, 'right', {
      out: 0.165,
      y: 0.875 + lift * 0.07,
      z: 0.33,
      fingers: [-0.35, 0, 1],
      palm: [-0.9, 0.3, 0],
      elbow: 0.6,
    });
    out.props = { tray: {} };
    out.mood = lift > 0.5 ? 'happy' : 'calm';
  },

  give(out, t) {
    const { pose } = out;
    const k = keys(t % 1.8, [
      [0, 0],
      [0.45, 1],
      [1.0, 1],
      [1.4, 0],
    ]);
    pose.spine.pitch = k * 0.08;
    pose.head.pitch = -0.1 * k;
    hand(pose, 'right', {
      out: 0.3 - k * 0.1,
      y: 0.72 + k * 0.33,
      z: 0.16 + k * 0.26,
      fingers: [-0.1, 0.1, 1],
      palm: [0, 1, 0],
      elbow: 0.4,
    });
    if (t % 1.8 < 0.9) out.props = { tomato: { by: 'right', y: 0.085 } };
    out.mood = 'happy';
  },

  take(out, t) {
    const { pose } = out;
    const k = keys(t % 1.8, [
      [0.1, 0],
      [0.55, 1],
      [0.95, 1],
      [1.4, 0],
    ]);
    const nod = t % 1.8 > 0.9 ? Math.sin((t % 1.8) * 12) * 0.07 : 0;
    pose.spine.yaw = -k * 0.3;
    pose.spine.pitch = k * 0.1;
    pose.head.yaw = -0.35 * k;
    pose.head.pitch = 0.2 * k + nod;
    hand(pose, 'right', {
      out: 0.32 + k * 0.1,
      y: 0.7 + k * 0.1,
      z: 0.12 + k * 0.2,
      fingers: [0.5 * k, -0.3 + k * 0.3, 0.8],
      palm: [0, 1, 0],
      elbow: 0.4,
    });
    if (t % 1.8 > 0.85) out.props = { tomato: { by: 'right', y: 0.085 } };
    out.mood = 'happy';
  },

  dizzy(out, t) {
    const { pose } = out;
    // The head goes round, the body tries to follow, a hand holds the hat.
    const a = (t / 1.9) * TAU;
    pose.hips.x = Math.sin(a - 0.6) * 0.03;
    pose.hips.y = -0.015;
    pose.hips.roll = Math.sin(a - 0.6) * 0.04;
    pose.spine.roll = Math.sin(a - 0.3) * 0.07;
    pose.spine.pitch = 0.05 + Math.cos(a - 0.3) * 0.05;
    pose.head.roll = Math.sin(a) * 0.17;
    pose.head.pitch = 0.06 + Math.cos(a) * 0.12;
    pose.rightFoot.out = pose.leftFoot.out = 0.14;
    hand(pose, 'right', {
      out: 0.37,
      y: 1.28,
      z: 0.13,
      fingers: [-0.45, 1, 0.1],
      palm: [-0.8, -0.2, -0.1],
      elbow: 1,
    });
    hand(pose, 'left', {
      out: 0.46,
      y: 0.78 + Math.sin(a) * 0.05,
      z: 0.12,
      fingers: [0.9, 0.05, 0.4],
      palm: DOWN,
      elbow: 0.8,
    });
    out.mood = 'dizzy';
  },

  wave(out, t) {
    const { pose } = out;
    // A hop to say hello, then a big wave from the elbow.
    const hop = t > 0.08 && t < 0.42 ? Math.sin(((t - 0.08) / 0.34) * Math.PI) : 0;
    const land = pulse(t - 0.42, 60, 0.18 / 60);
    const w = Math.sin(t * 11);
    alive(pose, t);
    pose.hips.y += hop * 0.09 - land * 0.03;
    pose.rightFoot.y = pose.leftFoot.y = hop * 0.08;
    pose.rightFoot.pitch = pose.leftFoot.pitch = hop * 0.4;
    pose.squash = land * 0.05 - hop * 0.03;
    pose.spine.roll = -0.07 - w * 0.02;
    pose.head.roll = 0.12 + w * 0.03;
    pose.head.pitch = -0.06;
    hand(pose, 'right', {
      out: 0.54 + w * 0.06,
      y: 1.23 - Math.abs(w) * 0.012,
      z: 0.17,
      fingers: [0.25 + w * 0.5, 1, 0.05],
      palm: [0, 0, 1],
      elbow: 0.85,
    });
    out.mood = 'happy';
  },

  bow(out, t) {
    const { pose } = out;
    const k = keys(t, [
      [0, 0],
      [0.15, -0.12],
      [0.6, 1],
      [1.15, 1],
      [1.65, 0],
    ]);
    pose.hips.z = -k * 0.05;
    pose.hips.pitch = k * 0.16;
    pose.spine.pitch = k * 0.42;
    pose.head.pitch = k * 0.75;
    hand(pose, 'right', {
      out: 0.33 - k * 0.32,
      y: 0.62 + k * 0.2,
      z: 0.1 + k * 0.23,
      fingers: [-1, 0.1, 0.25],
      palm: [0, -0.1, -1],
      elbow: 0.6,
    });
    hand(pose, 'left', {
      out: 0.38 + k * 0.1,
      z: 0.05 - k * 0.1,
      fingers: [0.5, -1, -0.2 * k],
    });
    out.mood = 'happy';
  },

  thumbs(out, t) {
    const { pose } = out;
    const k = keys(t, [
      [0, 0],
      [0.12, -0.1],
      [0.42, 1.08],
      [0.55, 1],
      [2, 1],
    ]);
    alive(pose, t);
    pose.spine.yaw = k * 0.14;
    pose.spine.pitch = -k * 0.04;
    pose.head.pitch = -0.03;
    pose.head.roll = -k * 0.1;
    // Palm in and fingers across: the thumb is what points up.
    hand(pose, 'right', {
      out: 0.33 - k * 0.09,
      y: 0.68 + k * 0.4,
      z: 0.12 + k * 0.28,
      fingers: [-0.7, -0.62, 0.4],
      palm: [-0.6, 0.1, -0.85],
      elbow: 0.45,
    });
    out.mood = 'happy';
  },
};

function carryPlate(out: Played, lift: number): void {
  both(out.pose, {
    out: 0.15,
    y: 0.985 + lift,
    z: 0.39 + lift * 0.4,
    fingers: [-0.25, 0.05, 1],
    palm: [-0.75, 0.65, 0],
    elbow: 0.45,
  });
  out.props = { plate: { by: 'both', y: -0.025 } };
}

/** The mug in front of the belly, or at the mouth when `up` is 1. `tip` pours. */
function holdMug(out: Played, up: number, tip = 0): void {
  hand(out.pose, 'right', {
    out: 0.23 - up * 0.1,
    y: 0.86 + up * 0.315,
    z: 0.29 + up * 0.1,
    fingers: [-0.55 - up * 0.2, 0.05 + up * 0.1, 0.85 - up * 0.25],
    palm: [-0.85, tip * -0.55, -0.5],
    elbow: 0.35 + up * 0.5,
  });
  out.props = { ...out.props, mug: {} };
}

// --- Walking ---------------------------------------------------------------------------------

interface Gait {
  lift: number;
  twist: number;
  squash: number;
  right: { y: number; z: number; pitch: number };
  left: { y: number; z: number; pitch: number };
}

/** Share of a stride each foot spends on the floor, and how far it goes meanwhile. */
const STANCE = 0.44;
const STRIDE = 0.4;

/** Seconds per stride at a speed: a foot on the floor moves back exactly as fast as the floor. */
export function strideTime(speed: number): number {
  return STRIDE / (Math.max(0.3, speed) * STANCE);
}

export function walkCycle(t: number, speed: number): Gait {
  const phase = t / strideTime(speed);
  const foot = (p: number) => {
    const c = ((p % 1) + 1) % 1;
    if (c < STANCE) {
      const k = c / STANCE;
      // Lands on the heel, leaves from the toe.
      const heel = Math.max(0, 1 - k * 5);
      const toe = Math.max(0, (k - 0.6) / 0.4);
      return { y: toe * toe * 0.05, z: STRIDE * (0.5 - k), pitch: toe * 0.6 - heel * 0.3 };
    }
    const k = (c - STANCE) / (1 - STANCE);
    return {
      y: 0.05 * (1 - k) * (1 - k) + Math.sin(k * Math.PI) * 0.095,
      z: STRIDE * (-0.5 + ease(k)),
      pitch: 0.6 * (1 - ease(k * 1.4)) - 0.3 * ease((k - 0.6) / 0.4),
    };
  };
  const a = phase * TAU;
  // Lowest just after a foot lands, highest in between.
  const bounce = Math.cos((phase * 2 - STANCE) * TAU);
  return {
    lift: 0.022 - bounce * 0.024,
    twist: Math.cos(a - STANCE * Math.PI + 0.9),
    squash: bounce * 0.018,
    right: foot(phase),
    left: foot(phase + 0.5),
  };
}
