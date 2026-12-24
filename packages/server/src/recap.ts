/**
 * Today in the kitchen, from the transcripts on disk (`GET /recap`). Reads file names, times, tool
 * names and token counts. Prompt text, commands and paths never leave the parser.
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { RecapResponse, TokenUsage } from 'orderup-shared';
import type { SessionEvent } from './sessions/machine.js';
import { gitRepoName, isUnderTmpdir } from './sessions/store.js';
import { isObject, isSubagentTool, obj, str } from './sources/hooks.js';
import { TranscriptParser, listJsonl, tokenUsage } from './sources/transcripts.js';

type Json = Record<string, unknown>;

/**
 * Between two lines, time counts up to here. A longer silence is a closed laptop or a user who
 * went away, not work or a cook kept waiting.
 */
export const MAX_GAP_MS = 30 * 60_000;

/** Lines older than this can't change today's figures: they are skipped without parsing. */
const LOOK_BACK_MS = 24 * 60 * 60_000;

/** Tools that ask the user something. Permission prompts leave no trace in transcripts. */
const ASKING = new Set(['AskUserQuestion', 'ExitPlanMode']);

export interface RecapOptions {
  projectsDir: string;
  now?: number;
  ignoreCwd?: (cwd: string) => boolean;
  repoOf?: (cwd: string) => string | null;
}

/** `computeRecap`, shared between requests that come while one is running. */
export function recapOnDemand(options: RecapOptions): () => Promise<RecapResponse> {
  let running: Promise<RecapResponse> | null = null;
  return () => (running ??= computeRecap(options).finally(() => (running = null)));
}

export async function computeRecap(options: RecapOptions): Promise<RecapResponse> {
  const { projectsDir, now = Date.now(), repoOf = gitRepoName } = options;
  const ignoreCwd = options.ignoreCwd ?? isUnderTmpdir;
  const day = new Day(now);
  const skipBefore = new Date(day.from - LOOK_BACK_MS).toISOString();
  const repos = new Map<string, string>();

  for (const file of await listJsonl(projectsDir)) {
    const info = await stat(file).catch(() => null);
    if (!info || info.mtimeMs < day.from) continue;

    const fallbackId = path.basename(file, '.jsonl');
    const parser = new TranscriptParser();
    const clock = new CookClock(day);
    let ignored = false;
    try {
      for await (const line of linesOf(file)) {
        if (ignored) break;
        if (isOld(line, skipBefore)) continue;
        const entry = parseJson(line);
        if (!entry) continue;
        const cwd = str(entry.cwd);
        if (cwd) {
          ignored = ignoreCwd(cwd);
          if (ignored) break;
          let repo = repos.get(cwd);
          if (repo === undefined) {
            repo = repoOf(cwd) ?? (cwd.split(/[\\/]/).filter(Boolean).pop() || 'kitchen');
            repos.set(cwd, repo);
          }
          clock.repo ??= repo;
        }
        // A resumed or forked session starts with a copy of the lines of the first one.
        const at = Date.parse(str(entry.timestamp) ?? '');
        const uuid = str(entry.uuid);
        if (!Number.isFinite(at) || (uuid && day.has(at) && !day.isNew(uuid))) continue;
        if (day.has(at)) day.addUsage(entry);
        for (const event of parser.parseEntry(entry, fallbackId)) clock.on(event);
      }
    } catch {
      // Deleted or unreadable: the report goes on without it.
    }
  }
  return day.report();
}

/** The figures of one day, local time. */
class Day {
  readonly from: number;
  readonly to: number;
  readonly sessions = new Set<string>();
  turns = 0;
  helpers = 0;
  cookingMs = 0;
  waitingMs = 0;
  longest: { repo: string; ms: number } | null = null;
  readonly #hours = new Array<number>(24).fill(0);
  readonly #repos = new Map<string, number>();
  readonly #tools = new Map<string, number>();
  readonly #lines = new Set<string>();
  /** By message id: one message is split over several lines, each with its latest usage. */
  readonly #usage = new Map<string, TokenUsage>();

  constructor(now: number) {
    const d = new Date(now);
    this.from = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    this.to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  }

  has(at: number): boolean {
    return at >= this.from && at < this.to;
  }

