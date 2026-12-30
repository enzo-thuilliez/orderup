/**
 * Two ways to look at the kitchen: an orbit overview and a first-person walk (WASD + pointer
 * lock). Tab toggles between them; each mode remembers where it was.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { frameKitchen, type Insets } from '../logic/framing';
import { slide, type Point } from '../logic/layout';
import { TRAY } from '../logic/table';

export type CameraMode = 'orbit' | 'walk';

const EYE_HEIGHT = 1.6;
const WALK_SPEED = 3.2;
const RUN_FACTOR = 1.8;
const TURN_SPEED = 2.2;
/** Where the camera goes to look at one cook, from the cook. It sits left of centre: the panel is on the right. */
/** Where the camera looks: the middle of a cook and their label. */
const VISIT_HEIGHT = 1.45;
const VISIT_CAMERA = new THREE.Vector3(3, 6, 10.4);
const FLY_SECONDS = 0.9;
/** A long lens from above makes the kitchen look small; walking needs a wider one. */
const ORBIT_FOV = 30;
const WALK_FOV = 55;
/** The opening move: from higher and a little to the side, down to the overview. */
const INTRO_SECONDS = 1.8;
/** Making room for a list or a panel. */
const GLIDE_SECONDS = 0.5;
const EDGES = ['top', 'right', 'bottom', 'left'] as const;
const INTRO_TURN = 0.38;
const INTRO_RISE = 0.26;
const INTRO_ZOOM = 1.22;
/** The camera turns around a point over the tray, never past its edge. */
const REACH = new THREE.Box3(
  new THREE.Vector3(TRAY.minX, 0.2, TRAY.minZ),
  new THREE.Vector3(TRAY.maxX, 2.4, TRAY.maxZ),
);
const WALK_START = new THREE.Vector3(0, EYE_HEIGHT, 2.4);

interface Flight {
  from: { position: THREE.Vector3; target: THREE.Vector3 };
  to: { position: THREE.Vector3; target: THREE.Vector3 };
  t: number;
  seconds: number;
}

