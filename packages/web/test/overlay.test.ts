// @vitest-environment happy-dom
import type { CookChangesRequest, CookLogOpen, ReportCard, SessionView } from 'orderup-shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoRecap } from '../src/demo/recap';
import { demoCards, demoLimits, demoPulls, demoSpend, demoTickets } from '../src/demo/tickets';
import { issueBoard, pullBoard, reportBoard } from '../src/logic/boards';
import { kitchenEntries } from '../src/logic/kitchens';
import { DEFAULT_SETTINGS } from '../src/logic/settings';
import type { CrewCommandDraft } from '../src/net/connection';
import { CookDesk, type DeskRequest } from '../src/net/cookDesk';
import { formatUsd, limitBars, loadSidebarOpen, spentToday } from '../src/logic/sidebar';
import { cookLine } from '../src/ui/cookList';
import { toaster } from '../src/ui/toaster';
import { Overlay, type OverlayOptions } from '../src/ui/overlay';

const session = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  kind: 'observed',
  agent: null,
  cwd: '/code/app',
  repo: 'app',
  state: 'working',
  activity: { tool: 'Edit', target: 'src/a.ts', since: 0 },
  tokens: { input: 1_000, output: 0, cacheRead: 0, cacheWrite: 0 },
  subagents: [],
  startedAt: 0,
  updatedAt: 0,
  ...over,
});

let root: HTMLElement;
const asked = vi.fn((_: DeskRequest) => true);
const ordered = vi.fn((_: CrewCommandDraft) => true);
let desk: CookDesk;
const onPick = vi.fn();
const onPickKitchen = vi.fn();
const onRetry = vi.fn();
const onAction = vi.fn();
const onLeaveKitchen = vi.fn();
const setup = (over: Partial<OverlayOptions> = {}) =>
  new Overlay(root, {
    settings: { ...DEFAULT_SETTINGS },
    hosted: false,
    loadRecap: () => Promise.resolve(demoRecap()),
    desk,
    screens: { onRetry, onDismiss: () => {}, onReveal: () => {} },
    toasts: { onAction },
    onChef: () => {},
    onPick,
    onPickKitchen,
    onLeaveKitchen,
    onBoard: () => {},
    onWalk: () => {},
    alerts: {
      onTest: () => {},
      requestPermission: () => Promise.resolve('denied'),
      permission: () => 'default',
    },
    ...over,
  });
/** Signals redraw in a microtask. */
const drawn = () => new Promise((resolve) => setTimeout(resolve));
const show = (overlay: Overlay, ...sessions: SessionView[]) => {
  overlay.update(new Map(sessions.map((s) => [s.sessionId, s])), [], 1_000);
};
/** Effects run after the next frame. */
const effects = () => new Promise((resolve) => setTimeout(resolve, 60));
const tab = (name: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('.panel-tabs button')].find(
    (b) => b.textContent === name,
  )!;
const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;

beforeEach(() => {
  root = document.createElement('div');
  document.body.replaceChildren(root);
  onPick.mockClear();
  asked.mockClear();
  ordered.mockClear();
  desk = new CookDesk({ send: asked, sendCrew: ordered, crew: true });
});
afterEach(() => vi.restoreAllMocks());

describe('kitchens', () => {
  it('lists them on arrival, with the keyboard on the first one', async () => {
    const overlay = setup();
    await drawn();
    expect(find('.picker')).toBeNull();
    overlay.picker.value = null;
    await drawn();
    expect(find('.picker').textContent).not.toContain('No kitchen yet');

    const sessions = [session({ repoId: '/code/app', state: 'waiting' })];
    overlay.picker.value = kitchenEntries([{ id: '/code/pantry', lastUsedAt: null }], sessions);
    await drawn();
    const [first, second] = root.querySelectorAll<HTMLButtonElement>('.picker button');
    expect(first!.textContent).toContain('1 cook · 1 needs you');
    expect(document.activeElement).toBe(first);
    second!.click();
    expect(onPickKitchen).toHaveBeenCalledWith('/code/pantry');

    overlay.picker.value = [];
    await drawn();
    expect(find('.picker').textContent).toContain('No kitchen yet');
  });

  it('names the open one and counts who waits in the others', async () => {
    const overlay = setup();
    overlay.kitchen.value = { name: 'app', elsewhere: 0 };
    await drawn();
    expect(find('.kitchen-button').textContent).toBe('app');
    overlay.kitchen.value = { name: 'app', elsewhere: 2 };
    await drawn();
    expect(find('.kitchen-button').textContent).toContain('2 waiting elsewhere');
    find('.kitchen-button').click();
    expect(onLeaveKitchen).toHaveBeenCalled();
  });
});