  isNew(uuid: string): boolean {
    if (this.#lines.has(uuid)) return false;
    this.#lines.add(uuid);
    return true;
  }

  addUsage(entry: Json): void {
    const message = obj(entry.message);
    const usage = obj(message?.usage);
    const id = str(message?.id);
    if (entry.type === 'assistant' && usage && id) this.#usage.set(id, tokenUsage(usage));
  }

  addTool(name: string): void {
    this.#tools.set(name, (this.#tools.get(name) ?? 0) + 1);
  }

  addRepo(repo: string, ms: number): void {
    this.#repos.set(repo, (this.#repos.get(repo) ?? 0) + ms);
  }

  /** The part of a time span that falls today. */
  clip(start: number, end: number): [number, number] {
    return [
      Math.max(start, this.from),
      Math.max(Math.max(start, this.from), Math.min(end, this.to)),
    ];
  }

  addCooking(start: number, end: number): void {
    this.cookingMs += end - start;
    for (let t = start; t < end;) {
      const d = new Date(t);
      const hour = d.getHours();
      const next = Math.min(end, d.setMinutes(60, 0, 0));
      this.#hours[hour]! += next - t;
      t = next;
    }
  }

  report(): RecapResponse {
    const tokens: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    for (const u of this.#usage.values()) {
      tokens.input += u.input;
      tokens.output += u.output;
      tokens.cacheRead += u.cacheRead;
      tokens.cacheWrite += u.cacheWrite;
    }
    const most = Math.max(...this.#hours);
    return {
      from: this.from,
      to: this.to,
      sessions: this.sessions.size,
      repos: descending(this.#repos).map(([name]) => name),
      turns: this.turns,
      helpers: this.helpers,
      cookingMs: this.cookingMs,
      waitingMs: this.waitingMs,
      tools: descending(this.#tools).map(([name, count]) => ({ name, count })),
      tokens,
      busiestHour: most > 0 ? this.#hours.indexOf(most) : null,
      longestTurn: this.longest,
    };
  }
}

/** Follows one transcript and gives the day its cooking and waiting time. */
class CookClock {
  repo: string | null = null;
  #mode: 'away' | 'cooking' | 'waiting' = 'away';
  #last = 0;
  #turnMs = 0;

  constructor(private readonly day: Day) {}

  on(event: SessionEvent): void {
    const { day } = this;
    const at = Math.max(event.at, this.#last);
    this.#spend(at);
    this.#last = at;
    const today = day.has(event.at);
    if (today) {
      day.sessions.add(event.sessionId);
      day.addRepo(this.repo ?? 'kitchen', 0);
    }

    switch (event.type) {
      case 'prompt':
        this.#turnMs = 0;
        this.#mode = 'cooking';
        if (today) day.turns++;
        break;
      case 'tool.start':
        this.#mode = ASKING.has(event.tool) ? 'waiting' : 'cooking';
        if (today) {
          day.addTool(event.tool);
          if (isSubagentTool(event.tool)) day.helpers++;
        }
        break;
      case 'tool.end':
        this.#mode = 'cooking';
        break;
      case 'stop':
      case 'interrupt':
      case 'failure':
        this.#mode = 'waiting';
        break;
      default:
        break;
    }
  }

  /** What the cook did from the last event until `at`. */
  #spend(at: number): void {
    const gap = at - this.#last;
    if (this.#mode === 'away' || gap <= 0) return;
    if (this.#mode === 'waiting') {
      const [start, end] = this.day.clip(this.#last, at);
      if (gap <= MAX_GAP_MS) this.day.waitingMs += end - start;
      return;
    }
    const [start, end] = this.day.clip(this.#last, this.#last + Math.min(gap, MAX_GAP_MS));
    if (end <= start) return;
    const repo = this.repo ?? 'kitchen';
    this.day.addCooking(start, end);
    this.day.addRepo(repo, end - start);
    this.#turnMs += end - start;
    if (this.#turnMs > (this.day.longest?.ms ?? 0)) this.day.longest = { repo, ms: this.#turnMs };
  }
}

/** Whether every timestamp of a raw line is before `iso`. Avoids parsing yesterday's lines. */
function isOld(line: string, iso: string): boolean {
  const key = '"timestamp":"';
  let found = false;
  for (let i = line.indexOf(key); i >= 0; i = line.indexOf(key, i + key.length)) {
    if (line.slice(i + key.length, i + key.length + iso.length) >= iso) return false;
    found = true;
  }
  return found;
}

function parseJson(line: string): Json | null {
  try {
    const entry: unknown = JSON.parse(line);
    return isObject(entry) ? entry : null;
  } catch {
    return null;
  }
}

/** Reads by chunks, so live updates get their turn between two of them. */
async function* linesOf(file: string): AsyncGenerator<string> {
  let rest = '';
  for await (const chunk of createReadStream(file, { encoding: 'utf8', highWaterMark: 1 << 18 })) {
    const lines = (rest + (chunk as string)).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) if (line) yield line;
  }
}

function descending(counts: ReadonlyMap<string, number>): [string, number][] {
  return [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
}
