/**
 * The cook's model (`assets/blender/cook.py`): one skeleton, and one mesh per part. A cook is a
 * body, a hat, a haircut and maybe glasses, merged into one geometry with its own colours in the
 * vertices: one draw call, and one material for everybody.
 */
import * as THREE from 'three';
import { lookKey, type Look } from '../../logic/look';
import { palette } from '../../palette';
import slots from '../atlas.json';

export interface Part {
  count: number;
  position: Float32Array;
  normal: Float32Array;
  /** Baked shade, one colour per point. */
  shade: Float32Array;
  /** Palette colour of each point, as an index in atlas.json. */
  slot: Uint8Array;
  bone: Uint8Array;
  weight: Float32Array;
  index: Uint32Array;
}

export interface BoneRest {
  name: string;
  /** Index of the parent, -1 for the root. Parents come first. */
  parent: number;
  /** From the feet, in metres. */
  at: THREE.Vector3;
}

export const PROP_KINDS = [
  'knife',
  'ladle',
  'spoon',
  'mug',
  'pan',
  'sponge',
  'ticket',
  'tray',
  'dish',
  'veg',
  'pot',
  'bowl',
  'dough',
  'pin',
  'plate',
  'card',
  'tomato',
  'bell',
] as const;
export type PropKind = (typeof PROP_KINDS)[number];

/** A piece of a prop, around the bone that moves it. */
export interface PropPiece {
  bone: string;
  geometry: THREE.BufferGeometry;
}

export class CookModel {
  readonly material = cookMaterial();
  readonly props: Record<PropKind, PropPiece[]>;
  private readonly cache = new Map<string, { geometry: THREE.BufferGeometry; users: number }>();

  constructor(
    readonly bones: readonly BoneRest[],
    private readonly parts: ReadonlyMap<string, Part>,
  ) {
    this.props = Object.fromEntries(
      PROP_KINDS.map((kind) => [kind, this.propPieces(this.part(`prop-${kind}`))]),
    ) as Record<PropKind, PropPiece[]>;
  }

  /** The geometry of a look, full or light. Give it back with `release`. */
  geometry(look: Look, light = false): THREE.BufferGeometry {
    const key = cacheKey(look, light);
    let entry = this.cache.get(key);
    if (!entry) {
      const names = ['body', `hat-${look.hat}`, ...look.extras.map((e) => `extra-${e}`)];
      if (look.hair !== 'none') names.push(`hair-${look.hair}`);
      const parts = names.map((name) => this.part(light ? `lite-${name}` : name));
      this.cache.set(key, (entry = { geometry: merge(parts, look.colors), users: 0 }));
    }
    entry.users++;
    return entry.geometry;
  }

  /** Height of a look, hat included. */
  top({ hat }: Look): number {
    const { position } = this.part(`hat-${hat}`);
    let top = 0;
    for (let i = 1; i < position.length; i += 3) top = Math.max(top, position[i]!);
    return top;
  }

  release(look: Look, light = false): void {
    const key = cacheKey(look, light);
    const entry = this.cache.get(key);
    if (!entry || --entry.users > 0) return;
    entry.geometry.dispose();
    this.cache.delete(key);
  }

  private part(name: string): Part {
    const part = this.parts.get(name);
    if (!part) throw new Error(`cook.glb has no part ${name}`);
    return part;
  }

  /** Props are rigid: one geometry per bone, drawn by `HeldProps` for all the cooks at once. */
  private propPieces(part: Part): PropPiece[] {
    const pieces: PropPiece[] = [];
    for (const bone of new Set(part.bone.filter((_, i) => i % 4 === 0))) {
      const { name, at } = this.bones[bone]!;
      const index = part.index.filter((_, i) => {
        const corner = part.index[i - (i % 3)]!;
        return part.bone[corner * 4] === bone;
      });
      const geometry = merge([{ ...part, index }], {});
      geometry.deleteAttribute('skinIndex');
      geometry.deleteAttribute('skinWeight');
      geometry.translate(-at.x, -at.y, -at.z);
      pieces.push({ bone: name, geometry });
    }
    return pieces;
  }
}

function cacheKey(look: Look, light: boolean): string {
  return light ? `${lookKey(look)},light` : lookKey(look);
}

/** Smooth like glazed clay, with a soft light around the edges so that a cook leaves the floor. */
function cookMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
      outgoingLight += (diffuseColor.rgb * 0.6 + 0.06) * rim * 0.55;
      #include <opaque_fragment>`,
    );
  };
  return material;
}

function merge(parts: readonly Part[], colors: Look['colors']): THREE.BufferGeometry {
  const total = parts.reduce((n, p) => n + p.count, 0);
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const color = new Float32Array(total * 3);
  const bone = new Uint8Array(total * 4);
  const weight = new Float32Array(total * 4);
  const index = new Uint32Array(parts.reduce((n, p) => n + p.index.length, 0));
  const tones = slots.map((name) => {
    const base = colors[name] ?? (palette as Record<string, unknown>)[name];
    return new THREE.Color(base as number);
  });
  let first = 0;
  let corner = 0;
  for (const p of parts) {
    position.set(p.position, first * 3);
    normal.set(p.normal, first * 3);
    bone.set(p.bone, first * 4);
    weight.set(p.weight, first * 4);
    for (let i = 0; i < p.count; i++) {
      const { r, g, b } = tones[p.slot[i]!]!;
      const at = (first + i) * 3;
      color[at] = r * p.shade[i * 3]!;
      color[at + 1] = g * p.shade[i * 3 + 1]!;
      color[at + 2] = b * p.shade[i * 3 + 2]!;
    }
    for (const i of p.index) index[corner++] = i + first;
    first += p.count;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}
