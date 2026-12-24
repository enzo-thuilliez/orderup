/** What the service report says, line by line. Pure: `ui/receiptCanvas.ts` draws it. */
import type { RecapResponse } from 'orderup-shared';
import { formatTokens, totalTokens } from './cook';

export type ReceiptRow =
  | { kind: 'title' | 'text'; text: string }
  | { kind: 'pair'; label: string; value: string }
  | { kind: 'rule' };

const TOP_TOOLS = 5;

/** `showRepos` is off by default: the picture is made to be posted. */
export function receiptRows(recap: RecapResponse, showRepos: boolean): ReceiptRow[] {
  const date = new Date(recap.from).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const head: ReceiptRow[] = [
    { kind: 'title', text: 'SERVICE REPORT' },
    { kind: 'text', text: date },
    { kind: 'rule' },
  ];
  const foot: ReceiptRow[] = [{ kind: 'rule' }, { kind: 'text', text: 'npx orderup-cli' }];
  if (!recap.sessions) {
    return [...head, { kind: 'text', text: 'No service yet today.' }, ...foot];
  }

  const { busiestHour: hour, longestTurn: longest } = recap;
  const rows: ReceiptRow[] = [
    ...head,
    pair('Cooks', recap.sessions),
    pair('Dishes ordered', recap.turns),
    ...(recap.helpers ? [pair('Helpers', recap.helpers)] : []),
    pair('Kitchens', recap.repos.length),
    { kind: 'rule' },
    pair('Time cooking', hoursAndMinutes(recap.cookingMs)),
    pair('Waiting for you', hoursAndMinutes(recap.waitingMs)),
    ...(hour === null ? [] : [pair('Rush hour', `${clock(hour)} to ${clock((hour + 1) % 24)}`)]),
    ...(longest ? [pair('Longest dish', hoursAndMinutes(longest.ms))] : []),
  ];
  const tools = groupTools(recap.tools).slice(0, TOP_TOOLS);
  if (tools.length) {
    rows.push({ kind: 'rule' }, ...tools.map((t) => pair(t.name, `× ${t.count}`)));
  }
  rows.push({ kind: 'rule' }, pair('Tokens', formatTokens(totalTokens(recap.tokens))));
  if (showRepos) {
    rows.push({ kind: 'rule' }, ...recap.repos.map((text) => ({ kind: 'text' as const, text })));
  }
  return [...rows, ...foot];
}

/** An MCP tool's name can tell which services someone uses: they all count as one. */
function groupTools(tools: RecapResponse['tools']): RecapResponse['tools'] {
  const counts = new Map<string, number>();
  for (const { name, count } of tools) {
    const shown = name.startsWith('mcp__') ? 'MCP tools' : name;
    counts.set(shown, (counts.get(shown) ?? 0) + count);
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** The same report for a screen reader. */
export function receiptText(rows: readonly ReceiptRow[]): string {
  return rows
    .flatMap((r) =>
      r.kind === 'rule' ? [] : r.kind === 'pair' ? `${r.label}: ${r.value}` : r.text,
    )
    .join('. ');
}

/** `orderup-2026-12-24.png`, local date. */
export function receiptFileName(recap: RecapResponse): string {
  const d = new Date(recap.from);
  const two = (n: number) => String(n).padStart(2, '0');
  return `orderup-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.png`;
}

function pair(label: string, value: string | number): ReceiptRow {
  return { kind: 'pair', label, value: String(value) };
}

/** `47m`, `4h 24m`. */
function hoursAndMinutes(ms: number): string {
  const m = Math.round(ms / 60_000);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

function clock(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}
