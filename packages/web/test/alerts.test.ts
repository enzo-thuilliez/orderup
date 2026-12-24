import type { CookState, ReportCard, SessionView } from 'orderup-shared';
import { describe, expect, it } from 'vitest';
import { demoCards } from '../src/demo/tickets';
import {
  badgeIcon,
  COALESCE_MS,
  initialAlerts,
  stepAlerts,
  tabTitle,
  waitingCount,
  type Alerts,
} from '../src/logic/alerts';
import { DEFAULT_SETTINGS, parseSettings } from '../src/logic/settings';
import type { KitchenMessage } from '../src/net/store';
import { permissionHint } from '../src/ui/alertSettings';
import { cardNotification, notificationText } from '../src/ui/notifier';

function view(sessionId: string, state: CookState): SessionView {
  return {
    sessionId,
    kind: 'observed',
    agent: null,
    cwd: '/home/me/code/orderup',
    repo: 'orderup',
    state,
    activity: { tool: 'Bash', target: 'secret command', since: 0 },
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    subagents: [],
    startedAt: 0,
    updatedAt: 0,
  };
}

const snapshot = (...sessions: SessionView[]): KitchenMessage => ({ type: 'snapshot', sessions });
const upsert = (id: string, state: CookState): KitchenMessage => ({
  type: 'session.upsert',
  session: view(id, state),
});

/** Feed `[time, message]` pairs and return what each one announced. */
function play(...steps: [number, KitchenMessage][]): Alerts[] {
  let state = initialAlerts();
  return steps.map(([at, msg]) => {
    const step = stepAlerts(state, msg, at);
    state = step.state;
    return step.alerts;
  });
}

const quiet: Alerts = { sound: null, waiting: null, resolved: [] };

describe('stepAlerts', () => {
  it('rings when a cook starts waiting, once per wait', () => {
    const [, first, again, back, second] = play(
      [0, snapshot(view('a', 'working'))],
      [10, upsert('a', 'waiting')],
      [5_000, upsert('a', 'waiting')],
      [6_000, upsert('a', 'working')],
      [9_000, upsert('a', 'waiting')],
    );
    expect(first).toEqual({ sound: 'bell', waiting: 'a', resolved: [] });
    expect(again).toEqual(quiet);
    expect(back).toEqual({ ...quiet, resolved: ['a'] });
    expect(second).toMatchObject({ sound: 'bell', waiting: 'a' });
  });

  it('stays quiet for cooks already waiting on page load and on reconnect', () => {
    const [load, repeat, reconnect, after] = play(
      [0, snapshot(view('a', 'waiting'))],
      [10, upsert('a', 'waiting')],
      [60_000, snapshot(view('a', 'waiting'), view('b', 'waiting'), view('c', 'done'))],
      [60_010, upsert('b', 'waiting')],
    );
    for (const alerts of [load, repeat, reconnect, after]) expect(alerts).toEqual(quiet);
  });

  it('rings for a session first heard of while it waits', () => {
    const [, alerts] = play([0, snapshot()], [10, upsert('new', 'waiting')]);
    expect(alerts).toMatchObject({ sound: 'bell', waiting: 'new' });
  });

  it('rings once for several cooks at once, but names each of them', () => {
    const [, a, b, c] = play(
      [0, snapshot(view('a', 'working'), view('b', 'working'), view('c', 'working'))],
      [10, upsert('a', 'waiting')],
      [20, upsert('b', 'waiting')],
      [10 + COALESCE_MS, upsert('c', 'waiting')],
    );
    expect(a!.sound).toBe('bell');
    expect(b).toEqual({ sound: null, waiting: 'b', resolved: [] });
    expect(c!.sound).toBe('bell');
  });

  it('plays "Order up!" for a finished turn, unless the bell just rang', () => {
    const [, done, bell, covered] = play(
      [0, snapshot(view('a', 'working'), view('b', 'working'), view('c', 'working'))],
      [10, upsert('a', 'done')],
      [20, upsert('b', 'waiting')],
      [30, upsert('c', 'done')],
    );
    expect(done).toEqual({ ...quiet, sound: 'order-up' });
    expect(bell!.sound).toBe('bell');
    expect(covered).toEqual(quiet);
  });

  it('ignores a session first seen as done', () => {
    expect(play([0, snapshot()], [10, upsert('old', 'done')])[1]).toEqual(quiet);
  });

  it('resolves waiting cooks that left, also across a reconnect', () => {
    const [, removed, gone] = play(
      [0, snapshot(view('a', 'waiting'), view('b', 'waiting'))],
      [10, { type: 'session.remove', sessionId: 'a' }],
      [20, snapshot()],
    );
    expect(removed!.resolved).toEqual(['a']);
    expect(gone!.resolved).toEqual(['b']);
  });
});

