/**
 * The acts of a station: every hand goes to a real thing of the kitchen (`bench.ts`), and what it
 * moves is driven by the same clock. Second 0 is when the hands are there (`work.ts`). Without a
 * bench, helpers do the same with what they hold. Pure.
 */
import type { Bench, P, Tool } from './bench';
import { FLIP } from './moves';
import {
  alive,
  atCounter,
  DOWN,
  ease,
  hand,
  keys,
  TAU,
  wave,
  type Act,
  type Played,
  type Player,
} from './played';
import { COOK_SCALE, type Pose, type Vec } from './pose';

type Side = 'right' | 'left';

/** Metres, in the size of the cook. */
const m = (metres: number) => metres / COOK_SCALE;

// --- Hands ----------------------------------------------------------------------------------------

/** From the middle of the palm to its skin. */
const PALM = 0.03;

interface Hold {
  fingers: Vec;
  palm: Vec;
  elbow?: number;
}

/** The hand takes hold of `p`: `thick` is how far that point is under the skin, in metres. */
function grab(pose: Pose, side: Side, p: P, h: Hold, thick = 0.014): void {
  const [f, n] = square(h.fingers, h.palm);
  const back = PALM + m(thick);
  const s = side === 'right' ? -1 : 1;
  hand(pose, side, {
    out: s * (p.x - pose.side) - n[0] * back,
    y: p.y - n[1] * back,
    z: p.z - pose.step - n[2] * back,
    fingers: f,
    palm: n,
    elbow: h.elbow ?? 0.6,
    hold: 1,
  });
}

/** How far a tool reaches from the palm, and towards which finger (assets/blender/sets/moving.py). */
const REACHES: Partial<Record<Tool, { long: number; angle: number }>> = {
  knife: { long: 0.235, angle: 75 },
  ladle: { long: -0.274, angle: 12 },
  tongs: { long: 0.24, angle: 90 },
  turner: { long: 0.24, angle: 90 },
};

/** The right hand holds a tool whose end is at `p`. */
function use(pose: Pose, tool: Tool, p: P, h: Hold): void {
  const [f, n] = square(h.fingers, h.palm);
  const { long, angle } = REACHES[tool]!;
  const a = (angle * Math.PI) / 180;
  // (out, up, ahead) of a right hand is a mirror of the world: the thumb is palm × fingers.
  const thumb = cross(n, f);
  const at = (i: 0 | 1 | 2) =>
    n[i] * m(0.033) + m(long) * (Math.sin(a) * f[i] + Math.cos(a) * thumb[i]);
  hand(pose, 'right', {
    out: -(p.x - pose.side) - at(0),
    y: p.y - at(1),
    z: p.z - pose.step - at(2),
    fingers: f,
    palm: n,
    elbow: h.elbow ?? 0.7,
    hold: 1,
  });
}

function cross(a: Vec, b: Vec): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit([x, y, z]: Vec): Vec {
  const d = Math.hypot(x, y, z) || 1;
  return [x / d, y / d, z / d];
}

/** Fingers and palm at a right angle, both of length one. */
function square(fingers: Vec, palm: Vec): [Vec, Vec] {
  const f = unit(fingers);
  const d = palm[0] * f[0] + palm[1] * f[1] + palm[2] * f[2];
  return [f, unit([palm[0] - d * f[0], palm[1] - d * f[1], palm[2] - d * f[2]])];
}

/** Turns `v` around `axis`, both of length one and at a right angle. */
function roll(v: Vec, axis: Vec, angle: number): Vec {
  const w = cross(axis, v);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [v[0] * c + w[0] * s, v[1] * c + w[1] * s, v[2] * c + w[2] * s];
}

function moved(p: P, x: number, y: number, z: number): P {
  return { x: p.x + x, y: p.y + y, z: p.z + z };
}

function between(a: P, b: P, k: number): P {
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
}

function onHip(pose: Pose, side: Side): void {
  hand(pose, side, {
    out: 0.33,
    y: 0.74,
    z: 0.13,
    fingers: [-0.75, 0.05, 0.4],
    palm: [-0.5, 0, -0.9],
    elbow: 1,
    hold: 0,
  });
}

/** Flat on the edge of the counter. */
function onCounter(pose: Pose, side: Side, x: number, z = 0.6): void {
  const at = { x, y: m(0.95), z };
  grab(pose, side, at, { fingers: [-0.25, -0.05, 1], palm: DOWN, elbow: 0.7 }, 0);
}

