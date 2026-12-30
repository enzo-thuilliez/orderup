import type { FailureReason, ReportCard, SessionView } from 'orderup-shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoFrame } from '../src/demo/script';
import { demoCards } from '../src/demo/tickets';
import { stepNews, type Seen } from '../src/logic/news';
import {
  dismiss,
  expire,
  MAX_TOASTS,
  nameList,
  nextExpiry,
  NO_TOASTS,
  pause,
  push,
  resolve,
  resume,
  toastText,
  type News,
  type ToastStack,
} from '../src/logic/toasts';
import type { KitchenMessage } from '../src/net/store';
import { Toaster } from '../src/ui/toaster';

const cook = (name: string, id = name) => ({ id, name });
const up = (name: string, id?: string): News => ({ kind: 'order-up', cook: cook(name, id) });
const asks = (name: string): News => ({ kind: 'needs-you', cook: cook(name) });
const failed = (name: string, reason: FailureReason = 'server'): News => ({
  kind: 'failed',
  cook: cook(name),
  reason,
});
const stackOf = (...news: News[]) => news.reduce((s, n) => push(s, n, 0), NO_TOASTS);
const groups = (stack: ToastStack) => stack.toasts.map((t) => t.group);
const only = (stack: ToastStack) => {
  expect(stack.toasts).toHaveLength(1);
  return toastText(stack.toasts[0]!);
};

describe('the stack', () => {
  it('makes one toast of twenty cooks who finish at once', () => {
    const all = Array.from({ length: 20 }, (_, i) => up(`cook-${i}`));
    const text = only(stackOf(...all));
    expect(text.stamp).toBe('20 orders up');
    expect(text.names).toBe('cook-0, cook-1 and 18 more');
    expect(text.action!.do).toEqual({ type: 'cook', id: 'cook-0' });
  });

  it('gives a toast that grows its full time again, in the same place', () => {
    let stack = push(push(NO_TOASTS, up('a'), 0), asks('b'), 100);
    const { until, round } = stack.toasts[0]!;
    stack = push(stack, up('c'), 2_000);
    expect(groups(stack)).toEqual(['order-up', 'needs-you']);
    expect(stack.toasts[0]!.until).toBe(until + 2_000);
    expect(stack.toasts[0]!.round).toBe(round + 1);
  });

  it('keeps what matters most when there is no room', () => {
    const stack = stackOf(
      { kind: 'arrived', cook: cook('new') },
      up('a'),
      asks('b'),
      failed('c'),
      failed('d', 'auth'),
      { kind: 'back' },
    );
    expect(stack.toasts).toHaveLength(MAX_TOASTS);
    expect(groups(stack)).toEqual(['needs-you', 'failed server', 'failed auth', 'back']);
    // The least of them does not even show.
    expect(groups(push(stack, up('e'), 0))).toEqual(groups(stack));
  });

  it('says one thing about each cook: the latest', () => {
    expect(groups(stackOf(asks('a'), up('a')))).toEqual(['order-up']);
    const door = only(
      stackOf({ kind: 'arrived', cook: cook('a') }, { kind: 'left', cook: cook('a') }),
    );
    expect(door.text).toBe('a went home.');
  });

  it('forgets a cook who was served', () => {
    const stack = stackOf(asks('a'), asks('b'), up('c'));
    expect(toastText(resolve(stack, 'a').toasts[0]!).names).toBe('b');
    expect(groups(resolve(resolve(stack, 'a'), 'b'))).toEqual(['order-up']);
    expect(resolve(stack, 'nobody')).toBe(stack);
  });

  it('expires each toast at its time, and none while paused', () => {
    let stack = stackOf({ kind: 'saved', what: 'x' }, asks('a'));
    expect(nextExpiry(stack, 0)).toBe(3_500);
    expect(expire(stack, 3_499)).toBe(stack);
    stack = pause(stack, 3_000);
    expect(nextExpiry(stack, 9_000)).toBeNull();
    expect(expire(stack, 99_000)).toBe(stack);
    // Half a second was left. A toast that came during the pause has all of its time.
    stack = resume(push(stack, up('b'), 8_000), 10_000);
    expect(nextExpiry(stack, 10_000)).toBe(500);
    expect(stack.toasts.at(-1)!.until).toBe(16_000);
    expect(groups(expire(stack, 10_500))).toEqual(['needs-you', 'order-up']);
    expect(dismiss(stack, 'order-up').toasts).toHaveLength(2);
    expect(nextExpiry(NO_TOASTS, 0)).toBeNull();
  });
});

