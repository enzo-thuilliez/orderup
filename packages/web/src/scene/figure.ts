/**
 * One cook in the scene. `animate` plays an act (`logic/motions.ts`) and blends into it from
 * whatever the cook was doing; `reach`, `lookAt` and `squish` add what the kitchen asks for.
 * The caller decides where the cook stands and what it does.
 */
import * as THREE from 'three';
import { popScale, smoothing } from '../logic/anim';
import { blink, FACES, glance, type Face, type Mood } from '../logic/face';
import type { Look } from '../logic/look';
import {
  play,
  STILL,
  type Act,
  type Carry,
  type HeldProp,
  type Placed,
  type Played,
} from '../logic/motions';
import type { Bench, P } from '../logic/bench';
import { blendPose, standing, type FootPose, type Pose } from '../logic/pose';
import { shuffle, type Shuffle } from '../logic/shuffle';
import { stepSpring, type Spring } from '../logic/spring';
import { TOOLS, type Work } from '../logic/work';
import { bonesOf, type HeldProps } from './cook/heldProps';
import type { Handling } from './kitchen';
import type { CookModel } from './cook/model';
import { Rig } from './cook/rig';

export type { Act };

/** How fast each part goes to a new pose (1/s): the body leads, the head and the hands follow. */
const RATES = { body: 9, head: 7, hands: 12, feet: 18 };
/** Loops that need crisp hands: the knife has to stop on the board. */
const CRISP = { body: 14, head: 9, hands: 30, feet: 30 };
/** Seconds spent blending into a new act before the crisp rates take over. */
const BLEND = 0.28;
const FACE_RATE = 20;
const PROP_IN = 0.24;
const PROP_OUT = 0.1;
/** Seconds in which the hands close on what they hold, just before it moves. */
const LOCK = 0.12;
/** Metres from where the feet have to be when the hands may start. */
const NEAR = 0.1;

export interface Frame {
  /** Seconds, on this cook's own clock. */
  t: number;
  /** Seconds since the last frame. 0 snaps to the pose. */
  dt: number;
  /** Seconds into the act, when it has to start at a given moment. */
  since?: number;
  /** Ground speed in metres per second. */
  speed?: number;
  carry?: Carry;
  /** Overrides the face of the act. */
  mood?: Mood | null;
  /** 0 to 1: how much it bends to keep its hat under a door. */
  duck?: number;
  /** The station it works at, and how far it is with its tool there (`logic/work.ts`). */
  bench?: Bench | null;
  work?: Work | null;
  /** Hold one good pose (prefers-reduced-motion). */
  still?: boolean;
}

/** Acts that have a beginning and an end. */
const ONCE: ReadonlySet<Act> = new Set<Act>([
  'serve',
  'cheer',
  'wave',
  'bow',
  'thumbs',
  'give',
  'take',
  'ticket',
]);

interface Shown {
  /** 0 to 1. */
  size: number;
  placed: Placed;
  wanted: boolean;
  age: number;
}

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const quaternion = new THREE.Quaternion();
const euler = new THREE.Euler();
const inverse = new THREE.Matrix4();
const tool = new THREE.Matrix4();

export class CookFigure {
  readonly root = new THREE.Group();
  private rig: Rig | null = null;
  private skin: THREE.SkinnedMesh | null = null;
  private model: CookModel | null = null;
  private readonly pose: Pose = standing();
  private readonly face: Face = { ...FACES.calm };
  private readonly shown = new Map<HeldProp, Shown>();
  private played: Played | null = null;
  private act: Act | null = null;
  private actAge = 0;
  private mood: Mood | null = null;
  /** Hands sent to a point of the world, and how much of the way they are. */
  private readonly reaching = {
    right: { at: new THREE.Vector3(), on: false, weight: 0 },
    left: { at: new THREE.Vector3(), on: false, weight: 0 },
  };
  private readonly gaze = { x: 0, y: 0 };
  private readonly looking = { at: new THREE.Vector3(), on: false, weight: 0, yaw: 0, pitch: 0 };
  private readonly trail = { hat: trail(), cloth: trail() };
  private hop: Spring = { x: 0, v: 0 };
  private feet: Shuffle = { side: 0, step: 0, beat: 0, moving: false };
  /** The feet are where the act wants them, or nearly. */
  private there = true;
  private stillKey = '';
  private duck = 0;
  private walked = 0;
  private light: boolean;

