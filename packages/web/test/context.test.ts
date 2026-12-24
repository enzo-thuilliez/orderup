import { describe, expect, it } from 'vitest';
import { contextGauge } from '../src/logic/context';
import { ISLAND, ISLAND_XS, STATIONS, potSpot } from '../src/logic/layout';

const gauge = (used: number | null, window: number | null) =>
  contextGauge({ used, window, model: null });

describe('contextGauge', () => {
  it('measures against the window, or where Claude Code compacts if that is sooner', () => {
    expect(gauge(35_200, 1_000_000)?.share).toBeCloseTo(0.088);
    expect(gauge(100_000, 200_000)?.share).toBe(0.5);
    // Past the default: this session compacts later, so only the window is certain.
    expect(gauge(600_000, 1_000_000)?.share).toBe(0.6);
    expect(gauge(250_000, 200_000)?.share).toBe(1);
  });

  it('warns past 80%', () => {
    expect(gauge(160_000, 200_000)?.nearlyFull).toBe(false);
    expect(gauge(161_000, 200_000)?.nearlyFull).toBe(true);
  });

  it('never guesses a limit or a size', () => {
    expect(contextGauge(undefined)).toBeNull();
    expect(gauge(null, null)).toBeNull();
    expect(gauge(50_000, null)).toMatchObject({ share: null, text: '50k tokens' });
    expect(gauge(null, 200_000)).toMatchObject({ share: 0, text: 'Unknown until the next answer' });
  });
});

describe('potSpot', () => {
  it('gives two cooks per station a pot, on the counter and apart', () => {
    const spots = Array.from({ length: 20 }, (_, i) => potSpot(i)!);
    expect(new Set(spots.map((p) => `${p.x},${p.z}`)).size).toBe(20);
    ISLAND_XS.forEach((x, i) => {
      expect(Math.abs(spots[i]!.x - x)).toBeLessThan(ISLAND.width / 2);
      expect(Math.abs(spots[i]!.z - ISLAND.z)).toBeLessThan(ISLAND.depth / 2);
    });
    expect(potSpot(STATIONS.length * 2)).toBeNull();
  });
});