export class CameraRig {
  mode: CameraMode = 'orbit';
  readonly orbit: OrbitControls;
  readonly look: PointerLockControls;
  private moved: () => void = () => {};
  private readonly keys = new Set<string>();
  private readonly orbitPose = { position: new THREE.Vector3(), target: new THREE.Vector3() };
  /** Nobody has moved the camera yet: it follows the window's shape. */
  private untouched = true;
  private readonly walkPose = { position: WALK_START.clone(), quaternion: new THREE.Quaternion() };
  private flight: Flight | null = null;
  private insets: Insets | undefined;
  private readonly listeners = new Set<(mode: CameraMode) => void>();

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly dom: HTMLElement,
  ) {
    this.orbit = new OrbitControls(camera, dom);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.rotateSpeed = 0.7;
    this.orbit.zoomSpeed = 0.8;
    this.orbit.minDistance = 7;
    // Low enough to look the cooks in the eye, never under the table.
    this.orbit.maxPolarAngle = Math.PI * 0.455;
    this.setLens(ORBIT_FOV, 1);
    this.frame();

    this.look = new PointerLockControls(camera, dom);
    this.look.enabled = false;
    // Start walking in the front aisle, facing the island cooks.
    const m = new THREE.Matrix4().lookAt(WALK_START, new THREE.Vector3(0, 1.1, -1.2), camera.up);
    this.walkPose.quaternion.setFromRotationMatrix(m);

    // Taking the camera by hand cancels a flight.
    this.orbit.addEventListener('start', () => {
      this.flight = null;
      this.untouched = false;
    });

    dom.addEventListener('click', () => {
      if (this.mode === 'walk' && !this.look.isLocked) this.lock();
    });
    this.look.addEventListener('lock', () => {
      // The browser grants the lock late: the walk may be over, and a locked mouse can't click.
      if (this.mode !== 'walk') this.look.unlock();
      this.emit();
    });
    this.look.addEventListener('unlock', () => this.emit());
  }

  /** Show the whole kitchen, unless someone has moved the camera. Call when the window changes. */
  frame(): void {
    if (!this.untouched) return;
    const { position, target } = frameKitchen(this.camera.aspect, ORBIT_FOV, this.insets);
    this.orbit.maxDistance = new THREE.Vector3().subVectors(position, target).length() * 1.4;
    if (this.flight) {
      this.flight.to.position.copy(position);
      this.flight.to.target.copy(target);
      return;
    }
    if (this.mode === 'walk') {
      this.orbitPose.position.copy(position);
      this.orbitPose.target.copy(target);
      return;
    }
    this.camera.position.copy(position);
    this.orbit.target.copy(target);
    this.orbit.update();
  }

  /**
   * Leave room for what the page shows on its edges, as shares of the window. `glide` moves there
   * instead of jumping, once the overview has been drawn.
   */
  keepFree(insets: Insets | undefined, glide = false): void {
    const before = this.insets;
    const same = before && insets && EDGES.every((edge) => before[edge] === insets[edge]);
    this.insets = insets;
    const from = { position: this.camera.position.clone(), target: this.orbit.target.clone() };
    this.frame();
    this.moved();
    if (!glide || same || !before || this.flight || !this.untouched || this.mode === 'walk') return;
    const to = { position: this.camera.position.clone(), target: this.orbit.target.clone() };
    this.flight = { from, to, t: 0, seconds: GLIDE_SECONDS };
    this.camera.position.copy(from.position);
    this.orbit.target.copy(from.target);
  }

  /** Settle into the overview, as a dish set down on the table. Any input cuts it short. */
  intro(): void {
    if (this.mode !== 'orbit' || !this.untouched) return;
    this.frame();
    const target = this.orbit.target.clone();
    const position = this.camera.position.clone();
    const around = new THREE.Spherical().setFromVector3(position.clone().sub(target));
    around.theta += INTRO_TURN;
    around.phi = Math.max(0.12, around.phi - INTRO_RISE);
    around.radius *= INTRO_ZOOM;
    const from = new THREE.Vector3().setFromSpherical(around).add(target);
    this.flight = {
      from: { position: from, target: target.clone() },
      to: { position, target },
      t: 0,
      seconds: INTRO_SECONDS,
    };
    this.camera.position.copy(from);
    this.moved();
  }

  /** Called whenever the camera moves or is about to. */
  onMove(fn: () => void): void {
    this.orbit.addEventListener('change', fn);
    this.look.addEventListener('change', fn);
    this.moved = fn;
  }

  onChange(fn: (mode: CameraMode) => void): void {
    this.listeners.add(fn);
  }

  /** From the camera to what the overview looks at; 0 while walking. */
  get distance(): number {
    return this.mode === 'orbit' ? this.orbit.getDistance() : 0;
  }

  get locked(): boolean {
    return this.look.isLocked;
  }

  toggle(): void {
    this.setMode(this.mode === 'orbit' ? 'walk' : 'orbit');
  }

  setMode(mode: CameraMode): void {
    if (mode === this.mode) return;
    if (this.flight) {
      this.camera.position.copy(this.flight.to.position);
      this.orbit.target.copy(this.flight.to.target);
      this.flight = null;
    }
    if (mode === 'walk') {
      this.orbitPose.position.copy(this.camera.position);
      this.orbitPose.target.copy(this.orbit.target);
      this.orbit.enabled = false;
      this.look.enabled = true;
      this.setLens(WALK_FOV, 0.1);
      this.camera.position.copy(this.walkPose.position);
      this.camera.quaternion.copy(this.walkPose.quaternion);
      this.mode = 'walk';
      this.lock();
    } else {
      this.walkPose.position.copy(this.camera.position);
      this.walkPose.quaternion.copy(this.camera.quaternion);
      this.look.enabled = false;
      if (this.look.isLocked) this.look.unlock();
      this.camera.position.copy(this.orbitPose.position);
      this.orbit.target.copy(this.orbitPose.target);
      this.orbit.enabled = true;
      this.mode = 'orbit';
      this.setLens(ORBIT_FOV, 1);
      this.orbit.update();
    }
    this.keys.clear();
    this.emit();
  }

  /** Go and look at a cook, in the middle of what the page leaves free, in the overview. `instant` for prefers-reduced-motion. */
  visit(p: Point, instant: boolean): void {
    this.setMode('orbit');
    this.untouched = false;
    const target = new THREE.Vector3(p.x, VISIT_HEIGHT, p.z);
    const position = new THREE.Vector3(p.x, 0, p.z).addScaledVector(
      VISIT_CAMERA,
      this.camera.aspect < 0.7 ? 1.3 : 1,
    );
    if (this.insets) {
      const { top, right, bottom, left } = this.insets;
      const back = position.clone().sub(target);
      const up = back.length() * Math.tan((ORBIT_FOV * Math.PI) / 360);
      const across = new THREE.Vector3(0, 1, 0).cross(back).normalize();
      const over = back.clone().cross(across).normalize();
      const shift = across
        .multiplyScalar((right - left) * up * this.camera.aspect)
        .addScaledVector(over, (top - bottom) * up);
      position.add(shift);
      target.add(shift);
    }
    this.flight = {
      from: { position: this.camera.position.clone(), target: this.orbit.target.clone() },
      to: { position, target },
      t: instant ? 1 : 0,
      seconds: FLY_SECONDS,
    };
  }

  lock(): void {
    // Browsers refuse pointer lock without a user gesture (or in headless runs); walking still
    // works with the arrow keys, so a refusal is not an error.
    try {
      const p = this.dom.requestPointerLock() as unknown;
      if (p instanceof Promise) p.catch(() => {});
    } catch {
      // ignore
    }
  }

  unlock(): void {
    if (this.look.isLocked) this.look.unlock();
  }

  keyDown(code: string): void {
    this.keys.add(code);
    this.moved();
  }

  keyUp(code: string): void {
    this.keys.delete(code);
  }

  releaseKeys(): void {
    this.keys.clear();
  }

  /** Walker position on the floor. */
  get feet(): Point {
    return { x: this.camera.position.x, z: this.camera.position.z };
  }

  /** Point on the floor a little ahead of the walker, to pick the cook being looked at. */
  lookPoint(distance: number): Point {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) return this.feet;
    dir.normalize();
    return {
      x: this.camera.position.x + dir.x * distance,
      z: this.camera.position.z + dir.z * distance,
    };
  }

  update(dt: number): void {
    if (this.mode === 'orbit') {
      if (this.flight) {
        const { from, to } = this.flight;
        const t = Math.min(1, this.flight.t + dt / this.flight.seconds);
        this.flight.t = t;
        // Leaves at once and lands softly.
        const k = 1 - (1 - t) ** 3;
        this.camera.position.lerpVectors(from.position, to.position, k);
        this.orbit.target.lerpVectors(from.target, to.target, k);
        if (t === 1) this.flight = null;
        else this.moved();
      }
      this.orbit.target.clamp(REACH.min, REACH.max);
      this.orbit.update();
      return;
    }
    const k = this.keys;
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
    if (turn) {
      const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      e.y += turn * TURN_SPEED * dt;
      this.camera.quaternion.setFromEuler(e);
    }
    const fwd =
      (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    if (turn || fwd || side) this.moved();
    if (!fwd && !side) return;
    const speed = WALK_SPEED * (k.has('ShiftLeft') || k.has('ShiftRight') ? RUN_FACTOR : 1) * dt;
    const len = Math.hypot(fwd, side);
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, this.camera.up);
    const from = this.feet;
    const to = {
      x: from.x + ((forward.x * fwd + right.x * side) / len) * speed,
      z: from.z + ((forward.z * fwd + right.z * side) / len) * speed,
    };
    const next = slide(from, to);
    this.camera.position.set(next.x, EYE_HEIGHT, next.z);
  }

  /** `near` as far as it can be: depth is then precise enough for shadows and shade. */
  private setLens(fov: number, near: number): void {
    this.camera.near = near;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  private emit(): void {
    this.moved();
    for (const fn of this.listeners) fn(this.mode);
  }
}
