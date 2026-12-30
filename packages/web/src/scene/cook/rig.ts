/**
 * The skeleton of one cook. `apply` turns a pose into bones: the body from its angles, arms and
 * legs from where the hands and the feet have to be (two-bone IK).
 */
import * as THREE from 'three';
import { bend } from '../../logic/ik';
import type { FootPose, HandPose, Pose, Vec } from '../../logic/pose';
import type { BoneRest } from './model';

const UP = new THREE.Vector3(0, 1, 0);

interface Limb {
  /** -1 for the right side of the cook, 1 for its left. */
  side: number;
  upper: THREE.Bone;
  lower: THREE.Bone;
  end: THREE.Bone;
  /** The first joint in its parent's axes. */
  root: THREE.Vector3;
  upperLength: number;
  lowerLength: number;
  /** Undoes the direction of the limb at rest. */
  restInverse: THREE.Quaternion;
}

interface Hand extends Limb {
  /** Middle of the palm from the wrist. */
  palm: THREE.Vector3;
  handRestInverse: THREE.Quaternion;
  /** Direction of the hand now, blended as a rotation. */
  turn: THREE.Quaternion;
}

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const target = new THREE.Vector3();
const from = new THREE.Vector3();
const pole = new THREE.Vector3();
const middle = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const euler = new THREE.Euler();
const basis = new THREE.Matrix4();

export class Rig {
  readonly bones: THREE.Bone[];
  readonly skeleton: THREE.Skeleton;
  private readonly byName = new Map<string, THREE.Bone>();
  private readonly rest = new Map<string, THREE.Vector3>();
  private readonly right: Hand;
  private readonly left: Hand;
  private readonly rightLeg: Limb;
  private readonly leftLeg: Limb;
  /** The chest and the hips in the axes of the cook. */
  private readonly chest = new THREE.Matrix4();
  private readonly hips = new THREE.Matrix4();
  private readonly chestTurn = new THREE.Quaternion();
  private readonly hipsTurn = new THREE.Quaternion();
  /** Extra lean towards something out of reach, eased by the caller's blending. */
  private lean = 0;
  /** The squash of the root bone, undone for the hands that hold something. */
  private wide = 1;
  private high = 1;

