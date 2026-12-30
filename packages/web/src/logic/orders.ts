/** What each cook has made since the page opened: `3x Edit`, like the items of an order. Pure. */
import type { SessionView } from 'orderup-shared';

export interface OrderLine {
  tool: string;
  count: number;
  /** The last thing it was used on. */
  target: string | null;
  at: number;
}

/** The lines of one cook, the latest first, and the tool call already counted. */
export interface Order {
  lines: readonly OrderLine[];
  last: string;
}

/** More tools than this don't fit on a ticket. */
const MAX_LINES = 6;

/** Unchanged orders keep their identity, and a cook who left takes theirs along. */
export function trackOrders(
  previous: ReadonlyMap<string, Order>,
  sessions: Iterable<SessionView>,
): Map<string, Order> {
  const next = new Map<string, Order>();
  for (const { sessionId, activity } of sessions) {
    const order = previous.get(sessionId) ?? { lines: [], last: '' };
    if (!activity) {
      next.set(sessionId, order);
      continue;
    }
    const { tool, target, since } = activity;
    const last = `${tool} ${since}`;
    if (last === order.last) {
      next.set(sessionId, order);
      continue;
    }
    const count = (order.lines.find((line) => line.tool === tool)?.count ?? 0) + 1;
    const others = order.lines.filter((line) => line.tool !== tool);
    const lines = [{ tool, count, target, at: since }, ...others].slice(0, MAX_LINES);
    next.set(sessionId, { lines, last });
  }
  return next;
}