  constructor(
    readonly look: Look,
    readonly commis = false,
    private readonly seed = 0,
  ) {
    this.light = commis;
  }

  /** The model comes from the network: until then the cook is there but can't be seen. */
  dress(model: CookModel): void {
    if (this.model) return;
    this.model = model;
    const rig = (this.rig = new Rig(model.bones));
    const skin = new THREE.SkinnedMesh(model.geometry(this.look, this.light), model.material);
    skin.castShadow = true;
    skin.receiveShadow = true;
    // Room for raised arms, a hop and a step along the counter: the bones never go past it.
    skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0.1), 1.9);
    skin.raycast = (raycaster, hits) => pickCapsule(skin, this.pose, raycaster, hits);
    skin.bind(rig.skeleton, new THREE.Matrix4());
    this.root.add(rig.root, skin);
    this.skin = skin;
    this.stillKey = '';
  }

  /** The light body has a third of the triangles, and moves the same (`logic/detail.ts`). */
  setLight(light: boolean): void {
    if (light === this.light) return;
    if (this.model && this.skin) {
      this.skin.geometry = this.model.geometry(this.look, light);
      this.model.release(this.look, this.light);
    }
    this.light = light;
  }

  get isLight(): boolean {
    return this.light;
  }

  /** Top of the hat, from the feet, before `root.scale`. Labels go above. */
  get top(): number {
    return this.model?.top(this.look) ?? 2;
  }

  /** Move a hand to a point of the world, over what the act does with it. `null` lets it go. */
  reach(side: 'right' | 'left', point: THREE.Vector3 | null): void {
    const r = this.reaching[side];
    r.on = point !== null;
    if (point) r.at.copy(point);
  }

  /** The feet are where its work wants them: the hands can start. */
  get inPlace(): boolean {
    return this.there;
  }

  /** How far it stands from `root`, to its left: a cook at work walks along its counter. */
  get aside(): number {
    return this.pose.side;
  }

  /** Where its feet are in the kitchen, for a cook at work along its counter. */
  get standsAt(): { x: number; z: number } {
    const { position, rotation, scale } = this.root;
    const [side, step] = [this.pose.side * scale.x, this.pose.step * scale.x];
    const [s, c] = [Math.sin(rotation.y), Math.cos(rotation.y)];
    return { x: position.x + side * c + step * s, z: position.z + step * c - side * s };
  }

  /** Where a palm is in the world. */
  handAt(side: 'right' | 'left'): THREE.Vector3 {
    const at = new THREE.Vector3();
    if (!this.rig) return at;
    this.root.updateWorldMatrix(true, false);
    return this.rig.palmAt(side, at).applyMatrix4(this.root.matrixWorld);
  }

  /** Turn the head and the eyes to a point of the world. `null` goes back to the work. */
  lookAt(point: THREE.Vector3 | null): void {
    this.looking.on = point !== null;
    if (point) this.looking.at.copy(point);
  }

  /** A little bounce, for a click. */
  squish(): void {
    this.hop.v = 1.6;
  }

  animate(act: Act, frame: Frame): void {
    const { rig } = this;
    const { dt, still = false } = frame;
    if (act !== this.act) {
      this.act = act;
      this.actAge = 0;
    } else this.actAge += dt;
    if (!rig) return;
    if (still) {
      const key = `${act}:${frame.carry}:${this.reaching.right.on}:${this.reaching.left.on}`;
      if (key === this.stillKey && !this.looking.on && !this.reaching.right.on) return;
      this.stillKey = key;
    } else this.stillKey = '';

    const speed = Math.max(0.3, (frame.speed ?? 2.3) / (this.root.scale.x || 1));
    // Counted in metres, so that a change of speed doesn't make the feet jump.
    this.walked += speed * dt;
    const t = act === 'walk' ? this.walked / speed : frame.t;
    const { bench = null, work = null } = frame;
    const since = work ? Math.max(0, work.clock) : frame.since;
    const played = play(act, {
      t: still ? (STILL[act] ?? 0) : (since ?? (ONCE.has(act) ? this.actAge : t)),
      bench: work ? bench : null,
      speed,
      carry: frame.carry ?? null,
    });
    this.played = played;
    if (frame.mood) played.mood = frame.mood;
    this.duck = still ? 0 : (frame.duck ?? 0);
    played.pose.spine.pitch += this.duck * 0.3;
    played.pose.head.pitch += this.duck * 0.32;
    played.pose.hips.y -= this.duck * 0.05;

    // Into a new act at an easy pace, then on the beat.
    const k = dt > 0 ? Math.min(1, this.actAge / BLEND) : 1;
    const rate = (part: keyof typeof RATES) =>
      dt > 0 ? smoothing(RATES[part] + (CRISP[part] - RATES[part]) * k * k, dt) : 1;
    const alpha = {
      body: rate('body'),
      head: rate('head'),
      hands: rate('hands'),
      feet: rate('feet'),
    };
    if (bench && work) this.reachTools(played.pose, bench, work);
    this.reachWorld(played.pose, dt);
    // On a handle the hands keep up with it: from there on nothing may lag.
    if (work && work.act && dt > 0) {
      const lag = TOOLS[act] ? BLEND : 0;
      const locked = Math.min(1, Math.max(0, (work.clock - lag) / LOCK + 1));
      alpha.hands += (1 - alpha.hands) * locked;
    }
    const { side, step } = played.pose;
    const walk = shuffle(this.feet, side, step, act === 'walk', dt);
    this.there = Math.hypot(side - this.pose.side, step - this.pose.step) < NEAR;
    [this.pose.side, this.pose.step] = [this.feet.side, this.feet.step];
    blendPose(this.pose, played.pose, alpha);
    const bounce = dt > 0 ? stepSpring(this.hop, 0, 3.2, 0.32, dt) : (this.hop.x = 0);
    const squash = this.pose.squash;
    this.pose.squash += bounce;
    this.lookWorld(dt);
    const { rightFoot, leftFoot } = this.pose;
    this.pose.rightFoot = plus(rightFoot, -walk.right.x, walk.right.y, walk.right.z);
    this.pose.leftFoot = plus(leftFoot, walk.left.x, walk.left.y, walk.left.z);
    rig.apply(this.pose, alpha.hands);
    this.pose.rightFoot = rightFoot;
    this.pose.leftFoot = leftFoot;
    this.pose.squash = squash;

    this.drawFace(played, frame.t, dt, still);
    this.root.updateWorldMatrix(false, false);
    this.follow(dt);
    this.moveProps(dt);
  }

  /** Add what this cook holds to the kitchen's props. After `animate`, once the root is placed. */
  drawProps(held: HeldProps): void {
    const { model, rig } = this;
    if (!model || !rig || this.root.scale.x < 0.01) return;
    for (const [kind, s] of this.shown) {
      if (s.size < 0.01) continue;
      for (const name of bonesOf(model, kind)) {
        const bone = rig.bone(name);
        bone.updateWorldMatrix(true, false);
        held.add(name, bone.matrixWorld);
      }
    }
  }

  /** Tell the kitchen what the hands do to it. After `animate`, on every frame. */
  handle(hands: Handling, station: number, work: Work | null): void {
    const { rig, played } = this;
    if (!rig || !played) return;
    if (played.drive && (!work || work.clock >= 0)) {
      hands.drive(played.drive.action, played.drive.since, station);
    }
    if (!work) return;
    this.root.updateWorldMatrix(true, false);
    for (const side of ['right', 'left'] as const) {
      const grip = work[side];
      if (!grip || grip.weight === 0) continue;
      rig.toolAt(side, this.root.matrixWorld, tool);
      hands.hold(grip.tool, station, tool, grip.weight);
    }
  }

  dispose(): void {
    this.rig?.skeleton.dispose();
    if (this.model) this.model.release(this.look, this.light);
    this.model = null;
    this.rig = null;
    this.skin?.removeFromParent();
    this.root.removeFromParent();
  }

  /** The hands go where their tools lie, to take them or to put them back. */
  private reachTools(pose: Pose, bench: Bench, work: Work): void {
    for (const side of ['right', 'left'] as const) {
      const grip = work[side];
      if (!grip?.going) continue;
      const at: P = bench.tool(grip.tool);
      const s = side === 'right' ? -1 : 1;
      // Out of reach: a step along the counter.
      const shoulder = pose.side + s * 0.2;
      pose.side += Math.max(0, Math.abs(at.x - shoulder) - 0.22) * Math.sign(at.x - shoulder);
      Object.assign(pose[side], {
        out: s * (at.x - pose.side),
        y: at.y,
        z: at.z - pose.step,
        fingers: [-0.15, grip.tool === 'dish' ? 0.05 : -0.1, 1],
        palm: grip.tool === 'dish' ? [-0.3, 1, 0] : [0, -1, 0],
        elbow: 0.6,
        hold: 1,
      });
    }
  }

  /** Bring targets of the world into the pose, where the rig can reach for them. */
  private reachWorld(pose: Pose, dt: number): void {
    for (const side of ['right', 'left'] as const) {
      const r = this.reaching[side];
      r.weight += ((r.on ? 1 : 0) - r.weight) * (dt > 0 ? smoothing(9, dt) : 1);
      if (r.weight < 0.01) continue;
      this.root.updateWorldMatrix(true, false);
      const p = tmp.copy(r.at).applyMatrix4(inverse.copy(this.root.matrixWorld).invert());
      const h = pose[side];
      const w = r.weight;
      const holding = h.hold > 0.5 || this.gripping(side);
      p.x -= pose.side;
      h.out += ((side === 'right' ? -p.x : p.x) - h.out) * w;
      h.y += (p.y - h.y) * w;
      h.z += (p.z - pose.step - h.z) * w;
      h.hold += (1 - h.hold) * w;
      // A hand that holds something keeps it upright.
      if (w > 0.4 && !holding) {
        const flat = Math.hypot(p.x, p.z) || 1;
        const out = (side === 'right' ? -p.x : p.x) / flat;
        h.fingers = [out * 0.6, (p.y - 0.95) * 0.8, p.z / flat];
        h.palm = [0, -1, 0];
        h.elbow = 0.6;
      }
    }
  }

  private gripping(side: 'right' | 'left'): boolean {
    return side === 'right' && this.played?.props.mug !== undefined;
  }

  private lookWorld(dt: number): void {
    const l = this.looking;
    l.weight += ((l.on ? 1 : 0) - l.weight) * (dt > 0 ? smoothing(6, dt) : 1);
    if (l.weight < 0.01) {
      l.yaw = l.pitch = 0;
      return;
    }
    this.root.updateWorldMatrix(true, false);
    const p = tmp.copy(l.at).applyMatrix4(inverse.copy(this.root.matrixWorld).invert());
    p.x -= this.pose.side;
    p.z -= this.pose.step;
    // Someone behind: look over the shoulder, not through the back of the head.
    const yaw = Math.max(-1.25, Math.min(1.25, Math.atan2(p.x, p.z)));
    const pitch = Math.max(-0.5, Math.min(0.45, -Math.atan2(p.y - 1.38, Math.hypot(p.x, p.z))));
    const a = dt > 0 ? smoothing(10, dt) : 1;
    l.yaw += (yaw - l.yaw) * a;
    l.pitch += (pitch - l.pitch) * a;
  }

  private drawFace(
    { mood, eyes }: Pick<Played, 'mood' | 'eyes'>,
    t: number,
    dt: number,
    still: boolean,
  ): void {
    const rig = this.rig!;
    const want = FACES[mood];
    const changed = this.mood !== mood;
    this.mood = mood;
    const a = dt > 0 ? smoothing(FACE_RATE, dt) : 1;
    const f = this.face;
    for (const key of Object.keys(want) as (keyof Face)[]) f[key] += (want[key] - f[key]) * a;
    const l = this.looking;

    const head = rig.bone('head');
    if (l.weight >= 0.01) {
      // Most of the turn is the head's, the eyes do the rest.
      const w = l.weight;
      euler.setFromQuaternion(head.quaternion, 'YXZ');
      euler.y += (l.yaw * 0.72 - euler.y) * w;
      euler.x += (l.pitch * 0.7 - euler.x) * w;
      head.quaternion.setFromEuler(euler);
      head.updateMatrix();
    }
    const wander = eyes ?? (still || changed ? { x: 0, y: 0 } : glance(this.seed, t));
    const x = wander.x * (1 - l.weight) + l.yaw * 0.7 * l.weight;
    const y = wander.y * (1 - l.weight) - l.pitch * 0.9 * l.weight;
    this.gaze.x += (x - this.gaze.x) * a;
    this.gaze.y += (y - this.gaze.y) * a;
    const lid = still ? 1 : blink(this.seed, t);

    for (const [side, letter] of [
      [-1, 'R'],
      [1, 'L'],
    ] as const) {
      const eye = rig.bone(`eye${letter}`);
      const dx = this.gaze.x * 0.02;
      // Along the curve of the face.
      eye.position.copy(rig.restOf(`eye${letter}`));
      eye.position.x += dx;
      eye.position.y += this.gaze.y * 0.018;
      eye.position.z -= dx * side * 0.42;
      const open = shownSize(f.eye);
      eye.scale.set(open * (1.12 - lid * 0.12), open * f.eye * Math.max(0.1, lid), open);
      eye.updateMatrix();
      resize(rig.bone(`arc${letter}`), shownSize(f.arc));
      resize(rig.bone(`sleep${letter}`), shownSize(f.sleep));
      resize(rig.bone(`wince${letter}`), shownSize(f.wince));
      const brow = rig.bone(`brow${letter}`);
      brow.position.copy(rig.restOf(`brow${letter}`));
      brow.position.y += f.brow + (1 - lid) * -0.008 + this.gaze.y * 0.008;
      brow.rotation.z = -side * f.worry;
      brow.updateMatrix();
    }
    const size = shownSize(f.smile > 0.1 ? 1 : 0) * f.smile;
    resize(rig.bone('smile'), size);
    for (const name of ['frown', 'grin', 'oh', 'wobble', 'tongue'] as const) {
      resize(rig.bone(name), shownSize(f[name]));
    }
  }

  /** The hat, the scarf and the apron arrive a little later than the cook. */
  private follow(dt: number): void {
    const rig = this.rig!;
    const scale = this.root.scale.x || 1;
    const head = rig.bone('head');
    head.updateWorldMatrix(true, false);
    const top = tmp.set(0, 0.66, 0).applyMatrix4(head.matrixWorld);
    const hat = drag(this.trail.hat, top, 2.7, 0.34, dt, scale);
    hat.applyQuaternion(quaternion.setFromRotationMatrix(head.matrixWorld).invert());
    const puff = rig.bone('puff');
    puff.quaternion.setFromEuler(euler.set(clamp(hat.z * 1.9, 0.42), 0, clamp(-hat.x * 1.9, 0.42)));
    const tall = 1 + clamp(hat.y * 1.6, 0.2) - this.duck * 0.3;
    puff.scale.set(1 / Math.sqrt(tall), tall, 1 / Math.sqrt(tall));
    puff.updateMatrix();

    const chest = rig.bone('chest');
    const at = tmp2.set(0, 0.1, 0.1).applyMatrix4(chest.matrixWorld);
    const cloth = drag(this.trail.cloth, at, 2.1, 0.3, dt, scale);
    cloth.applyQuaternion(quaternion.setFromRotationMatrix(chest.matrixWorld).invert());
    const { hips, spine } = this.pose;
    const hang = -(hips.pitch + spine.pitch);
    const scarf = rig.bone('scarf');
    const swing = Math.min(0.06, clamp(hang * 0.9 - cloth.z * 2.6 - cloth.y * 2.2, 0.7));
    scarf.quaternion.setFromEuler(euler.set(swing, 0, clamp(-cloth.x * 3, 0.5)));
    scarf.updateMatrix();
    const apron = rig.bone('apron');
    const lift = Math.min(0.03, clamp(-hips.pitch * 0.6 - cloth.z * 0.9 - cloth.y * 1.1, 0.28));
    apron.quaternion.setFromEuler(euler.set(lift, 0, clamp(-cloth.x * 0.9, 0.12)));
    apron.updateMatrix();
  }

  private moveProps(dt: number): void {
    const { played } = this;
    const rig = this.rig!;
    for (const s of this.shown.values()) s.wanted = false;
    for (const [kind, placed] of Object.entries(played!.props) as [HeldProp, Placed][]) {
      let s = this.shown.get(kind);
      if (!s) this.shown.set(kind, (s = { size: 0, placed, wanted: true, age: 0 }));
      s.placed = placed;
      s.wanted = true;
    }
    for (const [kind, s] of this.shown) {
      if (s.wanted) {
        s.age = dt > 0 ? s.age + dt : PROP_IN;
        s.size = popScale(s.age, PROP_IN);
      } else {
        s.age = 0;
        s.size = dt > 0 ? s.size - dt / PROP_OUT : 0;
        if (s.size <= 0) {
          this.shown.delete(kind);
          continue;
        }
      }
      this.place(rig, kind, s);
    }
  }

  private place(rig: Rig, kind: HeldProp, { placed, size }: Shown): void {
    const bone = rig.bone(kind);
    const { x = 0, y = 0, z = 0, pitch = 0, yaw = 0, roll = 0, scale = 1, tall = 1, by } = placed;
    // Tools keep the place they have in the hand.
    if (bone.parent === rig.root) {
      bone.position.set(0, 0, 0);
      if (by === 'both') {
        rig.palmAt('right', bone.position);
        bone.position.add(rig.palmAt('left', tmp)).multiplyScalar(0.5);
      } else if (by) rig.palmAt(by, bone.position);
      if (by) bone.position.applyMatrix4(inverse.copy(rig.root.matrix).invert());
      bone.position.x += x;
      bone.position.y += y;
      bone.position.z += z;
      if (placed.down) bone.position.applyMatrix4(inverse.copy(rig.root.matrix).invert());
      bone.quaternion.setFromEuler(euler.set(pitch, yaw, roll));
    }
    bone.scale.set(size * scale, size * scale * tall, size * scale);
    if (placed.down) bone.scale.divide(rig.root.scale);
    bone.updateMatrix();
  }
}

