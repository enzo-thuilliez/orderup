/**
 * The blue checked cloth of the bistro. One large plane: checks, weave, folds and reactions are
 * all worked out by the graphics card, for each pixel, and stay crisp at any distance.
 */
import * as THREE from 'three';
import { MAX_GLOWS, MAX_WAVES, type Cloth } from '../logic/cloth';
import { CLOTH_Y, outsideTray, TRAY_CENTER } from '../logic/table';
import { palette, stateColors } from '../palette';
import { HORIZON } from './backdrop';

/** Side of a check, in metres: a dozen of them along the tray. */
export const CHECK = 1.9;
const SIZE = 420;
/** Part of the table that has contact shadows baked in: x, z, width, depth. */
const SHADED = { x: TRAY_CENTER.x - 32, z: TRAY_CENTER.z - 26, width: 64, depth: 52 } as const;

/** Something standing on the cloth. */
export interface Contact {
  /** Distance to its foot at a point, negative under it. */
  distance(x: number, z: number): number;
  /** How dark, 0 to 1, and how far the shadow reaches (m). */
  strength: number;
  reach: number;
}

const HEAD = /* glsl */ `
uniform float uTime;
uniform vec3 uCheck[3];
uniform vec3 uFar;
uniform vec4 uShaded;
uniform sampler2D tContact;
uniform vec3 uWave[${MAX_WAVES}];
uniform vec3 uWaveColor[${MAX_WAVES}];
uniform int uWaves;
uniform vec4 uGlow[${MAX_GLOWS}];
uniform vec3 uGlowColor[${MAX_GLOWS}];
uniform int uGlows;
varying vec2 vCloth;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Stripes one unit wide, already averaged over the size of a pixel.
vec2 stripes(vec2 p, vec2 w) {
  vec2 i = 2.0 * (abs(fract((p - 0.5 * w) * 0.5) - 0.5) - abs(fract((p + 0.5 * w) * 0.5) - 0.5)) / w;
  return 0.5 + 0.5 * i;
}

// Slope of the cloth: it lies on a table, with soft waves and the creases of the iron.
vec2 slope(vec2 p, float t) {
  vec2 g = vec2(0.0);
  g += vec2(0.80, 0.60) * 0.052 * cos(dot(p, vec2(0.80, 0.60)) * 0.33 + t * 0.21);
  g += vec2(-0.45, 0.89) * 0.050 * cos(dot(p, vec2(-0.45, 0.89)) * 0.47 - t * 0.17 + 1.3);
  g += vec2(0.96, -0.28) * 0.036 * cos(dot(p, vec2(0.96, -0.28)) * 0.71 + t * 0.26 + 4.0);
  g += vec2(0.20, 0.98) * 0.022 * cos(dot(p, vec2(0.20, 0.98)) * 1.13 - t * 0.31 + 2.2);
  vec2 crease = (fract((p + vec2(13.0, 11.0)) / 26.6) - 0.5) * 26.6;
  g += sign(crease) * exp(-abs(crease) * 3.2) * 0.085;
  return g;
}

// A check that turns over: the new colour opens from its middle.
float opened(vec2 inside, float amount, vec2 w) {
  vec2 edge = 0.5 * amount - abs(inside - 0.5);
  float px = max(w.x, w.y);
  return amount <= 0.0 ? 0.0 : smoothstep(-px, px, min(edge.x, edge.y) + px * step(0.999, amount));
}

// Tone of the food colour of a state, from the lightest check to the darkest.
vec3 tone(vec3 color, float k) {
  return k < 0.5 ? mix(mix(color, vec3(1.0), 0.42), color, k * 2.0) : mix(color, color * vec3(0.72, 0.62, 0.66), k * 2.0 - 1.0);
}
`;

const COLOR = /* glsl */ `
vec2 fold = slope(vCloth, uTime);
vec2 p = (vCloth + fold * 1.6) / ${CHECK.toFixed(2)};
vec2 w = max(fwidth(p), 1e-4);
vec2 s = stripes(p, w);
float k = (s.x + s.y) * 0.5;
vec3 checks = k < 0.5 ? mix(uCheck[0], uCheck[1], k * 2.0) : mix(uCheck[1], uCheck[2], k * 2.0 - 1.0);

vec2 cell = floor(p);
vec2 inside = p - cell;
vec2 middle = (cell + 0.5) * ${CHECK.toFixed(2)};
float jitter = hash(cell);
for (int i = 0; i < ${MAX_WAVES}; i++) {
  if (i >= uWaves) break;
  float d = length(middle - uWave[i].xy) / ${CHECK.toFixed(2)};
  float t = uWave[i].z - d * 0.11 - jitter * 0.12;
  // Squares close as they opened: a fade would go through purple.
  float amount = smoothstep(0.0, 0.32, t) * (1.0 - smoothstep(0.7, 1.35, t));
  amount *= 1.0 - smoothstep(4.5, 9.5, d + jitter * 1.5);
  checks = mix(checks, tone(uWaveColor[i], k), opened(inside, amount, w));
}
for (int i = 0; i < ${MAX_GLOWS}; i++) {
  if (i >= uGlows) break;
  float d = length(middle - uGlow[i].xy) / ${CHECK.toFixed(2)} + jitter * 1.1;
  float amount = (1.0 - smoothstep(1.7, 3.6, d)) * uGlow[i].z;
  checks = mix(checks, tone(uGlowColor[i], k), opened(inside, amount, w));
}

// Threads, up close only: over and under, and the mixed hatching of the half-tone checks.
vec2 thread = p * 46.0;
float near = 1.0 - smoothstep(0.25, 0.7, max(w.x, w.y) * 46.0);
if (near > 0.0) {
  vec2 yarn = abs(sin(thread * PI));
  float over = mod(floor(thread.x) + floor(thread.y), 2.0);
  float weave = mix(yarn.x, yarn.y, over);
  float mixed = 1.0 - abs(k * 2.0 - 1.0);
  checks *= 1.0 + near * ((weave - 0.64) * 0.30 + (over - 0.5) * 0.30 * mixed);
}
// The same cloth is never quite the same blue twice.
checks *= 0.97 + 0.06 * hash(cell + 7.0);
diffuseColor.rgb = checks;
`;

