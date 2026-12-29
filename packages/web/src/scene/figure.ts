/**
 * A procedural low-poly cook: round head, big toque, apron in the cook's colour, stubby arms.
 * `animate` drives the limbs for a pose; the caller decides position and heading.
 */
import * as THREE from 'three';
import { BELL_PERIOD, blendInto, smoothing, type Carry, type Motion } from '../logic/anim';
import { palette } from '../palette';
import { mergePieces, type Piece } from './bake';
import { boxGeo, mat, mesh } from './materials';
import { COUNTER_HEIGHT } from './kitchen';

export type { Motion };

/** How fast limbs blend into a new pose (1/s): about 0.25 s from one pose to the next. */
const BLEND_RATE = 12;

/** Per-limb angles in radians. Arms hang down at 0; negative `x` lifts them forward. */
export interface Limbs {
  rightX: number;
  rightZ: number;
  leftX: number;
  leftZ: number;
  legSwing: number;
  bob: number;
  headX: number;
  headZ: number;
}

const REST: Limbs = {
  rightX: 0,
  rightZ: -0.12,
  leftX: 0,
  leftZ: 0.12,
  legSwing: 0,
  bob: 0,
  headX: 0,
  headZ: 0,
};

/** Limb angles for a motion at time `t` (seconds). Pure, so poses are easy to tweak. */
export function limbsFor(motion: Motion, t: number, waving: boolean): Limbs {
  const l: Limbs = { ...REST };
  switch (motion) {
    case 'walk': {
      const s = Math.sin(t * 9);
      l.legSwing = s * 0.55;
      l.rightX = s * 0.5;
      l.leftX = -s * 0.5;
      l.bob = Math.abs(Math.cos(t * 9)) * 0.05;
      break;
    }
    case 'chop': {
      l.rightX = -1.25 + Math.max(0, Math.sin(t * 13)) * 0.45;
      l.leftX = -0.9;
      l.leftZ = -0.25;
      l.headX = 0.25;
      l.bob = Math.max(0, Math.sin(t * 13)) * 0.015;
      break;
    }
    case 'stir': {
      l.rightX = -1.2 + Math.cos(t * 5) * 0.18;
      l.rightZ = 0.15 + Math.sin(t * 5) * 0.25;
      l.leftX = -0.5;
      l.headX = 0.2;
      l.headZ = Math.sin(t * 2.5) * 0.08;
      break;
    }
    case 'taste': {
      // Spoon to the mouth, pause, back to the pot.
      const c = (t % 2.4) / 2.4;
      const up = c < 0.5 ? Math.sin(c * 2 * Math.PI) : 0;
      l.rightX = -1.1 - up * 1.3;
      l.rightZ = 0.2 * up;
      l.leftX = -0.35;
      l.headX = 0.15 - up * 0.3;
      l.headZ = up * 0.12;
      break;
    }
    case 'read': {
      l.rightX = -1.3;
      l.rightZ = 0.25;
      l.leftX = -1.3;
      l.leftZ = -0.25;
      l.headX = 0.35 + Math.sin(t * 1.5) * 0.05;
      l.headZ = Math.sin(t * 0.8) * 0.1;
      break;
    }
    case 'direct': {
      l.rightX = -1.55;
      l.rightZ = -0.3 + Math.sin(t * 3) * 0.3;
      l.leftX = 0.1;
      l.bob = Math.abs(Math.sin(t * 6)) * 0.02;
      l.headZ = Math.sin(t * 3) * 0.1;
      break;
    }
    case 'bell': {
      // Two quick taps every bell period.
      const c = t % BELL_PERIOD;
      const tap = c < 0.5 ? Math.abs(Math.sin(c * 2 * Math.PI * 2)) : 0;
      l.rightX = -1.05 - (1 - tap) * 0.35;
      l.rightZ = 0.3;
      l.leftX = 0;
      l.leftZ = 0.35 + Math.sin(t * 4) * 0.05;
      l.headX = -0.1;
      l.bob = Math.abs(Math.sin(t * 5)) * 0.03;
      break;
    }
    case 'plate': {
      l.rightX = -1.45 + Math.sin(t * 2) * 0.05;
      l.rightZ = 0.15;
      l.leftX = -1.45 + Math.sin(t * 2) * 0.05;
      l.leftZ = -0.15;
      l.headX = -0.1;
      l.bob = Math.abs(Math.sin(t * 3)) * 0.025;
      break;
    }
    case 'sip': {
      const c = (t % 3.5) / 3.5;
      const up = c < 0.35 ? Math.sin((c / 0.35) * Math.PI) : 0;
      l.rightX = -0.8 - up * 1.1;
      l.rightZ = 0.25 + up * 0.15;
      l.leftZ = 0.18;
      l.headX = -up * 0.25;
      l.bob = Math.sin(t * 1.2) * 0.01;
      break;
    }
    case 'stretch': {
      // Mug still in hand: both arms up, lean back, then settle.
      const up = Math.sin(Math.min(1, (t % 4) / 1.6) * Math.PI);
      l.rightX = -0.3 - up * 2.4;
      l.rightZ = -0.2 - up * 0.3;
      l.leftX = -0.3 - up * 2.4;
      l.leftZ = 0.2 + up * 0.3;
      l.headX = -up * 0.35;
      l.bob = up * 0.03;
      break;
    }
    case 'gaze': {
      // Mug held low, looking around the patio.
      l.rightX = -0.8;
      l.rightZ = 0.25;
      l.leftZ = 0.18;
      l.headZ = Math.sin(t * 0.9) * 0.12;
      l.headX = -0.1 + Math.sin(t * 0.6) * 0.05;
      l.bob = Math.sin(t * 1.2) * 0.01;
      break;
    }
    case 'help': {
      // Holds something out towards the chef, bobbing along.
      const c = (t % 2) / 2;
      const out = c < 0.5 ? Math.sin(c * 2 * Math.PI) : 0;
      l.rightX = -0.6 - out * 0.8;
      l.leftX = -0.6 - out * 0.8;
      l.rightZ = 0.1;
      l.leftZ = -0.1;
      l.headX = 0.1 - out * 0.15;
      l.bob = Math.abs(Math.sin(t * 4)) * 0.02;
      break;
    }
  }
  if (waving) {
    l.rightX = -0.2;
    l.rightZ = -2.6 + Math.sin(t * 12) * 0.35;
    l.headZ = 0.15;
  }
  return l;
}

