/**
 * How a cook goes from one job to the next: it puts its tool back where it lies, takes the next one,
 * and ends a door or a toss before it does something else. Pure.
 */
import type { Tool } from './bench';
import type { Act } from './motions';

type Side = 'right' | 'left';

/** What each job needs in which hand. */
export const TOOLS: Partial<Record<Act, Partial<Record<Side, Tool>>>> = {
  chop: { right: 'knife' },
  stir: { right: 'ladle' },
  taste: { right: 'ladle' },
  flip: { right: 'tongs' },
  turn: { right: 'turner' },
  scrub: { right: 'sponge', left: 'dish' },
  rinse: { right: 'sponge' },
};

/** Seconds of one round, for the jobs that have to be finished once begun. */
export const ROUND: Partial<Record<Act, number>> = {
  taste: 3.2,
  flip: 2.8,
  turn: 2.8,
  toss: 1.9,
  simmer: 3,
  oven: 3.4,
  basket: 2.4,
  peel: 3.8,
  fridge: 3.6,
  drawer: 2.6,
  mix: 1.9,
  roll: 1.3,
  mixer: 4.2,
  rinse: 3.2,
};

/** Seconds to reach for what is there, before it moves. */
export const LEAD = 0.36;
/** Seconds to reach for a tool, to lift it into the hand, and to let it go. */
export const REACH = 0.3;
const LIFT = 0.2;
const PUT = 0.12;

export interface Grip {
  tool: Tool;
  /** Of the way from where it rests into the hand, 0 to 1. */
  weight: number;
  /** The hand goes to where the tool rests, to take it or to leave it. */
  going: 'for' | 'back' | null;
  age: number;
}

export interface Work {
  act: Act | null;
  /** Seconds into the act. Negative while the hands reach for it. */
  clock: number;
  right: Grip | null;
  left: Grip | null;
}

/** Jobs done with what is at the station. The others only need the cook. */
export function isJob(act: Act): boolean {
  return act in TOOLS || act in ROUND;
}

export const IDLE_HANDS: Work = { act: null, clock: -LEAD, right: null, left: null };

/** Empty hands and nothing to finish: it may walk away, or wave. */
export function handsFree(work: Work): boolean {
  return work.act === null && !work.right && !work.left;
}

/**
 * One frame of work. `wanted` is the job it should do, or null for something without the station.
 * Slow jobs (doors, a toss) are finished first, unless it `leaves`: then only the tool goes back.
 * Until the feet are `there`, nothing is taken and nothing starts.
 */
export function stepWork(
  work: Work,
  wanted: Act | null,
  dt: number,
  there = true,
  leaves = false,
): Work {
  const next = { ...work };
  if (wanted !== work.act) {
    const round = work.act ? ROUND[work.act] : undefined;
    const ends =
      leaves ||
      !round ||
      work.clock <= 0 ||
      Math.floor((work.clock + dt) / round) > Math.floor(work.clock / round);
    if (ends) {
      next.act = wanted;
      next.clock = -LEAD;
    }
  }
  const need = (next.act && TOOLS[next.act]) || {};
  let ready = true;
  for (const side of ['right', 'left'] as const) {
    const grip = stepGrip(work[side], need[side] ?? null, dt, there);
    next[side] = grip;
    if ((grip?.tool ?? null) !== (need[side] ?? null) || grip?.going) ready = false;
  }
  if (!ready) next.clock = -LEAD;
  else if (next.act === work.act && (there || next.clock >= 0)) next.clock += dt;
  // With the tool already in hand there is nothing left to reach for.
  if (ready && there && next.clock < 0 && (need.right ?? need.left)) next.clock = 0;
  return next;
}

/** The hands as they are in the middle of a job, for a still picture. */
export function stillWork(act: Act | null, clock: number): Work {
  const need = (act && TOOLS[act]) || {};
  const held = (tool: Tool | undefined): Grip | null =>
    tool ? { tool, weight: 1, going: null, age: 1 } : null;
  return { act, clock, right: held(need.right), left: held(need.left) };
}

function stepGrip(grip: Grip | null, need: Tool | null, dt: number, there: boolean): Grip | null {
  if (!grip) return need && { tool: need, weight: 0, going: 'for', age: 0 };
  const age = grip.age + (there || !grip.going ? dt : 0);
  if (grip.tool === need && grip.going !== 'back') {
    if (grip.going === 'for') {
      return age < REACH ? { ...grip, age } : { ...grip, going: null, age: 0 };
    }
    return { ...grip, age, weight: Math.min(1, grip.weight + dt / LIFT) };
  }
  // Not taken yet: nothing to bring back.
  if (grip.weight === 0) return null;
  if (grip.going !== 'back') return { ...grip, going: 'back', age: 0 };
  if (age < REACH) return { ...grip, age };
  const weight = grip.weight - dt / PUT;
  return weight > 0 ? { ...grip, age, weight } : null;
}
