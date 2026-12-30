import { describe, expect, it } from 'vitest';
import {
  actFor,
  chatting,
  GREET_SECONDS,
  greeting,
  HAND_OVER_SECONDS,
  handOver,
  loopBeat,
  pairUp,
  TICKET_READ,
  workLoop,
  type ActInput,
} from '../src/logic/acts';
import { stationKind } from '../src/logic/bench';
import { STATIONS } from '../src/logic/layout';

const input = (over: Partial<ActInput> = {}): ActInput => ({
  motion: 'chop',
  state: 'working',
  failed: false,
  walking: false,
  arrivedFor: 10,
  station: 'prep',
  seed: 1234,
  t: 10,
  reduced: false,
  ...over,
});

const seen = (motion: ActInput['motion'], station: ActInput['station']) =>
  new Set(Array.from({ length: 60 }, (_, n) => workLoop(motion, station, 7, n * loopBeat(7))));

describe('workLoop', () => {
  it('suits the station', () => {
    expect(seen('stir', 'range')).toEqual(new Set(['toss', 'oven']));
    expect(seen('chop', 'pastry')).toEqual(new Set(['roll']));
    expect(seen('stir', 'dishes')).toEqual(new Set(['scrub', 'rinse']));
    expect(seen('read', 'bakery')).toEqual(new Set(['fridge', 'read']));
    expect(seen('read', null)).toEqual(new Set(['taste', 'read']));
  });

  it('keeps a loop for a whole beat', () => {
    const beat = loopBeat(0);
    expect(workLoop('stir', 'grill', 0, 0.1)).toBe(workLoop('stir', 'grill', 0, beat - 0.1));
  });

  it('leaves alone what no station changes', () => {
    expect(workLoop('direct', 'grill', 1, 0)).toBe('direct');
  });

  it('knows every station, and the cooks who share one', () => {
    for (let slot = 0; slot < STATIONS.length * 2; slot++) {
      expect(stationKind(slot)).toBe(stationKind(slot % STATIONS.length));
    }
  });
});

describe('actFor', () => {
  it('puts the plate down, cheers, then stands there proud', () => {
    const done = (arrivedFor: number) =>
      actFor(input({ state: 'done', motion: 'plate', arrivedFor }));
    expect(done(0.2)).toEqual({ act: 'serve', since: 0.2 });
    expect(done(1.5).act).toBe('cheer');
    expect(done(9)).toEqual({ act: 'proud' });
  });

  it('reads a new order before it starts', () => {
    expect(actFor(input({ order: true, arrivedFor: 0.1 })).act).toBe('ticket');
    expect(actFor(input({ order: true, arrivedFor: TICKET_READ + 0.1 })).act).not.toBe('ticket');
  });

  it('is dizzy when the turn fails, then sorry', () => {
    expect(actFor(input({ failed: true, arrivedFor: 1 })).act).toBe('dizzy');
    expect(actFor(input({ failed: true, arrivedFor: 20 })).act).toBe('sorry');
  });

  it('says hello before anything else, but keeps walking', () => {
    const greet = { count: 0, age: 0.5 };
    expect(actFor(input({ greet }))).toEqual({ act: 'wave', since: 0.5 });
    expect(actFor(input({ greet, walking: true, motion: 'walk' })).act).toBe('walk');
  });

  it('holds one act with reduced motion', () => {
    const at = (t: number) => actFor(input({ reduced: true, station: 'grill', motion: 'stir', t }));
    expect(at(0)).toEqual(at(500));
    expect(actFor(input({ reduced: true, state: 'done', motion: 'plate' })).act).toBe('plate');
  });
});

describe('greeting', () => {
  it('changes every time', () => {
    const acts = [0, 1, 2, 3].map((n) => greeting(n, 0).act);
    expect(new Set(acts.slice(0, 3)).size).toBe(3);
    expect(acts[3]).toBe(acts[0]);
    expect(GREET_SECONDS).toBeGreaterThan(1);
  });
});

describe('handOver', () => {
  it('comes back now and then, for as long as the act takes', () => {
    const ages = Array.from({ length: 1300 }, (_, i) => handOver(5, i / 10)).filter(
      (a) => a !== null,
    );
    expect(ages.length / 10 / 10).toBeCloseTo(HAND_OVER_SECONDS, 0);
    expect(Math.max(...ages)).toBeLessThan(HAND_OVER_SECONDS);
  });
});

describe('chatting', () => {
  it('lets each one talk, then clinks together', () => {
    const acts = Array.from({ length: 190 }, (_, i) => chatting(0, i / 10));
    expect(acts.some((c) => c.first?.act === 'chat' && c.second?.act === 'sip')).toBe(true);
    expect(acts.some((c) => c.first?.act === 'sip' && c.second?.act === 'chat')).toBe(true);
    for (const c of acts) {
      if (c.toast) expect([c.first?.act, c.second?.act]).toEqual(['clink', 'clink']);
      expect(c.first?.act === 'chat' && c.second?.act === 'chat').toBe(false);
    }
    expect(acts.some((c) => c.toast)).toBe(true);
  });

  it('pairs the closest, once each', () => {
    const at = [0, 0.8, 1.7, 5].map((x) => ({ x, z: 0 }));
    expect(pairUp(at)).toEqual([[at[0], at[1]]]);
    expect(pairUp(at.slice(0, 1))).toEqual([]);
  });
});
