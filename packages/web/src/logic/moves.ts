/**
 * How the moving parts of the kitchen move: a pose for each part from the time since its action
 * began. Pure, so the same second always gives the same picture.
 */

/** What a cook can do to the kitchen. */
export type KitchenAction =
  'oven' | 'fridge' | 'drawer' | 'pan-toss' | 'lid' | 'mixer' | 'tap' | 'bell';

/** How long each one takes, from rest to rest (s). */
export const ACTION_SECONDS: Record<KitchenAction, number> = {
  oven: 3,
  fridge: 3.2,
  drawer: 2.2,
  'pan-toss': 0.9,
  lid: 2.4,
  mixer: 4,
  tap: 3,
  bell: 0.7,
};

/** Parts of kitchenParts.json that move, by the action that moves them. */
export const ACTION_OF: Readonly<Record<string, KitchenAction>> = {
  'oven-door': 'oven',
  'fridge-door': 'fridge',
  drawer: 'drawer',
  pan: 'pan-toss',
  food: 'pan-toss',
  lid: 'lid',
  'mixer-head': 'mixer',
  'mixer-whisk': 'mixer',
  'tap-water': 'tap',
  bell: 'bell',
  'bell-button': 'bell',
};

/** Offset from where the part rests, in its own axes: metres and radians. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  /** Stretch upwards; 0 hides the part. */
  sy: number;
}

/** How far the water falls from the tap (m). */
const TAP_DROP = 0.28;

export function restPose(role: string): Pose {
  return { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sy: role === 'tap-water' ? 0 : 1 };
}

/** The pose of a part `since` seconds into its action. `i` tells the pieces of food apart. */
export function movePose(role: string, since: number, i = 0): Pose {
  const pose = restPose(role);
  const action = ACTION_OF[role];
  if (!action || since <= 0 || since >= ACTION_SECONDS[action]) return pose;
  const t = since / ACTION_SECONDS[action];
  switch (role) {
    case 'oven-door':
      pose.rx = 1.45 * openShut(t);
      break;
    case 'fridge-door':
      pose.ry = -1.75 * openShut(t);
      break;
    case 'drawer':
      pose.z = 0.3 * openShut(t);
      break;
    case 'pan':
    case 'food': {
      // Back, forward and up: the food leaves the pan in the second half.
      pose.z = 0.05 * Math.sin(t * Math.PI * 2) * (1 - t);
      if (role === 'pan') {
        pose.rx = -0.22 * bump(t, 0.2, 0.75);
        break;
      }
      const flight = bump(t, 0.28 + 0.03 * i, 0.86 + 0.03 * i);
      pose.y = 0.24 * flight;
      pose.rx = flight > 0 ? Math.PI * 2 * smooth((t - 0.28 - 0.03 * i) / 0.58) : 0;
      break;
    }
    case 'lid':
      pose.y = 0.16 * openShut(t);
      pose.x = -0.05 * openShut(t);
      pose.rz = 0.5 * openShut(t);
      break;
    case 'mixer-head':
      pose.rz = 0.006 * Math.sin(since * 38) * openShut(t);
      break;
    case 'mixer-whisk':
      // Speeds up, runs, slows down, and ends on a whole turn.
      pose.ry = Math.PI * 2 * 9 * smooth(t);
      break;
    case 'tap-water':
      pose.sy = TAP_DROP * openShut(t, 0.06);
      break;
    case 'bell':
      pose.rz = Math.sin(since * 40) * 0.16 * (1 - t) ** 2;
      break;
    case 'bell-button':
      pose.y = -0.012 * bump(t, 0, 0.25);
      break;
  }
  return pose;
}

/** 0 at both ends and 1 in between, with soft starts and stops. */
export function openShut(t: number, ramp = 0.24): number {
  return smooth(t / ramp) * smooth((1 - t) / ramp);
}

/** An arc from 0 to 1 and back between `from` and `to`. */
function bump(t: number, from: number, to: number): number {
  const u = (t - from) / (to - from);
  return u > 0 && u < 1 ? 4 * u * (1 - u) : 0;
}

function smooth(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}
