import { describe, expect, it } from 'vitest';
import { measure, parseQuality, startMeter, type QualityMeter } from '../src/logic/quality';

function run(meter: QualityMeter, ms: number, frames: number, drew = true): QualityMeter {
  let m = meter;
  for (let i = 0; i < frames; i++) m = measure(m, ms, drew);
  return m;
}

describe('automatic quality', () => {
  it('starts high and stays there on a fast machine', () => {
    expect(run(startMeter(), 16.7, 5_000).level).toBe('high');
    expect(run(startMeter(), 7, 5_000).level).toBe('high');
  });
  it('steps down while frames are slow', () => {
    expect(run(startMeter(), 30, 90).level).toBe('medium');
    expect(run(startMeter(), 30, 200).level).toBe('low');
  });
  it('ignores a hiccup and a hidden tab', () => {
    let m = startMeter();
    for (let i = 0; i < 900; i++) m = measure(m, i % 10 ? 16.7 : 80, true);
    expect(m.level).toBe('high');
    expect(run(startMeter(), 4_000, 500).level).toBe('high');
  });
  it('does not blame the graphics card for a slow screen', () => {
    const idle = run(startMeter(), 33.3, 200, false);
    expect(run(idle, 33.3, 900).level).toBe('high');
  });
  it('climbs back after a while, and tries less often each time it was too much', () => {
    const low = run(startMeter(), 30, 90);
    expect(run(low, 16.7, 90 * 7).level).toBe('medium');
    const back = run(low, 16.7, 90 * 8);
    expect(back.level).toBe('high');
    const again = run(back, 30, 90);
    expect(again.level).toBe('medium');
    expect(run(again, 16.7, 90 * 15).level).toBe('medium');
    expect(run(again, 16.7, 90 * 16).level).toBe('high');
  });
  it('holds its level between slow and fast', () => {
    expect(run(startMeter('medium'), 20, 5_000).level).toBe('medium');
  });
});

describe('parseQuality', () => {
  it('knows its levels and nothing else', () => {
    expect(['auto', 'high', 'medium', 'low'].map(parseQuality)).toEqual([
      'auto',
      'high',
      'medium',
      'low',
    ]);
    expect(parseQuality('ultra')).toBeNull();
    expect(parseQuality(null)).toBeNull();
  });
});
