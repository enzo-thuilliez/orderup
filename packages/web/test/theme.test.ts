import html from '../index.html?raw';
import { describe, expect, it } from 'vitest';
import { css, palette, stateColors } from '../src/palette';
import { cssColors } from '../src/theme';

/** WCAG contrast ratio of two `0xrrggbb` colours. */
function contrast(a: number, b: number): number {
  const light = (hex: number) =>
    [16, 8, 0]
      .map((shift) => ((hex >> shift) & 0xff) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('palette', () => {
  it('keeps text readable on paper, tape and the blues', () => {
    for (const surface of [palette.paper, palette.enamel, palette.tape]) {
      expect(contrast(palette.ticketInk, surface)).toBeGreaterThan(4.5);
    }
    expect(contrast(palette.inkSoft, palette.paper)).toBeGreaterThan(4.5);
    for (const surface of [palette.blue, palette.blueDeep, palette.navy]) {
      expect(contrast(palette.paper, surface)).toBeGreaterThan(4.5);
    }
  });

  it('keeps ink readable on every state colour', () => {
    for (const color of Object.values(stateColors)) {
      expect(contrast(palette.ticketInk, color)).toBeGreaterThan(4.5);
    }
  });

  it('never uses blue for a state', () => {
    for (const color of Object.values(stateColors)) {
      expect(color & 0xff).toBeLessThan((color >> 8) & 0xff);
    }
  });

  it('gives each state its own colour', () => {
    expect(new Set(Object.values(stateColors)).size).toBe(4);
  });

  it('has the same values in the first paint of the page', () => {
    const first = [...html.matchAll(/^\s*--([\w-]+): (#[0-9a-f]{6});/gm)];
    expect(first.length).toBeGreaterThan(4);
    for (const [, name, value] of first) expect(value, name).toBe(cssColors[name!]);
    expect(html).toContain(`content="${css(palette.blue)}"`);
  });
});