type PropName = 'knife' | 'ladle' | 'spoon' | 'card' | 'plate' | 'mug' | 'bell';

const POSE_PROPS: Partial<Record<Motion, PropName>> = {
  chop: 'knife',
  stir: 'ladle',
  taste: 'spoon',
  read: 'card',
  plate: 'plate',
  sip: 'mug',
  bell: 'bell',
};

// Shared geometry for every cook.
const geo = {
  leg: new THREE.CylinderGeometry(0.075, 0.07, 0.4, 6),
  shoe: new THREE.SphereGeometry(0.09, 6, 4),
  torso: new THREE.CylinderGeometry(0.25, 0.31, 0.62, 8),
  apron: boxGeo(0.4, 0.44, 0.04),
  band: new THREE.CylinderGeometry(0.265, 0.265, 0.05, 8),
  button: new THREE.SphereGeometry(0.022, 5, 3),
  head: new THREE.IcosahedronGeometry(0.27, 1),
  eye: new THREE.SphereGeometry(0.034, 6, 4),
  blush: new THREE.CircleGeometry(0.045, 8),
  hatBand: new THREE.CylinderGeometry(0.22, 0.22, 0.14, 8),
  hatPuff: new THREE.IcosahedronGeometry(0.26, 1),
  cap: new THREE.SphereGeometry(0.26, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
  arm: new THREE.CylinderGeometry(0.065, 0.06, 0.4, 6),
  hand: new THREE.SphereGeometry(0.075, 6, 4),
  blade: boxGeo(0.02, 0.05, 0.24),
  handle: boxGeo(0.03, 0.03, 0.1),
  stick: new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5),
  bowl: new THREE.SphereGeometry(0.05, 6, 3, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
  card: boxGeo(0.2, 0.26, 0.012),
  plate: new THREE.CylinderGeometry(0.2, 0.15, 0.03, 10),
  food: new THREE.IcosahedronGeometry(0.1, 0),
  mug: new THREE.CylinderGeometry(0.055, 0.05, 0.11, 8),
  coffee: new THREE.CircleGeometry(0.048, 8),
  bellBase: new THREE.CylinderGeometry(0.1, 0.11, 0.025, 8),
  bellDome: new THREE.SphereGeometry(0.085, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
};

/** One material for every cook and prop: the palette colours live in the vertices. */
const bodyMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.85,
  metalness: 0,
});

function piece(
  geometry: THREE.BufferGeometry,
  color: THREE.ColorRepresentation,
  [x, y, z]: readonly [number, number, number] = [0, 0, 0],
  [sx, sy, sz]: readonly [number, number, number] = [1, 1, 1],
  [rx, ry]: readonly [number, number] = [0, 0],
): Piece {
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)),
    new THREE.Vector3(sx, sy, sz),
  );
  return { geometry, color, matrix };
}

const bakedCache = new Map<string, THREE.BufferGeometry>();

/** Merged geometry, built once per key and shared by every cook. */
function baked(key: string, pieces: () => Piece[]): THREE.BufferGeometry {
  let g = bakedCache.get(key);
  if (!g) bakedCache.set(key, (g = mergePieces(pieces())));
  return g;
}

