import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { lookFor } from '../packages/web/src/logic/look';
import { loadCookModel } from '../packages/web/src/scene/cook/load';
import { PROP_KINDS, type CookModel } from '../packages/web/src/scene/cook/model';
import { CookFigure } from '../packages/web/src/scene/figure';

const assets = path.join(import.meta.dirname, '../packages/web/public/assets');
let model: CookModel;
beforeAll(async () => {
  model = await loadCookModel(
    async (file) => new Uint8Array(await readFile(path.join(assets, file))).buffer,
  );
});

const look = (id: string, over = {}) => lookFor({ id, apron: 0x2453e6, ...over });
const triangles = (g: THREE.BufferGeometry) => g.index!.count / 3;

describe('cook.glb', () => {
  it('dresses every look within the budget', () => {
    for (let i = 0; i < 60; i++) {
      const l = look(`s${i}`, { crew: i % 7 === 0, commis: i % 5 === 0 });
      expect(triangles(model.geometry(l))).toBeLessThan(14_500);
      expect(model.top(l)).toBeGreaterThan(1.6);
      model.release(l);
      expect(triangles(model.geometry(l, true))).toBeLessThan(5_200);
      model.release(l, true);
    }
  });

  it('wears the light body in the same place', () => {
    const size = (light: boolean) => {
      const g = model.geometry(look('a'), light);
      g.computeBoundingBox();
      return g.boundingBox!.getSize(new THREE.Vector3());
    };
    expect(size(true).distanceTo(size(false))).toBeLessThan(0.03);
    model.release(look('a'));
    model.release(look('a'), true);
  });

  it('has every prop', () => {
    for (const kind of PROP_KINDS) expect(model.props[kind].length).toBeGreaterThan(0);
  });

  it('shares the geometry of a look until nobody wears it', () => {
    const a = model.geometry(look('a'));
    expect(model.geometry(look('a'))).toBe(a);
    model.release(look('a'));
    model.release(look('a'));
    expect(model.geometry(look('a'))).not.toBe(a);
    model.release(look('a'));
  });
});

describe('CookFigure', () => {
  const dressed = () => {
    const f = new CookFigure(look('a'));
    f.dress(model);
    return f;
  };

  it('can be clicked, but only where it is', () => {
    const f = dressed();
    f.root.position.set(2, 0, 0);
    f.root.updateMatrixWorld(true);
    const ray = (x: number) =>
      new THREE.Raycaster(new THREE.Vector3(x, 1, 5), new THREE.Vector3(0, 0, -1));
    expect(ray(2).intersectObject(f.root, true)).toHaveLength(1);
    expect(ray(3).intersectObject(f.root, true)).toHaveLength(0);
    f.dispose();
  });

  it('brings a hand to a point of the kitchen', () => {
    const f = dressed();
    f.root.position.set(1, 0, 1);
    const at = new THREE.Vector3(0.75, 1.1, 1.4);
    f.reach('right', at);
    for (let i = 0; i < 90; i++) f.animate('gaze', { t: i / 60, dt: 1 / 60 });
    f.root.updateMatrixWorld(true);
    expect(f.handAt('right').distanceTo(at)).toBeLessThan(0.05);
    f.dispose();
  });

  it('holds still with reduced motion', () => {
    const f = dressed();
    const pose = (t: number) => {
      f.animate('stir', { t, dt: 0, still: true });
      return f.handAt('right');
    };
    expect(pose(1).distanceTo(pose(7))).toBe(0);
    f.dispose();
  });
});