describe('screens', () => {
  const retry = (at: number | null) => ({ at, wait: 8_000, tries: 4 });

  it('says the kitchen is closed, what to do, and when it tries again', async () => {
    const overlay = setup();
    overlay.screen.value = { name: 'closed', retry: retry(Date.now() + 7_500) };
    await drawn();
    const screen = find('.screen-full');
    expect(screen.textContent).toContain('npx orderup-cli');
    expect(find('.dial text').textContent).toBe('8');
    expect(screen.textContent).toContain('4 tries so far');
    expect(find('.screen a').getAttribute('href')).toBe('?demo');
    // The keyboard is on the page, so Tab goes to its buttons.
    expect(document.activeElement).toBe(screen);
    // Said once: the countdown is not in the live region.
    expect(find('.screen-alert').textContent).toContain('The kitchen is closed');
    expect(find('.screen-alert').textContent).not.toMatch(/tries|8/);
    find('.retry button').click();
    expect(onRetry).toHaveBeenCalledOnce();

    overlay.screen.value = { name: 'closed', retry: retry(null) };
    await drawn();
    expect(find('.retry button').textContent).toBe('Knocking…');
    expect(find('.screen-full')).toBe(screen);

    overlay.screen.value = null;
    await drawn();
    expect(find('.sign-board').dataset.open).toBe('true');
    expect(document.activeElement).toBe(document.body);
    expect(find('.screen-alert').textContent).toBe('');
  });

  it('keeps the kitchen on screen when the connection drops', async () => {
    const overlay = setup();
    show(overlay, session());
    overlay.screen.value = { name: 'lost', asOf: '12:04', retry: retry(Date.now() + 1_000) };
    await drawn();
    expect(find('.screen-full')).toBeNull();
    expect(find('.screen-dim')).not.toBeNull();
    expect(find('.screen-banner').textContent).toContain('as it was at 12:04');
    expect(find('.cook-list').textContent).toContain('app');
  });

  it('tells how a first cook gets here', async () => {
    const overlay = setup();
    overlay.screen.value = { name: 'empty', kitchen: 'pantry', hooksHeard: null };
    await drawn();
    const steps = [...root.querySelectorAll('.screen-steps li')];
    expect(steps).toHaveLength(3);
    expect(steps[0]!.textContent).toContain('pantry');
    expect(find('.screen-alert').textContent).toBe('');
    expect(find('.screen-status').textContent).toContain('needs is a cook');
  });
});

describe('toasts', () => {
  afterEach(() => toaster.clear());

  it('says what happened, leads to the cook and goes on the spike', async () => {
    setup();
    toaster.say({ kind: 'needs-you', cook: { id: 's1', name: 'pantry' } });
    toaster.say({ kind: 'saved', what: 'Sound off.' });
    await drawn();
    expect(root.querySelectorAll('.toast')).toHaveLength(2);
    expect(find('.toast .tape').textContent).toBe('pantry');
    expect(find('.toasts [role=alert]').textContent).toContain('pantry');
    expect(find('.toasts [role=status]').textContent).toContain('Sound off');
    find('.toast-action').click();
    expect(onAction).toHaveBeenCalledWith({ type: 'cook', id: 's1' });
    await drawn();
    expect(find('[data-group=needs-you]').dataset.exit).toBe('spike');
    expect(find('.toasts [role=alert]').textContent).toBe('');
    find('[data-group=saved] .toast-close').click();
    await drawn();
    expect(root.querySelectorAll('.toast:not([data-exit])')).toHaveLength(0);
  });

  it('offers to copy again when the browser refused', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
    setup({ hosted: true });
    await drawn();
    find('.hosted button').click();
    await effects();
    expect(find('.toast').textContent).toContain('refused to copy npx orderup-cli');
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    find('.toast-action').click();
    await effects();
    expect(writeText).toHaveBeenCalledWith('npx orderup-cli');
    expect(find('[data-group=copied]').textContent).toContain('Now paste it');
    vi.unstubAllGlobals();
  });
});

