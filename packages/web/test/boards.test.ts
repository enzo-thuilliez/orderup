import { describe, expect, it } from 'vitest';
import { demoTickets } from '../src/demo/tickets';
import { boardNote, isReading, issueBoard, wrap } from '../src/logic/boards';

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
