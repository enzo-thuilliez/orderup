/**
 * The last touch on the picture, as if a small dish had been photographed up close: the table
 * goes soft with the distance from the tray, bright glints glow, the corners darken a little.
 * What stands on the tray, cooks above all, always stays sharp: the blur looks at where each
 * pixel is in the room, not at where it is on the screen.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { TRAY_CENTER, TRAY_HALF, TRAY_RADIUS } from '../logic/table';

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Keeps what is brighter than white, at half size. Its mipmaps are the glow. */
const GLINTS = /* glsl */ `
uniform sampler2D tColor;
varying vec2 vUv;
void main() {
  vec3 c = min(texture2D(tColor, vUv).rgb, vec3(12.0));
  float light = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(1.7, 4.0, light), 1.0);
}`;

/** Light lost in corners, at half size, with the distance to tell surfaces apart. */
const SHADE = /* glsl */ `
#include <common>
uniform sampler2D tDepth;
uniform mat4 uToWorld;
uniform vec2 uSize;
uniform float uShade;
uniform vec3 uEye;

vec3 at(vec2 uv) {
  // Half-size pixels sit between those of the picture: always read from the middle of one.
  ivec2 pixel = clamp(ivec2(uv * uSize), ivec2(0), ivec2(uSize) - 1);
  vec2 middle = (vec2(pixel) + 0.5) / uSize;
  vec4 p = uToWorld * vec4(vec3(middle, texelFetch(tDepth, pixel, 0).r) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}

vec2 here() {
  return (floor(gl_FragCoord.xy) * 2.0 + 0.5) / uSize;
}

// The smaller of two steps: the other one may cross the edge of an object.
vec3 along(vec3 p, vec2 step) {
  vec3 a = at(here() + step) - p;
  vec3 b = p - at(here() - step);
  float da = dot(a, a);
  float db = dot(b, b);
  // No step at all on the edge of the picture.
  return db == 0.0 || (da > 0.0 && da < db) ? a : b;
}

// Light lost in corners and under things, seen from how the surfaces around lean over a point.
float shade(vec3 p) {
  vec2 px = 1.0 / uSize;
  vec3 n = normalize(cross(along(p, vec2(px.x, 0.0)), along(p, vec2(0.0, px.y))));
  float reach = uShade / distance(p, uEye);
  // One turn out of sixteen, the same every four pixels.
  vec2 grain = mod(floor(gl_FragCoord.xy), 4.0);
  float spin = mod(grain.x * 5.0 + grain.y * 7.0 + grain.x * grain.y * 2.0, 16.0) / 16.0 * PI2;
  float lost = 0.0;
  for (int i = 0; i < SHADE_TAPS; i++) {
    float r = (float(i) + 0.5) / float(SHADE_TAPS);
    float a = float(i) * 2.39996 + spin;
    vec3 v = at(here() + vec2(cos(a) * uSize.y / uSize.x, sin(a)) * r * reach) - p;
    float far = length(v);
    lost += max(0.0, dot(n, v) / (far + 0.02) - 0.12) * (1.0 - smoothstep(0.35, 1.1, far));
  }
  return 1.0 - min(0.75, 2.1 * lost / float(SHADE_TAPS));
}

void main() {
  vec3 p = at(here());
  float far = distance(p, uEye);
  // The cloth has its own, and nobody would see it further away.
  gl_FragColor = vec4(far < 90.0 ? shade(p) : 1.0, far, 0.0, 1.0);
}`;