describe('issue board', () => {
  it('lists the issues as links, and only web pages become one', async () => {
    const overlay = setup();
    const ticket = { repo: 'o/r', title: 'Salty soup', labels: ['bug'] };
    const reports = reportBoard(null, undefined, undefined);
    const issues = issueBoard(
      {
        type: 'crew.tickets',
        repoId: '/r',
        tickets: [
          { ...ticket, number: 7, url: 'https://github.com/o/r/issues/7' },
          { ...ticket, number: 8, url: 'javascript:alert(1)' },
        ],
        status: 'ok',
        message: null,
        updatedAt: 1,
      },
      '/r',
    );
    overlay.boards.value = { issues, pulls: pullBoard(demoPulls(), undefined), reports };
    await drawn();
    expect(find('.board')).toBeNull();
    overlay.boardOpen.value = 'issues';
    await drawn();
    expect(find('.board h2').textContent).toBe('Issues · 2');
    const links = root.querySelectorAll('.board a');
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute('href')).toBe('https://github.com/o/r/issues/7');
    expect(links[0]!.textContent).toContain('Salty soup');
    overlay.boardOpen.value = 'pulls';
    await drawn();
    expect(find('.board').textContent).toContain('checks failing');
    find('.board-head button').click();
    await drawn();
    expect(find('.board')).toBeNull();
  });
});

describe('report board', () => {
  const cards = new Map(demoCards().cards.map((card) => [card.id, card]));
  const setupBoard = (map = cards) => {
    const overlay = setup();
    overlay.cards.value = map;
    overlay.boards.value = {
      issues: issueBoard(null, undefined),
      pulls: pullBoard(null, undefined),
      reports: reportBoard(map, undefined, undefined),
    };
    overlay.boardOpen.value = 'reports';
    return overlay;
  };

  it('opens a report, marks it read, and sends the decision to the chef', async () => {
    const overlay = setupBoard();
    await drawn();
    find('.board li button').click();
    await effects();
    expect(ordered.mock.lastCall![0]).toMatchObject({ type: 'read-card', cardId: 'demo-48' });
    expect(find('.report-card').textContent).toContain('one spoon of salt');
    expect(find('.report-card').textContent).toContain('2 files changed');

    const [sendBack, approve] = root.querySelectorAll<HTMLButtonElement>(
      '.report-card .talk button',
    );
    expect(sendBack!.disabled).toBe(true);
    const box = find<HTMLTextAreaElement>('.report-card textarea');
    box.value = 'No tests?';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await drawn();
    sendBack!.click();
    const order = ordered.mock.lastCall![0];
    expect(order).toMatchObject({ type: 'send-back', cardId: 'demo-48', comment: 'No tests?' });
    const { requestId } = order;
    desk.receive({ type: 'ack', requestId, command: 'send-back', cardId: 'demo-48', runId: 'r' });
    await drawn();
    approve!.click();
    expect(ordered.mock.lastCall![0]).toMatchObject({ type: 'approve', cardId: 'demo-48' });

    find('.report-back').click();
    await drawn();
    expect(find('.report-card')).toBeNull();
    expect(find('.board h2').textContent).toBe('Reports · 3');
    overlay.cardOpen.value = 'demo-42';
    await drawn();
    expect(find('.report-card .talk')).toBeNull();
  });

  it('hands an issue to the chef after a second click', async () => {
    const overlay = setup();
    const tickets = demoTickets();
    const show = (cards: ReadonlyMap<string, ReportCard> | null) => {
      overlay.cards.value = cards;
      overlay.boards.value = {
        issues: issueBoard(tickets, undefined, cards),
        pulls: pullBoard(null, undefined),
        reports: reportBoard(cards, undefined, undefined),
      };
    };
    show(null);
    overlay.boardOpen.value = 'issues';
    await drawn();
    const { repo, number } = tickets.tickets[0]!;
    find('.board-ticket button').click();
    await drawn();
    expect(ordered).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(find('.hand-go'));
    find('.hand-go').click();
    const order = ordered.mock.lastCall![0];
    expect(order).toMatchObject({ type: 'assign', to: 'head-chef', ticket: { repo, number } });
    desk.receive({
      type: 'error',
      requestId: order.requestId,
      command: 'assign',
      code: 'busy',
      message: 'The kitchen is full.',
    });
    await drawn();
    expect(find('.board-alert').textContent).toBe('The kitchen is full.');

    const card = { ...cards.get('demo-47')!, ticket: { repo, number } };
    show(new Map([[card.id, card]]));
    await drawn();
    expect(find('.board-ticket').textContent).toContain('chef: cooking');
    find('.board-ticket button').click();
    await drawn();
    expect(find('.report-card h2').textContent).toBe(`Issue #${number}`);
  });

  it('offers nothing to hand over without a crew', async () => {
    const watching = new CookDesk({ send: asked, sendCrew: ordered, crew: false });
    const overlay = setup({ desk: watching });
    overlay.boards.value = {
      issues: issueBoard(demoTickets(), undefined),
      pulls: pullBoard(null, undefined),
      reports: reportBoard(null, undefined, undefined),
    };
    overlay.boardOpen.value = 'issues';
    await drawn();
    expect(find('.board-ticket button')).toBeNull();
  });

  it('links to the pull request only when it is a web page', async () => {
    const card = cards.get('demo-48')!;
    const withPr = (prUrl: string) =>
      new Map([[card.id, { ...card, report: { ...card.report!, prUrl } } as ReportCard]]);
    const overlay = setupBoard(withPr('https://github.com/o/r/pull/7'));
    overlay.cardOpen.value = card.id;
    await drawn();
    expect(find('.report-card a').getAttribute('href')).toBe('https://github.com/o/r/pull/7');
    overlay.cards.value = withPr('javascript:alert(1)');
    await drawn();
    expect(find('.report-card a')).toBeNull();
  });
});

