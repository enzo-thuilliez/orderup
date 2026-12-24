import {
  HEAD_CHEF,
  isStation,
  REPORT_SCHEMA_VERSION,
  type ReportBlock,
  type TicketRef,
  type WorkStation,
} from 'orderup-shared';

const MAX_SUMMARY = 600;

export type ReportResult =
  /** The final text has no `json` block. */
  | { kind: 'none' }
  | { kind: 'report'; report: ReportBlock }
  /** More than one block, bad JSON, wrong shape, or another task's id. */
  | { kind: 'malformed' };

/** Reads the report block out of the chef's final text (ADR-016 point 5). */
export function readReport(text: string, taskId: string): ReportResult {
  const blocks = [...text.matchAll(/^```json[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm)];
  if (blocks.length === 0) return { kind: 'none' };
  if (blocks.length > 1) return { kind: 'malformed' };
  let value: unknown;
  try {
    value = JSON.parse(blocks[0]![1]!);
  } catch {
    return { kind: 'malformed' };
  }
  const report = toReport(value);
  return report?.taskId === taskId ? { kind: 'report', report } : { kind: 'malformed' };
}

/** Null unless `value` is exactly a schema 1 report. It comes from a model: trust nothing. */
function toReport(value: unknown): ReportBlock | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const { taskId, summary, prUrl, stations, filesChanged, unmerged } = v;
  if (v.schema !== REPORT_SCHEMA_VERSION || typeof taskId !== 'string') return null;
  if (typeof summary !== 'string' || summary.length > MAX_SUMMARY) return null;
  if (prUrl !== null && !(typeof prUrl === 'string' && isWebUrl(prUrl))) return null;
  if (!isStrings(stations) || !isStrings(filesChanged) || !isStrings(unmerged)) return null;
  if (!stations.every((s): s is WorkStation => isStation(s) && s !== HEAD_CHEF)) return null;
  const ticket = toTicket(v.ticket);
  if (ticket === undefined) return null;
  return {
    schema: REPORT_SCHEMA_VERSION,
    taskId,
    ticket,
    stations,
    summary,
    prUrl,
    filesChanged,
    unmerged,
  };
}

function toTicket(value: unknown): TicketRef | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'object') return undefined;
  const { repo, number } = value as Record<string, unknown>;
  if (typeof repo !== 'string' || !Number.isSafeInteger(number)) return undefined;
  return { repo, number: number as number };
}

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** The kitchen makes it a link: `https:` only, never `javascript:`. */
function isWebUrl(url: string): boolean {
  return URL.canParse(url) && new URL(url).protocol === 'https:';
}