/** Joints, at rest, in metres from the feet. Their order is the bone index in the geometry. */
type Joint = 'body' | 'head' | 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg';
const JOINTS: Record<Joint, readonly [number, number, number]> = {
  body: [0, 0, 0],
  head: [0, 1.25, 0],
  rightArm: [-0.33, 0.97, 0],
  leftArm: [0.33, 0.97, 0],
  rightLeg: [-0.12, 0.4, 0],
  leftLeg: [0.12, 0.4, 0],
};
const JOINT_NAMES = Object.keys(JOINTS) as Joint[];

/** Every rigid part of a cook, each placed relative to its joint. */
function parts(apron: THREE.ColorRepresentation, commis: boolean): Record<Joint, Piece[]> {
  const leg = () => [
    piece(geo.leg, palette.trousers, [0, -0.2, 0]),
    piece(geo.shoe, palette.trousers, [0, -0.38, 0.04], [1, 0.6, 1.3]),
  ];
  const arm = () => [
    piece(geo.arm, palette.jacket, [0, -0.2, 0]),
    piece(geo.hand, palette.skin, [0, -0.42, 0]),
  ];
  const buttons = (
    [
      [-0.08, 0.93],
      [0.08, 0.93],
      [-0.08, 0.86],
      [0.08, 0.86],
    ] as const
  ).map(([x, y]) => piece(geo.button, palette.trousers, [x, y, 0.245]));
  // The face is on the +z side.
  const face = [-1, 1].flatMap((s) => [
    piece(geo.eye, palette.eye, [s * 0.09, 0.02, 0.235], [1, 1.3, 0.6]),
    piece(geo.blush, palette.blush, [s * 0.16, -0.06, 0.225], [1, 1, 1], [0, s * 0.55]),
  ]);
  const hat = commis
    ? [piece(geo.cap, palette.hat, [0, 0.1, 0], [1.02, 0.7, 1.02])]
    : [
        piece(geo.hatBand, palette.hat, [0, 0.26, 0]),
        piece(geo.hatPuff, palette.hat, [0, 0.46, 0], [1, 0.85, 1]),
      ];
  return {
    body: [
      piece(geo.torso, palette.jacket, [0, 0.7, 0]),
      ...buttons,
      piece(geo.apron, apron, [0, 0.6, 0.27]),
      piece(geo.band, apron, [0, 0.8, 0]),
    ],
    head: [piece(geo.head, palette.skin), ...face, ...hat],
    rightArm: arm(),
    leftArm: arm(),
    rightLeg: leg(),
    leftLeg: leg(),
  };
}

/** The whole cook as one skinned geometry: one draw call, whatever the number of parts. */
function cookGeometry(apron: THREE.ColorRepresentation, commis: boolean): THREE.BufferGeometry {
  const key = `${commis ? 'commis' : 'chef'}-${new THREE.Color(apron).getHexString()}`;
  return baked(key, () => {
    const byJoint = parts(apron, commis);
    return JOINT_NAMES.flatMap((name, bone) => {
      const rest = new THREE.Matrix4().makeTranslation(...JOINTS[name]);
      return byJoint[name].map((p) => ({ ...p, bone, matrix: rest.clone().multiply(p.matrix) }));
    });
  });
}

export class CookFigure {
  readonly root = new THREE.Group();
  private readonly joints: Record<Joint, THREE.Bone>;
  private readonly skeleton: THREE.Skeleton;
  private readonly props = new Map<PropName, THREE.Object3D>();
  private readonly bellDome: THREE.Object3D;
  private current: PropName | null = null;
  /** Limb angles shown now; they blend towards each frame's target so poses never snap. */
  private readonly limbs: Limbs = { ...REST };

  constructor(
    apron: THREE.ColorRepresentation,
    readonly commis = false,
  ) {
    const bones = JOINT_NAMES.map((name) => {
      const bone = new THREE.Bone();
      bone.position.set(...JOINTS[name]);
      return bone;
    });
    this.joints = Object.fromEntries(JOINT_NAMES.map((n, i) => [n, bones[i]!])) as Record<
      Joint,
      THREE.Bone
    >;
    // Head and arms bob with the body; the legs stay on the floor.
    const { body, head, rightArm, leftArm, rightLeg, leftLeg } = this.joints;
    body.add(head, rightArm, leftArm);
    this.root.add(body, rightLeg, leftLeg);

    const skin = new THREE.SkinnedMesh(cookGeometry(apron, commis), bodyMat);
    skin.castShadow = true;
    skin.receiveShadow = true;
    // Room for raised arms and steps: the limits are only computed for the rest pose.
    skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.4);
    this.root.add(skin);
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(bones);
    skin.bind(this.skeleton);