describe('cook panel', () => {
  it('opens on a session and closes when its cook leaves', async () => {
    const overlay = setup();
    show(overlay, session());
    await drawn();
    expect(find('.panel').hidden).toBe(true);

    overlay.openId.value = 's1';
    await drawn();
    expect(find('.panel').hidden).toBe(false);
    expect(find('.panel-title').textContent).toBe('app');
    expect(find('.panel-body').textContent).toContain('src/a.ts');

    show(overlay);
    await drawn();
    expect(find('.panel').hidden).toBe(true);
    expect(overlay.openId.value).toBeNull();
  });

  it('keeps its elements on a live update, so focus and selected text survive', async () => {
    const overlay = setup();
    show(overlay, session());
    overlay.openId.value = 's1';
    await drawn();
    const path = find('.small code').firstChild!;
    const button = find<HTMLButtonElement>('.panel-actions button');
    button.focus();
    document.getSelection()!.selectAllChildren(path.parentNode!);

    show(overlay, session({ tokens: { input: 9_000, output: 0, cacheRead: 0, cacheWrite: 0 } }));
    await drawn();
    expect(find('.tokens dd').textContent).toBe('9k');
    expect(find('.small code').firstChild).toBe(path);
    expect(document.getSelection()!.toString()).toBe('/code/app');
    expect(document.activeElement).toBe(button);
  });

  it('takes the focus when asked, not when it opens', async () => {
    const overlay = setup();
    show(overlay, session());
    overlay.openId.value = 's1';
    await drawn();
    expect(root.contains(document.activeElement)).toBe(false);
    overlay.focusPanel();
    await drawn();
    expect(document.activeElement).toBe(find('.panel'));
  });

  it('offers to resume an observed session, never a crew one', async () => {
    const overlay = setup();
    const agent = { persona: { name: 'Basil' }, role: 'sous-chef' } as SessionView['agent'];
    show(overlay, session(), session({ sessionId: 's2', kind: 'crew', agent }));
    overlay.openId.value = 's1';
    await drawn();
    expect(find('.panel-actions').textContent).toContain('Copy resume command');
    overlay.openId.value = 's2';
    await drawn();
    expect(find('.panel-actions').textContent).not.toContain('resume');
  });

  it('follows the terminal of a cook, then of its commis', async () => {
    const overlay = setup();
    const subagent = { subagentId: 'c1', type: 'Explore', state: 'working', activity: null };
    show(overlay, session({ subagents: [subagent] as SessionView['subagents'] }));
    overlay.openId.value = 's1';
    await drawn();
    tab('Terminal').click();
    await effects();
    const [open] = asked.mock.lastCall!;
    expect(open).toMatchObject({ type: 'cook.log.open', sessionId: 's1', subagentId: null });
    const { id } = open as CookLogOpen;
    desk.receive({
      type: 'cook.log',
      id,
      ok: true,
      entries: [
        { seq: 1, at: 0, kind: 'prompt', text: null, truncated: false },
        { seq: 2, at: 0, kind: 'tool', toolUseId: 't', tool: 'Edit', target: 'a.ts', diff: '+x' },
      ],
    });
    await drawn();
    expect(find('.terminal').textContent).toContain('Prompt hidden');
    expect(find('.terminal .diff-in').textContent).toBe('+x\n');
    const more = { seq: 3, at: 0, kind: 'text', text: 'Tasty', truncated: false } as const;
    desk.receive({ type: 'cook.log.entries', id: 'someone else', entries: [more] });
    await drawn();
    expect(find('.terminal').textContent).not.toContain('Tasty');
    desk.receive({ type: 'cook.log.entries', id, entries: [more] });
    await drawn();
    expect(find('.terminal').textContent).toContain('Tasty');

    const select = find<HTMLSelectElement>('.panel-commis select');
    select.value = 'c1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await effects();
    expect(asked.mock.lastCall![0]).toMatchObject({ type: 'cook.log.open', subagentId: 'c1' });
    overlay.openId.value = null;
    await effects();
    expect(asked.mock.lastCall![0]).toEqual({ type: 'cook.log.close' });
  });

  it('shows what a cook changed, or why it cannot', async () => {
    const overlay = setup();
    show(overlay, session());
    overlay.openId.value = 's1';
    await drawn();
    tab('Changes').click();
    await effects();
    const { id } = asked.mock.lastCall![0] as CookChangesRequest;
    const file = { path: 'soup.ts', added: 2, deleted: 1, untracked: false };
    const changes = { base: 'HEAD', files: [file], diff: '-a\n+b', truncated: false };
    desk.receive({ type: 'cook.changes', id, ok: true, changes });
    await drawn();
    expect(find('.changes').textContent).toContain('1 file changed since HEAD');
    expect(find('.changes li').textContent).toBe('soup.ts+2 −1');
    desk.receive({ type: 'cook.changes', id, ok: false, error: 'not_a_repo' });
    await drawn();
    expect(find('.changes').textContent).toContain('does not work in a git repo');
  });

  it('takes orders for the chef of the conversation only', async () => {
    const overlay = setup();
    const chef = session({ kind: 'crew', station: 'head-chef', run: 'talk', state: 'done' });
    show(overlay, chef, { ...chef, sessionId: 's2', run: 'assign' }, session({ sessionId: 's3' }));
    for (const id of ['s2', 's3']) {
      overlay.openId.value = id;
      await drawn();
      expect(find('.talk')).toBeNull();
    }
    overlay.openId.value = 's1';
    await drawn();
    const box = find<HTMLTextAreaElement>('.talk textarea');
    const send = () => find('.talk button[type=submit]').click();
    send();
    expect(ordered).not.toHaveBeenCalled();
    box.value = ' Less salt ';
    send();
    await drawn();
    const order = ordered.mock.lastCall![0];
    expect(order).toMatchObject({ type: 'talk', to: 'head-chef', text: 'Less salt' });
    const { requestId } = order;
    const refusal = { command: 'talk', code: 'busy', message: 'the chef is busy' } as const;
    desk.receive({ type: 'error', requestId, ...refusal });
    await effects();
    expect(find('.talk [role=alert]').textContent).toBe('the chef is busy');
    expect(box.value).toBe(' Less salt ');
    send();
    await drawn();
    const again = ordered.mock.lastCall![0].requestId;
    desk.receive({ type: 'ack', requestId: again, command: 'talk', runId: 'r1' });
    await effects();
    expect(box.value).toBe('');
    expect(find('.talk [role=alert]')).toBeNull();

    show(overlay, { ...chef, state: 'working' });
    await drawn();
    find('.talk button').click();
    expect(ordered.mock.lastCall![0]).toMatchObject({ type: 'stop' });
  });

  it('says that a copy worked, then goes back to its label', async () => {
    const write = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText: write } });
    const overlay = setup();
    show(overlay, session());
    overlay.openId.value = 's1';
    await drawn();
    const button = find<HTMLButtonElement>('.panel-actions button');
    button.click();
    await drawn();
    await drawn();
    expect(write).toHaveBeenCalledWith('/code/app');
    expect(button.textContent).toBe('Copied');
    vi.unstubAllGlobals();
  });
});