  constructor(bones: readonly BoneRest[]) {
    this.bones = bones.map(({ name, parent, at }) => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.copy(at);
      if (parent >= 0) bone.position.sub(bones[parent]!.at);
      // Bones only move when `apply` says so.
      bone.matrixAutoUpdate = false;
      bone.updateMatrix();
      this.byName.set(name, bone);
      this.rest.set(name, bone.position.clone());
      return bone;
    });
    bones.forEach(({ parent }, i) => {
      if (parent >= 0) this.bones[parent]!.add(this.bones[i]!);
    });
    this.skeleton = new THREE.Skeleton(
      this.bones,
      bones.map(({ at }) => new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z)),
    );
    const at = new Map(bones.map((b) => [b.name, b.at]));
    this.right = this.hand(-1, 'R', at);
    this.left = this.hand(1, 'L', at);
    this.rightLeg = this.leg(-1, 'R');
    this.leftLeg = this.leg(1, 'L');
  }

  get root(): THREE.Bone {
    return this.bone('root');
  }

  bone(name: string): THREE.Bone {
    const bone = this.byName.get(name);
    if (!bone) throw new Error(`the cook has no bone ${name}`);
    return bone;
  }

  /** Where a bone is at rest, from its parent. */
  restOf(name: string): THREE.Vector3 {
    return this.rest.get(name)!;
  }

  /** `turn` (0 to 1) is how far the hands go towards their new direction. */
  apply(pose: Pose, turn: number): void {
    const root = this.root;
    root.position.set(pose.side, 0, pose.step);
    this.wide = 1 + pose.squash * 0.55;
    this.high = 1 - pose.squash;
    root.scale.set(this.wide, this.high, this.wide);
    root.updateMatrix();

    this.body(pose);
    const excess = Math.max(
      this.missing(pose.right, this.right),
      this.missing(pose.left, this.left),
    );
    const lean = Math.min(0.55, excess * 2.2);
    this.lean += (lean - this.lean) * turn;
    if (this.lean > 0.002) this.body(pose);

    this.reach(pose.right, this.right, turn);
    this.reach(pose.left, this.left, turn);
    this.stand(pose.rightFoot, this.rightLeg);
    this.stand(pose.leftFoot, this.leftLeg);
  }

  /** Where a tool of the kitchen is in a hand: tools are drawn in the axes of a hand at rest. */
  toolAt(side: 'right' | 'left', world: THREE.Matrix4, out: THREE.Matrix4): THREE.Matrix4 {
    out.makeTranslation(this[side].palm);
    for (let o: THREE.Object3D | null = this[side].end; o && o !== this.root.parent; o = o.parent) {
      out.premultiply(o.matrix);
    }
    out.premultiply(world).decompose(v1, q1, v2);
    return out.compose(v1, q1, v2.set(1, 1, 1));
  }

  /** Middle of a palm, in the axes of the cook. */
  palmAt(side: 'right' | 'left', out: THREE.Vector3): THREE.Vector3 {
    const hand = this[side];
    out.copy(hand.palm);
    for (let o: THREE.Object3D | null = hand.end; o && o !== this.root.parent; o = o.parent) {
      out.applyMatrix4(o.matrix);
    }
    return out;
  }

  private body(pose: Pose): void {
    const { hips, spine, head } = pose;
    const lean = this.lean;
    const h = this.bone('hips');
    h.position.copy(this.restOf('hips')).add(v1.set(hips.x, hips.y, hips.z - lean * 0.1));
    h.quaternion.setFromEuler(euler.set(hips.pitch + lean * 0.25, hips.yaw, hips.roll, 'YXZ'));
    h.updateMatrix();
    // Half of the bend in the belly, half in the chest: a curve, not a hinge.
    const s = this.bone('spine');
    const c = this.bone('chest');
    euler.set(spine.pitch * 0.5 + lean * 0.4, spine.yaw * 0.5, spine.roll * 0.5, 'YXZ');
    s.quaternion.setFromEuler(euler);
    s.updateMatrix();
    c.quaternion.copy(s.quaternion);
    c.updateMatrix();
    const k = this.bone('head');
    // The head looks where it is told, whatever the back does.
    const back = hips.pitch + spine.pitch + lean * 1.05;
    k.quaternion.setFromEuler(
      euler.set(
        head.pitch - back * 0.8,
        head.yaw - (hips.yaw + spine.yaw) * 0.6,
        head.roll - (hips.roll + spine.roll) * 0.6,
        'YXZ',
      ),
    );
    k.updateMatrix();
    this.hips.copy(h.matrix);
    this.chest.copy(h.matrix).multiply(s.matrix).multiply(c.matrix);
    this.hipsTurn.copy(h.quaternion);
    this.chestTurn.copy(h.quaternion).multiply(s.quaternion).multiply(c.quaternion);
  }

  /** Palm target in the axes of the root bone. */
  private aim(hand: HandPose, limb: Hand, out: THREE.Vector3): THREE.Vector3 {
    out.set(limb.side * hand.out, hand.y, hand.z);
    if (hand.hold > 0) {
      v2.set(out.x / this.wide, out.y / this.high, out.z / this.wide);
      out.lerp(v2, hand.hold);
    }
    if (hand.hold < 1) {
      // As if the hand hung from the chest: undo the chest at rest, apply the chest now.
      v2.copy(out).sub(CHEST_REST).applyMatrix4(this.chest);
      out.lerp(v2, 1 - hand.hold);
    }
    return out;
  }

  /** How much an arm is too short for its target. */
  private missing(hand: HandPose, limb: Hand): number {
    if (hand.hold < 0.5) return 0;
    this.aim(hand, limb, target);
    from.copy(limb.root).applyMatrix4(this.chest);
    const length = limb.upperLength + limb.lowerLength + 0.05;
    // Without the lean of the last frame, or the two would chase each other.
    return Math.max(0, target.distanceTo(from) + this.lean * 0.33 - length) * hand.hold;
  }

  private reach(hand: HandPose, limb: Hand, turn: number): void {
    const { side } = limb;
    this.aim(hand, limb, target);
    from.copy(limb.root).applyMatrix4(this.chest);

    // The hand first: the arm has to end at its wrist.
    fromFingers(hand.fingers, hand.palm, side, q1).multiply(limb.handRestInverse);
    if (hand.hold < 1) q1.premultiply(q2.copy(this.chestTurn).slerp(NONE, hand.hold));
    limb.turn.slerp(q1, turn);
    target.sub(v1.copy(limb.palm).applyQuaternion(limb.turn));

    // The shoulder gives a little before the arm is straight.
    const length = limb.upperLength + limb.lowerLength;
    const far = target.distanceTo(from);
    const give = Math.min(0.045, Math.max(0, far - length * 0.94));
    from.addScaledVector(v1.copy(target).sub(from).normalize(), give);

    pole.set(side * (0.25 + hand.elbow * 0.9), -0.75 + hand.elbow * 0.45, -0.5);
    pole.applyQuaternion(this.chestTurn);
    this.solve(limb, from, target, pole);

    // `solve` works in the axes of the root: back to those of the parents.
    q3.copy(this.chestTurn).invert();
    limb.upper.position.copy(from).applyMatrix4(basis.copy(this.chest).invert());
    limb.upper.quaternion.copy(q1).premultiply(q3);
    limb.lower.quaternion.copy(q1).invert().multiply(q2);
    limb.end.quaternion.copy(q2).invert().multiply(limb.turn);
    for (const bone of [limb.upper, limb.lower, limb.end]) bone.updateMatrix();
  }

  private stand(foot: FootPose, limb: Limb): void {
    const { side } = limb;
    from.copy(limb.root).applyMatrix4(this.hips);
    target.set(side * foot.out, ANKLE + foot.y, foot.z);
    pole.set(side * 0.22, 0, 1).applyQuaternion(this.hipsTurn);
    this.solve(limb, from, target, pole);
    q3.copy(this.hipsTurn).invert();
    limb.upper.quaternion.copy(q1).premultiply(q3);
    limb.lower.quaternion.copy(q1).invert().multiply(q2);
    limb.end.quaternion.setFromEuler(euler.set(foot.pitch, side * 0.12, 0, 'YXZ'));
    limb.end.quaternion.premultiply(q3.copy(q2).invert());
    for (const bone of [limb.upper, limb.lower, limb.end]) bone.updateMatrix();
  }

  /** Leaves the rotation of the upper bone in `q1` and of the lower one in `q2`. */
  private solve(limb: Limb, a: THREE.Vector3, b: THREE.Vector3, towards: THREE.Vector3): void {
    const line = v1.copy(b).sub(a);
    const { along, off, reach } = bend(limb.upperLength, limb.lowerLength, line.length());
    line.normalize();
    const out = v2.copy(towards).addScaledVector(line, -towards.dot(line)).normalize();
    middle.copy(a).addScaledVector(line, along).addScaledVector(out, off);
    const end = v3.copy(a).addScaledVector(line, reach);
    // Straight or bent, both bones turn around the same axis.
    const upper = towards.copy(middle).sub(a).normalize();
    const side = line.cross(out).normalize();
    const lower = end.sub(middle).normalize();
    fromAxes(upper, side, q1).multiply(limb.restInverse);
    fromAxes(lower, side, q2).multiply(limb.restInverse);
  }

  private hand(side: number, letter: string, at: Map<string, THREE.Vector3>): Hand {
    const wrist = at.get(`hand${letter}`)!;
    const tool = at.get(side < 0 ? 'knife' : 'tray')!;
    // At rest the arm points sideways and its elbow looks back.
    const line = new THREE.Vector3(side, 0, 0);
    const back = new THREE.Vector3(0, 0, -1);
    return {
      ...this.limb(side, `arm${letter}`, `fore${letter}`, `hand${letter}`),
      restInverse: fromAxes(line, line.clone().cross(back), new THREE.Quaternion()).invert(),
      palm: tool.clone().sub(wrist),
      handRestInverse: fromFingers([1, 0, 0], [0, -1, 0], side, new THREE.Quaternion()).invert(),
      turn: new THREE.Quaternion(),
    };
  }

  private leg(side: number, letter: string): Limb {
    const line = new THREE.Vector3(0, -1, 0);
    const front = new THREE.Vector3(0, 0, 1);
    return {
      ...this.limb(side, `leg${letter}`, `shin${letter}`, `foot${letter}`),
      restInverse: fromAxes(line, line.clone().cross(front), new THREE.Quaternion()).invert(),
    };
  }

  private limb(side: number, upper: string, lower: string, end: string): Omit<Limb, 'restInverse'> {
    return {
      side,
      upper: this.bone(upper),
      lower: this.bone(lower),
      end: this.bone(end),
      root: this.restOf(upper).clone(),
      upperLength: this.restOf(lower).length(),
      lowerLength: this.restOf(end).length(),
    };
  }
}