    this.buildProps();
    this.bellDome = this.props.get('bell')!.children[1]!;
  }

  private buildProps(): void {
    const { body, rightArm } = this.joints;
    const add = (name: PropName, parent: THREE.Object3D, meshes: THREE.Mesh[]) => {
      const prop = new THREE.Group();
      prop.add(...meshes);
      prop.visible = false;
      parent.add(prop);
      this.props.set(name, prop);
      return prop;
    };
    const flat = -Math.PI / 2;

    // In the right hand.
    for (const [name, pieces] of [
      [
        'knife',
        () => [
          piece(geo.handle, palette.woodDark),
          piece(geo.blade, palette.steel, [0, -0.01, 0.16]),
        ],
      ],
      [
        'ladle',
        () => [
          piece(geo.stick, palette.steel, [0, -0.1, 0.05], [1, 1, 1], [0.4, 0]),
          piece(geo.bowl, palette.steel, [0, -0.27, 0.12]),
        ],
      ],
      [
        'spoon',
        () => [
          piece(geo.stick, palette.woodDark, [0, 0, 0.1], [1, 0.6, 1], [-flat, 0]),
          piece(geo.bowl, palette.woodDark, [0, 0, 0.22]),
        ],
      ],
      ['card', () => [piece(geo.card, palette.ticket, [0, 0, 0.1], [1, 1, 1], [-0.5, 0])]],
      [
        'mug',
        () => [
          piece(geo.mug, palette.mug, [0, 0, 0.06]),
          piece(geo.coffee, palette.coffee, [0, 0.056, 0.06], [1, 1, 1], [flat, 0]),
        ],
      ],
    ] as const) {
      add(name, rightArm, [
        mesh(
          baked(name, () => [...pieces()]),
          bodyMat,
        ),
      ]).position.y = -0.46;
    }

    // Held in front with both hands.
    const plate = baked('plate', () => [
      piece(geo.plate, palette.plate),
      piece(geo.food, palette.tomato, [-0.04, 0.07, 0]),
      piece(geo.food, palette.leaf, [0.07, 0.06, 0.03], [0.6, 0.6, 0.6]),
    ]);
    add('plate', body, [mesh(plate, bodyMat)]).position.set(0, 0.99, 0.42);

    // The bell sits on the pass in front of the cook, not in its hand.
    add('bell', this.root, [
      mesh(geo.bellBase, mat(palette.darkSteel), 0, 0.012, 0),
      mesh(geo.bellDome, mat(palette.brass, { roughness: 0.3 }), 0, 0.025, 0),
    ]).position.set(-0.3, COUNTER_HEIGHT, 0.7);
  }

  /** Show the prop for `motion` (none while walking, except a plate being carried). */
  setProp(motion: Motion, carrying: Carry): void {
    let want: PropName | null = motion === 'walk' ? carrying : (POSE_PROPS[motion] ?? null);
    // Idle extras keep the mug in hand.
    if ((motion === 'stretch' || motion === 'gaze') && carrying === 'mug') want = 'mug';
    // The pass bell only makes sense at chef scale.
    if (want === 'bell' && this.commis) want = null;
    if (want === this.current) return;
    if (this.current) this.props.get(this.current)!.visible = false;
    if (want) this.props.get(want)!.visible = true;
    this.current = want;
  }

  /**
   * Pose the limbs for `motion` at time `t`, blending from the current pose over `dt` seconds.
   * `dt` of 0 or less snaps straight to the pose (reduced motion, first frame).
   */
  animate(motion: Motion, t: number, waving: boolean, dt = 0): void {
    const target = limbsFor(motion, t, waving);
    if (motion === 'walk' && this.current === 'plate') {
      // Carrying the plate out in front with both hands.
      target.rightX = target.leftX = -1.45;
      target.rightZ = 0.15;
      target.leftZ = -0.15;
    }
    const l = dt > 0 ? blendInto(this.limbs, target, smoothing(BLEND_RATE, dt)) : target;
    if (l !== this.limbs) Object.assign(this.limbs, l);
    const { body, head, rightArm, leftArm, rightLeg, leftLeg } = this.joints;
    rightArm.rotation.set(l.rightX, 0, l.rightZ);
    leftArm.rotation.set(l.leftX, 0, l.leftZ);
    rightLeg.rotation.x = l.legSwing;
    leftLeg.rotation.x = -l.legSwing;
    body.position.y = l.bob;
    head.rotation.set(l.headX, 0, l.headZ);
    if (this.current === 'bell') {
      const c = t % BELL_PERIOD;
      this.bellDome.position.y = 0.025 - (c < 0.5 ? Math.abs(Math.sin(c * 4 * Math.PI)) * 0.01 : 0);
    }
  }

  dispose(): void {
    this.skeleton.dispose();
    this.root.removeFromParent();
  }
}
