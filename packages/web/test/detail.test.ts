import { describe, expect, it } from 'vitest';
import { CROWD, lightBody, type Seen } from '../src/logic/detail';

const seen = (over: Partial<Seen> = {}): Seen => ({
  commis: false,
  cooks: 4,
  quality: 'high',
  distance: null,
  light: false,
  ...over,
});

describe('lightBody', () => {
  it('keeps the full body for a few cooks', () => {
    expect(lightBody(seen())).toBe(false);
    expect(lightBody(seen({ cooks: CROWD }))).toBe(false);
  });

  it('is light for commis, for a crowd and for a slow machine', () => {
    expect(lightBody(seen({ commis: true }))).toBe(true);
    expect(lightBody(seen({ cooks: CROWD + 1 }))).toBe(true);
    expect(lightBody(seen({ quality: 'low', distance: 1 }))).toBe(true);
  });

  it('gives the full body back to whoever the walker comes close to', () => {
    expect(lightBody(seen({ commis: true, light: true, distance: 2 }))).toBe(false);
    expect(lightBody(seen({ commis: true, light: true, distance: 6 }))).toBe(true);
  });

  it('does not change back and forth at the limit', () => {
    expect(lightBody(seen({ cooks: CROWD, light: true }))).toBe(true);
    expect(lightBody(seen({ cooks: CROWD - 2, light: true }))).toBe(false);
    expect(lightBody(seen({ commis: true, light: false, distance: 4 }))).toBe(false);
    expect(lightBody(seen({ commis: true, light: true, distance: 4 }))).toBe(true);
  });
});