describe('tab badge', () => {
  it('counts waiting cooks in the title', () => {
    const n = waitingCount([view('a', 'waiting'), view('b', 'done'), view('c', 'waiting')]);
    expect(tabTitle('OrderUp', n)).toBe('(2) OrderUp');
    expect(tabTitle('OrderUp', 0)).toBe('OrderUp');
  });

  it('adds the count to the icon', () => {
    const plain = "data:image/svg+xml,%3Csvg xmlns='x'%3E%3C/svg%3E";
    const colours = { badge: '#f00', text: '#fff' };
    expect(badgeIcon(plain, 0, colours)).toBe(plain);
    const svg = decodeURIComponent(badgeIcon(plain, 12, colours));
    expect(svg).toContain('>9+</text></svg>');
    expect(svg).toContain("fill='#f00'");
  });
});

describe('report cards', () => {
  const [ready, cooking] = demoCards().cards as [ReportCard, ReportCard];

  it('announces a report that just came in, not the ones already there', () => {
    const [listed, started, done, read] = play(
      [0, demoCards()],
      [1, { type: 'crew.card.created', card: cooking }],
      [2, { type: 'crew.card.updated', card: ready }],
      [9_000, { type: 'crew.card.updated', card: { ...ready, status: 'read' } }],
    );
    expect([listed, started, read]).toEqual([quiet, quiet, quiet]);
    expect(done).toEqual({ ...quiet, sound: 'order-up', card: ready.id });
  });

  it('shares its sound with the end of the turn', () => {
    const [, , turn, report] = play(
      [0, snapshot(view('chef', 'working'))],
      [1, upsert('chef', 'working')],
      [5_000, upsert('chef', 'done')],
      [5_010, { type: 'crew.card.updated', card: ready }],
    );
    expect(turn!.sound).toBe('order-up');
    expect(report).toEqual({ ...quiet, card: ready.id });
  });

  it('names the issue in the notification, never the report', () => {
    expect(cardNotification(ready).body).toBe('The head chef has a report on issue #48');
    expect(cardNotification({ ...ready, ticket: null }).body).toContain('your order');
  });
});

describe('notificationText', () => {
  it('names the cook and the tool, never what it runs', () => {
    const text = notificationText(view('a', 'waiting'));
    expect(text).toEqual({ title: 'orderup needs you', body: 'Waiting at the pass: Bash' });
  });
});

describe('alert settings', () => {
  it('falls back to defaults on missing or broken storage', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{oops')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('null')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"sound":"yes","volume":7}')).toEqual({ ...DEFAULT_SETTINGS, volume: 1 });
  });
  it('keeps what was saved', () => {
    const saved = { sound: false, volume: 0.2, notifications: true };
    expect(parseSettings(JSON.stringify(saved))).toEqual(saved);
  });
  it('explains notifications that cannot show', () => {
    expect(permissionHint(true, 'granted')).toBeNull();
    expect(permissionHint(false, 'default')).toBeNull();
    expect(permissionHint(true, 'denied')).toMatch(/browser settings/);
  });
});
