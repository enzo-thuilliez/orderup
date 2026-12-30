/** The ticket printed while the page starts: the real steps, how long each took. Pure. */
import type { ConnectionStatus } from '../net/store';

export const STEPS = ['page', 'models', 'server', 'cooks'] as const;
export type StepName = (typeof STEPS)[number];
/** `off`: this step is not needed here. */
export type StepState = 'next' | 'now' | 'ok' | 'off' | 'failed';

export interface Step {
  state: StepState;
  /** Printed at the end of the line. */
  note: string;
  /** When it started, in ms. */
  since: number;
}

export type BootTicket = Readonly<Record<StepName, Step>>;

/** What a screen reader hears when a step ends. */
const SPOKEN: Record<StepName, string> = {
  page: 'Page',
  models: 'Kitchen',
  server: 'Server',
  cooks: 'Cooks',
};

/** Lift the cloche anyway after this long: the kitchen works without what is still missing. */
export const PATIENCE_MS = 8_000;

export function startTicket(): BootTicket {
  const step = (state: StepState, note: string): Step => ({ state, note, since: 0 });
  return {
    page: step('now', 'NOW'),
    models: step('next', 'NEXT'),
    server: step('next', 'NEXT'),
    cooks: step('next', 'NEXT'),
  };
}

/** `0.4s`. */
export function took(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

/** A step moves on. Once over it stays as it is. */
export function stepTo(
  ticket: BootTicket,
  name: StepName,
  state: StepState,
  now: number,
  note?: string,
): BootTicket {
  const was = ticket[name];
  if (isOver(was)) return ticket;
  const since = was.state === 'next' ? now : was.since;
  return { ...ticket, [name]: { state, since, note: note ?? defaultNote(state, now - since) } };
}

function defaultNote(state: StepState, ms: number): string {
  if (state === 'ok') return `OK ${took(ms)}`;
  if (state === 'failed') return 'FAILED';
  return state.toUpperCase();
}

export function isOver({ state }: Step): boolean {
  return state === 'ok' || state === 'off' || state === 'failed';
}

/** The server and cook lines, from the connection. */
export function followServer(
  ticket: BootTicket,
  status: ConnectionStatus,
  /** Null until the server said who is there. */
  cooks: number | null,
  now: number,
): BootTicket {
  const arrived = (t: BootTicket) =>
    cooks === null ? stepTo(t, 'cooks', 'now', now) : stepTo(t, 'cooks', 'ok', now, `${cooks} IN`);
  switch (status) {
    case 'connecting':
      return stepTo(ticket, 'server', 'now', now);
    case 'open':
      return arrived(stepTo(ticket, 'server', 'ok', now));
    case 'demo':
      return arrived(stepTo(ticket, 'server', 'off', now, 'DEMO'));
    case 'closed':
      return stepTo(ticket, 'server', 'failed', now, 'CLOSED');
    case 'incompatible':
      return stepTo(ticket, 'cooks', 'failed', now, 'OLD PAGE');
  }
}

/**
 * How the boot screen ends: the cloche lifts on the kitchen, or a screen that says what is wrong
 * takes over. Null: not yet.
 */
export function outcome(ticket: BootTicket, elapsed: number): 'lift' | 'swap' | null {
  if (ticket.server.state === 'failed' || ticket.cooks.state === 'failed') return 'swap';
  if (isOver(ticket.models) && isOver(ticket.cooks)) return 'lift';
  return elapsed >= PATIENCE_MS ? 'lift' : null;
}

/** `3/7 · 214 kB`. */
export function loadedNote(done: number, files: number, bytes: number): string {
  return `${done}/${files} ${Math.round(bytes / 1000)} kB`;
}

/** Steps that ended between two tickets, in words. */
export function spoken(before: BootTicket, after: BootTicket): string | null {
  const said = STEPS.filter((name) => isOver(after[name]) && !isOver(before[name])).map((name) => {
    if (after[name].state === 'failed') return `${SPOKEN[name]}: failed.`;
    return after[name].state === 'ok' ? `${SPOKEN[name]}: ready.` : null;
  });
  return said.filter(Boolean).join(' ') || null;
}
