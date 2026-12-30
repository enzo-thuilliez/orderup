/** Doors, pans, lamps, the bell...: everything in the kitchen that moves, in one draw call. */
import * as THREE from 'three';
import {
  ACTION_OF,
  ACTION_SECONDS,
  FINISHES_ALONE,
  movePose,
  restPose,
  type KitchenAction,
  type Pose,
} from '../logic/moves';
import { PLACES } from '../logic/bench';
import type { Props } from './props';

/** How long a pan or a rolling pin takes to go back when it is let go in the middle. */
const SETTLE_SECONDS = 0.3;

interface Driven {
  action: KitchenAction;
  since: number;
  /** Said again since the last frame. */
  live: boolean;
  /** Of the way back to its rest, 0 to 1. */
  left: number;
}

interface Held {
  matrix: THREE.Matrix4;
  weight: number;
  live: boolean;
}

const from = { at: new THREE.Vector3(), turn: new THREE.Quaternion() };
const to = { at: new THREE.Vector3(), turn: new THREE.Quaternion() };
const one = new THREE.Vector3(1, 1, 1);

export class KitchenParts {
  readonly mesh: THREE.BatchedMesh;
  private readonly rest: THREE.Matrix4[];
  private readonly order: number[];
  private readonly driven = new Map<string, Driven>();
  private readonly held = new Map<string, Held>();
  private time = 0;
  /** Parts that were not at rest in the last frame. */
  private readonly away = new Set<number>();
  private readonly m = new THREE.Matrix4();
  private readonly offset = new THREE.Matrix4();
  private readonly euler = new THREE.Euler();

  constructor({ parts, material }: Props) {
    const used = [...parts.values()];
    const count = (of: (g: THREE.BufferGeometry) => number) => used.reduce((n, g) => n + of(g), 0);
    this.mesh = new THREE.BatchedMesh(
      PLACES.length,
      count((g) => g.attributes.position!.count),
      count((g) => g.index?.count ?? 0),
      material,
    );
    this.mesh.name = 'kitchen-parts';
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.perObjectFrustumCulled = false;
    this.mesh.sortObjects = false;
    const ids = new Map([...parts].map(([name, g]) => [name, this.mesh.addGeometry(g)]));
    this.rest = PLACES.map((p) =>
      (p.quat
        ? new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(...p.quat))
        : new THREE.Matrix4().makeRotationY(p.turn)
      ).setPosition(...p.at),
    );
    const seen = new Map<string, number>();
    this.order = PLACES.map((p) => {
      const key = `${p.role}|${p.station}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
      return seen.get(key)! - 1;
    });
    PLACES.forEach((p, i) => {
      const id = ids.get(p.model);
      if (id === undefined) throw new Error(`no model for ${p.model}`);
      this.mesh.addInstance(id);
      this.put(i, restPose(p.role ?? ''));
    });
  }

  /** A cook is `since` seconds into an action. Say it again on every frame: hands and part agree. */
  drive(action: KitchenAction, since: number, station: number): void {
    this.driven.set(`${action}|${station}`, { action, since, live: true, left: 0 });
  }

  /**
   * A cook has the part in its hand, at `matrix`. `weight` under 1 is on the way from where it
   * rests. Say it again on every frame.
   */
  hold(role: string, station: number, matrix: THREE.Matrix4, weight: number): void {
    const key = `${role}|${station}`;
    let held = this.held.get(key);
    if (!held) this.held.set(key, (held = { matrix: new THREE.Matrix4(), weight: 0, live: true }));
    held.matrix.copy(matrix);
    held.weight = weight;
    held.live = true;
  }

  update(t: number): void {
    const dt = Math.max(0, t - this.time);
    this.time = t;
    this.letGo(dt);
    PLACES.forEach((p, i) => {
      const role = p.role ?? '';
      const held = this.held.get(`${role}|${p.station}`);
      if (held) {
        this.carry(i, held);
        this.away.add(i);
        return;
      }
      const action = ACTION_OF[role];
      const pose = action
        ? this.moved(role, action, p.station, this.order[i]!)
        : idle(role, t, this.order[i]!);
      const rests = !pose || isRest(pose, role);
      if (rests && !this.away.delete(i)) return;
      if (!rests) this.away.add(i);
      this.put(i, pose ?? restPose(role));
    });
    for (const held of this.held.values()) held.live = false;
    for (const d of this.driven.values()) d.live = false;
  }

  /** What nobody moves any more finishes by itself, or eases back to where it rests. */
  private letGo(dt: number): void {
    for (const [key, held] of this.held) if (!held.live) this.held.delete(key);
    for (const [key, d] of this.driven) {
      if (d.live) continue;
      if (FINISHES_ALONE.has(d.action)) d.since += dt;
      else d.left += dt / SETTLE_SECONDS;
      if (dt === 0 || d.left >= 1 || d.since >= ACTION_SECONDS[d.action]) this.driven.delete(key);
    }
  }

  private moved(role: string, action: KitchenAction, station: number | undefined, i: number): Pose {
    const d = this.driven.get(`${action}|${station}`);
    if (!d) return restPose(role);
    const pose = movePose(role, d.since, i);
    if (d.left > 0) {
      const rest = restPose(role);
      const k = d.left * d.left * (3 - 2 * d.left);
      for (const key of Object.keys(pose) as (keyof Pose)[]) {
        pose[key] += (rest[key] - pose[key]) * k;
      }
    }
    return pose;
  }

  private carry(i: number, { matrix, weight }: Held): void {
    const k = weight * weight * (3 - 2 * weight);
    this.rest[i]!.decompose(from.at, from.turn, one);
    matrix.decompose(to.at, to.turn, one);
    from.at.lerp(to.at, k);
    from.turn.slerp(to.turn, k);
    this.mesh.setMatrixAt(i, this.m.compose(from.at, from.turn, one.set(1, 1, 1)));
  }

  private put(i: number, pose: Pose): void {
    this.euler.set(pose.rx, pose.ry, pose.rz);
    this.offset.makeRotationFromEuler(this.euler).setPosition(pose.x, pose.y, pose.z);
    // Thin rather than flat when hidden: a flat matrix has no normals.
    if (pose.sy !== 1) this.offset.scale(new THREE.Vector3(1, Math.max(pose.sy, 1e-4), 1));
    this.mesh.setMatrixAt(i, this.m.multiplyMatrices(this.rest[i]!, this.offset));
    this.mesh.setVisibleAt(i, pose.sy > 0);
  }
}

function isRest(pose: Pose, role: string): boolean {
  const rest = restPose(role);
  return (Object.keys(rest) as (keyof Pose)[]).every((k) => pose[k] === rest[k]);
}

/** What moves by itself: flames flicker, lamps hang not quite still. */
function idle(role: string, t: number, i: number): Pose | null {
  if (role === 'flame') {
    const flicker = 0.12 * Math.sin(t * 9 + i * 1.7) + 0.08 * Math.sin(t * 23 + i);
    return { ...restPose(role), ry: 0.2 * Math.sin(t * 3 + i), sy: 0.95 + flicker };
  }
  if (role === 'heat-lamp') {
    const sway = 0.018;
    return {
      ...restPose(role),
      rx: sway * Math.sin(t * 0.9 + i * 1.3),
      rz: sway * Math.sin(t * 0.7 + i * 2.1),
    };
  }
  return null;
}
