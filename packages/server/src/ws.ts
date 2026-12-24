import type { Server } from 'node:http';
import {
  PROTOCOL_VERSION,
  type ClientMessage,
  type CommandError,
  type CookChangesError,
  type CookChangesReply,
  type CookLogMessage,
  type CrewCommandReply,
  type CrewEvent,
  type ServerMessage,
} from 'orderup-shared';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { createCrewChannel, isCrewCommandMessage } from './crew/channel.js';
import { cookChanges } from './crew/changes.js';
import type { ReportCards } from './crew/cards.js';
import type { CrewController } from './crew/controller.js';
import type { CrewCooks } from './crew/cooks.js';
import type { PlanLimitsWatch } from './crew/plan-limits.js';
import type { CrewSpend } from './crew/spend.js';
import { tokenMatches } from './crew/token.js';
import type { Guard } from './http.js';
import type { SessionStore } from './sessions/store.js';
import type { CookLogs } from './sources/cook-log.js';
import type { PullSource, TicketSource } from './sources/tickets.js';

export type GithubSources = readonly (TicketSource | PullSource)[];

export interface KitchenSocketOptions {
  store: SessionStore;
  guard: Guard;
  serverVersion: string;
  /** The command token, or `null` without `--crew`: crew commands then get `crew_disabled`. */
  crewToken: string | null;
  crewController: CrewController;
  /** The crew's GitHub lists, none without `--crew`. Polled while a page is open. */
  github: GithubSources;
  logs: CookLogs;
  /** The report whiteboard, or null without `--crew`. */
  cards: ReportCards | null;
  /** The Claude plan limits, or null without `--crew`. */
  limits: PlanLimitsWatch | null;
  /** What the crew spent, or null without `--crew`. */
  spend: CrewSpend | null;
  /** Where a crew cook works; undefined for an observed session. */
  crewWorkplace?: CrewCooks['workplace'];
}

/**
 * `/ws`: `hello` and `snapshot` on connect, then `session.upsert` / `session.remove`.
 * Crew commands (`talk`, `assign`, ...) go through the per-connection command channel
 * (ADR-015). The reserved V0 `command` message still gets `not_implemented`.
 */
