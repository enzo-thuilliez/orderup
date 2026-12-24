/** How full a cook's context is, and what to say about it. Pure. */
import type { ContextUsage } from 'orderup-shared';
import { formatTokens } from './cook';

/**
 * Where Claude Code compacts by default when the model's window is larger. It doesn't tell its
 * hooks the user's own setting, so a session seen past this point is measured against the window.
 */
export const DEFAULT_COMPACT_AT = 400_000;
/** Past this share the gauge turns red. */
export const NEARLY_FULL = 0.8;

export interface ContextGauge {
  /** 0 to 1, or null when the limit is unknown. */
  share: number | null;
  nearlyFull: boolean;
  text: string;
}

export function contextGauge(context: ContextUsage | undefined): ContextGauge | null {
  if (!context) return null;
  const { used, window } = context;
  if (used === null) {
    return window === null
      ? null
      : { share: 0, nearlyFull: false, text: 'Unknown until the next answer' };
  }
  if (window === null) {
    return { share: null, nearlyFull: false, text: `${formatTokens(used)} tokens` };
  }
  const limit = used > DEFAULT_COMPACT_AT ? window : Math.min(window, DEFAULT_COMPACT_AT);
  const share = Math.min(1, used / limit);
  return {
    share,
    nearlyFull: share > NEARLY_FULL,
    text: `${Math.round(share * 100)}% · ${formatTokens(used)} of ${formatTokens(limit)}`,
  };
}
