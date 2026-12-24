import type { RecapResponse } from 'orderup-shared';

/** A made-up day for `?demo`. */
export function demoRecap(now = Date.now()): RecapResponse {
  const d = new Date(now);
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return {
    from,
    to: from + 24 * 60 * 60_000,
    sessions: 5,
    repos: ['orderup', 'pantry-api', 'sourdough', 'notes'],
    turns: 34,
    helpers: 9,
    cookingMs: 4.4 * 60 * 60_000,
    waitingMs: 38 * 60_000,
    tools: [
      { name: 'Edit', count: 212 },
      { name: 'Bash', count: 187 },
      { name: 'Read', count: 164 },
      { name: 'Grep', count: 71 },
      { name: 'WebSearch', count: 12 },
    ],
    tokens: { input: 420_000, output: 310_000, cacheRead: 18_200_000, cacheWrite: 1_100_000 },
    busiestHour: 14,
    longestTurn: { repo: 'pantry-api', ms: 47 * 60_000 },
  };
}
