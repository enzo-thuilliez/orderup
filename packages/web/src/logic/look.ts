/**
 * What a cook looks like, from its session id: the same one after every reload, and told apart
 * from above by its hat and the colour of its band. Pure.
 */
import { palette } from '../palette';
import { hashString } from './cook';

export type Hat = 'toque' | 'floppy' | 'bandana' | 'beanie' | 'cap' | 'chef';
export type Hair = 'none' | 'short' | 'swoop' | 'bob' | 'bun' | 'tail' | 'curls';
export type Extra = 'moustache' | 'beard' | 'glasses';

export interface Look {
  hat: Hat;
  hair: Hair;
  extras: readonly Extra[];
  /** Colours that replace those of the model, by palette slot. */
  colors: Readonly<Record<string, number>>;
}

export interface LookInput {
  id: string;
  /** Apron and hat band. */
  apron: number;
  /** One of the crew's cooks, not just an observed session. */
  crew?: boolean;
  /** A helper beside its chef. */
  commis?: boolean;
}

// Toques first: this is a kitchen.
const HATS: readonly Hat[] = [
  'toque',
  'toque',
  'bandana',
  'toque',
  'beanie',
  'toque',
  'floppy',
  'toque',
  'bandana',
];
const HAIRS: readonly Hair[] = ['short', 'swoop', 'bob', 'bun', 'tail', 'curls', 'short', 'none'];
const EXTRAS: readonly (readonly Extra[])[] = [
  [],
  ['glasses'],
  [],
  ['moustache'],
  [],
  ['beard'],
  ['glasses', 'moustache'],
  [],
  [],
];
/** Haircuts that go with a moustache or a beard here. */
const SHORT_HAIR: ReadonlySet<Hair> = new Set<Hair>(['short', 'swoop', 'none', 'curls']);

/** The hue of a crew apron, without the purples: they belong to nobody in this kitchen. */
export function crewHue(hue: number): number {
  const h = ((hue % 360) + 360) % 360;
  if (h <= 235 || h >= 335) return h;
  return h < 285 ? 235 - (h - 235) * 0.6 : 335;
}

export function lookFor({ id, apron, crew = false, commis = false }: LookInput): Look {
  // One hash per choice, or two choices would always go together.
  const pick = <T>(what: string, from: readonly T[]): T =>
    from[hashString(`${what}:${id}`) % from.length]!;
  const hair = pick('hair', HAIRS);
  const extras = pick('extras', EXTRAS).filter((e) => e === 'glasses' || SHORT_HAIR.has(hair));
  // The commis always wear the blue check; half of the cooks match their apron instead.
  const checked = commis || crew || pick('scarf', [true, false]);
  const cloth = checked ? palette.blue : apron;
  return {
    hat: crew && !commis ? 'chef' : commis ? 'cap' : pick('hat', HATS),
    hair,
    extras: commis ? extras.filter((e) => e === 'glasses') : extras,
    colors: {
      apron,
      scarf: cloth,
      scarfMid: checked ? palette.tape : apron,
      scarfLight: checked ? palette.hat : apron,
      skin: pick('skin', palette.skins),
      hair: pick('hair colour', palette.hairs),
    },
  };
}

/** Cooks with the same key share their geometry. */
export function lookKey(look: Look): string {
  const colors = Object.entries(look.colors).map(([slot, c]) => `${slot}=${c.toString(16)}`);
  return [look.hat, look.hair, ...look.extras, ...colors].join();
}
