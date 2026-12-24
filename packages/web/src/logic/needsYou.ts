/** Who waits for you, since when, and who comes next. Pure. */
import type { SessionView } from 'orderup-shared';
import { displayName, failureText } from './cook';

export interface WaitingCook {
  id: string;
  name: string;
  /** Epoch ms. */
  since: number;
  /** Why its turn stopped, when it did not just ask something. */
  problem?: string;
}

/**
 * When each waiting session started waiting. The wire only has `updatedAt`, which moves on with
 * later events, so the first value seen is kept for as long as the wait lasts.
 */
export function trackWaiting(
  previous: ReadonlyMap<string, number>,
  sessions: Iterable<SessionView>,
): Map<string, number> {
  const next = new Map<string, number>();
  for (const s of sessions) {
    if (s.state === 'waiting') next.set(s.sessionId, previous.get(s.sessionId) ?? s.updatedAt);
  }
  return next;
}

/** Waiting cooks, longest wait first. */
export function needsYou(
  sessions: ReadonlyMap<string, SessionView>,
  since: ReadonlyMap<string, number>,
): WaitingCook[] {
  const list: WaitingCook[] = [];
  for (const [id, at] of since) {
    const s = sessions.get(id);
    if (!s) continue;
    const problem = s.failure ? { problem: failureText(s.failure) } : {};
    list.push({ id, name: displayName(s), since: at, ...problem });
  }
  return list.sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
}

/** The cook after `current` in the list, wrapping round; the first one if `current` isn't in it. */
export function nextWaiting(list: readonly WaitingCook[], current: string | null): string | null {
  const i = list.findIndex((c) => c.id === current);
  return list[(i + 1) % list.length]?.id ?? null;
}
