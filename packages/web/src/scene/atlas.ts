/**
 * The textures every model uses: strips with one pixel per palette colour, drawn from
 * `palette.ts`. `npm run assets` points each part of a model at its slot in `atlas.json`, so only
 * ever add slots at the end of that file.
 */
import * as THREE from 'three';
import { palette } from '../palette';
import slots from './atlas.json';

/** Keep in sync with `scripts/assets.mjs`: changing it moves every slot. */
export const ATLAS_SIZE = 64;

/** Slots that give light, and how much. */
const GLOW: Record<string, number> = { flame: 0.95, lampLight: 0.75 };
/** Roughness and metalness of what is not matt. */
const FINISH: Record<string, readonly [number, number]> = {
  steel: [0.32, 0.55],
  darkSteel: [0.45, 0.35],
  copper: [0.3, 0.6],
  brass: [0.28, 0.55],
  enamel: [0.3, 0],
  blue: [0.34, 0],
  tape: [0.4, 0],
  plate: [0.25, 0],
  tileSplash: [0.25, 0],
  counterTop: [0.35, 0],
  counter: [0.5, 0],
  tomato: [0.4, 0],
  broth: [0.3, 0],
  coffee: [0.45, 0],
  water: [0.12, 0],
  blueLight: [0.2, 0],
  floorTile: [0.55, 0],
  floorGrout: [0.55, 0],
};
const MATT = [0.75, 0] as const;

/** The middle of a colour in the atlas, in slots. */
export function slotOf(name: string): number {
  return slots.indexOf(name) + 0.5;
}

export interface AtlasTextures {
  color: THREE.DataTexture;
  /** Colour of the light it gives: black for nearly all. */
  glow: THREE.DataTexture;
  /** Roughness in green, metalness in blue. */
  finish: THREE.DataTexture;
}

export function atlasTextures(): AtlasTextures {
  return {
    color: strip(THREE.SRGBColorSpace, hexOf),
    glow: strip(THREE.SRGBColorSpace, (name) => {
      const c = new THREE.Color(hexOf(name)).multiplyScalar(GLOW[name] ?? 0);
      return c.getHex();
    }),
    finish: strip(THREE.NoColorSpace, (name) => {
      const [rough, metal] = FINISH[name] ?? MATT;
      return (Math.round(rough * 255) << 8) | Math.round(metal * 255);
    }),
  };
}

function hexOf(name: string): number {
  const hex = (palette as Record<string, unknown>)[name];
  if (typeof hex !== 'number') throw new Error(`atlas slot ${name} is not a palette colour`);
  return hex;
}

function strip(space: THREE.ColorSpace, hexAt: (name: string) => number): THREE.DataTexture {
  const pixels = new Uint8Array(ATLAS_SIZE * 4).fill(255);
  slots.forEach((name, i) => {
    const hex = hexAt(name);
    pixels.set([hex >> 16, (hex >> 8) & 0xff, hex & 0xff], i * 4);
  });
  // Nearest filtering by default: no colour bleeds into its neighbour.
  const texture = new THREE.DataTexture(pixels, ATLAS_SIZE, 1);
  texture.colorSpace = space;
  texture.needsUpdate = true;
  return texture;
}
