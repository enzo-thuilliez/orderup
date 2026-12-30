/** The dining room behind the table, out of focus: dusk blue with the glow of a few lamps. */
import * as THREE from 'three';
import { palette } from '../palette';

const LAMPS = 22;
/** The haze over the far end of the table, against the blue of the room. */
export const HORIZON = 1.5;

export function buildBackdrop(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uLow: { value: new THREE.Color(palette.blueDeep) },
      uHigh: { value: new THREE.Color(palette.navy) },
      uLamp: { value: new THREE.Color(palette.lampLight) },
      uLamps: { value: lamps() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWay;
      void main() {
        vWay = position;
        gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLow;
      uniform vec3 uHigh;
      uniform vec3 uLamp;
      uniform vec4 uLamps[${LAMPS}];
      varying vec3 vWay;
      void main() {
        vec3 way = normalize(vWay);
        vec3 color = mix(uLow, uHigh, smoothstep(0.0, 0.55, way.y));
        color += uLow * ${(HORIZON - 1).toFixed(2)} * exp(-max(way.y, 0.0) * 9.0);
        for (int i = 0; i < ${LAMPS}; i++) {
          float gap = distance(way, uLamps[i].xyz);
          float size = uLamps[i].w;
          // Discs, as a lens draws a lamp it does not focus on: even, with a brighter edge.
          float disc = 1.0 - smoothstep(size * 0.88, size, gap);
          float edge = smoothstep(size * 0.55, size * 0.9, gap);
          color = mix(color, uLamp, disc * (0.72 + 0.2 * edge));
        }
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), material);
  dome.name = 'backdrop';
  dome.frustumCulled = false;
  // After the opaque things: most of it is hidden by the cloth and the walls.
  dome.renderOrder = 1;
  return dome;
}

/** Spread around the room, always the same. Direction and size. */
function lamps(): THREE.Vector4[] {
  return Array.from({ length: LAMPS }, (_, i) => {
    const golden = i * 2.39996;
    const height = 0.07 + 0.24 * ((i * 0.618034) % 1);
    const size = 0.022 + 0.034 * ((i * 0.754877) % 1);
    const flat = Math.sqrt(1 - height * height);
    return new THREE.Vector4(Math.cos(golden) * flat, height, Math.sin(golden) * flat, size);
  });
}
