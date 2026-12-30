/**
 * The context gauge: a glass pot on each cook's station that fills up as the context does, and
 * turns red when it is nearly full. Three draw calls for the whole kitchen.
 */
import * as THREE from 'three';
import type { Point } from '../logic/layout';
import { palette } from '../palette';
import { mergePieces, type Piece } from './bake';
import { COUNTER_HEIGHT } from './kitchen';

/** Two cooks for each of the ten stations (`potSpot`). */
const MAX_POTS = 20;
const HEIGHT = 0.34;
const RADIUS = 0.15;
/** Room for the foot under the broth. */
const FLOOR = 0.022;

export class StockPots {
  readonly object = new THREE.Group();
  private readonly glass: THREE.InstancedMesh;
  private readonly broth: THREE.InstancedMesh;
  private readonly trim: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly calm = new THREE.Color(palette.broth);
  private readonly hot = new THREE.Color(palette.tomato);
  private used = 0;

  constructor() {
    // Standing on y = 0, so scaling y fills them from the bottom.
    const broth = new THREE.CylinderGeometry(RADIUS * 0.93, RADIUS * 0.93, HEIGHT, 28);
    this.broth = new THREE.InstancedMesh(
      broth.translate(0, HEIGHT / 2, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.3 }),
      MAX_POTS,
    );
    this.glass = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(RADIUS, RADIUS, HEIGHT, 28, 1, true).translate(0, HEIGHT / 2, 0),
      new THREE.MeshStandardMaterial({
        color: palette.glass,
        roughness: 0.08,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      }),
      MAX_POTS,
    );
    this.trim = new THREE.InstancedMesh(
      trimGeometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }),
      MAX_POTS,
    );
    this.trim.castShadow = true;
    for (const mesh of [this.broth, this.trim, this.glass]) {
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
    this.trim.setMatrixAt(this.used, this.m);
    this.m.makeScale(1, Math.max(0.02, share * 0.88), 1);
    this.m.setPosition(at.x, COUNTER_HEIGHT + FLOOR, at.z);
    this.broth.setMatrixAt(this.used, this.m);
    this.broth.setColorAt(this.used, nearlyFull ? this.hot : this.calm);
    this.used++;
  }

  end(): void {
    this.object.visible = this.used > 0;
    for (const mesh of [this.broth, this.trim, this.glass]) {
      mesh.count = this.used;
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.broth.instanceColor) this.broth.instanceColor.needsUpdate = true;
  }
}

/** What isn't glass: a steel foot, a rolled blue rim, two brass handles and a level at each quarter. */
function trimGeometry(): THREE.BufferGeometry {
  const pieces: Piece[] = [];
  const add = (geometry: THREE.BufferGeometry, color: number, y: number, x = 0, turn = 0) => {
    const matrix = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, 0);
    pieces.push({ geometry, color, matrix });
  };
  const ring = (r: number, tube: number) =>
    new THREE.TorusGeometry(r, tube, 8, 28).rotateX(Math.PI / 2);
  add(
    new THREE.CylinderGeometry(RADIUS + 0.008, RADIUS + 0.004, FLOOR, 28),
    palette.steel,
    FLOOR / 2,
  );
  add(ring(RADIUS, 0.011), palette.blue, HEIGHT);
  for (const quarter of [0.25, 0.5, 0.75]) {
    add(ring(RADIUS + 0.001, 0.0022), palette.enamel, FLOOR + HEIGHT * 0.88 * quarter);
  }
  const grip = new THREE.TorusGeometry(0.038, 0.009, 7, 12, Math.PI).rotateZ(-Math.PI / 2);
  add(grip.clone().rotateX(Math.PI / 2), palette.brass, HEIGHT * 0.78, RADIUS);
  add(grip.rotateX(Math.PI / 2), palette.brass, HEIGHT * 0.78, -RADIUS, Math.PI);
  return mergePieces(pieces);
}
