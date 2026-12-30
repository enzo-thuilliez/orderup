/** What the cooks list says beside the names: who comes first, spend and plan limits. */
import type { PlanLimits, SessionView, Spend } from 'orderup-shared';
import type { SpendMessage } from '../net/store';
import { formatTokens, totalTokens } from './cook';

/** The head chef first, then the crew, then the others as they came. Cooks on a break go last. */
export function sidebarOrder(sessions: Iterable<SessionView>): SessionView[] {
  const rank = (s: SessionView) =>
    s.station === 'head-chef' ? 0 : (s.kind === 'crew' ? 1 : 2) + (s.state === 'idle' ? 2 : 0);
  return [...sessions].sort((a, b) => rank(a) - rank(b));
}

/** `$0.42`, and never a flat zero for something that did cost. */
export function formatUsd(usd: number): string {
  return usd > 0 && usd < 0.01 ? '<$0.01' : `$${usd.toFixed(2)}`;
}

export function spendText({ costUsd, tokens }: Spend): string {
  return `${formatUsd(costUsd)} · ${formatTokens(totalTokens(tokens))}`;
}

/** Local `YYYY-MM-DD`, as the server writes it. */
export function localDay(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Null: a new day began since the crew last cooked, so nothing was spent today. */
export function spentToday(spend: SpendMessage, now: number): Spend | null {
  return localDay(now) === spend.day ? spend.today : null;
}

export interface LimitBar {
  name: string;
  /** 0 to 100. */
  usedPct: number;
  resets: string | null;
}

export function limitBars(limits: PlanLimits | null, now: number): LimitBar[] {
  if (!limits) return [];
  const windows = [
    limits.fiveHour && { name: '5 hours', ...limits.fiveHour },
    limits.week && { name: 'Week', ...limits.week },
    ...limits.models.map((m) => ({ ...m, name: `Week, ${m.name}` })),
  ];
  return windows.flatMap((w) => {
    if (!w) return [];
    // Reset since the server last asked: what it said no longer holds.
    const over = w.resetsAt !== null && w.resetsAt <= now;
    return {
      name: w.name,
      usedPct: over ? 0 : Math.min(100, Math.max(0, Math.round(w.usedPct))),
      resets: w.resetsAt === null || over ? null : resetText(w.resetsAt, now),
    };
  });
}

function resetText(at: number, now: number): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date(now).toDateString()) return `resets at ${time}`;
  return `resets ${date.toLocaleDateString('en-GB', { weekday: 'short' })} at ${time}`;
}

const KEY = 'orderup.sidebar';

/** Open by default when there is room beside the kitchen. */
export function loadSidebarOpen(width: number): boolean {
  try {
    const kept = localStorage.getItem(KEY);
    if (kept !== null) return kept === 'open';
  } catch {
    // no storage: the default
  }
  return width >= 900;
}

export function saveSidebarOpen(open: boolean): void {
  try {
    localStorage.setItem(KEY, open ? 'open' : 'closed');
  } catch {
    // lasts a visit
  }
}
