/**
 * The colours of OrderUp (ADR-021). Kitchens use blue for tape and plasters because no food is
 * blue: here blue is OrderUp itself, and a food colour is a cook's state. Every colour of the
 * scene and of the page comes from here; `theme.ts` turns it into CSS variables.
 */

// OrderUp: the cloth, the enamel, the tape, the buttons.
const navy = 0x0e1c57;
const blueDeep = 0x16329c;
const blue = 0x2453e6;
const blueLight = 0x6f8ff2;
const tape = 0x8fb0ff;
const enamel = 0xf6f8fd;

// Paper and ink.
const paper = 0xfffdf5;
const ink = 0x161a2e;
const inkSoft = 0x4a5070;

// Food.
const basil = 0x3dbb5c;
const tomato = 0xf2503a;
const mustard = 0xffc21a;
const coffee = 0xc9986a;

/** One food per cook state, in the scene, the stamps, the lists, the toasts and the tab icon. */
export const stateColors = {
  working: basil,
  waiting: tomato,
  done: mustard,
  idle: coffee,
} as const;

export const palette = {
  navy,
  blueDeep,
  blue,
  blueLight,
  tape,
  enamel,
  paper,
  inkSoft,
  basil,
  mustard,
  night: blueDeep,
  sky: 0xbfe0ff,
  floorTile: 0xf6dcab,
  floorGrout: 0xe9c284,
  wall: 0xeef2fb,
  wallTrim: blue,
  tileSplash: 0xffffff,
  counter: blueDeep,
  counterTop: 0xe9edf6,
  copper: 0xe5824a,
  steel: 0xd3d9e6,
  darkSteel: 0x3a4160,
  wood: 0xe0a566,
  woodDark: 0xa8693a,
  door: blue,
  doorKnob: mustard,
  patio: 0xd59a5f,
  grass: blue,
  leaf: 0x45b05a,
  tomato,
  carrot: 0xff8a2b,
  lemon: 0xffdf2e,
  lemonFlesh: 0xffe85a,
  olive: 0x93a03a,
  flame: 0xff9a3c,
  lampLight: 0xffe3b8,
  lampShade: blue,
  ambient: 0xfff4e4,
  cream: paper,
  jacket: 0xffffff,
  trousers: 0x26305c,
  skin: 0xf5c39b,
  blush: 0xf58b78,
  eye: ink,
  hat: 0xffffff,
  plate: 0xffffff,
  brass: 0xf2b632,
  mug: blueLight,
  steam: 0xffffff,
  smoke: 0x2a2f45,
  glass: 0xe4eef5,
  broth: 0xffb340,
  coffee: 0x5a3520,
  bun: 0xe0964a,
  dough: 0xf7dcae,
  cucumber: 0xcdeb9a,
  meat: 0x9c4a34,
  water: 0xa8d8ff,
  ticket: paper,
  ticketInk: ink,
  ticketAccent: blue,
  /** Aprons for observed cooks, picked by a hash of the session id. */
  aprons: [0x2453e6, 0xe4572e, 0x1f9e8f, 0xf0a51e, 0x8e5bd0, 0xe0527f, 0x4fa84c, 0x31406f],
  /** Crew aprons use the persona hue with this saturation and lightness. */
  crewApron: { s: 0.68, l: 0.52 },
} as const;

/** `#rrggbb` for CSS. */
export function css(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}
