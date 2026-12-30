import * as THREE from 'three';
import { ATLAS_SIZE, atlasTexture, finishTexture, glowTexture, slotOf } from './atlas';

/** Palette colours times the baked shade. Metal and enamel shine, fire and lamps glow. */
export class KitchenMaterial extends THREE.MeshStandardMaterial {
  /** How bright the fires are right now. */
  readonly fire = { value: 1 };

  constructor() {
    const finish = finishTexture();
    super({
      map: atlasTexture(),
      vertexColors: true,
      emissiveMap: glowTexture(),
      emissive: 0xffffff,
      roughnessMap: finish,
      metalnessMap: finish,
      roughness: 1,
      metalness: 1,
    });
    this.onBeforeCompile = (shader) => {
      shader.uniforms.fire = this.fire;
      const slot = slotOf('flame') / ATLAS_SIZE;
      // The baked shade also gives embers and flames their gradient.
      shader.fragmentShader = `uniform float fire;\n${shader.fragmentShader}`.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance *= vColor.rgb;
        if (abs(vEmissiveMapUv.x - ${slot.toFixed(6)}) < ${(0.5 / ATLAS_SIZE).toFixed(6)}) {
          totalEmissiveRadiance *= fire;
        }`,
      );
    };
  }
}