export function attachWebSocket(
  server: Server,
  {
    store,
    guard,
    serverVersion,
    crewToken,
    crewController,
    logs,
    cards,
    limits,
    spend,
    github,
    crewWorkplace,
  }: KitchenSocketOptions,
): { close(): void } {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    if (
      pathname !== '/ws' ||
      !guard.hostOk(req.headers.host) ||
      !guard.originOk(req.headers.origin)
    ) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws: WebSocket) => {
    ws.on('error', () => ws.terminate());
    send(ws, { type: 'hello', protocol: PROTOCOL_VERSION, serverVersion });
    send(ws, { type: 'snapshot', sessions: store.snapshot() });
    if (cards) send(ws, { type: 'crew.cards', cards: cards.recent() });
    if (limits?.current) send(ws, { type: 'crew.limits', limits: limits.current });
    limits?.watch(true);
    if (spend) send(ws, spend.snapshot());
    for (const source of github) {
      send(ws, source.snapshot());
      source.start();
    }
    ws.on('close', () => {
      if (wss.clients.size > 0) return;
      limits?.watch(false);
      for (const source of github) source.stop();
    });
    const crew = createCrewChannel({ token: crewToken, controller: crewController });
    let reading = false;
    /** The one cook this page reads. */
    let closeLog: (() => void) | null = null;
    ws.on('close', () => closeLog?.());
    ws.on('message', (data) => {
      const message = parseClientMessage(data);
      if (!message) return;
      if (isCrewCommandMessage(message)) {
        void crew(message).then((reply) => send(ws, reply));
        return;
      }
      if (message.type === 'cook.log.close') {
        closeLog?.();
        closeLog = null;
        return;
      }
      if (message.type === 'cook.log.open' && typeof message.id === 'string') {
        closeLog?.();
        closeLog = openLog(ws, message.id, message);
        return;
      }
      if (message.type === 'cook.changes' && typeof message.id === 'string') {
        const { type, id } = { type: message.type, id: message.id } as const;
        if (reading) return send(ws, { type, id, ok: false, error: 'busy' });
        reading = true;
        void changesOf(message).then((result) => {
          reading = false;
          send(ws, { type, id, ...result });
        });
        return;
      }
      const reply = handleLegacyCommand(message);
      if (reply) send(ws, reply);
    });
  });

  /**
   * Sends a cook's log, then what it does next. Prompt text needs the command token (ADR-017
   * point 5); without it the entries are the same with their text left out.
   */
  function openLog(
    ws: WebSocket,
    id: string,
    { sessionId, subagentId, token }: Record<string, unknown>,
  ): (() => void) | null {
    const fail = (error: 'invalid' | 'unknown_cook' | 'unauthorized') => {
      send(ws, { type: 'cook.log', id, ok: false, error });
      return null;
    };
    if (typeof sessionId !== 'string') return fail('invalid');
    if (subagentId !== null && typeof subagentId !== 'string') return fail('invalid');
    if (token !== undefined && (crewToken === null || !tokenMatches(crewToken, token))) {
      return fail('unauthorized');
    }
    if (!store.get(sessionId)) return fail('unknown_cook');
    const prompts = token !== undefined;
    const log = logs.open(sessionId, subagentId, { prompts }, (entries) =>
      send(ws, { type: 'cook.log.entries', id, entries: [...entries] }),
    );
    send(ws, { type: 'cook.log', id, ok: true, entries: log.entries });
    return log.close;
  }

  /** The client names a cook; the path is always the server's (ADR-017 point 4). */
  async function changesOf({ sessionId, subagentId }: Record<string, unknown>) {
    const fail = (error: CookChangesError) => ({ ok: false, error }) as const;
    if (typeof sessionId !== 'string') return fail('invalid');
    if (subagentId !== null && typeof subagentId !== 'string') return fail('invalid');
    const crew = crewWorkplace?.(sessionId, subagentId);
    if (crew === 'no_worktree') return fail(crew);
    if (crew) return cookChanges(crew);
    const session = store.snapshot().find((s) => s.sessionId === sessionId);
    if (!session) return fail('unknown_cook');
    if (subagentId !== null) return fail('no_worktree');
    return cookChanges({ cwd: session.cwd, against: { kind: 'head' } });
  }

  const unsubscribe = store.subscribe((change) => {
    const message: ServerMessage =
      change.type === 'upsert'
        ? { type: 'session.upsert', session: change.session }
        : { type: 'session.remove', sessionId: change.sessionId };
    broadcast(message);
  });
  for (const source of github) source.onChange(broadcast);
  limits?.onChange((current) => broadcast({ type: 'crew.limits', limits: current }));
  spend?.onChange(broadcast);
  const unsubscribeCards = cards?.subscribe(broadcast);

  function broadcast(message: ServerMessage | CrewEvent): void {
    const text = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(text);
    }
  }

  return {
    close() {
      unsubscribe();
      unsubscribeCards?.();
      for (const client of wss.clients) client.terminate();
      wss.close();
    },
  };
}

function parseClientMessage(data: RawData): Record<string, unknown> | null {
  let message: unknown;
  try {
    message = JSON.parse(data.toString());
  } catch {
    return null;
  }
  if (typeof message !== 'object' || message === null || Array.isArray(message)) return null;
  return message as Record<string, unknown>;
}

function handleLegacyCommand(message: Record<string, unknown>): ServerMessage | null {
  const { type, id, command } = message as Partial<ClientMessage>;
  if (typeof id !== 'string') return null;
  const error: CommandError =
    type === 'command' && typeof command === 'object' && command !== null && 'name' in command
      ? 'not_implemented'
      : 'invalid';
  return { type: 'command.result', id, ok: false, error };
}

function send(
  ws: WebSocket,
  message: ServerMessage | CrewEvent | CrewCommandReply | CookChangesReply | CookLogMessage,
): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}
