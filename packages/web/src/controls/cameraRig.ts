/**
 * Two ways to look at the kitchen: an orbit overview and a first-person walk (WASD + pointer
 * lock). Tab toggles between them; each mode remembers where it was.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { frameKitchen } from '../logic/framing';
import { slide, type Point } from '../logic/layout';

export type CameraMode = 'orbit' | 'walk';

const EYE_HEIGHT = 1.6;
const WALK_SPEED = 3.2;
const RUN_FACTOR = 1.8;
const TURN_SPEED = 2.2;
/** Where the camera goes to look at one cook, from the cook. It sits left of centre: the panel is on the right. */
const VISIT_TARGET = new THREE.Vector3(1, 1, 0);
/** In a tall window the panel is at the bottom: the cook sits in the upper half. */
const VISIT_TARGET_TALL = new THREE.Vector3(0, -0.6, 0);
const VISIT_CAMERA = new THREE.Vector3(2.2, 3.4, 7);
const FLY_SECONDS = 0.8;
const WALK_START = new THREE.Vector3(0, EYE_HEIGHT, 2.4);

interface Flight {
  from: { position: THREE.Vector3; target: THREE.Vector3 };
  to: { position: THREE.Vector3; target: THREE.Vector3 };
  t: number;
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
  private readonly listeners = new Set<(mode: CameraMode) => void>();

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly dom: HTMLElement,
  ) {
    this.orbit = new OrbitControls(camera, dom);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.minDistance = 5;
    this.orbit.maxDistance = 45;
    this.orbit.maxPolarAngle = Math.PI * 0.46;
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
    const { position, target } = frameKitchen(this.camera.aspect, this.camera.fov);
    if (this.mode === 'walk') {
      this.orbitPose.position.copy(position);
      this.orbitPose.target.copy(target);
      return;
    }
    this.camera.position.copy(position);
    this.orbit.target.copy(target);
    this.orbit.update();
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
    this.flight = null;
    if (mode === 'walk') {
      this.orbitPose.position.copy(this.camera.position);
      this.orbitPose.target.copy(this.orbit.target);
      this.orbit.enabled = false;
      this.look.enabled = true;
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
      this.orbit.update();
    }
    this.keys.clear();
    this.emit();
  }

  /** Go and look at a cook, in the overview. `instant` for prefers-reduced-motion. */
  visit(p: Point, instant: boolean): void {
    this.setMode('orbit');
    this.untouched = false;
    const cook = new THREE.Vector3(p.x, 0, p.z);
    this.flight = {
      from: { position: this.camera.position.clone(), target: this.orbit.target.clone() },
      to: {
        position: cook.clone().add(VISIT_CAMERA),
        target: cook.clone().add(this.camera.aspect < 1 ? VISIT_TARGET_TALL : VISIT_TARGET),
      },
      t: instant ? 1 : 0,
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
        const t = Math.min(1, this.flight.t + dt / FLY_SECONDS);
        this.flight.t = t;
        const k = t * t * (3 - 2 * t);
        this.camera.position.lerpVectors(from.position, to.position, k);
        this.orbit.target.lerpVectors(from.target, to.target, k);
        if (t === 1) this.flight = null;
      }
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

  private emit(): void {
    this.moved();
    for (const fn of this.listeners) fn(this.mode);
  }
}