/** As close to the counter as `gap` between it and the middle of the cook. */
function near(bench: Bench, gap: number): number {
  return bench.edge - gap;
}

function lean(out: Played, bench: Bench, gap: number, much: number): void {
  atCounter(out, much);
  out.pose.step = near(bench, gap);
}

/** For the acts that can't be done without a station. */
function needed(bench: Bench | null | undefined): Bench {
  if (!bench) throw new Error('this act needs a station');
  return bench;
}

const SIDES = [
  ['right', -1],
  ['left', 1],
] as const;

// --- The acts -------------------------------------------------------------------------------------

export const BENCH_ACTS = {
  chop(out, t, { bench }) {
    const { pose } = out;
    // Four cuts, then the carrot moves on.
    const beat = t / 0.27;
    const cut = Math.abs(Math.sin(beat * Math.PI));
    const down = 1 - cut;
    const round = (beat % 6) / 6;
    const along = round < 0.86 ? 0 : Math.sin(((round - 0.86) / 0.14) * Math.PI);
    if (bench) lean(out, bench, 0.32, 0.24);
    else out.eyes = { x: 0, y: -0.9 };
    alive(pose, t, 0.4);
    pose.hips.y -= down * 0.006;
    pose.spine.pitch += down * 0.02;
    pose.spine.yaw = 0.1;
    pose.head.pitch = 0.13 + down * 0.02;
    pose.head.roll = 0.07;
    pose.head.yaw = 0.06;
    out.mood = 'focused';
    if (!bench) {
      // The board is a tray on its left hand.
      hand(pose, 'right', {
        out: 0.045,
        y: 0.992 + cut * 0.075,
        z: 0.235,
        fingers: [0.24, -0.06 + cut * 0.24, 1],
        palm: DOWN,
        elbow: 0.75,
        hold: 1,
      });
      hand(pose, 'left', {
        out: 0.03,
        y: 0.825,
        z: 0.4,
        fingers: [-1, 0, 0.5],
        palm: [0, 1, 0],
        elbow: 0.6,
        hold: 1,
      });
      out.props = { knife: {}, tray: {} };
      return;
    }
    const at = bench.point('cut');
    pose.side = bench.kind === 'salad' ? at.x + 0.02 : 0;
    use(pose, 'knife', moved(at, 0, m(0.04) + cut * 0.055, 0), {
      fingers: [0.24, -0.03 - cut * 0.1, 1],
      palm: DOWN,
      elbow: 0.75,
    });
    // Fingertips tucked in, on what is left of the carrot.
    grab(
      pose,
      'left',
      moved(at, m(0.09) + along * 0.02, m(0.062) + along * 0.015, -0.01),
      { fingers: [-0.8, -0.3, 0.7], palm: [-0.15, -1, 0.05], elbow: 0.6 },
      0,
    );
  },

  stir(out, t, { bench }) {
    const { pose } = out;
    const a = (t / 1.25) * TAU;
    if (bench) lean(out, bench, 0.29, 0.12);
    else out.eyes = { x: 0, y: -0.9 };
    out.mood = 'calm';
    pose.hips.x = Math.sin(a - 0.9) * 0.014;
    pose.hips.yaw = Math.sin(a - 0.9) * 0.05;
    pose.spine.yaw = 0.08 + Math.sin(a - 0.5) * 0.06;
    pose.spine.roll = Math.cos(a - 0.5) * 0.03;
    pose.head.pitch = 0.13;
    pose.head.roll = wave(t, 2.5) * 0.06;
    if (!bench) return potInHand(out, a);
    const pot = bench.point('pot');
    pose.side = pot.x + 0.24;
    pose.head.yaw = -0.12;
    dip(pose, pot, a, 0.02);
    onCounter(pose, 'left', pot.x + 0.42, bench.edge + 0.1);
  },

  taste(out, t, { bench }) {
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
    if (bench) lean(out, bench, 0.27, 0.14);
    else out.eyes = { x: 0, y: -0.9 };
    if (up > 0.3) delete out.eyes;
    out.mood = c > 1.1 && c < 2.3 ? 'happy' : 'calm';
    alive(pose, t, 0.4);
    pose.spine.pitch -= up * 0.1;
    pose.head.pitch = 0.13 - up * 0.17 - sip * 0.1 + nod;
    pose.head.roll = up * 0.08;
    pose.head.yaw = -up * 0.1;
    if (!bench) {
      hand(pose, 'right', {
        out: 0.07 + up * 0.14,
        y: 0.92 + up * 0.29,
        z: 0.37 + up * 0.02,
        fingers: up > 0.5 ? [-0.5, 0.35, 0.75] : [-0.6, -0.1, 0.8],
        palm: up > 0.5 ? [-0.55, -0.7, 0.2] : [-0.7, 0, -0.6],
        elbow: 0.75 + up * 0.2,
        hold: 1,
      });
      potHandle(pose);
      out.props = { spoon: {}, pot: { y: 0.72, z: 0.4, yaw: 0.35 } };
      return;
    }
    const pot = bench.point('pot');
    pose.side = pot.x + 0.24;
    pose.head.yaw = -0.12 + up * 0.06;
    // Up over the rim, then its cup comes to the mouth. The hand goes straight from one to the other.
    use(pose, 'ladle', moved(pot, 0, m(0.048) + ease(up * 2.6) * 0.07, 0.015), STIRRING);
    const from = { ...pose.right };
    use(pose, 'ladle', mouth(pose), SIPPING);
    const to = pose.right;
    const over = ease(up * 1.4 - 0.4);
    hand(pose, 'right', {
      out: from.out + (to.out - from.out) * over,
      y: from.y + (to.y - from.y) * over,
      z: from.z + (to.z - from.z) * over,
      fingers: mixed(from.fingers, to.fingers, over),
      palm: mixed(from.palm, to.palm, over),
    });
    onCounter(pose, 'left', pot.x + 0.42, bench.edge + 0.1);
  },

  drawer(out, t, { bench }) {
    const { pose } = out;
    const b = needed(bench);
    const c = t % 2.6;
    const open = keys(c, [
      [0.2, 0],
      [0.8, 1],
      [1.6, 1],
      [2.2, 0],
    ]);
    alive(pose, t, 0.3);
    pose.step = 0.04;
    pose.hips.pitch = 0.08;
    pose.hips.y = -0.02;
    pose.spine.pitch = 0.16 + open * 0.14;
    pose.spine.yaw = -0.06 * open;
    pose.head.pitch = 0.28 + open * 0.06;
    pose.head.yaw = wave(t, 1.3) * 0.08 * open;
    out.eyes = { x: 0, y: -1 };
    out.mood = 'focused';
    out.drive = { action: 'drawer', since: c };
    grab(pose, 'right', b.on('drawer', [0.05, 0.075, 0.054], c), {
      fingers: [-0.1, -0.35, 1],
      palm: DOWN,
      elbow: 0.7,
    });
    // The left one looks for the right spoon.
    const look = b.on('drawer', [-0.1, 0.13 - open * 0.03, -0.1 * open], c);
    grab(
      pose,
      'left',
      moved(look, Math.sin(t * 7) * 0.02 * open, Math.cos(t * 9) * 0.008 * open, 0),
      { fingers: [-0.2, -0.6 * open, 1], palm: DOWN, elbow: 0.8 },
      0,
    );
  },

  mix(out, t, { bench }) {
    const { pose } = out;
    const b = needed(bench);
    const c = t % 1.9;
    const up = c > 1.14 ? Math.sin(((c - 1.14) / 0.76) * Math.PI) : 0;
    pose.step = near(b, 0.36);
    pose.side = b.on('salad-bowl', [0, 0, 0]).x;
    pose.hips.y = -0.012 + up * 0.012;
    pose.spine.pitch = 0.1 - up * 0.06;
    pose.spine.roll = wave(c, 0.95) * 0.03 * (1 - ease((c - 1) * 6));
    pose.head.pitch = 0.14 - up * 0.1;
    out.eyes = { x: 0, y: -0.8 + up };
    out.mood = up > 0.3 ? 'happy' : 'calm';
    out.drive = { action: 'bowl', since: c };
    for (const [side, s] of SIDES) {
      grab(pose, side, b.on('salad-bowl', [s * 0.205, 0.115, -0.115], c), {
        fingers: [-0.1, -0.1, 1],
        palm: [-0.85, 0.35, 0.3],
        elbow: 0.7,
      });
    }
  },

  flip: turning('tongs'),
  turn: turning('turner'),

  basket(out, t, { bench }) {
    const { pose } = out;
    const b = needed(bench);
    const c = t % 2.4;
    const up = keys(c, [
      [0.1, 0],
      [0.5, 1],
      [1.35, 1],
      [1.75, 0],
    ]);
    const handle = b.on('basket', [0, 0.155, 0.25], c);
    pose.side = b.on('basket', [0, 0, 0]).x + 0.18;
    pose.step = near(b, 0.28);
    pose.hips.y = -0.01 + up * 0.01;
    pose.spine.pitch = 0.1;
    pose.spine.yaw = -0.14;
    pose.head.pitch = 0.12;
    pose.head.yaw = -0.16;
    out.eyes = { x: -0.3, y: -0.8 };
    out.mood = up > 0.5 ? 'happy' : 'focused';
    out.drive = { action: 'basket', since: c };
    grab(pose, 'right', handle, { fingers: [-0.12, -0.32, 1], palm: DOWN, elbow: 0.55 }, 0.016);
    onHip(pose, 'left');
  },

  roll(out, t, { bench }) {
    const { pose } = out;
    const b = needed(bench);
    const c = t % 1.3;
    const k = wave(t, 1.3);
    lean(out, b, 0.31, 0.18 + k * 0.05);
    pose.side = b.on('pin', [0, 0, 0]).x;
    pose.hips.z = -0.02 + k * 0.035;
    pose.head.pitch = 0.16;
    out.mood = 'calm';
    out.drive = { action: 'roll', since: c };
    // On the axle: its middle goes straight while its skin turns.
    const axle = b.on('pin', [0, 0, 0], c);
    for (const [side, s] of SIDES) {
      const end = moved(axle, s * m(0.195), 0, 0);
      const hold: Hold = { fingers: [-0.2, -0.12 - k * 0.12, 1], palm: DOWN, elbow: 0.8 };
      grab(pose, side, end, hold, 0.016);
    }
  },

  mixer(out, t, { bench }) {
    const { pose } = out;
    const b = needed(bench);
    const c = t % 4.2;
    const on = keys(c, [
      [0.2, 0],
      [0.8, 1],
      [3.4, 1],
      [4, 0],
    ]);
    const buzz = Math.sin(t * 38) * 0.003 * on;
    const dial = b.point('dial');
    const handle = b.point('handle');
    pose.side = (dial.x + handle.x) / 2 - 0.02;
    pose.step = near(b, 0.38);
    pose.spine.pitch = 0.12;
    pose.head.pitch = 0.12;
    pose.head.roll = wave(t, 2.1) * 0.08 * on + buzz * 2;
    out.eyes = { x: 0, y: -0.5 };
    out.mood = on > 0.5 ? 'happy' : 'focused';
    out.drive = { action: 'mixer', since: c };
    const press: Hold = {
      fingers: [-0.25, 0.55 - on * 0.25, 1],
      palm: [-0.2, -0.75, 0.55],
      elbow: 0.75,
    };
    grab(pose, 'right', dial, press);
    const steady: Hold = { fingers: [-0.1, 0.05, 1], palm: [-1, 0, 0], elbow: 0.6 };
    grab(pose, 'left', handle, steady);
  },

  scrub(out, t, { bench }) {
    const { pose } = out;
    const a = (t / 0.62) * TAU;
    const b = needed(bench);
    const sink = b.point('sink');
    pose.step = near(b, 0.31);
    pose.side = sink.x - 0.06;
    pose.hips.x = Math.sin(a) * 0.006;
    pose.spine.pitch = 0.12;
    pose.spine.yaw = 0.1;
    pose.spine.roll = Math.sin(a) * 0.02;
    pose.head.pitch = 0.16;
    pose.head.roll = -0.1;
    out.eyes = { x: 0.2, y: -0.8 };
    out.mood = 'calm';
    // The plate lies on one open hand over the water, the sponge goes round on it.
    const plate = { x: sink.x, y: m(1.07), z: 0.665 };
    const under: Hold = { fingers: [-1, -0.04, 0.12], palm: [-0.06, 1, -0.32], elbow: 0.5 };
    grab(pose, 'left', moved(plate, m(0.075), 0, 0), under, 0);
    const [round, ahead] = [Math.cos(a) * 0.045, Math.sin(a) * 0.045];
    const spot = moved(plate, round, m(0.022) + ahead * 0.32, ahead);
    const over: Hold = { fingers: [-0.45, 0.1, 0.9], palm: [0, -1, 0.32], elbow: 0.9 };
    grab(pose, 'right', spot, over, 0.054);
  },

  rinse(out, t, { bench }) {
    const { pose } = out;
    const b = needed(bench);
    const c = t % 3.2;
    const sink = b.point('sink');
    const lever = b.point('lever');
    const press = keys(c, [
      [0, 0],
      [0.15, 1],
      [2.8, 1],
      [3, 0],
    ]);
    pose.step = near(b, 0.27);
    pose.side = lever.x - 0.24;
    pose.spine.pitch = 0.15;
    pose.head.pitch = 0.16;
    pose.head.yaw = -0.05;
    out.eyes = { x: 0, y: -0.9 };
    out.mood = 'calm';
    out.drive = { action: 'tap', since: c - 0.15 };
    const push: Hold = { fingers: [-0.3, -0.1 - press * 0.12, 1], palm: DOWN, elbow: 0.7 };
    grab(pose, 'left', lever, push);
    // The sponge goes round in the basin, next to the water.
    const a = (t / 0.8) * TAU;
    const wet = {
      x: sink.x + 0.04 + Math.cos(a) * 0.05,
      y: m(0.96),
      z: sink.z + Math.sin(a) * 0.035,
    };
    const wipe: Hold = { fingers: [-0.35, -0.25, 1], palm: DOWN, elbow: 0.8 };
    grab(pose, 'right', wet, wipe, 0.054);
  },

  peel(out, t, { bench }) {
    const { pose } = out;
    const b = needed(bench);
    const c = Math.min(3.4, t % 3.8);
    const pulled = keys(c, [
      [0.1, 0],
      [0.9, 1],
      [2.5, 1],
      [3.3, 0],
    ]);
    // Back a step while it comes out, and forward again.
    pose.step = -0.03 - pulled * 0.17;
    pose.hips.pitch = 0.06;
    pose.hips.y = -0.02;
    pose.spine.pitch = 0.13 - pulled * 0.03;
    pose.spine.yaw = -0.12;
    pose.head.pitch = 0.08 + pulled * 0.06;
    pose.head.yaw = wave(t, 1.5) * 0.12 * pulled;
    pose.head.roll = wave(t, 1.5) * 0.08 * pulled;
    out.eyes = { x: 0, y: -0.6 };
    out.mood = pulled > 0.7 ? 'happy' : 'focused';
    out.drive = { action: 'peel', since: c };
    // One hand under the handle, one over its end.
    const under: Hold = { fingers: [-0.85, 0.05, 0.5], palm: [0.1, 1, 0], elbow: 0.5 };
    grab(pose, 'left', b.on('peel', [0, 0.018, 0.25], c), under, 0.015);
    const over: Hold = { fingers: [-0.8, -0.05, 0.6], palm: DOWN, elbow: 0.8 };
    grab(pose, 'right', b.on('peel', [0, 0.02, 0.35], c), over, 0.015);
  },

  fridge(out, t, { bench }) {
    const { pose } = out;
    const b = needed(bench);
    const c = Math.min(3.2, t % 3.6);
    const open = keys(c, [
      [0, 0],
      [0.77, 1],
      [2.4, 1],
      [3.2, 0],
    ]);
    const look = wave(t - 0.8, 1.7) * open;
    pose.side = 0.78 + open * 0.14;
    pose.step = 0.02 - open * 0.08;
    pose.hips.y = -0.03 * open;
    pose.hips.pitch = 0.05 * open;
    pose.spine.pitch = 0.08 + open * 0.1;
    pose.spine.yaw = open * 0.4;
    pose.head.pitch = 0.08 + open * 0.06;
    pose.head.yaw = 0.2 + open * 0.42 + look * 0.16;
    pose.head.roll = look * 0.08;
    out.mood = 'focused';
    out.drive = { action: 'fridge', since: c };
    const hold: Hold = {
      fingers: [-0.45 - open * 0.2, 0.15, 1 - open * 0.5],
      palm: [-0.6, 0, 0.5],
      elbow: 0.7,
    };
    grab(pose, 'left', b.on('fridge-door', [0.74, 0.68, 0.133], c), hold, 0.016);
    onHip(pose, 'right');
  },

  toss(out, t, { bench }) {
    const { pose } = out;
    const b = needed(bench);
    const c = t % 1.9;
    const dip = keys(c, [
      [0, 0],
      [0.14, 1],
      [0.34, -0.9],
      [0.66, 0],
      [0.82, 0.45],
      [1.05, 0],
    ]);
    const air = Math.min(1, Math.max(0, (c - 0.27) / 0.5));
    const up = Math.sin(air * Math.PI);
    const handle = b.on('pan', [0, 0.07, 0.31], c);
    pose.side = handle.x + 0.17;
    pose.step = near(b, 0.5);
    pose.hips.y = -0.012 - Math.max(0, dip) * 0.02;
    pose.spine.pitch = 0.08 + dip * 0.04;
    pose.spine.yaw = -0.16;
    pose.head.pitch = 0.12 - up * 0.2;
    pose.head.yaw = -0.16;
    out.eyes = { x: -0.3, y: air > 0 && air < 1 ? 0.7 : -0.8 };
    out.mood = up > 0.1 ? 'happy' : 'focused';
    out.drive = { action: 'pan-toss', since: c };
    const hold: Hold = { fingers: [-0.14, -0.1 - dip * 0.12, 1], palm: DOWN, elbow: 0.5 };
    grab(pose, 'right', handle, hold, 0.017);
    onHip(pose, 'left');
  },

  simmer(out, t, { bench }) {
    const { pose } = out;
    const b = needed(bench);
    const c = Math.min(2.4, t % 3);
    const open = keys(c, [
      [0.05, 0],
      [0.6, 1],
      [1.8, 1],
      [2.35, 0],
    ]);
    // The pot is beside its head: this head is wider than any pot.
    pose.side = b.on('lid', [0, 0, 0]).x - 0.32;
    pose.step = near(b, 0.24);
    // On its toes: it is a tall pot.
    pose.hips.y = 0.034;
    for (const foot of [pose.rightFoot, pose.leftFoot])
      Object.assign(foot, { y: 0.034, pitch: 0.3 });
    pose.hips.z = 0.03;
    pose.spine.pitch = 0.24 + open * 0.04;
    pose.spine.yaw = -0.22;
    pose.spine.roll = -0.05 * open;
    // Its nose follows the steam.
    pose.head.pitch = 0.1 + open * 0.06;
    pose.head.yaw = 0.26;
    pose.head.roll = wave(t, 1.2) * 0.06 * open;
    out.eyes = { x: 0.2, y: -0.8 };
    out.mood = open > 0.7 ? 'happy' : 'focused';
    out.drive = { action: 'lid', since: c };
    const knob: Hold = { fingers: [-0.3, -0.25, 1], palm: DOWN, elbow: 0.75 };
    grab(pose, 'left', b.on('lid', [0, 0.092, 0], c), knob, 0.004);
    onCounter(pose, 'right', pose.side - 0.24, b.edge + 0.08);
  },

  oven(out, t, { bench }) {
    const { pose } = out;
    const b = needed(bench);
    const c = Math.min(3, t % 3.4);
    const open = keys(c, [
      [0, 0],
      [0.72, 1],
      [2.28, 1],
      [3, 0],
    ]);
    const look = wave(t, 1.7) * open;
    // Knees bent, behind the door.
    pose.step = -0.11 - open * 0.1;
    pose.hips.y = -0.17;
    pose.hips.z = -0.06;
    pose.hips.pitch = 0.12;
    pose.spine.pitch = 0.24;
    pose.head.pitch = 0.2;
    pose.head.yaw = look * 0.22;
    pose.head.roll = look * 0.1;
    pose.rightFoot.out = pose.leftFoot.out = 0.15;
    out.eyes = { x: look * 0.5, y: -0.5 };
    out.mood = open > 0.7 ? 'happy' : 'focused';
    out.drive = { action: 'oven', since: c };
    // The door looks at the cook: its own right is the cook's left.
    for (const [side, s] of SIDES) {
      grab(pose, side, b.on('oven-door', [-s * 0.2, 0.425, 0.09], c), {
        fingers: [-0.12, -0.45, 1],
        palm: [0, -1, -0.15 - open * 0.3],
        elbow: 0.6,
      });
    }
  },
} satisfies Partial<Record<Act, Player>>;

