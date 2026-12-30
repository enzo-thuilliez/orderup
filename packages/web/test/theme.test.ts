import html from '../index.html?raw';
import { describe, expect, it } from 'vitest';
import { cellAt, cellCenter, cellDistance, hexPoints, ring, spiral } from '../src/logic/hex';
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
  it('keeps text readable on every surface', () => {
    for (const surface of [palette.void, palette.night, palette.plum, palette.plumLight]) {
      expect(contrast(palette.cream, surface)).toBeGreaterThan(4.5);
      expect(contrast(palette.lilac, surface)).toBeGreaterThan(4.5);
    }
    expect(contrast(palette.ticketInk, palette.ticket)).toBeGreaterThan(4.5);
  });

  it('keeps dark text readable on every state colour', () => {
    for (const color of Object.values(stateColors)) {
      expect(contrast(palette.void, color)).toBeGreaterThan(4.5);
    }
  });

  it('gives each state its own colour', () => {
    expect(new Set(Object.values(stateColors)).size).toBe(4);
  });

  it('has the same values in the first paint of the page', () => {
    const first = [...html.matchAll(/^\s*--([\w-]+): (#[0-9a-f]{6});/gm)];
    expect(first.length).toBeGreaterThan(4);
    for (const [, name, value] of first) expect(value, name).toBe(cssColors[name!]);
    expect(html).toContain(`content="${css(palette.night)}"`);
  });
});

describe('hexagon grid', () => {
  it('finds back the cell of its own centre', () => {
    for (const cell of spiral(37)) {
      const { x, y } = cellCenter(cell, 1.3);
      expect(cellAt(x + 0.4, y - 0.4, 1.3)).toEqual(cell);
    }
  });

  it('goes round in rings, each cell next to the one before', () => {
    expect(ring(0)).toEqual([{ q: 0, r: 0 }]);
    const cells = ring(3);
    expect(cells).toHaveLength(18);
    cells.forEach((cell, i) => {
      expect(cellDistance(cell, { q: 0, r: 0 })).toBe(3);
      expect(cellDistance(cell, cells[(i + 1) % cells.length]!)).toBe(1);
    });
  });

  it('spirals without a gap or a double', () => {
    const cells = spiral(20);
    expect(cells).toHaveLength(20);
    expect(new Set(cells.map((c) => `${c.q},${c.r}`)).size).toBe(20);
    expect(cells[0]).toEqual({ q: 0, r: 0 });
  });

  it('draws the six corners', () => {
    expect(hexPoints(0, 0, 10)).toBe('0,-10 8.66,-5 8.66,5 0,10 -8.66,5 -8.66,-5');
  });
});
