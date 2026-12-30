/**
 * A round coaster under each cook, in the colour of their state: from across the room, before any
 * text, you see who cooks, who needs you and who is done. One draw call for all of them.
 */
import type { CookState } from 'orderup-shared';
import * as THREE from 'three';
import type { Point } from '../logic/layout';
import { stateColors } from '../palette';

const RADIUS = 0.62;
/** Outline of a small enamel saucer, turned around its middle. */
const PROFILE = [
  [0, 0.014],
  [0.46, 0.014],
  [0.5, 0.02],
  [0.565, 0.05],
  [0.6, 0.05],
  [RADIUS, 0.034],
  [RADIUS, 0.004],
] as const;
const CHANGE_SECONDS = 0.45;

interface Coaster {
  state: CookState;
  color: THREE.Color;
  /** Scene time of the last change of state. */
  since: number;
  used: boolean;
}

export class Coasters {
  private mesh: THREE.InstancedMesh;
  private readonly known = new Map<string, Coaster>();
  private readonly matrix = new THREE.Matrix4();
  private readonly target = new THREE.Color();
  private count = 0;

  constructor(private readonly parent: THREE.Object3D) {
    this.mesh = build(16);
    parent.add(this.mesh);
  }

  /** `cooks`: how many may be added before `end`. */
  begin(cooks: number): void {
    this.count = 0;
    const room = this.mesh.instanceMatrix.count;
    if (cooks > room) {
      this.mesh.removeFromParent();
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
      this.mesh.dispose();
      this.mesh = build(Math.max(cooks, room * 2));
      this.parent.add(this.mesh);
    }
    for (const c of this.known.values()) c.used = false;
  }

  /** The coaster follows its cook on the floor. `t`: scene time. */
  add(id: string, at: Point, state: CookState, t: number, still: boolean): void {
    let c = this.known.get(id);
    if (!c) {
      const color = new THREE.Color(stateColors[state]);
      c = { state, color, since: -Infinity, used: true };
      this.known.set(id, c);
    }
    c.used = true;
    if (c.state !== state) {
      c.state = state;
      c.since = t;
    }
    const age = still ? 1 : Math.min(1, (t - c.since) / CHANGE_SECONDS);
    c.color.lerp(this.target.setHex(stateColors[state]), age);
    // A small jump when the state changes, a slow breath while the cook waits for you.
    const jump = Math.sin(age * Math.PI) * 0.28 * (1 - age * 0.5);
    const breath = state === 'waiting' && !still ? 0.09 * (0.5 + 0.5 * Math.sin(t * 4.2)) : 0;
    const scale = 1 + jump + breath;
    this.matrix.makeScale(scale, 1, scale).setPosition(at.x, 0, at.z);
    this.mesh.setMatrixAt(this.count, this.matrix);
    this.mesh.setColorAt(this.count, c.color);
    this.count++;
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    for (const [id, c] of this.known) if (!c.used) this.known.delete(id);
  }
}

function build(room: number): THREE.InstancedMesh {
  const points = PROFILE.map(([r, y]) => new THREE.Vector2(r, y)).reverse();
  const geometry = new THREE.LatheGeometry(points, 40);
  // A white rim sets the colour off from any floor, with a darker line inside.
  const { position } = geometry.attributes;
  const shade = new Float32Array(position!.count * 3);
  for (let i = 0; i < position!.count; i++) {
    const r = Math.hypot(position!.getX(i), position!.getZ(i));
    // Above 1: the shader keeps this part in white enamel, whatever the state.
    shade.fill(r > 0.48 && r < 0.53 ? 0.62 : r > 0.53 ? 2 : 0.96, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      '#include <color_vertex>\nif (color.r > 1.5) vColor.rgb = vec3(0.92, 0.94, 0.98);',
    );
  };
  const mesh = new THREE.InstancedMesh(geometry, material, room);
  mesh.name = 'coasters';
  mesh.receiveShadow = true;
  mesh.count = 0;
  // They follow the cooks: the bounds of the first frame mean nothing.
  mesh.frustumCulled = false;
  mesh.setColorAt(0, new THREE.Color());
  return mesh;
}
