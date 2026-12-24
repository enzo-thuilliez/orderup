import { describe, expect, it } from 'vitest';
import { demoRecap } from '../src/demo/recap';
import { receiptFileName, receiptRows, receiptText } from '../src/logic/receipt';

const day = new Date(2026, 11, 24, 15).getTime();
const recap = demoRecap(day);
const text = (over = {}, showRepos = false) =>
  receiptText(receiptRows({ ...recap, ...over }, showRepos));

describe('service report', () => {
  it('sums up the day', () => {
    expect(text()).toMatch(/Thursday,? 24 December 2026/);
    expect(text()).toContain('Time cooking: 4h 24m');
    expect(text()).toContain('Longest dish: 47m');
    expect(text()).toContain('Rush hour: 14:00 to 15:00');
    expect(text({ busiestHour: 23 })).toContain('23:00 to 00:00');
    expect(receiptFileName(recap)).toBe('orderup-2026-12-24.png');
  });

  it('names no repo and no MCP server unless asked', () => {
    const tools = [
      { name: 'mcp__acme-crm__search', count: 3 },
      { name: 'Edit', count: 4 },
      { name: 'mcp__acme-crm__write', count: 2 },
    ];
    expect(text({ tools })).toContain('MCP tools: × 5. Edit: × 4');
    expect(text({ tools })).not.toMatch(/acme|pantry-api/);
    expect(text({}, true)).toContain('pantry-api');
  });

  it('handles a day without service', () => {
    expect(text({ sessions: 0 })).toContain('No service yet today.');
    expect(text({ sessions: 0 })).not.toContain('Cooks');
  });
});
