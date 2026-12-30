import { describe, expect, it } from 'vitest';
import { walkable } from '../src/logic/layout';
import { sidestep } from '../src/logic/sidestep';

// The open floor in front of the pass; heading 0 looks along z.
const walker = { x: 0, z: 5.5 };
const east = Math.PI / 2;

describe('sidestep', () => {
  it('keeps to its line without a walker, or far from one', () => {
    expect(sidestep(walker, east, null)).toBe(0);
    expect(sidestep({ x: -4, z: 5.5 }, east, walker)).toBe(0);
    expect(sidestep({ x: 0, z: 4.1 }, east, walker)).toBe(0);
  });

  it('passes the walker at a good metre, on the side where it already is', () => {
    // Heading east, its left is towards -z.
    expect(5.7 - sidestep({ x: 0, z: 5.7 }, east, walker)).toBeGreaterThanOrEqual(6.5);
    // In the aisle, between the islands and the pass.
    const here = { x: 0, z: 2.4 };
    const z = 2.3 - sidestep({ x: 0, z: 2.3 }, east, here);
    expect(z).toBeCloseTo(2.4 - 1.35);
    expect(walkable({ x: 0, z })).toBe(true);
  });

  it('leaves its line little by little', () => {
    let last = 0;
    for (let x = -3; x <= 3; x += 0.03) {
      const now = sidestep({ x, z: 5.6 }, east, walker);
      expect(Math.abs(now - last)).toBeLessThan(0.05);
      last = now;
    }
  });
});