const NORMAL = /* glsl */ `
normal = normalize((viewMatrix * vec4(-fold.x, 1.0, -fold.y, 0.0)).xyz);
`;

const SHADE = /* glsl */ `
vec2 onMap = (vCloth - uShaded.xy) / uShaded.zw;
outgoingLight *= 1.0 - texture2D(tContact, clamp(onMap, 0.0, 1.0)).r;
float away = length(vCloth - vec2(${TRAY_CENTER.x.toFixed(2)}, ${TRAY_CENTER.z.toFixed(2)}));
outgoingLight = mix(outgoingLight, uFar, smoothstep(26.0, 150.0, away));
#include <opaque_fragment>
`;

export class ClothMesh {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = {
    uTime: { value: 0 },
    uCheck: { value: checkColors() },
    uFar: { value: new THREE.Color(palette.blueDeep).multiplyScalar(HORIZON) },
    uShaded: { value: new THREE.Vector4(SHADED.x, SHADED.z, SHADED.width, SHADED.depth) },
    tContact: { value: null as THREE.Texture | null },
    uWave: { value: Array.from({ length: MAX_WAVES }, () => new THREE.Vector3()) },
    uWaveColor: { value: Array.from({ length: MAX_WAVES }, () => new THREE.Color()) },
    uWaves: { value: 0 },
    uGlow: { value: Array.from({ length: MAX_GLOWS }, () => new THREE.Vector4()) },
    uGlowColor: { value: Array.from({ length: MAX_GLOWS }, () => new THREE.Color()) },
    uGlows: { value: 0 },
  };

  constructor(contacts: readonly Contact[]) {
    this.uniforms.tContact.value = contactMap(contacts);
    const material = new THREE.MeshLambertMaterial();
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vCloth;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvCloth = (modelMatrix * vec4(position, 1.0)).xz;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${HEAD}`)
        .replace('#include <color_fragment>', COLOR)
        .replace('#include <normal_fragment_maps>', NORMAL)
        .replace('#include <opaque_fragment>', SHADE);
    };
    const plane = new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(plane, material);
    this.mesh.name = 'cloth';
    this.mesh.position.set(TRAY_CENTER.x, CLOTH_Y, TRAY_CENTER.z);
    this.mesh.receiveShadow = true;
  }

  /** `t`: scene time. `still` for prefers-reduced-motion. */
  update(cloth: Cloth, t: number, still: boolean): void {
    const u = this.uniforms;
    // The folds drift for as long as the page is open: keep the number small.
    u.uTime.value = still ? 0 : t % 3600;
    u.uWaves.value = cloth.waves.length;
    cloth.waves.forEach((wave, i) => {
      u.uWave.value[i]!.set(wave.x, wave.z, t - wave.start);
      u.uWaveColor.value[i]!.setHex(stateColors[wave.state]);
    });
    u.uGlows.value = cloth.glows.length;
    const breath = still ? 1 : 0.84 + 0.16 * Math.sin(t * 2.4);
    cloth.glows.forEach((glow, i) => {
      u.uGlow.value[i]!.set(glow.x, glow.z, breath, 0);
      u.uGlowColor.value[i]!.setHex(stateColors[glow.state]);
    });
  }
}

/** Light on light, light on dark, dark on dark. */
function checkColors(): THREE.Color[] {
  const light = new THREE.Color(palette.blueLight);
  const dark = new THREE.Color(palette.blue);
  return [light, light.clone().lerp(dark, 0.55), dark];
}

/** The soft dark line under things that touch the cloth, worked out once. */
function contactMap(contacts: readonly Contact[]): THREE.Texture {
  const [w, h] = [320, 260];
  const pixels = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = SHADED.x + ((i + 0.5) / w) * SHADED.width;
      const z = SHADED.z + ((j + 0.5) / h) * SHADED.depth;
      let light = 1;
      for (const { distance, strength, reach } of contacts) {
        const d = Math.max(0, distance(x, z)) / reach;
        if (d < 5) light *= 1 - strength * Math.exp(-d * 1.6);
      }
      pixels[j * w + i] = Math.round((1 - light) * 255);
    }
  }
  const texture = new THREE.DataTexture(pixels, w, h, THREE.RedFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** The tray: a tight line under its foot, and its shade on the side away from the window. */
export const TRAY_CONTACTS: readonly Contact[] = [
  { distance: (x, z) => outsideTray({ x, z }) + 0.35, strength: 0.75, reach: 0.9 },
  { distance: (x, z) => outsideTray({ x: x + 0.6, z: z + 0.7 }) + 0.2, strength: 0.4, reach: 1.1 },
];
