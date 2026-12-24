/**
 * What this page asks about one cook (ADR-017 point 4), and what it tells the head chef. Answers
 * come to this page only, so they live here and not in the kitchen's state.
 */
import { batch, signal } from '@preact/signals';
import {
  HEAD_CHEF,
  type CookChangesReply,
  type CookChangesRequest,
  type CookLogClose,
  type CookLogEntry,
  type CookLogMessage,
  type CookLogOpen,
  type CrewCommandReply,
  type ReportCard,
  type TicketRef,
  type SessionView,
} from 'orderup-shared';
import type { CrewCommandDraft } from './connection';

export type DeskMessage = CookLogMessage | CookChangesReply | CrewCommandReply;
export type DeskRequest = CookLogOpen | CookLogClose | CookChangesRequest;

/** A cook, or one of its commis. */
export interface CookRef {
  sessionId: string;
  subagentId: string | null;
}

export type LogView =
  | { state: 'loading' }
  | { state: 'open'; entries: readonly CookLogEntry[] }
  | { state: 'failed'; error: string };

/** The server keeps as many. */
const MAX_ENTRIES = 500;

export interface DeskLink {
  /** False when the connection is closed. */
  send: (message: DeskRequest) => boolean;
  sendCrew: (command: CrewCommandDraft) => boolean;
  /** The page has the crew's token: it may talk to the chef and read prompts. */
  crew: boolean;
}

export class CookDesk {
  readonly log = signal<LogView>({ state: 'loading' });
  /** Null while git is asked. */
  readonly changes = signal<CookChangesReply | null>(null);
  /** An order is on its way to the chef. */
  readonly sending = signal(false);
  /** Why the last order was refused. */
  readonly refusal = signal<string | null>(null);
  /** Counts the orders the chef took: the text box can then be emptied. */
  readonly taken = signal(0);
  readonly crew: boolean;
  private reading: CookRef | null = null;
  private logId = '';
  private changesId = '';
  private order = '';
  private lastId = 0;

  constructor(private readonly link: DeskLink) {
    this.crew = link.crew;
  }

  /** Follow a cook's log. Returns what stops it. */
  read(cook: CookRef): () => void {
    this.reading = cook;
    this.openLog();
    return () => {
      if (this.reading !== cook) return;
      this.reading = null;
      this.logId = '';
      this.link.send({ type: 'cook.log.close' });
    };
  }

  askChanges(cook: CookRef): void {
    this.changes.value = null;
    const id = (this.changesId = this.id());
    if (!this.link.send({ type: 'cook.changes', id, ...cook })) {
      this.changes.value = { type: 'cook.changes', id, ok: false, error: 'failed' };
    }
  }

  talk(text: string): void {
    this.command({ type: 'talk', to: HEAD_CHEF, requestId: this.id(), text });
  }

  assign({ repo, number }: TicketRef): void {
    this.command({
      type: 'assign',
      to: HEAD_CHEF,
      requestId: this.id(),
      ticket: { repo, number },
    });
  }

  /** The user looks at a report: a new one becomes read. */
  openCard(card: ReportCard): void {
    this.refusal.value = null;
    if (card.status !== 'ready') return;
    this.link.sendCrew({
      type: 'read-card',
      to: HEAD_CHEF,
      requestId: this.id(),
      cardId: card.id,
    });
  }

  approve(cardId: string): void {
    this.command({ type: 'approve', to: HEAD_CHEF, requestId: this.id(), cardId });
  }

  sendBack(cardId: string, comment: string): void {
    this.command({ type: 'send-back', to: HEAD_CHEF, requestId: this.id(), cardId, comment });
  }

  stop(): void {
    this.command({ type: 'stop', to: HEAD_CHEF, requestId: this.id() });
  }

  /** The connection is back: the server forgot what this page was reading. */
  reconnected(): void {
    if (this.reading) this.openLog();
  }

  disconnected(): void {
    if (!this.sending.value) return;
    this.sending.value = false;
    // It may have arrived. Never sent again on our own: a run costs tokens.
    this.refusal.value = 'The connection dropped. Check the kitchen before you send it again.';
  }

  receive(message: DeskMessage): void {
    switch (message.type) {
      case 'cook.log':
        if (message.id !== this.logId) return;
        this.log.value = message.ok
          ? { state: 'open', entries: message.entries }
          : { state: 'failed', error: LOG_ERRORS[message.error] };
        return;
      case 'cook.log.entries': {
        const log = this.log.value;
        if (message.id !== this.logId || log.state !== 'open') return;
        const entries = [...log.entries, ...message.entries].slice(-MAX_ENTRIES);
        this.log.value = { state: 'open', entries };
        return;
      }
      case 'cook.changes':
        if (message.id === this.changesId) this.changes.value = message;
        return;
      case 'ack':
      case 'error':
        if (message.requestId !== this.order) return;
        batch(() => {
          this.sending.value = false;
          if (message.type === 'error') this.refusal.value = message.message;
          else if (message.command === 'talk') this.taken.value++;
        });
    }
  }

  private command(command: CrewCommandDraft): void {
    this.order = command.requestId;
    const sent = this.link.sendCrew(command);
    batch(() => {
      this.sending.value = sent;
      this.refusal.value = sent ? null : 'Not connected to OrderUp.';
    });
  }

  private openLog(): void {
    if (!this.reading) return;
    this.logId = this.id();
    this.log.value = { state: 'loading' };
    this.link.send({ type: 'cook.log.open', id: this.logId, ...this.reading });
  }

  private id(): string {
    return `desk-${++this.lastId}`;
  }
}

const LOG_ERRORS = {
  invalid: 'OrderUp could not read this cook.',
  unknown_cook: 'This cook left the kitchen.',
  unauthorized: 'OrderUp restarted. Reload the page.',
} as const;

const DESK_TYPES = new Set(['cook.log', 'cook.log.entries', 'cook.changes', 'ack', 'error']);

/** A frame meant for the desk, or null. */
export function parseDeskMessage(raw: unknown): DeskMessage | null {
  if (typeof raw !== 'string') return null;
  let data: Record<string, unknown> | null;
  try {
    data = JSON.parse(raw) as Record<string, unknown> | null;
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || !DESK_TYPES.has(String(data.type))) return null;
  const lists = data.type === 'cook.log.entries' || (data.type === 'cook.log' && data.ok === true);
  if (lists && !Array.isArray(data.entries)) return null;
  if (data.type === 'cook.changes' && data.ok === true) {
    const changes = data.changes as Record<string, unknown> | undefined;
    if (!Array.isArray(changes?.files) || typeof changes.diff !== 'string') return null;
  }
  return data as unknown as DeskMessage;
}

/** The chef the user talks to. The others work on a ticket or a report, in their own session. */
export function isTalkingChef(session: SessionView): boolean {
  return session.station === HEAD_CHEF && session.run === 'talk';
}
