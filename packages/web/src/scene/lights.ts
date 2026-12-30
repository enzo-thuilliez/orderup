/**
 * Late morning by the window of a bistro: one soft key light, the sky and the cloth as bounce, a
 * lamp over the pass and one over the hot line. Metals and enamel mirror a small room that only
 * exists in the environment map.
 */
import * as THREE from 'three';
import { BACK_COUNTER, PASS, PATIO } from '../logic/layout';
import { CLOTH_Y, TRAY } from '../logic/table';
import { palette } from '../palette';

/** Where the sun comes from, seen from the kitchen: over the viewer's right shoulder, so that
 * both walls of the room are lit. */
const SUN = new THREE.Vector3(0.3, 1, 0.6);
/** Table around the tray where shadows still fall (m). */
const SHADOW_MARGIN = 7;
const SUN_COLOR = 0xfffaf3;

export interface Lights {
  group: THREE.Group;
  /** Size of the shadow map, in pixels. */
  setShadowSize(size: number): void;
}

export function buildLights(): Lights {
  const group = new THREE.Group();
  group.name = 'lights';
  group.add(new THREE.HemisphereLight(0xffffff, 0xc3cbe0, 0.12));

  const sun = new THREE.DirectionalLight(SUN_COLOR, 1.85);
  sun.castShadow = true;
  // The map is about 2 cm per pixel: enough of a bias to hide it, not enough to float.
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 3;
  fitShadow(sun);
  group.add(sun, sun.target);

  for (const { x, y, z, power, reach } of [
    { x: 0, y: 2.3, z: PASS.z + 0.2, power: 3.2, reach: 7 },
    { x: 0, y: 2.1, z: BACK_COUNTER.z + 1.5, power: 2.6, reach: 8 },
    { x: PATIO.maxX - 1.8, y: 2.2, z: -3.5, power: 3, reach: 5 },
  ]) {
    const lamp = new THREE.PointLight(palette.lampLight, power, reach, 1.6);
    lamp.position.set(x, y, z);
    group.add(lamp);
  }

  return {
    group,
    setShadowSize(size) {
      if (sun.shadow.mapSize.x === size) return;
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    },
  };
}

/** Aim the sun at the tray and give its shadow map exactly the part of the table that shows. */
function fitShadow(sun: THREE.DirectionalLight): void {
  const box = new THREE.Box3(
    new THREE.Vector3(TRAY.minX - SHADOW_MARGIN, CLOTH_Y, TRAY.minZ - SHADOW_MARGIN),
    new THREE.Vector3(TRAY.maxX + SHADOW_MARGIN, 4, TRAY.maxZ + SHADOW_MARGIN * 0.6),
  );
  box.getCenter(sun.target.position);
  sun.position.copy(SUN).setLength(40).add(sun.target.position);
  const view = new THREE.Matrix4()
    .lookAt(sun.position, sun.target.position, THREE.Object3D.DEFAULT_UP)
    .setPosition(sun.position)
    .invert();
  const seen = box.applyMatrix4(view);
  const c = sun.shadow.camera;
  c.left = seen.min.x;
  c.right = seen.max.x;
  c.bottom = seen.min.y;
  c.top = seen.max.y;
  c.near = -seen.max.z - 8;
  c.far = -seen.min.z;
  c.updateProjectionMatrix();
}

/** What shiny things mirror: a bright window, a warm room, two lamps and the blue of the cloth. */
export function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  const glow = (color: number, power: number) =>
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(power),
      side: THREE.DoubleSide,
    });
  const panel = (w: number, h: number, material: THREE.Material, at: [number, number, number]) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    p.position.set(...at);
    p.lookAt(0, 0, 0);
    room.add(p);
  };
  const walls = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), glow(0xffffff, 1));
  const { position } = walls.geometry.attributes;
  const shade = new Float32Array(position!.count * 3);
  const [ceiling, wall, dado, cloth] = [0xf4f2ee, 0xdcd8d2, 0x9aa1ba, palette.blue].map(
    (hex) => new THREE.Color(hex),
  );
  const c = new THREE.Color();
  for (let i = 0; i < position!.count; i++) {
    const y = position!.getY(i) / 20;
    if (y > 0.1) c.lerpColors(wall!, ceiling!, THREE.MathUtils.smoothstep(y, 0.1, 0.8));
    else if (y > -0.12) c.copy(dado!);
    else c.copy(cloth!);
    c.multiplyScalar(y > 0.1 ? 0.7 : 0.6).toArray(shade, i * 3);
  }
  walls.geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  walls.material.vertexColors = true;
  room.add(walls);
  // The window, in three panes, on the side the sun comes from.
  for (const x of [-6, 0, 6]) panel(5, 11, glow(0xf3f8ff, 7), [12 - x * 0.7, 8.5, 11 + x * 0.7]);
  // Softer light from the far side, so that no edge drowns.
  panel(9, 6, glow(0xffead0, 2.2), [-14, 9, -9]);
  panel(4, 4, glow(palette.lampLight, 5), [-4, 15, 3]);

  const generator = new THREE.PMREMGenerator(renderer);
  const { texture } = generator.fromScene(room, 0.015);
  generator.dispose();
  room.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    (o.geometry as THREE.BufferGeometry).dispose();
    (o.material as THREE.Material).dispose();
  });
  return texture;
}
