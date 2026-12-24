/**
 * Which session changes are worth a sound or a notification. Pure: `main.ts` feeds it every
 * server message as it arrives, background tab included, and plays what it returns.
 */
import type { CookState } from 'orderup-shared';
import type { KitchenMessage } from '../net/store';

/** Cooks that start waiting or finish within this long of the last sound share it. */
export const COALESCE_MS = 1_500;

export type Sound = 'bell' | 'order-up';

export interface AlertState {
  /** Last state seen of each session. */
  states: ReadonlyMap<string, CookState>;
  lastBell: number;
  lastOrderUp: number;
}

export interface Alerts {
  /** At most one sound: the bell wins over "Order up!". */
  sound: Sound | null;
  /** Session that just started waiting. */
  waiting: string | null;
  /** Report card that just became ready. */
  card?: string;
  /** Sessions that stopped waiting: their notification is stale. */
  resolved: string[];
}

export function initialAlerts(): AlertState {
  return { states: new Map(), lastBell: -Infinity, lastOrderUp: -Infinity };
}

export function stepAlerts(
  state: AlertState,
  msg: KitchenMessage,
  now: number,
): { state: AlertState; alerts: Alerts } {
  const alerts: Alerts = { sound: null, waiting: null, resolved: [] };
  switch (msg.type) {
    case 'snapshot': {
      // Page load or reconnect: whoever waits already was waiting. Learn, don't ring.
      const states = new Map(msg.sessions.map((s) => [s.sessionId, s.state]));
      for (const [id, was] of state.states) {
        if (was === 'waiting' && states.get(id) !== 'waiting') alerts.resolved.push(id);
      }
      return { state: { ...state, states }, alerts };
    }
    case 'session.upsert': {
      const { sessionId: id, state: is } = msg.session;
      const was = state.states.get(id);
      if (was === is) return { state, alerts };
      const next = { ...state, states: new Map(state.states).set(id, is) };
      if (was === 'waiting') alerts.resolved.push(id);
      if (is === 'waiting') {
        alerts.waiting = id;
        if (now - state.lastBell >= COALESCE_MS) {
          alerts.sound = 'bell';
          next.lastBell = now;
        }
      } else if (is === 'done' && was !== undefined) {
        // A session first seen as done finished before the kitchen knew it.
        if (now - Math.max(state.lastBell, state.lastOrderUp) >= COALESCE_MS) {
          alerts.sound = 'order-up';
          next.lastOrderUp = now;
        }
      }
      return { state: next, alerts };
    }
    case 'session.remove': {
      if (!state.states.has(msg.sessionId)) return { state, alerts };
      const states = new Map(state.states);
      if (states.get(msg.sessionId) === 'waiting') alerts.resolved.push(msg.sessionId);
      states.delete(msg.sessionId);
      return { state: { ...state, states }, alerts };
    }
    // `crew.cards`, on every connection, only lists what is already there.
    case 'crew.card.created':
    case 'crew.card.updated': {
      if (msg.card.status !== 'ready') return { state, alerts };
      alerts.card = msg.card.id;
      // The chef's own turn ends at the same moment: one sound for both.
      if (now - Math.max(state.lastBell, state.lastOrderUp) < COALESCE_MS) return { state, alerts };
      alerts.sound = 'order-up';
      return { state: { ...state, lastOrderUp: now }, alerts };
    }
    default:
      return { state, alerts };
  }
}

export function waitingCount(sessions: Iterable<{ state: CookState }>): number {
  let n = 0;
  for (const s of sessions) if (s.state === 'waiting') n++;
  return n;
}

/** `(2) OrderUp` while two cooks wait. */
export function tabTitle(base: string, waiting: number): string {
  return waiting ? `(${waiting}) ${base}` : base;
}

/** The favicon with a count badge: an SVG data URL in, an SVG data URL out. */
export function badgeIcon(
  href: string,
  waiting: number,
  colours: { badge: string; text: string },
): string {
  const prefix = 'data:image/svg+xml,';
  if (!waiting || !href.startsWith(prefix)) return href;
  const badge =
    `<circle cx='22' cy='22' r='10' fill='${colours.badge}'/>` +
    `<text x='22' y='27' font-family='sans-serif' font-size='14' font-weight='bold' ` +
    `text-anchor='middle' fill='${colours.text}'>${waiting > 9 ? '9+' : waiting}</text></svg>`;
  const svg = decodeURIComponent(href.slice(prefix.length)).replace('</svg>', badge);
  return prefix + encodeURIComponent(svg);
}
