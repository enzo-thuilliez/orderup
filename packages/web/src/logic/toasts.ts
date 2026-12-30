/**
 * The short messages at the edge of the kitchen: which ones are up, for how long, and what they
 * say. Pure: `ui/toaster.ts` holds the clock, `ui/toasts.tsx` draws them.
 *
 * They tell what just happened. Who still waits, and since when, is the "Needs you" list: a toast
 * adds why, once, and goes when the cook is served.
 */
import type { CookState, FailureReason } from 'orderup-shared';
import { FAILURE_TEXT } from './cook';

/** A cook, as a toast names it. */
export interface ToastCook {
  id: string;
  name: string;
}

/** Something that just happened. */
export type News =
  | { kind: 'needs-you'; cook: ToastCook }
  | { kind: 'failed'; cook: ToastCook; reason: FailureReason }
  | { kind: 'order-up'; cook: ToastCook }
  | { kind: 'arrived'; cook: ToastCook }
  | { kind: 'left'; cook: ToastCook }
  /** `ticket`: the number of its issue. */
  | { kind: 'report'; card: string; ticket: number | null }
  | { kind: 'back' }
  | { kind: 'lights-on' }
  | { kind: 'copied'; what: string }
  | { kind: 'copy-failed'; what: string; again: () => void }
  | { kind: 'saved'; what: string }
  | { kind: 'refused' };

export type ToastKind = News['kind'];

export interface Toast {
  /** Same group, same toast: twenty cooks who finish are one message. */
  group: string;
  /** Changes when the toast starts its time again. */
  round: number;
  /** Oldest first. */
  news: readonly News[];
  /** When its time is up, on the clock given to `push`. */
  until: number;
  /** All the time it had, in ms. */
  time: number;
}

export interface ToastStack {
  /** Oldest first. */
  toasts: readonly Toast[];
  /** Since when nothing ages: someone reads, or nobody looks. */
  pausedAt: number | null;
}

export const NO_TOASTS: ToastStack = { toasts: [], pausedAt: null };

/** More would cover the kitchen. */
export const MAX_TOASTS = 4;

/** Higher stays when there is no room for all, and is read out at once from 3 up. */
const PRIORITY: Record<ToastKind, number> = {
  failed: 4,
  'needs-you': 3,
  refused: 3,
  'copy-failed': 3,
  report: 2,
  back: 2,
  'lights-on': 2,
  'order-up': 1,
  copied: 1,
  saved: 1,
  arrived: 0,
  left: 0,
};

const SECONDS: Record<ToastKind, number> = {
  failed: 12,
  'needs-you': 8,
  refused: 10,
  'copy-failed': 10,
  report: 10,
  back: 4,
  'lights-on': 4,
  'order-up': 6,
  copied: 3.5,
  saved: 3.5,
  arrived: 4,
  left: 4,
};

function groupOf(news: News): string {
  if (news.kind === 'failed') return `failed ${news.reason}`;
  // The door: who came and who went, in one message.
  if (news.kind === 'arrived' || news.kind === 'left') return 'door';
  return news.kind;
}

/** Only the latest counts. */
const REPLACES = new Set<ToastKind>([
  'back',
  'lights-on',
  'copied',
  'copy-failed',
  'saved',
  'refused',
]);

export const cookOf = (news: News): ToastCook | null => ('cook' in news ? news.cook : null);
/** What a line of news is about, so that a newer one takes its place. */
const subjectOf = (news: News) => (news.kind === 'report' ? news.card : cookOf(news)?.id);
export const priorityOf = (toast: Toast): number => PRIORITY[toast.news[0]!.kind];

export function push(stack: ToastStack, news: News, now: number): ToastStack {
  const group = groupOf(news);
  const old = stack.toasts.find((t) => t.group === group);
  const id = subjectOf(news);
  // One line each: who just walked in and out again only left.
  const kept = REPLACES.has(news.kind)
    ? []
    : (old?.news.filter((n) => id === undefined || subjectOf(n) !== id) ?? []);
  const time = SECONDS[news.kind] * 1_000;
  const toast: Toast = {
    group,
    round: (old?.round ?? 0) + 1,
    news: [...kept, news],
    until: (stack.pausedAt ?? now) + time,
    time,
  };
  // What a cook did last is what counts.
  const others = (id === undefined ? stack : resolve(stack, id)).toasts.filter(
    (t) => t.group !== group,
  );
  // In place: a message that grows does not jump.
  const order = stack.toasts.map((t) => t.group);
  const place = (t: Toast) => (order.includes(t.group) ? order.indexOf(t.group) : order.length);
  const toasts = [...others, toast].sort((a, b) => place(a) - place(b));
  return { ...stack, toasts: fit(toasts) };
}

/** Drops the least important, oldest first. */
function fit(toasts: readonly Toast[]): readonly Toast[] {
  let kept = toasts;
  while (kept.length > MAX_TOASTS) {
    const lowest = kept.reduce((low, t) => (priorityOf(t) < priorityOf(low) ? t : low));
    kept = kept.filter((t) => t !== lowest);
  }
  return kept;
}

/** A cook moved on, or a report was read: what the toasts say about it is over. */
export function resolve(stack: ToastStack, subject: string): ToastStack {
  if (!stack.toasts.some((t) => t.news.some((n) => subjectOf(n) === subject))) return stack;
  const toasts = stack.toasts
    .map((t) => {
      const news = t.news.filter((n) => subjectOf(n) !== subject);
      return news.length === t.news.length ? t : { ...t, news };
    })
    .filter((t) => t.news.length > 0);
  return { ...stack, toasts };
}

export function dismiss(stack: ToastStack, group: string): ToastStack {
  return { ...stack, toasts: stack.toasts.filter((t) => t.group !== group) };
}