/** How a hand holds the ladle: leaning on the rim, and with its cup at the mouth. */
const STIRRING = tilted({ fingers: [-0.55, 0, 0.8], palm: [-0.8, 0, -0.55], elbow: 0.95 }, 0.62);
const SIPPING: Hold = { fingers: [0.1, 0.12, 1], palm: [0, 1, -0.12] };

/** The ladle near the bottom of the pot, going round. */
function dip(pose: Pose, pot: P, a: number, round: number): void {
  const [x, z] = [Math.sin(a) * round, Math.cos(a) * round];
  const { fingers: f, palm } = STIRRING;
  use(pose, 'ladle', moved(pot, x, m(0.048), 0.015 + z), {
    fingers: [f[0] + x * 4, f[1] + z * 4, f[2]],
    palm,
    elbow: 0.95,
  });
}

/** Leans the top of a held tool back towards the cook. */
function tilted({ fingers, palm, elbow }: Hold, angle: number): Hold {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const back = ([x, y, z]: Vec): Vec => [x, y * c + z * s, z * c - y * s];
  return { fingers: back(fingers), palm: back(palm), elbow };
}

function mixed(a: Vec, b: Vec, k: number): Vec {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/** About where it is in a pose, for a spoon. */
function mouth({ side, step, spine }: Pose): P {
  return { x: side, y: 1.235, z: step + 0.37 + spine.pitch * 0.35 };
}

function potInHand(out: Played, a: number): void {
  hand(out.pose, 'right', {
    out: 0.055 + Math.sin(a) * 0.032,
    y: 0.985,
    z: 0.365 + Math.cos(a) * 0.032,
    fingers: [-0.55 + Math.sin(a) * 0.1, -0.1 + Math.cos(a) * 0.12, 0.8],
    palm: [-0.8, 0, -0.55],
    elbow: 0.95,
    hold: 1,
  });
  potHandle(out.pose);
  out.props = { ladle: {}, pot: { y: 0.72, z: 0.4, yaw: 0.35 + Math.sin(a) * 0.015 } };
}

function potHandle(pose: Pose): void {
  hand(pose, 'left', {
    out: 0.225,
    y: 0.805,
    z: 0.315,
    fingers: [-0.45, -0.1, 0.9],
    palm: [-0.55, -0.8, 0],
    elbow: 0.55,
    hold: 1,
  });
}

/** Two patties, one after the other: under it, up in the air, and it lands on its other side. */
function turning(tool: 'tongs' | 'turner'): Player {
  return (out, t, { bench }) => {
    const { pose } = out;
    const b = needed(bench);
    const c = t % (FLIP.every * 2);
    const n = Math.floor(c / FLIP.every);
    const s = c - n * FLIP.every;
    const here = b.on('patty', [0, 0.018, 0], 0, n);
    const next = b.on('patty', [0, 0.018, 0], 0, 1 - n);
    const flick = keys(s, [
      [FLIP.at - 0.2, 0],
      [FLIP.at + 0.09, 1],
      [FLIP.at + 0.42, 0.75],
      [FLIP.every - 0.1, 0],
    ]);
    // Over to the other one once the first is up in the air.
    const over = ease((s - FLIP.at - 0.45) / (FLIP.every - FLIP.at - 0.5));
    const air = s > FLIP.at && s < FLIP.at + FLIP.air;
    pose.side = (here.x + next.x) / 2 + 0.16;
    pose.step = near(b, 0.4);
    pose.hips.y = -0.012 + flick * 0.008;
    pose.spine.pitch = 0.12 - flick * 0.05;
    pose.spine.yaw = -0.08;
    pose.head.pitch = 0.14 - (air ? 0.12 : 0);
    pose.head.yaw = -0.12;
    out.eyes = { x: -0.2, y: air ? 0.5 : -0.9 };
    out.mood = air ? 'happy' : 'focused';
    out.drive = { action: 'flip', since: c };
    const f = unit([0.12, -0.36 + flick * 0.3, 1]);
    const [, n0] = square(f, DOWN);
    const end = between(here, next, over);
    use(pose, tool, moved(end, 0, flick * m(0.12), 0), {
      fingers: f,
      palm: roll(n0, f, flick * (tool === 'tongs' ? -1.1 : -0.5)),
      elbow: 0.65,
    });
    onHip(pose, 'left');
  };
}