const NONE = new THREE.Quaternion();
/** Rest of the chest and of the ankles, see assets/blender/cook/rig.py. */
const CHEST_REST = new THREE.Vector3(0, 0.82, 0);
const ANKLE = 0.09;

/** The rotation whose x is `along` and whose z is `side`, both of length one. */
function fromAxes(along: THREE.Vector3, side: THREE.Vector3, out: THREE.Quaternion) {
  const y = new THREE.Vector3().crossVectors(side, along);
  return out.setFromRotationMatrix(basis.makeBasis(along, y, side));
}

const fingersNow = new THREE.Vector3();
const palmNow = new THREE.Vector3();
const across = new THREE.Vector3();

function fromFingers(fingers: Vec, palm: Vec, side: number, out: THREE.Quaternion) {
  fingersNow.set(side * fingers[0], fingers[1], fingers[2]).normalize();
  palmNow.set(side * palm[0], palm[1], palm[2]);
  palmNow.addScaledVector(fingersNow, -palmNow.dot(fingersNow));
  if (palmNow.lengthSq() < 1e-6) palmNow.copy(UP).cross(fingersNow);
  palmNow.normalize();
  across.crossVectors(fingersNow, palmNow);
  return out.setFromRotationMatrix(basis.makeBasis(fingersNow, palmNow, across));
}
