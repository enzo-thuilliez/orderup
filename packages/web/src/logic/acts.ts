/**
 * From the motion of `logic/anim.ts` to what the hands really do: a loop that suits the station,
 * and the small scenes around it (the order comes in, the plate goes out, a commis hands
 * something over, a chat on the break, a hello). Pure: the same input gives the same act.
 */
import type { CookState } from 'orderup-shared';
import type { Motion } from './anim';
import { hashString } from './cook';
import type { StationKind } from './bench';
import type { Act } from './motions';

export type { StationKind } from './bench';

type Loops = Partial<Record<Motion, readonly Act[]>>;

/** With nothing but what it holds: helpers, and the second cook of a shared station. */
const ANYWHERE: Loops = {
  taste: ['read', 'read', 'taste'],
  read: ['taste', 'read'],
};

/**
 * What the hands do at each station (`benchActs.ts`): something with a knife or the like for edits
 * (`chop`), something with fire, water or a machine for commands (`stir`), and a look at a recipe,
 * or at what is in the oven or the fridge, for reads.
 */
const LOOPS: Record<StationKind, Loops> = {
  prep: { taste: ['read', 'taste', 'drawer'], read: ['taste', 'read', 'drawer'] },
  soup: ANYWHERE,
  salad: { chop: ['chop', 'chop', 'mix'], stir: ['mix'], taste: ['read'], read: ['read'] },
  grill: { chop: ['flip'], stir: ['flip'], taste: ['read'], read: ['read'] },
  pastry: { chop: ['roll'], stir: ['mixer'], taste: ['read'], read: ['read'] },
  dishes: { chop: ['scrub'], stir: ['rinse', 'scrub'], taste: ['read'], read: ['read'] },
  bakery: { chop: ['peel'], stir: ['peel'], taste: ['fridge', 'read'], read: ['fridge', 'read'] },
  range: {
    chop: ['simmer'],
    stir: ['toss', 'toss', 'oven'],
    taste: ['oven', 'read'],
    read: ['oven', 'read'],
  },
  griddle: { chop: ['turn'], stir: ['basket'], taste: ['oven', 'read'], read: ['oven', 'read'] },
};

/** Seconds on one loop before the next: long enough to be seen, never in step with a neighbour. */
export function loopBeat(seed: number): number {
  return 7 + (seed % 37) / 10;
}

/** `station` is null for a cook without one. */
export function workLoop(
  motion: Motion,
  station: StationKind | null,
  seed: number,
  t: number,
): Act {
  const loops = (station ? LOOPS[station] : ANYWHERE)[motion];
  if (!loops) return motion;
  const n = Math.floor(t / loopBeat(seed) + (seed % 89) / 89);
  return loops[hashString(`${seed}:${motion}:${n}`) % loops.length]!;
}

/** What to play, and since when for the acts that start at a given moment. */
export interface Playing {
  act: Act;
  since?: number;
}

export const GREET_SECONDS = 2;
const GREETINGS = ['wave', 'bow', 'thumbs'] as const;

/** A hello, a little bow, thumbs up: another one every time. */
export function greeting(count: number, age: number): Playing {
  return { act: GREETINGS[count % GREETINGS.length]!, since: age };
}

/** Seconds spent at the rail to take an order, and to read it at the station. */
export const TICKET_SECONDS = 1.25;
export const TICKET_READ = 1.4;
/** Seconds into taking an order when the paper is in the hand (`ticket` in motions.ts). */
export const TICKET_CAUGHT = 0.68;
export const HAND_OVER_SECONDS = 1.8;
const HAND_OVER_EVERY = 13;

/** Seconds into handing something over, or null. A commis with nothing to do does it regularly. */
export function handOver(seed: number, t: number): number | null {
  const at = (t + (seed % 130) / 10) % HAND_OVER_EVERY;
  return at < HAND_OVER_SECONDS ? at : null;
}