export function expire(stack: ToastStack, now: number): ToastStack {
  if (stack.pausedAt !== null || stack.toasts.every((t) => t.until > now)) return stack;
  return { ...stack, toasts: stack.toasts.filter((t) => t.until > now) };
}

export function pause(stack: ToastStack, now: number): ToastStack {
  return stack.pausedAt === null ? { ...stack, pausedAt: now } : stack;
}

/** Everyone gets back the time they had. */
export function resume(stack: ToastStack, now: number): ToastStack {
  if (stack.pausedAt === null) return stack;
  const lost = now - stack.pausedAt;
  return { pausedAt: null, toasts: stack.toasts.map((t) => ({ ...t, until: t.until + lost })) };
}

/** Ms until the next toast goes, or null when none will. */
export function nextExpiry(stack: ToastStack, now: number): number | null {
  if (stack.pausedAt !== null || !stack.toasts.length) return null;
  return Math.max(0, Math.min(...stack.toasts.map((t) => t.until)) - now);
}

// --- What they say -------------------------------------------------------------------------------

export type ToastAction =
  { type: 'cook'; id: string } | { type: 'report'; id: string } | { type: 'again' };

export interface ToastText {
  /** The colour of the stamp. Without one the stamp is blue, as everything of OrderUp's own. */
  state?: CookState;
  stamp: string;
  /** On the tape. */
  names: string | null;
  text: string;
  /** What it means and what to do. */
  more?: string;
  action?: { label: string; do: ToastAction };
  /** One line, no stamp. */
  quiet?: true;
  /** Read out at once, or when the reader has a moment. */
  urgent: boolean;
}

/** What to make of a failure, for someone who has never seen it. */
export const FAILURE_MEANS: Record<FailureReason, string> = {
  rate_limit: 'The plan has no more room for now. It works again once the limit resets.',
  auth: 'Claude Code is logged out. Type /login in its terminal.',
  billing: 'The account has a payment problem. Fix that, then ask again.',
  server: 'The trouble is on the other side. Wait a moment, then ask it to go on.',
  other: 'Its terminal says more.',
};

export function toastText(toast: Toast): ToastText {
  const news = toast.news.at(-1)!;
  const cooks = toast.news.flatMap((n) => cookOf(n) ?? []);
  const many = cooks.length > 1;
  const urgent = priorityOf(toast) >= 3;
  const goTo = {
    label: many ? 'See the first' : 'Go to cook',
    do: { type: 'cook', id: cooks[0]?.id ?? '' },
  } as const;
  const base = { names: nameList(cooks), urgent };
  const own = { names: null, urgent };
  switch (news.kind) {
    case 'needs-you':
      return {
        ...base,
        state: 'waiting',
        stamp: 'Needs you',
        text: many
          ? 'They stopped and wait for your answer.'
          : 'Stopped, and waits for your answer.',
        action: goTo,
      };
    case 'failed': {
      const known = news.reason in FAILURE_TEXT ? news.reason : 'other';
      return {
        ...base,
        state: 'waiting',
        stamp: 'Stopped',
        text: `${FAILURE_TEXT[known]}.`,
        more: FAILURE_MEANS[known],
        action: goTo,
      };
    }
    case 'order-up':
      return {
        ...base,
        state: 'done',
        stamp: many ? `${cooks.length} orders up` : 'Order up!',
        text: many ? 'Their turns are done.' : 'Its turn is done.',
        action: goTo,
      };
    case 'arrived':
    case 'left': {
      const came = nameList(toast.news.flatMap((n) => (n.kind === 'arrived' ? n.cook : [])));
      const went = nameList(toast.news.flatMap((n) => (n.kind === 'left' ? n.cook : [])));
      const parts = [came && `${came} walked in.`, went && `${went} went home.`];
      return { ...own, stamp: 'Door', text: parts.filter(Boolean).join(' '), quiet: true };
    }
    case 'report': {
      const n = toast.news.length;
      const about = news.ticket === null ? 'your order' : `issue #${news.ticket}`;
      return {
        ...own,
        state: 'done',
        stamp: n > 1 ? `${n} reports` : 'Report',
        text: `The head chef has a report on ${n > 1 ? `${about}, and ${n - 1} more` : about}.`,
        action: { label: 'Open report', do: { type: 'report', id: news.card } },
      };
    }
    case 'back':
      return {
        ...own,
        stamp: 'Open again',
        text: 'Connected to OrderUp. The kitchen is up to date.',
      };
    case 'lights-on':
      return { ...own, stamp: 'Lights on', text: 'The picture is back.' };
    case 'copied':
      return { ...own, stamp: 'Copied', text: `${news.what}. Now paste it.`, quiet: true };
    case 'copy-failed':
      return {
        ...own,
        stamp: 'Not copied',
        text: `The browser refused to copy ${news.what}.`,
        action: { label: 'Copy again', do: { type: 'again' } },
      };
    case 'saved':
      return { ...own, stamp: 'Saved', text: news.what, quiet: true };
    case 'refused':
      return {
        ...own,
        stamp: 'No notifications',
        text: 'The browser blocks them for this page.',
        more: 'Allow them in the settings of this site, next to its address.',
      };
  }
}

const NAMES = 3;

/** `pantry x2, notes and 4 more`. */
export function nameList(cooks: readonly ToastCook[]): string | null {
  if (!cooks.length) return null;
  const counts = new Map<string, number>();
  for (const { name } of cooks) counts.set(name, (counts.get(name) ?? 0) + 1);
  const names = [...counts].map(([name, n]) => (n > 1 ? `${name} x${n}` : name));
  if (names.length <= NAMES) return joined(names);
  return `${names.slice(0, NAMES - 1).join(', ')} and ${names.length - NAMES + 1} more`;
}

function joined(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}
