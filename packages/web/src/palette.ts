/**
 * The hive palette (ADR-021): aubergine night, five bold colours, warm paper. Every colour of the
 * scene and of the page comes from here; `theme.ts` turns it into CSS variables.
 */

// Aubergine, from the darkest to the lightest.
const voidInk = 0x160a1d;
const night = 0x1e0f26;
const plum = 0x2e1739;
const plumLight = 0x4a2459;
const violet = 0x6d3a80;
const lilac = 0xcdb2dc;

// The five colours. A cook's state always has the same one, wherever it shows.
const saffron = 0xffb81c;
const tomato = 0xff5638;
const basil = 0x35c97a;
const blueberry = 0x7f9bff;
const cream = 0xfff3dc;

/** One colour per cook state, in the scene, the labels, the lists, the toasts and the tab icon. */
export const stateColors = {
  working: basil,
  waiting: tomato,
  done: saffron,
  idle: blueberry,
} as const;

export const palette = {
  void: voidInk,
  night,
  plum,
  plumLight,
  violet,
  lilac,
  saffron,
  basil,
  blueberry,
  sky: 0xffc95e,
  floorTile: 0xf6c667,
  floorGrout: 0xe2a13d,
  wall: 0x7b4a8c,
  wallTrim: saffron,
  tileSplash: cream,
  counter: 0x5b2e6d,
  counterTop: 0xfdf0dc,
  copper: 0xe57a3c,
  steel: 0xc9c3d6,
  darkSteel: 0x4b4058,
  wood: 0xd08a4e,
  woodDark: 0x8a4f2f,
  door: 0x2c8c78,
  doorKnob: saffron,
  patio: 0xb9764a,
  grass: plum,
  leaf: 0x3fae62,
  tomato,
  carrot: 0xff8a2b,
  flame: 0xff9a3c,
  lampLight: 0xffdca8,
  lampShade: tomato,
  ambient: 0xffe9d2,
  cream,
  jacket: 0xfffaf0,
  trousers: 0x33203d,
  skin: 0xf5c39b,
  blush: 0xf58b78,
  eye: voidInk,
  hat: 0xffffff,
  plate: 0xfffdf8,
  brass: saffron,
  mug: 0x4fb3a5,
  steam: 0xfff4e6,
  smoke: 0x2b2033,
  glass: 0xe4eef5,
  broth: saffron,
  coffee: 0x4a2c1a,
  ticket: 0xfffaf0,
  ticketInk: 0x2a1433,
  ticketAccent: tomato,
  /** Aprons for observed cooks, picked by a hash of the session id. */
  aprons: [0xe5533a, 0x2f9e8f, 0xf0a51e, 0x9a56c0, 0x4d78e0, 0xe0527f, 0x4fa84c, 0xd9763a],
  /** Crew aprons use the persona hue with this saturation and lightness. */
  crewApron: { s: 0.62, l: 0.54 },
} as const;

/** `#rrggbb` for CSS. */
export function css(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}
