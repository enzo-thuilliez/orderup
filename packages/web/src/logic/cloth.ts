/**
 * What the checked cloth says (ADR-021): a wave of lit checks when a cook needs you or finishes,
 * a slow glow at the side of whoever still waits. Pure: `scene/cloth.ts` draws it.
 */
import type { CookState, SessionView } from 'orderup-shared';
import type { Point } from './layout';
import { sideOf } from './table';

/** Kept in step with the arrays of the shader. */
export const MAX_WAVES = 6;
export const MAX_GLOWS = 4;
/** From the first lit check to the last one out, in seconds. */
export const WAVE_SECONDS = 2.6;

export interface Wave extends Point {
  state: CookState;
  /** Scene time it left the edge of the tray. */
  start: number;
}

/** A patch of checks that stays lit. */
export interface Glow extends Point {
  state: CookState;
}

export interface Cloth {
  waves: readonly Wave[];
  glows: readonly Glow[];
  /** Null before the first look: what a page finds when it opens is no news. */
  seen: ReadonlyMap<string, CookState> | null;
}

export const PLAIN_CLOTH: Cloth = { waves: [], glows: [], seen: null };

type Seen = Pick<SessionView, 'state'>;

/**
 * The cloth after the cooks changed. `where` is the spot a cook heads for. With reduced motion
 * nothing spreads: the checks near a cook who waits or has finished are simply tinted.
 */
export function stepCloth(
  cloth: Cloth,
  cooks: ReadonlyMap<string, Seen>,
  where: (id: string) => Point | null,
  now: number,
  reducedMotion: boolean,
): Cloth {
  const waves = cloth.waves.filter((w) => now - w.start < WAVE_SECONDS);
  const glows: Glow[] = [];
  for (const [id, { state }] of cooks) {
    const spot = state === 'waiting' || state === 'done' ? where(id) : null;
    if (!spot) continue;
    const side = sideOf(spot);
    if (state === 'waiting' || reducedMotion) glows.push({ ...side, state });
    if (reducedMotion || !cloth.seen || cloth.seen.get(id) === state) continue;
    waves.push({ ...side, state, start: now });
  }
  // Those who wait come first when there is no room for all.
  glows.sort((a, b) => Number(b.state === 'waiting') - Number(a.state === 'waiting'));
  return {
    waves: reducedMotion ? [] : waves.slice(-MAX_WAVES),
    glows: glows.slice(0, MAX_GLOWS),
    seen: new Map([...cooks].map(([id, { state }]) => [id, state])),
  };
}

/** Whether a wave is still on its way at `now`. */
export function rippling(cloth: Cloth, now: number): boolean {
  return cloth.waves.some((w) => now - w.start < WAVE_SECONDS);
}
