/** Doors, pans, lamps, the bell...: everything in the kitchen that moves, in one draw call. */
import * as THREE from 'three';
import { ACTION_OF, movePose, restPose, type KitchenAction, type Pose } from '../logic/moves';
import places from './kitchenParts.json';
import type { Props } from './props';

/** Where a part rests. Written by assets/blender/build.py. */
export interface Place {
  model: string;
  /** Metres. */
  at: number[];
  /** Around y, in radians. */
  turn: number;
  role?: string;
  /** Index in STATIONS of who uses it. */
  station?: number;
}

export const PLACES: readonly Place[] = places.places;

export class KitchenParts {
  readonly mesh: THREE.BatchedMesh;
  private readonly rest: THREE.Matrix4[];
  private readonly order: number[];
  private readonly started = new Map<string, number>();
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
      new THREE.Matrix4().makeRotationY(p.turn).setPosition(p.at[0]!, p.at[1]!, p.at[2]!),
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

  /** Start an action at kitchen time `at`. `station` is an index in STATIONS. */
  play(action: KitchenAction, at: number, station?: number): void {
    this.started.set(`${action}|${station}`, at);
  }

  update(t: number, ringing: boolean): void {
    PLACES.forEach((p, i) => {
      const role = p.role ?? '';
      const action = ACTION_OF[role];
      const pose = action
        ? movePose(role, this.since(action, p.station, t, ringing), this.order[i])
        : idle(role, t, this.order[i]!);
      if (!pose) return;
      const rests = action && isRest(pose, role);
      if (rests && !this.away.delete(i)) return;
      if (!rests) this.away.add(i);
      this.put(i, pose);
    });
  }

  private since(action: KitchenAction, station: number | undefined, t: number, ringing: boolean) {
    // The bell rings every 1.2 s while someone waits at the pass.
    if (action === 'bell' && ringing) return t % 1.2;
    return t - (this.started.get(`${action}|${station}`) ?? Infinity);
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
