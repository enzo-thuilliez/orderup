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
  shoe: 0x20284f,
  mouth: 0x5c1626,
  tongue: 0xff8078,
  frame: 0x1b2344,
  /** Defaults of the cook's model: `logic/look.ts` picks these for each cook. */
  apron: blue,
  scarf: blue,
  scarfMid: tape,
  scarfLight: 0xffffff,
  hair: 0x4a2c20,
  skins: [0xffd9bd, 0xf5c39b, 0xe3a273, 0xc07f50, 0x935a37, 0x6b3f2a],
  hairs: [0x2a1f26, 0x4a2c20, 0x7a4526, 0xb5542a, 0xe2b05c, 0xa9adbd, 0xe8e6ea],
  /**
   * Aprons for observed cooks, picked by a hash of the session id: blue, brick, teal, denim,
   * burgundy, pink, olive, navy. Deeper or duller than the four state colours, so that an apron
   * never looks like a state.
   */
  aprons: [0x2453e6, 0x9e3b2a, 0x128c88, 0x6d92cb, 0x7c1f44, 0xe880a2, 0x77832c, 0x31406f],
  /** Crew aprons use the persona hue with this saturation and lightness. */
  crewApron: { s: 0.55, l: 0.36 },
} as const;

/** `#rrggbb` for CSS. */
export function css(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}