describe('the words', () => {
  it('explains every failure and leads to the cook', () => {
    for (const reason of ['rate_limit', 'auth', 'billing', 'server', 'other'] as const) {
      const text = only(stackOf(failed('pantry', reason)));
      expect(text.more).toMatch(/\.$/);
      expect(text.action!.do).toEqual({ type: 'cook', id: 'pantry' });
      expect(text.urgent).toBe(true);
    }
    // A newer server may know other reasons.
    expect(only(stackOf(failed('pantry', 'gravity' as FailureReason))).text).toContain('error');
  });

  it('names cooks shortly', () => {
    expect(nameList([])).toBeNull();
    expect(nameList([cook('a'), cook('b')])).toBe('a and b');
    expect(nameList([cook('a', '1'), cook('a', '2'), cook('b')])).toBe('a x2 and b');
    expect(nameList(['a', 'b', 'c', 'd'].map((n) => cook(n)))).toBe('a, b and 2 more');
  });

  it('counts reports and opens the latest', () => {
    const report = (card: string, ticket: number | null): News => ({
      kind: 'report',
      card,
      ticket,
    });
    expect(only(stackOf(report('x', null))).text).toContain('your order');
    const two = only(stackOf(report('x', 4), report('x', 4), report('y', 7)));
    expect(two.stamp).toBe('2 reports');
    expect(two.text).toContain('issue #7, and 1 more');
    expect(two.action!.do).toEqual({ type: 'report', id: 'y' });
  });

  it('keeps only the last of what replaces itself', () => {
    const text = only(stackOf({ kind: 'saved', what: 'Sound off' }, { kind: 'saved', what: 'On' }));
    expect(text.text).toBe('On');
  });
});

describe('the news', () => {
  const base = demoFrame(0)[0]!;
  const session = (id: string, state: SessionView['state'], over: Partial<SessionView> = {}) => ({
    ...base,
    sessionId: id,
    repo: id,
    state,
    ...over,
  });
  const upsert = (s: SessionView): KitchenMessage => ({ type: 'session.upsert', session: s });
  /** Every step's news, after the last message. */
  function feed(messages: KitchenMessage[], here = (_: SessionView) => true) {
    let seen: Seen = null;
    const steps = messages.map((msg) => {
      const step = stepNews(seen, msg, here);
      seen = step.seen;
      return { news: step.news.map((n) => n.kind), resolved: step.resolved, full: step.news };
    });
    return steps;
  }

  it('is silent about what is there on arrival, and after a reconnection', () => {
    const sessions = [session('a', 'waiting'), session('b', 'done')];
    const [first, again] = feed([
      { type: 'snapshot', sessions },
      { type: 'snapshot', sessions: [session('a', 'working'), session('new', 'waiting')] },
    ]);
    expect(first!.news).toEqual([]);
    expect(again!.news).toEqual([]);
    expect(again!.resolved).toEqual(['a']);
  });

  it('tells a turn from its start to its end', () => {
    const steps = feed([
      { type: 'snapshot', sessions: [] },
      upsert(session('a', 'working')),
      upsert(session('a', 'working', { updatedAt: 5 })),
      upsert(session('a', 'waiting')),
      upsert(session('a', 'working')),
      upsert(session('a', 'done')),
      upsert(session('a', 'idle')),
      upsert(session('a', 'waiting', { failure: 'auth' })),
      { type: 'session.remove', sessionId: 'a' },
      { type: 'session.remove', sessionId: 'a' },
    ]);
    expect(steps.map((s) => s.news)).toEqual([
      [],
      ['arrived'],
      [],
      ['needs-you'],
      [],
      ['order-up'],
      [],
      ['failed'],
      ['left'],
      [],
    ]);
    expect(steps[4]!.resolved).toEqual(['a']);
    // Still true once the cook is on a break.
    expect(steps[6]!.resolved).toEqual([]);
  });

  it('tells only what needs you about other kitchens', () => {
    const steps = feed(
      [
        { type: 'snapshot', sessions: [] },
        upsert(session('a', 'working')),
        upsert(session('a', 'done')),
        upsert(session('a', 'waiting')),
        { type: 'session.remove', sessionId: 'a' },
      ],
      () => false,
    );
    expect(steps.flatMap((s) => s.news)).toEqual(['needs-you']);
  });

  it('tells a report once ready, not the end of the turn that wrote it', () => {
    const card = { ...demoCards().cards[0]!, status: 'ready' } as ReportCard;
    const chef = { station: 'head-chef', run: 'assign' } as const;
    const steps = feed([
      { type: 'snapshot', sessions: [session('chef', 'working', chef)] },
      upsert(session('chef', 'done', chef)),
      { type: 'crew.card.updated', card },
      { type: 'crew.card.updated', card: { ...card, status: 'read' } },
    ]);
    expect(steps.map((s) => s.news)).toEqual([[], [], ['report'], []]);
    expect(steps[3]!.resolved).toEqual([card.id]);
  });

  it('never carries a prompt, a file or a command', () => {
    const activity = { tool: 'Bash', target: 'SECRET words', since: 0 };
    for (const state of ['waiting', 'done'] as const) {
      const steps = feed([
        { type: 'snapshot', sessions: [session('a', 'working')] },
        upsert(session('a', state, { activity, cwd: '/SECRET' })),
      ]);
      const [news] = steps[1]!.full;
      expect(JSON.stringify([news, only(stackOf(news!))])).not.toContain('SECRET');
    }
  });
});

describe('Toaster', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('lets toasts go in time, unless something holds them', () => {
    const toaster = new Toaster();
    toaster.say(up('a'));
    vi.advanceTimersByTime(5_000);
    toaster.hold('mouse', true);
    toaster.hold('keyboard', true);
    toaster.hold('mouse', false);
    vi.advanceTimersByTime(60_000);
    expect(toaster.stack.value.toasts).toHaveLength(1);
    toaster.hold('keyboard', false);
    vi.advanceTimersByTime(900);
    expect(toaster.stack.value.toasts).toHaveLength(1);
    vi.advanceTimersByTime(200);
    expect(toaster.stack.value.toasts).toHaveLength(0);
  });
});
