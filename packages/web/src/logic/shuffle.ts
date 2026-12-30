/**
 * Small steps at a counter: the cook goes to where its work is, one foot after the other, and the
 * foot on the floor stays where it is. Pure but for `state`, which it moves.
 */

export interface Shuffle {
  /** Where the cook is now, to its left and ahead (m). */
  side: number;
  step: number;
  /** Half steps so far: the right foot is in the air in the first half of each beat. */
  beat: number;
  moving: boolean;
}

export interface Offset {
  x: number;
  y: number;
  z: number;
}

const SPEED = 0.95;
/** Metres per half step, at most: a short way takes short steps. */
const STRIDE = 0.15;
const LIFT = 0.035;
/** From how far it is worth a step. Closer, the weight just shifts. */
const FROM = 0.015;

const still = (): Offset => ({ x: 0, y: 0, z: 0 });

/** One frame towards `side`, `step`. Returns how far each foot is from its place under the cook. */
export function shuffle(
  state: Shuffle,
  side: number,
  step: number,
  walking: boolean,
  dt: number,
): { right: Offset; left: Offset } {
  const dx = side - state.side;
  const dz = step - state.step;
  const left = Math.hypot(dx, dz);
  if (dt <= 0) {
    Object.assign(state, { side, step, beat: 0, moving: false });
    return { right: still(), left: still() };
  }
  if (walking || (!state.moving && left < FROM)) {
    // Real walking has its own steps (`walkCycle`).
    const k = 1 - Math.exp(-9 * dt);
    state.side += dx * k;
    state.step += dz * k;
    state.moving = false;
    state.beat = 0;
    return { right: still(), left: still() };
  }
  state.moving = true;
  const speed = Math.min(SPEED, 0.12 + left * 6);
  const go = Math.min(left, speed * dt);
  const [ux, uz] = left > 1e-6 ? [dx / left, dz / left] : [0, 0];
  state.side += ux * go;
  state.step += uz * go;
  state.beat += go / STRIDE;
  if (left - go < 1e-4) state.moving = false;
  // Both feet are back under the cook as it arrives.
  const size = STRIDE * Math.min(1, (left - go) / STRIDE);
  const rise = Math.min(1, size / STRIDE + 0.2, state.beat * 3);
  const at = (phase: number): Offset => {
    const c = phase - Math.floor(phase);
    const swing = c < 0.5;
    const along = swing ? smooth(c * 2) - 0.5 : 0.5 - (c - 0.5) * 2;
    const up = swing ? Math.sin(c * 2 * Math.PI) * LIFT * rise : 0;
    return { x: ux * along * size, y: up, z: uz * along * size };
  };
  // It starts from the middle of a step: no foot jumps.
  return { right: at(state.beat / 2 + 0.25), left: at(state.beat / 2 + 0.75) };
}

function smooth(x: number): number {
  return x * x * (3 - 2 * x);
}
