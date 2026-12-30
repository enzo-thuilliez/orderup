/**
 * Steam next to working cooks, and smoke next to the ones that failed. Each puff is a small round
 * cloud that always faces the camera, drawn on two triangles: one draw call for all the steam of
 * the kitchen and one for all the smoke.
 */
import * as THREE from 'three';
import { STEAM_PUFFS, steamPuff } from '../logic/anim';
import type { Point } from '../logic/layout';
import { palette } from '../palette';
import { COUNTER_HEIGHT } from './kitchen';

/** Steaming cooks drawn at once; past this, extra cooks simply get no steam. */
const MAX_SOURCES = 40;
/** How far from the cook the pot or board sits. */
const REACH = 0.75;
/** Metres outwards per metre up: a puff grows on its way, and must not end up on the face. */
const LEAN = 0.42;

interface Look {
  /** Where the light falls, and under the cloud. */
  lit: THREE.Color;
  shade: THREE.Color;
  opacity: number;
  size: number;
  /** How high it goes, for its size. */
  rise: number;
}

const white = new THREE.Color(palette.steam);
const soot = new THREE.Color(palette.smoke);
const STEAM: Look = {
  lit: white,
  shade: white.clone().lerp(new THREE.Color(palette.tape), 0.35),
  opacity: 0.42,
  size: 1.5,
  rise: 0.8,
};
export const SMOKE: Look = {
  lit: soot.clone().lerp(white, 0.36),
  shade: soot.clone().lerp(white, 0.09),
  opacity: 0.78,
  size: 2.7,
  rise: 1.45,
};

export class Steam {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly m = new THREE.Matrix4();
  /** Visibility and turn of each puff. */
  private readonly puffs: THREE.InstancedBufferAttribute;
  private used = 0;

  constructor(private readonly look: Look = STEAM) {
    const room = MAX_SOURCES * STEAM_PUFFS;
    const geometry = new THREE.PlaneGeometry(2, 2);
    this.puffs = new THREE.InstancedBufferAttribute(new Float32Array(room * 2), 2);
    this.puffs.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('puff', this.puffs);
    this.mesh = new THREE.InstancedMesh(geometry, cloudMaterial(look), room);
    this.mesh.name = 'steam';
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** Start a frame: only what `add` places is drawn. */
  begin(): void {
    this.used = 0;
  }

  /** A cloud next to a cook standing at `pos`, on its side towards `heading`. */
  beside(pos: Point, heading: number, t: number, seed: number): void {
    const x = pos.x + Math.sin(heading) * REACH;
    const z = pos.z + Math.cos(heading) * REACH;
    this.add({ x, y: COUNTER_HEIGHT + 0.12, z }, heading, t, seed);
  }

  /** Rising from `at`, and drifting towards `heading`. `much` is how thick it is, 0 to 1. */
  add(from: Point & { y: number }, heading: number, t: number, seed: number, much = 1): void {
    if (this.used >= MAX_SOURCES) return;
    const { size, rise } = this.look;
    for (let i = 0; i < STEAM_PUFFS; i++) {
      const p = steamPuff(i, t, seed);
      const y = p.y * rise;
      const out = y * LEAN + p.dx * size;
      const scale = p.scale * size;
      const at = this.used * STEAM_PUFFS + i;
      this.m.makeScale(scale, scale, scale);
      this.m.setPosition(
        from.x + Math.sin(heading) * out,
        from.y + y,
        from.z + Math.cos(heading) * out,
      );
      this.mesh.setMatrixAt(at, this.m);
      this.puffs.setXY(at, p.alpha * much, seed + i * 1.7 + t * (i % 2 ? 0.25 : -0.2));
    }
    this.used++;
  }

  /** Upload the puffs of this frame. */
  end(): void {
    this.mesh.count = this.used * STEAM_PUFFS;
    this.mesh.visible = this.used > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.puffs.needsUpdate = true;
  }
}

/** Four balls melted into one cloud, lit from above, with an edge that fades. */
function cloudMaterial({ lit, shade, opacity }: Look): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { lit: { value: lit }, shade: { value: shade }, opacity: { value: opacity } },
    vertexShader: `
      attribute vec2 puff;
      varying vec2 at;
      varying vec2 look;
      void main() {
        at = position.xy;
        look = puff;
        vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float size = length(instanceMatrix[0].xyz);
        // The balls reach past the radius of the puff.
        gl_Position = projectionMatrix * (centre + vec4(at * size * 1.25, 0.0, 0.0));
      }`,
    fragmentShader: `
      uniform vec3 lit;
      uniform vec3 shade;
      uniform float opacity;
      varying vec2 at;
      varying vec2 look;
      void main() {
        float sum = 0.0;
        vec2 lean = vec2(0.0);
        for (int i = 0; i < 4; i++) {
          float turn = look.y + float(i) * 2.1;
          float r = i == 0 ? 0.62 : 0.48 - 0.05 * float(i);
          vec2 d = at * 1.15 - (i == 0 ? vec2(0.0) : 0.42 * vec2(cos(turn), sin(turn)));
          float height = max(0.0, 1.0 - dot(d, d) / (r * r));
          sum += height;
          lean += d / r * height;
        }
        float body = smoothstep(0.0, 0.55, sum);
        if (body < 0.01) discard;
        float up = lean.y / max(sum, 0.001);
        vec3 color = mix(shade, lit, smoothstep(-0.75, 0.35, up));
        gl_FragColor = vec4(color, body * opacity * look.x);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
}
