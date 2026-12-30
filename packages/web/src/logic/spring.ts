/** Damped springs, solved exactly: the same movement whatever the frame rate. Pure. */

export interface Spring {
  /** Value and speed. */
  x: number;
  v: number;
}

/**
 * Move a spring towards `target` for `dt` seconds. `frequency` in Hz; `damping` of 1 never goes
 * past the target, less than that overshoots and settles.
 */
export function stepSpring(
  s: Spring,
  target: number,
  frequency: number,
  damping: number,
  dt: number,
): number {
  const w = 2 * Math.PI * frequency;
  const d = s.x - target;
  if (damping >= 1) {
    const e = Math.exp(-w * dt);
    const c = s.v + w * d;
    s.x = target + (d + c * dt) * e;
    s.v = (s.v - c * w * dt) * e;
    return s.x;
  }
  const wd = w * Math.sqrt(1 - damping * damping);
  const e = Math.exp(-damping * w * dt);
  const cos = Math.cos(wd * dt);
  const sin = Math.sin(wd * dt);
  const c = (s.v + damping * w * d) / wd;
  s.x = target + e * (d * cos + c * sin);
  s.v = e * (s.v * cos - (damping * w * c + wd * d) * sin);
  return s.x;
}