describe('needs you', () => {
  it('lists who waits and goes to them', async () => {
    const overlay = setup();
    const cook = { id: 's1', name: 'app', since: 0, problem: 'Rate limit reached' };
    overlay.update(new Map([['s1', session()]]), [cook], 65_000);
    await drawn();
    expect(find('.needs-you').textContent).toBe('Needs you 1Napp1m 05sRate limit reached');
    find<HTMLButtonElement>('.needs-you button').click();
    expect(onPick).toHaveBeenCalledWith('s1');
  });
});

describe('alert settings', () => {
  it('moves the focus in when it opens and out when it closes', async () => {
    const overlay = setup();
    overlay.alertsOpen.value = true;
    await drawn();
    expect(document.activeElement).toBe(find('.alerts-box input'));
    overlay.alertsOpen.value = false;
    await drawn();
    expect(find('.alerts').contains(document.activeElement)).toBe(false);
  });

  it('turns notifications back off when the browser says no', async () => {
    const overlay = setup();
    overlay.alertsOpen.value = true;
    await drawn();
    const box = root.querySelectorAll<HTMLInputElement>('.alerts-box input[type=checkbox]')[1]!;
    box.click();
    expect(overlay.settings.value.notifications).toBe(true);
    await drawn();
    expect(overlay.settings.value.notifications).toBe(false);
    expect(box.checked).toBe(false);
  });
});

