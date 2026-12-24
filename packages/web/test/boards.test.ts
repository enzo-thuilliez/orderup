import { describe, expect, it } from 'vitest';
import type { ReportCard } from 'orderup-shared';
import { demoCards, demoPulls, demoTickets } from '../src/demo/tickets';
import {
  boardNote,
  cardTags,
  isReading,
  issueBoard,
  pullBoard,
  reportBoard,
  wrap,
} from '../src/logic/boards';

describe('issueBoard', () => {
  const tickets = { ...demoTickets(), repoId: '/r' };

  it('shows the issues in the kitchen of the crew only', () => {
    expect(issueBoard(tickets, '/r')).toMatchObject({ note: null });
    expect(issueBoard(tickets, '/r').items).toHaveLength(6);
    expect(issueBoard(tickets, undefined).items).toHaveLength(6);
    expect(issueBoard(tickets, '/other')).toMatchObject({ items: [] });
    expect(issueBoard(tickets, '/other').note).toContain('another repo');
  });

  it('says why it is empty', () => {
    expect(issueBoard(null, '/r').note).toContain('orderup --crew');
    expect(issueBoard({ ...tickets, tickets: [] }, '/r').note).toBe('No open issue.');
    const source = { status: 'ok' as const, message: null, updatedAt: null };
    expect(boardNote(source, null)).toBe('Asking GitHub…');
    expect(boardNote({ ...source, status: 'gh-missing' }, null)).toContain('Install');
    expect(boardNote({ ...source, status: 'unauthenticated' }, null)).toContain('gh auth login');
  });

  it('keeps the last good list next to the problem', () => {
    const stale = { ...tickets, status: 'error' as const, message: 'gh timed out' };
    const board = issueBoard(stale, '/r');
    expect(board.items).toHaveLength(6);
    expect(board.note).toBe("Couldn't read GitHub: gh timed out.");
  });
});

describe('pullBoard', () => {
  it('says how each pull request is doing', () => {
    const { items } = pullBoard(demoPulls(), undefined);
    expect(items.map((i) => [i.tone, i.tags])).toEqual([
      ['good', ['checks passing', 'approved', 'fix/48-salt']],
      ['busy', ['checks running', 'needs a review', 'feat/47-dessert']],
      ['bad', ['draft', 'checks failing', 'fix/45-oven']],
    ]);
    expect(pullBoard({ ...demoPulls(), pulls: [] }, null).note).toBe('No open pull request.');
  });
});

describe('reportBoard', () => {
  const { cards } = demoCards();
  const map = (...list: ReportCard[]) => new Map(list.map((c) => [c.id, c]));
  const base = cards[0]!;

  it('lists the reports of the crew, latest first', () => {
    const board = reportBoard(map(...cards), '/r', '/r');
    expect(board.items.map((i) => [i.label, i.tone, i.tags[0]])).toEqual([
      ['#48', 'busy', 'order up!'],
      ['#47', null, 'cooking'],
      ['#42', 'good', 'approved'],
    ]);
    expect(reportBoard(map(...cards), '/r', '/other').note).toContain('another repo');
    expect(reportBoard(map(), '/r', '/r').note).toContain('No report yet');
    expect(reportBoard(null, undefined, '/r').note).toContain('orderup --crew');
  });

  it('says what went wrong', () => {
    const malformed = { ...base, malformed: true, report: null, rawText: 'Oops' } as ReportCard;
    const [item] = reportBoard(map({ ...malformed, ticket: null }), '/r', '/r').items;
    expect(item).toMatchObject({
      label: 'Order',
      title: 'Your order: no proper report',
      tone: 'bad',
    });
    expect(cardTags({ ...base, runStatus: 'usage_cap_reached' })).toContain('daily budget reached');
    const report = { ...base.report!, unmerged: ['station/hot'] };
    expect(cardTags({ ...base, report } as ReportCard)).toContain('needs you');
  });
});

describe('issues in the hands of the chef', () => {
  it('says so, until the work is approved', () => {
    const tickets = demoTickets();
    const { repo, number } = tickets.tickets[0]!;
    const card = { ...demoCards().cards[0]!, ticket: { repo: repo.toUpperCase(), number } };
    const first = (...cards: ReportCard[]) =>
      issueBoard(tickets, undefined, new Map(cards.map((c) => [c.id, c]))).items[0]!;
    expect(first()).toMatchObject({ ticket: { repo, number }, cardId: undefined, tone: null });
    expect(first(card)).toMatchObject({ cardId: card.id, tone: 'busy' });
    expect(first(card).tags[0]).toBe('chef: order up!');
    const again: ReportCard = { ...card, id: 'again', createdAt: 9, status: 'cooking' };
    expect(first(again, card).cardId).toBe('again');
    expect(first({ ...card, status: 'approved' }).cardId).toBeUndefined();
  });
});

describe('wrap', () => {
  const fits = (line: string) => line.length <= 10;
  it.each([
    ['', 3, []],
    ['short', 3, ['short']],
    ['one two three four', 3, ['one two', 'three four']],
    ['one two three four', 1, ['one two t…']],
    ['a verylongwordindeed b', 3, ['a', 'verylongw…']],
  ])('%s', (text, max, lines) => {
    expect(wrap(text, fits, max)).toEqual(lines);
  });
});

it('isReading: close to the board and facing it', () => {
  const board = { x: -8, z: 0 };
  expect(isReading({ x: -6, z: 0 }, { x: -7, z: 0 }, board)).toBe(true);
  expect(isReading({ x: -6, z: 0 }, { x: -5, z: 0 }, board)).toBe(false);
  expect(isReading({ x: 0, z: 0 }, { x: -1, z: 0 }, board)).toBe(false);
});
