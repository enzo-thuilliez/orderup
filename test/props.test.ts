import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ATLAS_SIZE, atlasTexture } from '../packages/web/src/scene/atlas';
import slots from '../packages/web/src/scene/atlas.json';
import { palette } from '../packages/web/src/palette';
import { PLACES } from '../packages/web/src/logic/bench';
import { KitchenParts } from '../packages/web/src/scene/kitchenParts';
import { PARTS_FILE, PROP_NAMES, loadProps } from '../packages/web/src/scene/props';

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
    expect(models.sort()).toEqual(
      [PARTS_FILE, 'cook', ...PROP_NAMES].map((n) => `${n}.glb`).sort(),
    );
  });

  it('decodes them in metres, where the kitchen is, with atlas coordinates', async () => {
    const { geometry, parts } = await loadProps(read);
    for (const name of PROP_NAMES) {
      const box = new THREE.Box3().setFromBufferAttribute(
        geometry[name].attributes.position as THREE.BufferAttribute,
      );
      expect(box.min.y).toBeGreaterThan(-0.25);
      expect(box.max.y).toBeGreaterThan(2);
      // What stands around the tray is as big as to a dish.
      expect(box.max.y).toBeLessThan(name === 'table-setting' ? 9 : 4);
    }
    for (const g of [...Object.values(geometry), ...parts.values()]) {
      const uv = g.attributes.uv!;
      // One check per model, not per point: the kitchen has hundreds of thousands of them.
      let outside = 0;
      let offCentre = 0;
      for (let i = 0; i < uv.count; i++) {
        const slot = uv.getX(i) * ATLAS_SIZE;
        if (!(Math.floor(slot) < slots.length)) outside++;
        // The middle of the pixel: compression must not push it into the next colour.
        if (!(Math.abs((slot % 1) - 0.5) < 0.1)) offCentre++;
      }
      expect({ outside, offCentre }).toEqual({ outside: 0, offCentre: 0 });
    }
  });

  it('has a model for every moving part', async () => {
    const kitchen = new KitchenParts(await loadProps(read));
    expect(kitchen.mesh.instanceCount).toBe(PLACES.length);
  });

  it('puts a tool in the hand that holds it, and back when it is let go', async () => {
    const kitchen = new KitchenParts(await loadProps(read));
    const i = PLACES.findIndex((p) => p.role === 'knife' && p.station === 0);
    const where = () => {
      const m = new THREE.Matrix4();
      kitchen.mesh.getMatrixAt(i, m);
      return new THREE.Vector3().setFromMatrixPosition(m);
    };
    const rest = where();
    const palm = new THREE.Vector3(1, 1.2, 3);
    kitchen.hold('knife', 0, new THREE.Matrix4().setPosition(palm), 1);
    kitchen.update(1);
    expect(where().distanceTo(palm)).toBeLessThan(1e-4);
    kitchen.update(1.1);
    expect(where().distanceTo(rest)).toBeLessThan(1e-4);
  });

  it('fails when a file is missing', async () => {
    await expect(loadProps(() => Promise.reject(new Error('gone')))).rejects.toThrow('gone');
  });
});
