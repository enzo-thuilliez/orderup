/**
 * The one texture every model uses: a strip with one pixel per palette colour, drawn from
 * `palette.ts`. `npm run assets` points each part of a model at its slot in `atlas.json`, so only
 * ever add slots at the end of that file.
 */
import * as THREE from 'three';
import { palette } from '../palette';
import slots from './atlas.json';

/** Keep in sync with `scripts/assets.mjs`: changing it moves every slot. */
export const ATLAS_SIZE = 64;

export function atlasTexture(): THREE.DataTexture {
  const pixels = new Uint8Array(ATLAS_SIZE * 4).fill(255);
  slots.forEach((name, i) => {
    const hex = (palette as Record<string, unknown>)[name];
    if (typeof hex !== 'number') throw new Error(`atlas slot ${name} is not a palette colour`);
    pixels.set([hex >> 16, (hex >> 8) & 0xff, hex & 0xff], i * 4);
  });
  // Nearest filtering by default: no colour bleeds into its neighbour.
  const texture = new THREE.DataTexture(pixels, ATLAS_SIZE, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Roughness and metalness of the slots that are not plain paint. */
const FINISHES: Readonly<Record<string, readonly [roughness: number, metalness: number]>> = {
  steel: [0.16, 1],
  darkSteel: [0.35, 0.8],
  copper: [0.24, 1],
  brass: [0.22, 1],
  plate: [0.3, 0],
  cream: [0.6, 0],
  counter: [0.35, 0],
  leaf: [0.45, 0],
  lemon: [0.42, 0],
  lemonFlesh: [0.25, 0],
  olive: [0.22, 0],
};

/** Same strip as `atlasTexture`, for `roughnessMap` and `metalnessMap`: steel shines, cloth not. */
export function finishTexture(): THREE.DataTexture {
  const pixels = new Uint8Array(ATLAS_SIZE * 4).fill(255);
  slots.forEach((name, i) => {
    const [roughness, metalness] = FINISHES[name] ?? [0.75, 0];
    pixels.set([0, roughness * 255, metalness * 255], i * 4);
  });
  const texture = new THREE.DataTexture(pixels, ATLAS_SIZE, 1);
  texture.needsUpdate = true;
  return texture;
}
