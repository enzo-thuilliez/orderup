import { expect, it } from 'vitest';
import { recoveryText } from '../src/crew.js';

it('says what a crashed crew left, and nothing otherwise', () => {
  expect(recoveryText(null)).toBe('');
  expect(recoveryText({ runs: [], removed: ['/w/a'], kept: [] })).toBe('');
  expect(recoveryText({ runs: [], removed: [], kept: [{ path: '/w/b', reason: 'unknown' }] })).toBe(
    '',
  );
  const text = recoveryText({
    runs: ['r1'],
    removed: [],
    kept: [{ path: '/w/c', reason: 'unpushed' }],
  });
  expect(text).toContain('1 run(s) marked as failed');
  expect(text).toContain('/w/c (commits not pushed)');
});