describe('list of cooks', () => {
  it('describes each cook in words', () => {
    expect(cookLine(session())).toBe('cooking, Edit src/a.ts');
    const helper = { subagentId: 'x', type: null, state: 'working', activity: null };
    const helpers = [helper, helper] as SessionView['subagents'];
    expect(cookLine(session({ state: 'idle', activity: null, subagents: helpers }))).toBe(
      'on a break, 2 helpers',
    );
    expect(cookLine(session({ state: 'waiting', activity: null, failure: 'server' }))).toContain(
      'stopped',
    );
  });

  it('takes the focus on request and opens a cook', async () => {
    const overlay = setup();
    show(overlay, session());
    await drawn();
    overlay.focusList();
    await drawn();
    const button = find<HTMLButtonElement>('.cook-list li button');
    expect(document.activeElement).toBe(button);
    button.click();
    expect(onPick).toHaveBeenCalledWith('s1');
  });
});

describe('sidebar', () => {
  const NOW = new Date(2026, 9, 1, 12).getTime();

  it('puts the head chef first, with their cost, and folds on demand', async () => {
    const overlay = setup();
    overlay.listOpen.value = true;
    const chef = session({
      sessionId: 'chef',
      kind: 'crew',
      station: 'head-chef',
      costUsd: 0.4,
      tokens: { input: 1500, output: 0, cacheRead: 0, cacheWrite: 0 },
    });
    show(overlay, session(), chef);
    await drawn();
    const names = [...root.querySelectorAll('.cook-list-name')].map((e) => e.textContent);
    expect(names).toEqual(['Head chef', 'app']);
    expect(find('.cook-list-tokens').textContent).toBe('$0.40 · 1.5k');
    find('.cook-list-toggle').click();
    await drawn();
    expect(find('.cook-list-body').dataset.folded).toBeDefined();
    expect(loadSidebarOpen(2000)).toBe(false);
    localStorage.clear();
  });

  it('shows spend and plan limits only when there are some', async () => {
    const overlay = setup();
    overlay.now.value = NOW;
    show(overlay, session());
    await drawn();
    expect(root.querySelector('.cook-list dl, .limits')).toBeNull();
    overlay.spend.value = demoSpend(NOW);
    overlay.limits.value = demoLimits(NOW).limits;
    overlay.now.value = NOW;
    await drawn();
    expect(find('.cook-list dl').textContent).toContain('$3.42');
    expect(find('.limits').textContent).toContain('42%resets at 14:00');
  });

  it('forgets yesterday, and a limit that has reset since', () => {
    const spend = demoSpend(NOW);
    expect(spentToday(spend, NOW)).toBe(spend.today);
    expect(spentToday(spend, NOW + 24 * 3_600_000)).toBeNull();
    const { limits } = demoLimits(NOW);
    expect(limitBars(limits, NOW)[1]).toEqual({
      name: 'Week',
      usedPct: 63,
      resets: 'resets Sun at 10:00',
    });
    expect(limitBars(limits, NOW + 3 * 3_600_000)[0]).toMatchObject({ usedPct: 0, resets: null });
    expect(limitBars(null, NOW)).toEqual([]);
    expect(formatUsd(0.001)).toBe('<$0.01');
    expect(formatUsd(0)).toBe('$0.00');
  });
});

