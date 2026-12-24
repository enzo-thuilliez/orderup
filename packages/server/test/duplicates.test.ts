import { expect, it } from 'vitest';
import { RecentPayloads } from '../src/sources/duplicates.js';

it('drops the second copy of a payload, for a few seconds', () => {
  const recent = new RecentPayloads();
  const call = { session_id: 's1', hook_event_name: 'PreToolUse', tool_use_id: 'a' };
  expect(recent.has(call, 0)).toBe(false);
  expect(recent.has({ ...call }, 100)).toBe(true);
  expect(recent.has({ ...call, tool_use_id: 'b' }, 100)).toBe(false);
  expect(recent.has(call, 6_000)).toBe(false);
});
