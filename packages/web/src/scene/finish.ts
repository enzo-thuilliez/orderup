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

const FINISH = /* glsl */ `
#include <common>
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tGlow;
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
  private readonly compose = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FINISH,
    defines: { TAPS: 20 },
    uniforms: {
      tColor: { value: this.picture.texture },
      tDepth: { value: this.picture.depthTexture },
      tGlow: { value: this.glints.texture },
      uToWorld: { value: new THREE.Matrix4() },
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
    this.glints.setSize(Math.max(1, width >> 1), Math.max(1, height >> 1));
    (this.compose.uniforms.uSize!.value as THREE.Vector2).set(width, height);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    renderer.setRenderTarget(this.picture);
    renderer.render(scene, camera);
    renderer.setRenderTarget(this.glints);
    this.quad.material = this.pick;
    this.quad.render(renderer);
    (this.compose.uniforms.uToWorld!.value as THREE.Matrix4).multiplyMatrices(
      camera.matrixWorld,
      camera.projectionMatrixInverse,
    );
    renderer.setRenderTarget(null);
    this.quad.material = this.compose;
    this.quad.render(renderer);
  }

  /** Give the memory back. It can be used again after a `setSize`. */
  dispose(): void {
    this.picture.dispose();
    this.glints.dispose();
  }
}
