/** Soap bubbles rising from the sink of the dish pit. One draw call. */
import * as THREE from 'three';
import { hashString } from '../logic/cook';
import data from './kitchenParts.json';
import { palette } from '../palette';

const COUNT = 9;
/** How long one lives (s) and how high it goes (m). */
const LIFE = 5;
const RISE = 0.75;

const sink = data.places.find((p) => p.role === 'tap-water')!.at;
const seed = (i: number, what: string) => (hashString(`${what}${i}`) % 1000) / 1000;

export class Bubbles {
  readonly mesh: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();

  constructor() {
    this.mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 14, 10),
      new THREE.MeshStandardMaterial({
        color: palette.sky,
        roughness: 0.05,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
      COUNT,
    );
    this.mesh.name = 'bubbles';
    this.mesh.frustumCulled = false;
  }

  update(t: number): void {
    for (let i = 0; i < COUNT; i++) {
      const age = (t / LIFE + seed(i, 'start')) % 1;
      const wobble = Math.sin(t * 1.5 + i * 2) * 0.05 * age;
      // Grows out of the foam, then pops.
      const grown = Math.min(1, age * 6, (1 - age) * 25);
      const size = (0.012 + 0.02 * seed(i, 'size')) * grown;
      this.m.makeScale(size, size, size);
      this.m.setPosition(
        sink[0]! + (seed(i, 'x') - 0.5) * 0.45 + wobble,
        sink[1]! - 0.24 + RISE * age,
        sink[2]! + (seed(i, 'z') - 0.5) * 0.3 - 0.08,
      );
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
