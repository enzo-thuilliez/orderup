/**
 * The kitchen's view of the server: connection status plus every live session.
 * `applyMessage` is a pure reducer over `ServerMessage`s (snapshot, then diffs).
 */
import {
  PROTOCOL_VERSION,
  type CrewEvent,
  type PlanLimits,
  type ReportCard,
  type ServerMessage,
  type SessionView,
} from 'orderup-shared';

export type TicketsMessage = Extract<CrewEvent, { type: 'crew.tickets' }>;
export type PullsMessage = Extract<CrewEvent, { type: 'crew.pulls' }>;
export type CardsMessage = Extract<
  CrewEvent,
  { type: 'crew.cards' | 'crew.card.created' | 'crew.card.updated' }
>;
export type SpendMessage = Extract<CrewEvent, { type: 'crew.spend' }>;
export type LimitsMessage = Extract<CrewEvent, { type: 'crew.limits' }>;
/** What the kitchen listens to. The other crew messages have no place in it yet. */
export type KitchenMessage =
  ServerMessage | TicketsMessage | PullsMessage | CardsMessage | SpendMessage | LimitsMessage;

export type ConnectionStatus = 'connecting' | 'open' | 'closed' | 'incompatible' | 'demo';

export interface KitchenState {
  status: ConnectionStatus;
  serverVersion: string | null;
  /** Protocol version announced by the server, when it differs from ours. */
  serverProtocol: number | null;
  sessions: ReadonlyMap<string, SessionView>;
  /** The crew's GitHub issues. Null without `--crew`. */
  tickets: TicketsMessage | null;
  /** Its pull requests. */
  pulls: PullsMessage | null;
  /** The head chef's reports, by id. */
  cards: ReadonlyMap<string, ReportCard> | null;
  /** What the crew spent. */
  spend: SpendMessage | null;
  /** The user's Claude plan. Null when unknown: show nothing. */
  limits: PlanLimits | null;
}

export function initialState(status: ConnectionStatus = 'connecting'): KitchenState {
  return {
    status,
    serverVersion: null,
    serverProtocol: null,
    sessions: new Map(),
    tickets: null,
    pulls: null,
    cards: null,
    spend: null,
    limits: null,
  };
}

export function applyMessage(state: KitchenState, msg: KitchenMessage): KitchenState {
  switch (msg.type) {
    case 'hello': {
      if (msg.protocol !== PROTOCOL_VERSION) {
        return {
          ...state,
          status: 'incompatible',
          serverVersion: msg.serverVersion,
          serverProtocol: msg.protocol,
          sessions: new Map(),
          tickets: null,
          pulls: null,
          cards: null,
          spend: null,
          limits: null,
        };
      }
      return {
        ...state,
        serverVersion: msg.serverVersion,
        serverProtocol: null,
        tickets: null,
        pulls: null,
        cards: null,
        spend: null,
        limits: null,
      };
    }
    case 'snapshot': {
      if (state.status === 'incompatible') return state;
      return { ...state, sessions: new Map(msg.sessions.map((s) => [s.sessionId, s])) };
    }
    case 'session.upsert': {
      if (state.status === 'incompatible') return state;
      const sessions = new Map(state.sessions);
      sessions.set(msg.session.sessionId, msg.session);
      return { ...state, sessions };
    }
    case 'session.remove': {
      if (!state.sessions.has(msg.sessionId)) return state;
      const sessions = new Map(state.sessions);
      sessions.delete(msg.sessionId);
      return { ...state, sessions };
    }
    case 'crew.tickets':
      return { ...state, tickets: msg };
    case 'crew.pulls':
      return { ...state, pulls: msg };
    case 'crew.spend':
      return { ...state, spend: msg };
    case 'crew.limits':
      return { ...state, limits: msg.limits };
    case 'crew.cards':
      return { ...state, cards: new Map(msg.cards.map((card) => [card.id, card])) };
    case 'crew.card.created':
    case 'crew.card.updated':
      return { ...state, cards: new Map(state.cards).set(msg.card.id, msg.card) };
    case 'command.result':
      return state;
  }
}

export function withStatus(state: KitchenState, status: ConnectionStatus): KitchenState {
  // A version mismatch sticks: reconnecting to the same server won't fix it.
  if (state.status === 'incompatible' && status !== 'demo') return state;
  return state.status === status ? state : { ...state, status };
}

const MESSAGE_TYPES = new Set<string>([
  'hello',
  'snapshot',
  'session.upsert',
  'session.remove',
  'command.result',
  'crew.tickets',
  'crew.pulls',
  'crew.cards',
  'crew.card.created',
  'crew.card.updated',
  'crew.spend',
  'crew.limits',
]);

/** Parse a WebSocket frame. Returns null for anything that isn't a well-formed server message. */
export function parseMessage(raw: unknown): KitchenMessage | null {
  if (typeof raw !== 'string') return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data) || typeof data.type !== 'string' || !MESSAGE_TYPES.has(data.type)) {
    return null;
  }
  switch (data.type) {
    case 'hello':
      return typeof data.protocol === 'number' ? (data as unknown as ServerMessage) : null;
    case 'snapshot':
      return Array.isArray(data.sessions) && data.sessions.every(isSession)
        ? (data as unknown as ServerMessage)
        : null;
    case 'session.upsert':
      return isSession(data.session) ? (data as unknown as ServerMessage) : null;
    case 'session.remove':
      return typeof data.sessionId === 'string' ? (data as unknown as ServerMessage) : null;
    case 'crew.tickets':
      return Array.isArray(data.tickets) && data.tickets.every(isTicket)
        ? (data as unknown as KitchenMessage)
        : null;
    case 'crew.pulls':
      return Array.isArray(data.pulls) && data.pulls.every(isPull)
        ? (data as unknown as KitchenMessage)
        : null;
    case 'crew.spend':
      return isSpend(data.today) && isSpend(data.total)
        ? (data as unknown as KitchenMessage)
        : null;
    case 'crew.limits':
      return data.limits === null || (isObject(data.limits) && Array.isArray(data.limits.models))
        ? (data as unknown as KitchenMessage)
        : null;
    case 'crew.cards':
      return Array.isArray(data.cards) && data.cards.every(isCard)
        ? (data as unknown as KitchenMessage)
        : null;
    case 'crew.card.created':
    case 'crew.card.updated':
      return isCard(data.card) ? (data as unknown as KitchenMessage) : null;
    default:
      return typeof data.id === 'string' ? (data as unknown as ServerMessage) : null;
  }
}

const STATES = new Set(['working', 'waiting', 'idle', 'done']);

function isSession(v: unknown): v is SessionView {
  return (
    isObject(v) &&
    typeof v.sessionId === 'string' &&
    typeof v.state === 'string' &&
    STATES.has(v.state) &&
    typeof v.cwd === 'string' &&
    isObject(v.tokens) &&
    Array.isArray(v.subagents)
  );
}

function isSpend(v: unknown): boolean {
  return isObject(v) && typeof v.costUsd === 'number' && isObject(v.tokens);
}

function isCard(v: unknown): boolean {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    typeof v.status === 'string' &&
    (v.report === null || isObject(v.report))
  );
}

function isTicket(v: unknown): boolean {
  return isOnGithub(v) && Array.isArray(v.labels);
}

function isPull(v: unknown): boolean {
  return isOnGithub(v) && typeof v.branch === 'string';
}

function isOnGithub(v: unknown): v is Record<string, unknown> {
  return (
    isObject(v) &&
    typeof v.number === 'number' &&
    typeof v.title === 'string' &&
    typeof v.url === 'string'
  );
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}
