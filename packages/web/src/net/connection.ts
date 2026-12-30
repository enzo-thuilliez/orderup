/**
 * Reconnecting WebSocket client for the local server. Talks only to the page's own origin,
 * which is the OrderUp server on 127.0.0.1 (or the Vite dev proxy in front of it).
 */
import { COMMAND_TOKEN_META, type ClientMessage, type CrewCommand } from 'orderup-shared';
import { parseDeskMessage, type DeskMessage, type DeskRequest } from './cookDesk';
import { parseMessage, type ConnectionStatus, type KitchenMessage } from './store';

/** The slice of the WebSocket API we use, so tests can pass a fake. */
export interface SocketLike {
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  send(data: string): void;
  close(): void;
  readonly readyState: number;
}

/** What the page says while the server is out of reach. */
export interface Retry {
  /** Epoch ms of the next try. Null while one is on its way. */
  at: number | null;
  /** From the last failure to `at`, in ms. */
  wait: number;
  /** Failed tries since the server was last there. */
  tries: number;
}

export interface ConnectionOptions {
  url: string;
  onMessage(msg: KitchenMessage): void;
  /** An answer to this page alone: a cook's log or changes, or the chef's reply. */
  onDesk?(msg: DeskMessage): void;
  onStatus(status: ConnectionStatus): void;
  /** On every try and every wait between two of them; null once connected. */
  onRetry?(retry: Retry | null): void;
  /** Crew command token from the page (`readCommandToken`), `null` without `--crew`. */
  commandToken?: string | null;
  createSocket?: (url: string) => SocketLike;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  now?: () => number;
}

const OPEN = 1;

/** 0.5 s, 1 s, 2 s, … capped at 10 s. */
export function reconnectDelay(attempt: number): number {
  return Math.min(10_000, 500 * 2 ** Math.max(0, attempt));
}

/** `ws://host/ws` (or `wss:`) for the page's own origin. */
export function socketUrl(loc: { protocol: string; host: string }): string {
  return `${loc.protocol === 'https:' ? 'wss:' : 'ws:'}//${loc.host}/ws`;
}

/** A crew command before the connection attaches the page's token. */
export type CrewCommandDraft<C extends CrewCommand = CrewCommand> = C extends unknown
  ? Omit<C, 'token'>
  : never;

/** The command token the server injected into the page with `--crew`, or `null`. */
export function readCommandToken(doc: Pick<Document, 'querySelector'>): string | null {
  const meta = doc.querySelector<HTMLMetaElement>(`meta[name="${COMMAND_TOKEN_META}"]`);
  return meta?.content || null;
}

export class Connection {
  private socket: SocketLike | null = null;
  private attempt = 0;
  private tries = 0;
  private wait = 0;
  private timer: unknown = null;
  private stopped = false;
  private readonly createSocket: (url: string) => SocketLike;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly now: () => number;

  constructor(private readonly opts: ConnectionOptions) {
    this.createSocket = opts.createSocket ?? ((url) => new WebSocket(url) as unknown as SocketLike);
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.now = opts.now ?? (() => Date.now());
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  /** Close for good: no more reconnects. */
  stop(): void {
    this.stopped = true;
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
    const s = this.socket;
    this.socket = null;
    s?.close();
  }

  /** Don't wait for the timer. Does nothing while a try is on its way, or once connected. */
  retryNow(): void {
    if (this.timer === null || this.stopped) return;
    this.clearTimer(this.timer);
    this.connect();
  }

  send(msg: ClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== OPEN) return false;
    this.socket.send(JSON.stringify(msg));
    return true;
  }

  /** Asks about one cook. The token, when there is one, lets prompts through (ADR-017). */
  ask(msg: DeskRequest): boolean {
    if (!this.socket || this.socket.readyState !== OPEN) return false;
    const token = msg.type === 'cook.log.open' ? this.opts.commandToken : null;
    this.socket.send(JSON.stringify(token ? { ...msg, token } : msg));
    return true;
  }

  /** Sends a crew command with the page's token. False when closed or without a token. */
  sendCrew(command: CrewCommandDraft): boolean {
    const token = this.opts.commandToken;
    if (!token || !this.socket || this.socket.readyState !== OPEN) return false;
    this.socket.send(JSON.stringify({ ...command, token }));
    return true;
  }

  private connect(): void {
    this.timer = null;
    this.opts.onStatus('connecting');
    // The very first try is no retry.
    if (this.attempt) this.opts.onRetry?.({ at: null, wait: this.wait, tries: this.tries });
    let socket: SocketLike;
    try {
      socket = this.createSocket(this.opts.url);
    } catch {
      this.tries++;
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    let opened = false;
    socket.onopen = () => {
      opened = true;
      this.attempt = 0;
      this.tries = 0;
      this.opts.onRetry?.(null);
      this.opts.onStatus('open');
    };
    socket.onmessage = (ev) => {
      const msg = parseMessage(ev.data);
      if (msg) return this.opts.onMessage(msg);
      const answer = parseDeskMessage(ev.data);
      if (answer) this.opts.onDesk?.(answer);
    };
    socket.onerror = () => {
      // onclose follows and handles the retry.
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.stopped) return;
      if (!opened) this.tries++;
      this.opts.onStatus('closed');
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.timer !== null) return;
    const delay = reconnectDelay(this.attempt++);
    this.wait = delay;
    this.timer = this.setTimer(() => this.connect(), delay);
    this.opts.onRetry?.({ at: this.now() + delay, wait: delay, tries: this.tries });
  }
}