/** The plate goes down on the pass, then the cook is happy, then it stands there, proud. */
const SERVE_SECONDS = 1.15;
const CHEER_SECONDS = 1.9;
const DIZZY_SECONDS = 5;

export interface ActInput {
  motion: Motion;
  state: CookState;
  failed: boolean;
  walking: boolean;
  arrivedFor: number | null;
  station: StationKind | null;
  seed: number;
  t: number;
  reduced: boolean;
  /** It came here with a new order in its hand. */
  order?: boolean;
  /** Which hello, and seconds since it started. */
  greet?: { count: number; age: number } | null;
  /** Seconds into taking what a commis hands over. */
  taking?: number | null;
  /** What it does with a neighbour on a break. */
  pair?: Playing | null;
}

export function actFor(i: ActInput): Playing {
  if (i.reduced) {
    if (i.greet) return { act: 'wave' };
    if (i.failed) return { act: 'sorry' };
    // One loop, always the same: changing it would be a jump.
    return { act: i.state === 'working' ? workLoop(i.motion, i.station, i.seed, 0) : i.motion };
  }
  if (i.walking || i.arrivedFor === null) return { act: i.motion };
  if (i.greet) return greeting(i.greet.count, i.greet.age);
  const age = i.arrivedFor;
  if (i.failed) return { act: age < DIZZY_SECONDS ? 'dizzy' : 'sorry' };
  switch (i.state) {
    case 'working':
      // The end of the act that takes it from the rail: down, and read.
      if (i.order && age < TICKET_READ)
        return { act: 'ticket', since: TICKET_SECONDS + age * 0.95 };
      if (i.taking != null) return { act: 'take', since: i.taking };
      return { act: workLoop(i.motion, i.station, i.seed, i.t) };
    case 'done':
      if (age < SERVE_SECONDS) return { act: 'serve', since: age };
      if (age < SERVE_SECONDS + CHEER_SECONDS) return { act: 'cheer', since: age - SERVE_SECONDS };
      return { act: 'proud' };
    case 'idle':
      return i.pair ?? { act: i.motion };
    case 'waiting':
      return { act: i.motion };
  }
}

// --- On a break -------------------------------------------------------------------------------

export interface Chat {
  /** What the first and the second of the two do. Null: whatever they like. */
  first: Playing | null;
  second: Playing | null;
  /** How much of the way their mugs are to each other, 0 or 1. */
  toast: boolean;
}

const TALK = 5;
const CLINK = 2.4;
const CHAT_LOOP = TALK * 2 + CLINK + 6;

/** Two cooks on a break: one talks and the other nods, then the other way round, then cheers. */
export function chatting(seed: number, t: number): Chat {
  const c = (t + (seed % 170) / 10) % CHAT_LOOP;
  if (c < TALK) return { first: { act: 'chat', since: c }, second: { act: 'sip' }, toast: false };
  if (c < TALK * 2) {
    return { first: { act: 'sip' }, second: { act: 'chat', since: c - TALK }, toast: false };
  }
  const since = c - TALK * 2;
  if (since < CLINK) {
    const clink: Playing = { act: 'clink', since };
    return { first: clink, second: clink, toast: since > 0.3 && since < 1.05 };
  }
  return { first: null, second: null, toast: false };
}

/** Neighbours on a break, two by two. `at` are the cooks standing around the table. */
export function pairUp<T extends { x: number; z: number }>(
  at: readonly T[],
  reach = 1.2,
): [T, T][] {
  const free = [...at];
  const pairs: [T, T][] = [];
  while (free.length > 1) {
    const one = free.shift()!;
    let best = -1;
    let bestD = reach;
    free.forEach((other, i) => {
      const d = Math.hypot(other.x - one.x, other.z - one.z);
      // Two on the same spot can't face each other.
      if (d <= bestD && d > 0.4) [best, bestD] = [i, d];
    });
    if (best >= 0) pairs.push([one, free.splice(best, 1)[0]!]);
  }
  return pairs;
}
