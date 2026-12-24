import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { frameKitchen, keepInside } from '../src/logic/framing';
import { coffeeSpot, COFFEE_SPOT_COUNT, passSpot, STATIONS } from '../src/logic/layout';

const FOV = 45;

describe('frameKitchen', () => {
  const spots = [
    ...STATIONS,
    ...STATIONS.map((_, i) => passSpot(i)),
    ...Array.from({ length: COFFEE_SPOT_COUNT }, (_, i) => coffeeSpot(i)),
  ];

  it.each([
    [390, 844],
    [800, 600],
    [1280, 720],
    [2560, 1080],
  ])('shows every cook, head to toe, at %ix%i', (width, height) => {
    const { position, target } = frameKitchen(width / height, FOV);
    const camera = new THREE.PerspectiveCamera(FOV, width / height, 0.1, 120);
    camera.position.set(position.x, position.y, position.z);
    camera.lookAt(target.x, target.y, target.z);
    camera.updateMatrixWorld();
    let widest = 0;
    for (const s of spots) {
      for (const y of [0, 2]) {
        const p = new THREE.Vector3(s.x, y, s.z).project(camera);
        expect(Math.abs(p.x)).toBeLessThan(1);
        expect(Math.abs(p.y)).toBeLessThan(1);
        widest = Math.max(widest, Math.abs(p.x), Math.abs(p.y));
      }
    }
    // And no further away than needed.
    expect(widest).toBeGreaterThan(0.7);
  });
});

describe('keepInside', () => {
  it('leaves a label that fits alone', () => {
    expect(keepInside(200, 100, 390)).toBe(0);
  });
  it('slides one off the edge back in', () => {
    expect(keepInside(20, 100, 390)).toBe(36);
    expect(keepInside(380, 100, 390)).toBe(-46);
  });
  it('shows the start of one that cannot fit', () => {
    expect(keepInside(195, 500, 390)).toBe(61);
  });
});
