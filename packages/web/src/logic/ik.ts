/** Two bones that reach a point: an arm or a leg. Pure. */

export interface Bend {
  /** How far along the line from the root to the target the middle joint is. */
  along: number;
  /** How far off that line. */
  off: number;
  /** Length of the line, shorter than asked when the target is out of reach. */
  reach: number;
}

/** Never quite straight: a locked elbow looks like a stick, and flips. */
const STRAIGHTEST = 0.995;

export function bend(upper: number, lower: number, distance: number): Bend {
  const longest = (upper + lower) * STRAIGHTEST;
  const shortest = Math.abs(upper - lower) + 0.04;
  const reach = Math.min(longest, Math.max(shortest, distance));
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
  return { along, off: Math.sqrt(Math.max(0, upper * upper - along * along)), reach };
}
