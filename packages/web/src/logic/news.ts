/** Which changes of the kitchen are worth a toast. Pure: fed every message as it arrives. */
import type { SessionView } from 'orderup-shared';
import type { KitchenMessage } from '../net/store';
import { displayName } from './cook';
import type { News, ToastCook } from './toasts';

/** Every cook, as last seen. Null before the first snapshot. */
export type Seen = ReadonlyMap<string, SessionView> | null;

export interface NewsStep {
  seen: Seen;
  news: News[];
  /** Cooks who stopped waiting or left, and reports that were read. */
  resolved: string[];
}

const cook = (s: SessionView): ToastCook => ({ id: s.sessionId, name: displayName(s) });

/** `here`: whether a cook is in the open kitchen. Elsewhere only what needs you counts. */
export function stepNews(
  seen: Seen,
  msg: KitchenMessage,
  here: (session: SessionView) => boolean,
): NewsStep {
  const nothing: NewsStep = { seen, news: [], resolved: [] };
  switch (msg.type) {
    case 'snapshot': {
      // Page load or reconnection: what is there already is no news.
      const next = new Map(msg.sessions.map((s) => [s.sessionId, s]));
      const resolved = [...(seen ?? [])]
        .filter(([id, was]) => was.state === 'waiting' && next.get(id)?.state !== 'waiting')
        .map(([id]) => id);
      return { seen: next, news: [], resolved };
    }
    case 'session.upsert': {
      const { session } = msg;
      const was = seen?.get(session.sessionId);
      const next = new Map(seen).set(session.sessionId, session);
      if (was?.state === session.state && was.failure === session.failure) {
        return { ...nothing, seen: next };
      }
      const found = newsOf(session, was);
      const wanted = found && (here(session) || session.state === 'waiting');
      return {
        seen: next,
        news: wanted ? [found] : [],
        resolved: was?.state === 'waiting' ? [session.sessionId] : [],
      };
    }
    case 'session.remove': {
      const was = seen?.get(msg.sessionId);
      if (!was) return nothing;
      const next = new Map(seen);
      next.delete(msg.sessionId);
      const news: News[] = here(was) ? [{ kind: 'left', cook: cook(was) }] : [];
      return { seen: next, news, resolved: [msg.sessionId] };
    }
    // `crew.cards`, on every connection, only lists what is already there.
    case 'crew.card.created':
    case 'crew.card.updated': {
      const { id, ticket, status } = msg.card;
      if (status !== 'ready') return { ...nothing, resolved: [id] };
      return { ...nothing, news: [{ kind: 'report', card: id, ticket: ticket?.number ?? null }] };
    }
    default:
      return nothing;
  }
}

function newsOf(session: SessionView, was: SessionView | undefined): News | null {
  const who = cook(session);
  if (session.state === 'waiting') {
    return session.failure
      ? { kind: 'failed', cook: who, reason: session.failure }
      : { kind: 'needs-you', cook: who };
  }
  if (!was) return { kind: 'arrived', cook: who };
  // The chef's work on an issue ends with a report, which has a toast of its own.
  if (session.run && session.run !== 'talk') return null;
  return session.state === 'done' ? { kind: 'order-up', cook: who } : null;
}
