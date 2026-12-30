/**
 * Which body a cook gets: the full one, or the light one with a third of the triangles. From the
 * overview they look the same. Pure.
 */
import type { QualityLevel } from './quality';

/** More cooks than this and everybody gets the light body, until there are `FEW` again. */
export const CROWD = 10;
const FEW = 8;
/** The walker sees a cook from this close: it needs the full body (m). */
const NEAR = 3.5;
const FAR = 4.5;

export interface Seen {
  commis: boolean;
  /** Cooks in the kitchen, without the commis. */
  cooks: number;
  quality: QualityLevel;
  /** Metres to someone who walks in the kitchen, or null in the overview. */
  distance: number | null;
  /** What it has now, so that it doesn't change back and forth. */
  light: boolean;
}

export function lightBody({ commis, cooks, quality, distance, light }: Seen): boolean {
  if (quality === 'low') return true;
  if (distance !== null && distance < (light ? NEAR : FAR)) return false;
  return commis || cooks > (light ? FEW : CROWD);
}