function plus(foot: FootPose, out: number, y: number, z: number): FootPose {
  return { ...foot, out: foot.out + out, y: foot.y + y, z: foot.z + z };
}

interface Trail {
  x: Spring;
  y: Spring;
  z: Spring;
  fresh: boolean;
}

function trail(): Trail {
  return { x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, z: { x: 0, v: 0 }, fresh: true };
}

const behind = new THREE.Vector3();

/** How far a point on a spring is behind the one it follows, in the size of the cook. */
function drag(
  s: Trail,
  at: THREE.Vector3,
  frequency: number,
  damping: number,
  dt: number,
  scale: number,
): THREE.Vector3 {
  const far = Math.hypot(at.x - s.x.x, at.z - s.z.x) > 1.5;
  for (const axis of ['x', 'y', 'z'] as const) {
    if (dt <= 0 || s.fresh || far) {
      s[axis].x = at[axis];
      s[axis].v = 0;
    } else stepSpring(s[axis], at[axis], frequency, damping, dt);
    behind[axis] = (s[axis].x - at[axis]) / scale;
  }
  s.fresh = false;
  return behind;
}

function clamp(x: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, x));
}

/** Features swap in the middle of a change instead of fading through each other. */
function shownSize(weight: number): number {
  return Math.min(1, Math.max(0, (weight - 0.3) / 0.35));
}

function resize(bone: THREE.Bone, size: number): void {
  bone.scale.setScalar(size);
  bone.updateMatrix();
}

const segment = { a: new THREE.Vector3(), b: new THREE.Vector3(), hit: new THREE.Vector3() };
const PICK_RADIUS = 0.36;

/** A cook is a capsule for the mouse: testing its ten thousand triangles would cost a frame. */
function pickCapsule(
  skin: THREE.SkinnedMesh,
  { side, step }: Pose,
  raycaster: THREE.Raycaster,
  hits: THREE.Intersection[],
): void {
  const { a, b, hit } = segment;
  a.set(side, 0.3, step).applyMatrix4(skin.matrixWorld);
  b.set(side, 1.75, step).applyMatrix4(skin.matrixWorld);
  const radius = PICK_RADIUS * tmp.setFromMatrixScale(skin.matrixWorld).x;
  if (raycaster.ray.distanceSqToSegment(a, b, hit) > radius * radius) return;
  const distance = raycaster.ray.origin.distanceTo(hit);
  if (distance < raycaster.near || distance > raycaster.far) return;
  hits.push({ distance, point: hit.clone(), object: skin });
}
