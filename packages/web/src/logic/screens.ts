/** Which screen, card or banner to show when the kitchen can't speak for itself. Pure. */
import type { Retry } from '../net/connection';
import type { ConnectionStatus } from '../net/store';

export type ScreenName =
  /** The page can't start: no 3D, or something broke. */
  | 'no-webgl'
  | 'broken'
  /** The server and the page don't speak the same version. */
  | 'mismatch'
  /** No server, and nothing to show. */
  | 'closed'
  /** The server went away: the cooks on screen are old news. */
  | 'lost'
  | 'lights-out'
  | 'kitchens-loading'
  | 'kitchens-failed'
  /** No repo with a kitchen yet. */
  | 'no-kitchen'
  /** A kitchen without a cook. */
  | 'empty'
  | 'models-failed';

/** `full` covers the page, `card` stands in the middle, `banner` hangs at the top. */
export type ScreenKind = 'full' | 'card' | 'banner';

const KINDS: Record<ScreenName, ScreenKind> = {
  'no-webgl': 'full',
  broken: 'full',
  mismatch: 'full',
  closed: 'full',
  lost: 'banner',
  'lights-out': 'card',
  'kitchens-loading': 'banner',
  'kitchens-failed': 'banner',
  'no-kitchen': 'card',
  empty: 'card',
  'models-failed': 'banner',
};

export const screenKind = (name: ScreenName): ScreenKind => KINDS[name];

export interface Situation {
  status: ConnectionStatus;
  /** Null while connected, and during the very first try. */
  retry: Pick<Retry, 'tries'> | null;
  /** Every cook known, in all kitchens. */
  cooks: number;
  /** Cooks in the open kitchen. */
  shown: number;
  /** The server said who is there. Before that, an empty kitchen means nothing. */
  heard: boolean;
  /** The browser took the graphics back. */
  lightsOut: boolean;
  modelsFailed: boolean;
  /** Choosing a kitchen: how its list is doing. Undefined inside one. */
  kitchens?: { list: 'loading' | 'ready' | 'failed'; count: number };
}

/** The one thing worth saying, worst first. */
export function screenFor(s: Situation): ScreenName | null {
  if (s.status === 'incompatible') return 'mismatch';
  const down = s.status === 'closed' || (s.status === 'connecting' && s.retry !== null);
  if (down && !s.cooks) return 'closed';
  if (s.lightsOut) return 'lights-out';
  if (down) return 'lost';
  if (s.status === 'connecting' || !s.heard) return null;
  if (s.kitchens) {
    if (s.kitchens.list === 'loading') return 'kitchens-loading';
    if (s.kitchens.list === 'failed') return 'kitchens-failed';
    if (!s.kitchens.count) return 'no-kitchen';
  } else if (!s.shown) return 'empty';
  return s.modelsFailed ? 'models-failed' : null;
}

/** Whole seconds until `at`, never negative. */
export function secondsLeft(at: number, now: number): number {
  return Math.max(0, Math.ceil((at - now) / 1000));
}

/** How far the hand of the kitchen timer is from zero, in turns: 1 is a full wait. */
export function handTurn(at: number, wait: number, now: number): number {
  return wait > 0 ? Math.min(1, Math.max(0, (at - now) / wait)) : 0;
}
