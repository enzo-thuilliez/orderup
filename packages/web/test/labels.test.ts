import { describe, expect, it } from 'vitest';
import {
  labelBox,
  labelRank,
  overlaps,
  placeLabels,
  tinyTarget,
  type LabelItem,
  type LabelPlace,
} from '../src/logic/labels';

const VIEW = { width: 1200, height: 720 };
const none = new Map<string, LabelPlace>();
const STATES = ['working', 'waiting', 'done', 'idle'] as const;

const item = (id: string, x: number, y: number, over: Partial<LabelItem> = {}): LabelItem => ({
  id,
  x,
  y,
  rank: 3,
  full: { width: 130, height: 52 },
  name: { width: 80, height: 24 },
  max: 'full',
  ...over,
});

/** Twenty cooks packed as at the stations, in every state. */
const crowd = (shift = 0) =>
  Array.from({ length: 20 }, (_, i) =>
    item(`c${i}`, 420 + (i % 7) * 62 + shift, 250 + Math.floor(i / 7) * 58 + (i % 3) * 9, {
      rank: labelRank(STATES[i % 4]!, i === 7),
      full: { width: 90 + ((i * 37) % 70), height: 52 },
    }),
  );

function expectNoOverlap(items: LabelItem[], places: ReadonlyMap<string, LabelPlace>) {
  const boxes = items.flatMap((i) => labelBox(i, places.get(i.id)!) ?? []);
  boxes.forEach((a, i) => {
    for (const b of boxes.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
  });
}

describe('placeLabels', () => {
  it('shows everything when there is room, right above each cook', () => {
    const items = [item('a', 200, 300), item('b', 600, 300)];
    const places = placeLabels(items, none, VIEW);
    expect(places.get('a')).toEqual({ level: 'full', dx: 0, dy: 0 });
    expect(places.get('b')).toEqual({ level: 'full', dx: 0, dy: 0 });
  });

  it('never covers a label with another one, with 20 cooks', () => {
    const items = crowd();
    const places = placeLabels(items, none, VIEW);
    expectNoOverlap(items, places);
    // The focused cook, then the ones who wait, speak first.
    expect(places.get('c7')!.level).toBe('full');
    const waiting = items.filter((i) => i.rank === 1);
    for (const i of waiting) expect(places.get(i.id)!.level).toMatch(/full|name/);
    expect([...places.values()].some((p) => p.level === 'dot')).toBe(true);
  });

  it('gives the room to the more important cook', () => {
    const blocked = { max: 'full' as const };
    const tall = { full: { width: 400, height: 200 } };
    const items = [
      item('idle', 300, 400, { rank: labelRank('idle', false), ...blocked, ...tall }),
      item('waits', 305, 402, { rank: labelRank('waiting', false), ...blocked, ...tall }),
    ];
    const places = placeLabels(items, none, { width: 420, height: 420 });
    expect(places.get('waits')!.level).toBe('full');
    expect(places.get('idle')!.level).not.toBe('full');
  });

  it('holds still while the cooks do, and while they barely move', () => {
    let places = placeLabels(crowd(), none, VIEW);
    expect(placeLabels(crowd(), places, VIEW)).toEqual(places);
    let changes = 0;
    for (let i = 1; i <= 60; i++) {
      const items = crowd(Math.sin(i / 3) * 1.5);
      const next = placeLabels(items, places, VIEW);
      expectNoOverlap(items, next);
      for (const [id, place] of next) if (place.level !== places.get(id)!.level) changes++;
      places = next;
    }
    expect(changes).toBe(0);
  });

  it('keeps flags in the window, out of what the page covers', () => {
    const items = [item('left', 5, 80), item('right', 895, 400)];
    const places = placeLabels(items, none, VIEW, { top: 60, right: 300, bottom: 0 });
    const left = labelBox(items[0]!, places.get('left')!)!;
    expect(left.left).toBeGreaterThanOrEqual(0);
    expect(left.top).toBeGreaterThanOrEqual(60);
    expect(labelBox(items[1]!, places.get('right')!)!.right).toBeLessThanOrEqual(900);
  });

  it('respects the most a far cook may show, and drops a helper before a cook', () => {
    const far = item('far', 200, 200, { max: 'name' });
    const helper = item('helper', 202, 200, {
      rank: labelRank('working', false, true),
      name: null,
    });
    const near = item('near', 600, 200, { full: { width: 500, height: 400 } });
    const places = placeLabels([helper, far, near], none, { width: 260, height: 210 });
    expect(places.get('far')!.level).toBe('name');
    expect(['none', 'full']).toContain(places.get('helper')!.level);
    expect(labelRank('idle', false)).toBeLessThan(labelRank('working', false, true));
  });
});

describe('tinyTarget', () => {
  it('keeps the file of a path and the start of a command', () => {
    expect(tinyTarget('packages/web/src/main.ts')).toBe('main.ts');
    expect(tinyTarget('git push -u origin feat/web')).toBe('git push -u origin…');
    expect(tinyTarget('  ')).toBeNull();
    expect(tinyTarget(null)).toBeNull();
  });
});