const FINISH = /* glsl */ `
#include <common>
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tGlow;
uniform sampler2D tShade;
uniform mat4 uToWorld;
uniform vec4 uTray;
uniform float uTrayRadius;
uniform float uBlur;

uniform vec2 uSize;
varying vec2 vUv;

// 0 on and around the tray, 1 far across the table.
float softness(vec2 uv) {
  vec4 p = uToWorld * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0);
  vec2 q = abs(p.xz / p.w - uTray.xy) - uTray.zw + uTrayRadius;
  float away = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uTrayRadius;
  return smoothstep(2.5, 24.0, away);
}

// The shade is grainy: average it over the grain, staying on the same surface.
float shade() {
  vec2 px = 1.0 / vec2(textureSize(tShade, 0));
  vec2 middle = texture2D(tShade, vUv).rg;
  // An edge smoothed by the renderer is on no surface: leave it as it is.
  float sum = 0.001;
  float total = 0.001;
  for (int y = 0; y < 4; y++) {
    for (int x = 0; x < 4; x++) {
      vec2 s = texture2D(tShade, vUv + (vec2(x, y) - 1.5) * px).rg;
      float w = exp(-abs(s.g - middle.g) * 9.0);
      sum += s.r * w;
      total += w;
    }
  }
  return sum / total;
}

vec3 glow(float lod) {
  vec2 px = exp2(lod) / uSize;
  return textureLod(tGlow, vUv, lod).rgb * 0.4 + 0.15 * (
    textureLod(tGlow, vUv + px * vec2(0.5, 0.5), lod).rgb +
    textureLod(tGlow, vUv + px * vec2(-0.5, 0.5), lod).rgb +
    textureLod(tGlow, vUv + px * vec2(0.5, -0.5), lod).rgb +
    textureLod(tGlow, vUv + px * vec2(-0.5, -0.5), lod).rgb);
}

void main() {
  vec3 color = texture2D(tColor, vUv).rgb;
  float soft = softness(vUv);
  float radius = soft * uBlur * uSize.y;
  if (radius > 0.7) {
    vec3 sum = color;
    float total = 1.0;
    for (int i = 0; i < TAPS; i++) {
      float r = sqrt((float(i) + 0.5) / float(TAPS));
      float a = float(i) * 2.39996;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r * radius / uSize;
      // A sharp neighbour, such as the rim of the tray, must not smear over the cloth.
      float w = smoothstep(0.0, 0.5 * soft, softness(uv)) + 0.001;
      sum += texture2D(tColor, uv).rgb * w;
      total += w;
    }
    color = sum / total;
  }
  if (soft == 0.0) color *= shade();
  color += glow(2.0) * 0.10 + glow(3.0) * 0.09 + glow(4.0) * 0.07 + glow(5.0) * 0.05;
  vec2 corner = (vUv - 0.5) * vec2(1.0, 0.9);
  color *= 1.0 - 0.42 * smoothstep(0.3, 0.85, length(corner));
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Largest blur, as a share of the height of the window. */
const BLUR = 0.0075;

export class Finish {
  private readonly picture = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: 4,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  private readonly glints = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  private readonly pick = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: GLINTS,
    uniforms: { tColor: { value: this.picture.texture } },
    depthTest: false,
    depthWrite: false,
  });
  private readonly shaded = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    format: THREE.RGFormat,
    depthBuffer: false,
  });
  private readonly toWorld = { value: new THREE.Matrix4() };
  private readonly darken = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: SHADE,
    defines: { SHADE_TAPS: 14 },
    uniforms: {
      tDepth: { value: this.picture.depthTexture },
      uToWorld: this.toWorld,
      uSize: { value: new THREE.Vector2(1, 1) },
      uShade: { value: 1 },
      uEye: { value: new THREE.Vector3() },
    },
    depthTest: false,
    depthWrite: false,
  });
  private readonly compose = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FINISH,
    defines: { TAPS: 20 },
    uniforms: {
      tColor: { value: this.picture.texture },
      tDepth: { value: this.picture.depthTexture },
      tShade: { value: this.shaded.texture },
      tGlow: { value: this.glints.texture },
      uToWorld: this.toWorld,
      uTray: {
        value: new THREE.Vector4(TRAY_CENTER.x, TRAY_CENTER.z, TRAY_HALF.x, TRAY_HALF.z),
      },
      uTrayRadius: { value: TRAY_RADIUS },
      uBlur: { value: BLUR },
      uSize: { value: new THREE.Vector2(1, 1) },
    },
    depthTest: false,
    depthWrite: false,
  });
  private readonly quad = new FullScreenQuad();

  setSize(width: number, height: number): void {
    this.picture.setSize(width, height);
    const [halfWidth, halfHeight] = [Math.max(1, width >> 1), Math.max(1, height >> 1)];
    this.glints.setSize(halfWidth, halfHeight);
    this.shaded.setSize(halfWidth, halfHeight);
    (this.compose.uniforms.uSize!.value as THREE.Vector2).set(width, height);
    (this.darken.uniforms.uSize!.value as THREE.Vector2).set(width, height);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    renderer.setRenderTarget(this.picture);
    renderer.render(scene, camera);
    this.toWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    // Size on screen of 0.9 m seen from 1 m away, as a share of the height.
    this.darken.uniforms.uShade!.value = 0.45 / Math.tan((camera.fov * Math.PI) / 360);
    this.darken.uniforms.uEye!.value = camera.position;
    this.pass(renderer, this.pick, this.glints);
    this.pass(renderer, this.darken, this.shaded);
    this.pass(renderer, this.compose, null);
  }

  private pass(
    renderer: THREE.WebGLRenderer,
    material: THREE.ShaderMaterial,
    into: THREE.WebGLRenderTarget | null,
  ): void {
    renderer.setRenderTarget(into);
    this.quad.material = material;
    this.quad.render(renderer);
  }

  /** Give the memory back. It can be used again after a `setSize`. */
  dispose(): void {
    this.picture.dispose();
    this.glints.dispose();
    this.shaded.dispose();
  }
}
