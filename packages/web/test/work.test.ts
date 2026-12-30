import { describe, expect, it } from 'vitest';
import { benchOf, steamAt } from '../src/logic/bench';
import { STATIONS } from '../src/logic/layout';
import type { Act } from '../src/logic/motions';
import { shuffle, type Shuffle } from '../src/logic/shuffle';
import { handsFree, IDLE_HANDS, LEAD, stepWork, stillWork, type Work } from '../src/logic/work';

const DT = 1 / 60;
const run = (work: Work, act: Act | null, seconds: number, leaves = false) => {
  for (let t = 0; t < seconds; t += DT) work = stepWork(work, act, DT, true, leaves);
  return work;
};

describe('stepWork', () => {
  it('takes the tool before it starts', () => {
    const reaching = run(IDLE_HANDS, 'chop', 0.2);
    expect(reaching.right).toMatchObject({ tool: 'knife', going: 'for', weight: 0 });
    expect(reaching.clock).toBeLessThan(0);
    const cutting = run(reaching, 'chop', 1);
    expect(cutting.right).toMatchObject({ tool: 'knife', going: null, weight: 1 });
    expect(cutting.clock).toBeGreaterThan(0.3);
  });

  it('puts one tool back before it takes the next', () => {
    let work = run(IDLE_HANDS, 'chop', 1);
    const seen: string[] = [];
    for (let i = 0; i < 90; i++) {
      work = stepWork(work, 'stir', DT);
      const now = work.right ? `${work.right.tool} ${work.right.going}` : 'none';
      if (seen.at(-1) !== now) seen.push(now);
    }
    expect(seen).toEqual(['knife back', 'none', 'ladle for', 'ladle null']);
  });

  it('shuts the oven before another job, but not when it leaves', () => {
    const open = run(IDLE_HANDS, 'oven', LEAD + 1);
    expect(run(open, 'toss', 1).act).toBe('oven');
    expect(run(open, null, 1).act).toBe('oven');
    expect(run(open, 'toss', 3).act).toBe('toss');
    expect(run(open, null, 0.1, true).act).toBeNull();
  });

  it('has free hands soon after it is called away', () => {
    const work = run(IDLE_HANDS, 'scrub', 2);
    expect(handsFree(work)).toBe(false);
    expect(handsFree(run(work, null, 0.5, true))).toBe(true);
  });

  it('waits for the feet', () => {
    let work = IDLE_HANDS;
    for (let i = 0; i < 100; i++) work = stepWork(work, 'chop', DT, false);
    expect(work.right).toMatchObject({ going: 'for', age: 0 });
  });

  it('holds its tools in a still picture', () => {
    expect(stillWork('scrub', 0)).toMatchObject({
      right: { tool: 'sponge', weight: 1 },
      left: { tool: 'dish', weight: 1 },
    });
  });
});

describe('bench', () => {
  it('is for the first cook of a station', () => {
    expect(benchOf(3)?.kind).toBe('pastry');
    expect(benchOf(13)).toBeNull();
  });

  it('has its things in front of the cook, over the counter', () => {
    STATIONS.forEach((_, slot) => {
      const bench = benchOf(slot)!;
      expect(bench.edge).toBeGreaterThan(0.4);
      expect(bench.edge).toBeLessThan(0.7);
    });
    const pan = benchOf(6)!.on('pan', [0, 0, 0]);
    expect(pan.z).toBeGreaterThan(benchOf(6)!.edge);
    expect(pan.x).toBeLessThan(0);
  });

  it('steams over what is hot only', () => {
    expect(steamAt(0, 'chop', 1)).toBeNull();
    expect(steamAt(1, 'mix', 1)).toBeNull();
    expect(steamAt(3, 'roll', 1)).toBeNull();
    const pot = steamAt(0, 'stir', 1)!;
    expect(Math.hypot(pot.x - STATIONS[0]!.x, pot.z - STATIONS[0]!.z)).toBeLessThan(1.2);
    expect(steamAt(6, 'oven', 0.1)).toBeNull();
    expect(steamAt(6, 'oven', 1.5)).not.toBeNull();
  });
});

describe('shuffle', () => {
  it('gets there, with the foot on the floor where it was', () => {
    const state: Shuffle = { side: 0, step: 0, beat: 0, moving: false };
    let slide = 0;
    let last = { right: 0, left: 0, down: '' };
    for (let i = 0; i < 120; i++) {
      const { right, left } = shuffle(state, 0.6, 0, false, DT);
      const down = right.y === 0 ? 'right' : left.y === 0 ? 'left' : '';
      const now = { right: state.side + right.x, left: state.side + left.x, down };
      if (state.side < 0.4 && down && down === last.down) {
        slide = Math.max(slide, Math.abs(now[down] - last[down]));
      }
      last = now;
      expect(Math.min(right.y, left.y)).toBeLessThan(1e-6);
    }
    expect(state.side).toBeCloseTo(0.6, 3);
    expect(slide).toBeLessThan(0.004);
  });
});
