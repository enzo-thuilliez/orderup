/**
 * A pose of the cook as plain numbers, so that any two can be blended. Metres and radians, for a
 * cook standing at the origin and facing +z. `scene/cook/rig.ts` turns it into bones. Pure.
 *
 * Hands are placed by where the palm goes, not by angles: `out` is away from the middle on that
 * hand's own side, so both hands read the same way.
 */

export interface HandPose {
  out: number;
  y: number;
  z: number;
  /** Where the fingers point, and where the palm looks: out, up, forward. */
  fingers: Vec;
  palm: Vec;
  /** 0: elbow down. 1: elbow out. */
  elbow: number;
  /** 1: the hand stays put while the body moves (on a board). 0: it follows the chest. */
  hold: number;
}

export type Vec = readonly [number, number, number];

export interface FootPose {
  out: number;
  /** Height of the ankle above its rest. */
  y: number;
  z: number;
  /** Toes down when positive. */
  pitch: number;
}

export interface Pose {
  /** The whole cook, feet included, moves closer to what it works on, and to its left. */
  step: number;
  side: number;
  hips: { x: number; y: number; z: number; pitch: number; yaw: number; roll: number };
  spine: { pitch: number; yaw: number; roll: number };
  head: { pitch: number; yaw: number; roll: number };
  /** Flatter and wider when positive, taller and thinner when negative. */
  squash: number;
  right: HandPose;
  left: HandPose;
  rightFoot: FootPose;
  leftFoot: FootPose;
}

/**
 * The model is drawn 1.75 m tall under its hat. In the kitchen a cook is a little bigger, so that
 * its elbows clear the counters.
 */
export const COOK_SCALE = 1.1;

/** Arms hanging at the sides, palms in. */
export const HANG: HandPose = {
  out: 0.39,
  y: 0.55,
  z: 0.05,
  fingers: [0.22, -1, 0.12],
  palm: [-1, -0.2, 0],
  elbow: 0.45,
  hold: 0,
};

export function standing(): Pose {
  return {
    step: 0,
    side: 0,
    hips: { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 },
    spine: { pitch: 0, yaw: 0, roll: 0 },
    head: { pitch: 0, yaw: 0, roll: 0 },
    squash: 0,
    right: { ...HANG },
    left: { ...HANG },
    rightFoot: { out: 0.115, y: 0, z: 0, pitch: 0 },
    leftFoot: { out: 0.115, y: 0, z: 0, pitch: 0 },
  };
}

/** Move `current` towards `target` in place, number by number. `alpha` picks a speed per part. */
export function blendPose(
  current: Pose,
  target: Pose,
  alpha: { body: number; head: number; hands: number; feet: number },
): void {
  // `step` and `side` are walked, not blended: see `logic/shuffle.ts`.
  blend(current.hips, target.hips, alpha.body);
  blend(current.spine, target.spine, alpha.body);
  current.squash += (target.squash - current.squash) * alpha.hands;
  blend(current.head, target.head, alpha.head);
  for (const side of ['right', 'left'] as const) {
    const c = current[side];
    const t = target[side];
    // A hand that stays put does so whatever the feet still have to walk.
    const across = (target.side - current.side) * (side === 'right' ? -1 : 1) * t.hold;
    const ahead = (target.step - current.step) * t.hold;
    c.out += (t.out + across - c.out) * alpha.hands;
    c.y += (t.y - c.y) * alpha.hands;
    c.z += (t.z + ahead - c.z) * alpha.hands;
    c.elbow += (t.elbow - c.elbow) * alpha.hands;
    c.hold += (t.hold - c.hold) * alpha.hands;
    // Directions are blended by the rig, as rotations.
    c.fingers = t.fingers;
    c.palm = t.palm;
  }
  blend(current.rightFoot, target.rightFoot, alpha.feet);
  blend(current.leftFoot, target.leftFoot, alpha.feet);
}

function blend<T extends object>(current: T, target: T, alpha: number): void {
  const c = current as Record<string, number>;
  const t = target as Record<string, number>;
  for (const k in t) c[k]! += (t[k]! - c[k]!) * alpha;
}
