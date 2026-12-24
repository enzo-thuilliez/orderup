/**
 * The context gauge: a glass pot on each cook's station that fills up as the context does, and
 * turns red when it is nearly full. Two draw calls for the whole kitchen.
 */
import * as THREE from 'three';
import type { Point } from '../logic/layout';
import { palette } from '../palette';
import { COUNTER_HEIGHT } from './kitchen';

/** Two cooks for each of the ten stations (`potSpot`). */
const MAX_POTS = 20;
const HEIGHT = 0.36;
const RADIUS = 0.14;

export class StockPots {
  readonly object = new THREE.Group();
  private readonly glass: THREE.InstancedMesh;
  private readonly broth: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly calm = new THREE.Color(palette.broth);
  private readonly hot = new THREE.Color(palette.tomato);
  private used = 0;

  constructor() {
    // Standing on y = 0, so scaling y fills them from the bottom.
    const pot = new THREE.CylinderGeometry(RADIUS, RADIUS, HEIGHT, 10).translate(0, HEIGHT / 2, 0);
    const broth = new THREE.CylinderGeometry(RADIUS * 0.86, RADIUS * 0.86, HEIGHT, 10);
    broth.translate(0, HEIGHT / 2, 0);
    this.broth = new THREE.InstancedMesh(
      broth,
      new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.6 }),
      MAX_POTS,
    );
    this.glass = new THREE.InstancedMesh(
      pot,
      new THREE.MeshStandardMaterial({
        color: palette.glass,
        flatShading: true,
        roughness: 0.2,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
      MAX_POTS,
    );
    for (const mesh of [this.broth, this.glass]) {
      mesh.name = 'stock-pots';
      mesh.frustumCulled = false;
      this.object.add(mesh);
    }
  }

  /** Start over: no pot until `add` places it. */
  begin(): void {
    this.used = 0;
  }

  /** `share`: 0 to 1. */
  add(at: Point, share: number, nearlyFull: boolean): void {
    if (this.used >= MAX_POTS) return;
    this.m.makeTranslation(at.x, COUNTER_HEIGHT, at.z);
    this.glass.setMatrixAt(this.used, this.m);
    this.m.makeScale(1, Math.max(0.02, share * 0.94), 1);
    this.m.setPosition(at.x, COUNTER_HEIGHT + 0.005, at.z);
    this.broth.setMatrixAt(this.used, this.m);
    this.broth.setColorAt(this.used, nearlyFull ? this.hot : this.calm);
    this.used++;
  }

  end(): void {
    this.object.visible = this.used > 0;
    for (const mesh of [this.broth, this.glass]) {
      mesh.count = this.used;
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.broth.instanceColor) this.broth.instanceColor.needsUpdate = true;
  }
}
