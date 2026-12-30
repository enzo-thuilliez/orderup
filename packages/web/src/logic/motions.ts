/**
 * How a cook moves: the pose for each act at a time, in seconds. Pure. `logic/anim.ts` and
 * `logic/acts.ts` decide what to play; `scene/figure.ts` blends from one pose to the next, so an
 * act may start anywhere in its loop.
 *
 * Every loop is built the same way: anticipate, act, settle. Body parts don't move together: the
 * hips lead, the chest and the head follow, the hands come last.
 */
import { BELL_PERIOD } from './anim';
import { BENCH_ACTS } from './benchActs';
import {
  alive,
  both,
  DOWN,
  ease,
  hand,
  keys,
  pulse,
  TAU,
  TOP,
  wave,
  type Act,
  type Played,
  type Player,
  type Stage,
} from './played';
import { COOK_SCALE, standing } from './pose';

export type { Act, Carry, HeldProp, Placed, Played, Stage } from './played';
export { ease, keys, pulse } from './played';

/** Its bell, seen from a place at the pass (assets/blender/sets/service.py): the palm on top. */
const BELL_AT = {
  out: 0.31 / COOK_SCALE,
  y: (0.95 + 0.149 + 0.03) / COOK_SCALE,
  z: 0.7 / COOK_SCALE,
};
/** Seconds into a call when the hand comes down on it. */
const RING_AT = 0.26;
/** Where the plate goes on the pass. */
const PLATE_Z = 0.64;

export function play(act: Act, stage: Stage): Played {
  const pose = standing();
  const out: Played = { pose, mood: 'calm', props: {} };
  ACTS[act](out, stage.t, stage);
  return out;
}

/** The moment of an act to hold when nothing may move (prefers-reduced-motion). */
export const STILL: Partial<Record<Act, number>> = {
  taste: 1.3,
  drawer: 1.3,
  mix: 0,
  flip: 0.5,
  turn: 0.5,
  peel: 1.7,
  fridge: 1.7,
  simmer: 1.4,
  oven: 1.6,
  basket: 0.9,
  rinse: 1.5,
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

const ACTS: Record<Act, Player> = {
  ...BENCH_ACTS,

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
    const has = c > 0.56;
    // The ticket shows its face to the room when it is caught, then to the cook.
    const turn = keys(c, [
      [0, 2.75],
      [0.4, -0.45],
      [0.85, -0.45],
      [1.2, 2.75],
    ]);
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
      palm: [-Math.sin(turn), 0, Math.cos(turn)],
      elbow: 0.5 + up * 0.4,
    });
    hand(pose, 'left', { out: 0.33, y: 0.7, z: 0.12 });
    if (has) out.props = { ticket: {} };
    out.mood = c > 1.2 ? 'focused' : 'calm';
  },

  bell(out, t) {
    const { pose } = out;
    // A tap on the bell, then a look around: anybody there?
    const c = t % BELL_PERIOD;
    const lift = keys(c, [
      [0, 0.3],
      [0.1, 1],
      [RING_AT, 0],
      [0.34, 0],
      [0.55, 0.3],
    ]);
    const call = c > 0.5 ? Math.sin(((c - 0.5) / (BELL_PERIOD - 0.5)) * Math.PI) : 0;
    const side = Math.floor(t / BELL_PERIOD) % 2 ? 1 : -1;
    alive(pose, t, 0.5);
    pose.step = 0.17;
    // A little hop with the call. The hand stays on the bell.
    const hop = c > 0.45 && c < 0.85 ? Math.sin(((c - 0.45) / 0.4) * Math.PI) * 0.055 : 0;
    pose.hips.y += hop;
    pose.rightFoot.y = pose.leftFoot.y = hop;
    pose.rightFoot.pitch = pose.leftFoot.pitch = hop * 6;
    pose.spine.pitch = 0.1 - lift * 0.05;
    pose.spine.yaw = 0.12;
    pose.head.pitch = 0.05 - call * 0.17;
    pose.head.yaw = -0.1 + call * side * 0.28;
    pose.head.roll = call * side * 0.07;
    hand(pose, 'right', {
      out: BELL_AT.out,
      y: BELL_AT.y + lift * 0.1,
      z: BELL_AT.z - pose.step,
      fingers: [-0.1, -0.05 - lift * 0.1, 1],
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
    out.drive = { action: 'bell', since: c - RING_AT };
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
      plate: back > 0 ? { y: TOP, z: PLATE_Z, down: true } : { by: 'both', y: -0.03 - down * 0.04 },
    };
    out.mood = 'happy';
  },

  cheer(out, t) {
    const { pose } = out;
    out.props = { plate: { y: TOP, z: PLATE_Z, down: true } };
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
    out.props = { plate: { y: TOP, z: PLATE_Z, down: true } };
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