describe('service report', () => {
  it('loads on opening, and hides the names of the repos until asked', async () => {
    const loadRecap = vi.fn(() => Promise.resolve(demoRecap()));
    const overlay = setup({ loadRecap });
    await drawn();
    expect(loadRecap).not.toHaveBeenCalled();
    overlay.reportOpen.value = true;
    await vi.waitFor(() => expect(find('.report canvas')).not.toBeNull());
    const text = () => find('.report canvas').getAttribute('aria-label')!;
    expect(text()).toContain('Dishes ordered: 34');
    expect(text()).not.toContain('pantry-api');
    find<HTMLInputElement>('.report input').click();
    await drawn();
    expect(text()).toContain('pantry-api');
  });

  it('says when it could not be read', async () => {
    const overlay = setup({ loadRecap: () => Promise.reject(new Error('no')) });
    overlay.reportOpen.value = true;
    await vi.waitFor(() => expect(find('.report').textContent).toContain("Couldn't read"));
  });
});

describe('page', () => {
  it('shows the demo card only on the public page', async () => {
    setup();
    await drawn();
    expect(find('.hosted')).toBeNull();
    document.body.replaceChildren((root = document.createElement('div')));
    setup({ hosted: true });
    await drawn();
    expect(find('.hosted').textContent).toContain('npx orderup-cli');
  });
});

describe('command menu', () => {
  const type = async (text: string) => {
    const box = find<HTMLInputElement>('.commands input');
    box.value = text;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await effects();
  };

  it('goes to a cook by name, and gives the keyboard back', async () => {
    const overlay = setup();
    show(overlay, session(), session({ sessionId: 's2', repo: 'sourdough' }));
    await drawn();
    const from = find<HTMLButtonElement>('.rail-find');
    from.focus();
    from.click();
    await effects();
    expect(document.activeElement).toBe(find('.commands input'));

    await type('sour');
    find('.commands input').dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Enter', bubbles: true }),
    );
    await effects();
    expect(onPick).toHaveBeenCalledWith('s2');
    expect(find('.commands')).toBeNull();
    expect(document.activeElement).toBe(from);
  });

  it('opens a board and says when nothing matches', async () => {
    const onBoard = vi.fn();
    const overlay = setup({ onBoard });
    show(overlay, session());
    overlay.commandsOpen.value = true;
    await effects();
    await type('zzzz');
    expect(find('.commands [role=status]').textContent).toContain('zzzz');
    await type('pull');
    find<HTMLElement>('.commands [role=option]').click();
    expect(onBoard).toHaveBeenCalledWith('pulls');
  });
});

describe('rail', () => {
  it('counts the cooks and goes through those of a state', async () => {
    const overlay = setup();
    show(
      overlay,
      session(),
      session({ sessionId: 's2' }),
      session({ sessionId: 's3', state: 'idle' }),
    );
    await drawn();
    const cooking = [...root.querySelectorAll<HTMLButtonElement>('.counts button')].find((b) =>
      b.textContent?.includes('cooking'),
    )!;
    expect(cooking.textContent).toContain('2');
    cooking.click();
    expect(onPick).toHaveBeenLastCalledWith('s1');
    overlay.openId.value = 's1';
    cooking.click();
    expect(onPick).toHaveBeenLastCalledWith('s2');
  });

  it('closes what is on top first', async () => {
    const overlay = setup();
    show(overlay, session());
    overlay.openId.value = 's1';
    overlay.alertsOpen.value = true;
    overlay.helpOpen.value = true;
    await effects();
    expect(find('.help').textContent).toContain('Ctrl');
    overlay.dismiss();
    expect(overlay.helpOpen.value).toBe(false);
    expect(overlay.alertsOpen.value).toBe(true);
    overlay.dismiss();
    overlay.dismiss();
    expect(overlay.openId.value).toBeNull();
    expect(overlay.dismiss()).toBe(false);
  });
});

describe('hint', () => {
  it('goes away for good once something was opened', async () => {
    localStorage.clear();
    const overlay = setup();
    overlay.hint.value = [{ text: 'Click a cook' }];
    await drawn();
    expect(find('.hint').textContent).toContain('Click a cook');
    show(overlay, session());
    overlay.openId.value = 's1';
    await drawn();
    expect(find('.hint')).toBeNull();
    root.remove();
    root = document.createElement('div');
    document.body.append(root);
    setup();
    expect(find('.hint')).toBeNull();
  });
});
