import { describe, expect, it } from 'vitest';
import { frameDue, frameInterval, shadowDue } from '../src/logic/pace';

/** Frames drawn in a second out of the ones a display offers. */
function drawn(hz: number, interval: number): number {
  let last = -Infinity;
  let n = 0;
  for (let i = 0; i < hz; i++) {
    const now = (i * 1000) / hz;
    if (!frameDue(now, last, interval)) continue;
    last = now;
    n++;
  }
  return n;
}

const still = { moving: false, cooks: 3, reducedMotion: false };

describe('drawing pace', () => {
  it('draws every frame while something moves', () => {
    const interval = frameInterval({ ...still, moving: true });
    expect(drawn(60, interval)).toBe(60);
    expect(drawn(144, interval)).toBe(144);
  });
  it('halves the work while cooks stand at their station', () => {
    expect(drawn(60, frameInterval(still))).toBe(30);
  });
  it('slows right down when the kitchen is empty or holds still', () => {
    expect(drawn(60, frameInterval({ ...still, cooks: 0 }))).toBe(10);
    expect(drawn(60, frameInterval({ ...still, reducedMotion: true }))).toBe(2);
  });
  it('keeps every frame of the demo recording, 20 per second', () => {
    expect(drawn(20, frameInterval(still))).toBe(20);
  });
});

describe('shadows', () => {
  it('follow a walking cook and rest under a standing one', () => {
    expect(shadowDue({ ...still, moving: true }, 0)).toBe(true);
    expect(shadowDue(still, 33)).toBe(false);
    expect(shadowDue(still, 100)).toBe(true);
    expect(shadowDue({ ...still, reducedMotion: true }, 100)).toBe(false);
  });
});
