import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ATLAS_SIZE, atlasTexture } from '../packages/web/src/scene/atlas';
import slots from '../packages/web/src/scene/atlas.json';
import { palette } from '../packages/web/src/palette';
import { PROP_NAMES, loadProps } from '../packages/web/src/scene/props';

const assets = path.join(import.meta.dirname, '../packages/web/public/assets');
const read = async (file: string) => new Uint8Array(await readFile(path.join(assets, file))).buffer;

describe('atlas', () => {
  it('has one pixel per colour of the palette it lists', () => {
    expect(new Set(slots).size).toBe(slots.length);
    expect(slots.length).toBeLessThanOrEqual(ATLAS_SIZE);
    const { data } = atlasTexture().image;
    const i = slots.indexOf('copper') * 4;
    const hex = (data![i]! << 16) | (data![i + 1]! << 8) | data![i + 2]!;
    expect(hex).toBe(palette.copper);
  });
});

describe('loadProps', () => {
  it('knows every model of the folder', async () => {
    const models = (await readdir(assets)).filter((f) => f.endsWith('.glb'));
    // The cooks have their own loader (cookModel.test.ts).
    expect(models.sort()).toEqual([...PROP_NAMES, 'cook'].map((n) => `${n}.glb`).sort());
  });

  it('decodes them in metres, standing on the ground, with atlas coordinates', async () => {
    const { geometry } = await loadProps(read);
    for (const name of PROP_NAMES) {
      const box = new THREE.Box3().setFromBufferAttribute(
        geometry[name].attributes.position as THREE.BufferAttribute,
      );
      expect(box.min.y).toBeCloseTo(0, 2);
      expect(box.max.y).toBeGreaterThan(0.05);
      // What stands around the tray is as big as to a dish.
      expect(box.max.y).toBeLessThan(name === 'table-setting' ? 9 : 3);
      const uv = geometry[name].attributes.uv!;
      for (let i = 0; i < uv.count; i++) {
        const slot = uv.getX(i) * ATLAS_SIZE;
        expect(Math.floor(slot)).toBeLessThan(slots.length);
        // The middle of the pixel: compression must not push it into the next colour.
        expect(Math.abs((slot % 1) - 0.5)).toBeLessThan(0.1);
      }
    }
  });

  it('fails when a file is missing', async () => {
    await expect(loadProps(() => Promise.reject(new Error('gone')))).rejects.toThrow('gone');
  });
});
