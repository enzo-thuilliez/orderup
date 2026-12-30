import type { CookState } from 'orderup-shared';
import { describe, expect, it } from 'vitest';
import { MAX_WAVES, PLAIN_CLOTH, rippling, stepCloth, WAVE_SECONDS } from '../src/logic/cloth';
import { COFFEE_TABLE, passSpot, PATIO, ROOM } from '../src/logic/layout';
import { outsideTray, sideOf, TRAY } from '../src/logic/table';

const cooks = (states: Record<string, CookState>) =>
  new Map(Object.entries(states).map(([id, state]) => [id, { state }]));
const atPass = () => passSpot(3);

describe('tray', () => {
  it('holds the room and the patio', () => {
    for (const { minX, maxX, minZ, maxZ } of [ROOM, PATIO]) {
      for (const x of [minX, maxX]) {
        for (const z of [minZ, maxZ]) expect(outsideTray({ x, z })).toBeLessThan(-1);
      }
    }
    expect(outsideTray({ x: TRAY.maxX + 3, z: 0 })).toBeCloseTo(3);
  });
  it('knows the side of a cook', () => {
    expect(sideOf(passSpot(0)).x).toBe(TRAY.minX);
    expect(sideOf(passSpot(5)).z).toBe(TRAY.maxZ);
    expect(sideOf(COFFEE_TABLE).x).toBe(TRAY.maxX);
  });
});

describe('cloth', () => {
  it('stays quiet about what was there when the page opened', () => {
    const cloth = stepCloth(PLAIN_CLOTH, cooks({ a: 'waiting', b: 'done' }), atPass, 0, false);
    expect(cloth.waves).toEqual([]);
    expect(cloth.glows.map((g) => g.state)).toEqual(['waiting']);
  });
  it('sends one wave when a cook starts to wait or finishes', () => {
    let cloth = stepCloth(PLAIN_CLOTH, cooks({ a: 'working' }), atPass, 0, false);
    cloth = stepCloth(cloth, cooks({ a: 'waiting' }), atPass, 1, false);
    cloth = stepCloth(cloth, cooks({ a: 'waiting' }), atPass, 1.5, false);
    expect(cloth.waves).toHaveLength(1);
    expect(cloth.waves[0]).toMatchObject({ state: 'waiting', start: 1 });
    cloth = stepCloth(cloth, cooks({ a: 'done' }), atPass, 2, false);
    expect(cloth.waves.map((w) => w.state)).toEqual(['waiting', 'done']);
    expect(cloth.glows).toEqual([]);
    expect(rippling(cloth, 2)).toBe(true);
    expect(rippling(cloth, 2.01 + WAVE_SECONDS)).toBe(false);
    expect(stepCloth(cloth, cooks({}), atPass, 2.01 + WAVE_SECONDS, false).waves).toEqual([]);
  });
  it('keeps the latest waves when many cooks finish at once', () => {
    const ids = Array.from({ length: 9 }, (_, i) => `cook-${i}`);
    const all = (state: CookState) => cooks(Object.fromEntries(ids.map((id) => [id, state])));
    const before = stepCloth(PLAIN_CLOTH, all('working'), atPass, 0, false);
    expect(stepCloth(before, all('done'), atPass, 1, false).waves).toHaveLength(MAX_WAVES);
  });
  it('only tints the cloth with reduced motion', () => {
    const before = stepCloth(PLAIN_CLOTH, cooks({ a: 'working', b: 'working' }), atPass, 0, true);
    const cloth = stepCloth(before, cooks({ a: 'done', b: 'waiting' }), atPass, 1, true);
    expect(cloth.waves).toEqual([]);
    expect(cloth.glows.map((g) => g.state)).toEqual(['waiting', 'done']);
  });
});
