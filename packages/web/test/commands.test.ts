import { describe, expect, it } from 'vitest';
import { fuzzyScore, rankCommands } from '../src/logic/commands';

const titles = (query: string, list: { title: string; words?: string }[]) =>
  rankCommands(query, list).map((c) => c.title);

const MENU = [
  { title: 'orderup' },
  { title: 'pantry-api' },
  { title: 'Open the issues', words: 'board tickets github' },
  { title: 'Open the pull requests', words: 'board pr' },
  { title: 'Settings', words: 'sound volume notifications graphics quality' },
  { title: 'Walk in the kitchen' },
];

describe('rankCommands', () => {
  it('keeps the order when nothing is typed', () => {
    expect(titles('  ', MENU)).toEqual(MENU.map((c) => c.title));
  });
  it('puts the start of a title, then of a word, first', () => {
    expect(titles('or', MENU)[0]).toBe('orderup');
    expect(titles('api', MENU)[0]).toBe('pantry-api');
    expect(titles('pull', MENU)[0]).toBe('Open the pull requests');
  });
  it('finds initials and letters left out', () => {
    expect(titles('opr', MENU)[0]).toBe('Open the pull requests');
    expect(titles('ptry', MENU)[0]).toBe('pantry-api');
  });
  it('finds by other words, after the titles', () => {
    expect(titles('volume', MENU)).toEqual(['Settings']);
    const list = [{ title: 'Alerts', words: 'sound' }, { title: 'Sound' }];
    expect(titles('sound', list)).toEqual(['Sound', 'Alerts']);
  });
  it('ignores case and accents, and drops what has no match', () => {
    expect(titles('ENTREE', [{ title: 'Entrée froide' }])).toHaveLength(1);
    expect(titles('zzz', MENU)).toEqual([]);
    expect(fuzzyScore('ba', 'abc')).toBeNull();
  });
});
