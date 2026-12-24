import { createReadStream, watch, type FSWatcher } from 'node:fs';
import { open, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { StringDecoder } from 'node:string_decoder';
import type { TokenUsage } from 'orderup-shared';
import type { SessionEvent } from '../sessions/machine.js';
import { failureReason, isObject, isSubagentTool, obj, str, toolTarget } from './hooks.js';

type Json = Record<string, unknown>;

interface SessionUsage {
  /** Latest usage per assistant message id: one message is split over several lines. */
  byMessage: Map<string, TokenUsage>;
  totals: TokenUsage;
}

/**
 * Stateful parser for Claude Code transcript lines (`~/.claude/projects/**\/*.jsonl`).
 * Emits token usage for every session, and state events that the store only uses for
 * sessions without hooks (ADR-001). Prompt text is never read beyond its type.
 */
export class TranscriptParser {
  readonly #usage = new Map<string, SessionUsage>();
  /** Open Task/Agent tool_use ids per session, to match their tool_result. */
  readonly #pendingSubagents = new Map<string, Set<string>>();

  /** Frees what is kept for a session. Parsing its lines again restores it. */
  forget(sessionId: string): void {
    this.#usage.delete(sessionId);
    this.#pendingSubagents.delete(sessionId);
  }

  parse(line: string, fallbackSessionId: string): SessionEvent[] {
    let entry: unknown;
    try {
      entry = JSON.parse(line);
    } catch {
      return [];
    }
    return isObject(entry) ? this.parseEntry(entry, fallbackSessionId) : [];
  }

  /** Same, for a line that is already parsed. */
  parseEntry(entry: Json, fallbackSessionId: string): SessionEvent[] {
    const type = str(entry.type);
    const message = obj(entry.message);
    const compacted = type === 'system' && entry.subtype === 'compact_boundary';
    if (((type !== 'user' && type !== 'assistant') || !message) && !compacted) return [];

    const sessionId = str(entry.sessionId) ?? fallbackSessionId;
    const cwd = str(entry.cwd);
    const at = Date.parse(str(entry.timestamp) ?? '') || Date.now();
    const base = { sessionId, at, ...(cwd ? { cwd } : {}) };
    // Subagent (sidechain) lines count towards tokens but don't drive the chef's state.
    const sidechain = entry.isSidechain === true;
    if (!message) return sidechain ? [] : [{ ...base, type: 'compact' }];
    const events: SessionEvent[] = [];

    if (type === 'assistant') {
      const tokens = this.#addUsage(sessionId, message);
      const context = sidechain ? null : contextOf(message);
      if (tokens) events.push({ ...base, type: 'usage', tokens, ...(context ? { context } : {}) });
      if (sidechain) return events;
      if (entry.isApiErrorMessage === true) {
        events.push({ ...base, type: 'failure', reason: failureReason(entry.error) });
        return events;
      }

      const toolUses = blocks(message.content).filter((b) => b.type === 'tool_use');
      for (const block of toolUses) {
        const tool = str(block.name) ?? 'tool';
        const input = obj(block.input);
        const id = str(block.id);
        const subagent =
          isSubagentTool(tool) && id ? { id, type: str(input?.subagent_type) } : undefined;
        if (subagent) this.#pending(sessionId).add(subagent.id);
        events.push({
          ...base,
          type: 'tool.start',
          tool,
          target: toolTarget(input, cwd),
          ...(subagent ? { subagent } : {}),
        });
      }
      const stopReason = str(message.stop_reason);
      if (toolUses.length === 0 && (stopReason === 'end_turn' || stopReason === 'stop_sequence')) {
        events.push({ ...base, type: 'stop' });
      }
      return events;
    }

    // type === 'user'
    // The summary a compaction leaves is not something the user asked.
    if (sidechain || entry.isMeta === true || entry.isCompactSummary === true) return events;
    const content = message.content;
    if (typeof content === 'string') {
      if (isInterrupt(content)) events.push({ ...base, type: 'interrupt' });
      else if (!isLocalCommand(content)) events.push({ ...base, type: 'prompt' });
      return events;
    }
    const results = blocks(content).filter((b) => b.type === 'tool_result');
    if (results.length === 0) {
      const interrupted = blocks(content).some((b) => isInterrupt(str(b.text) ?? ''));
      events.push({ ...base, type: interrupted ? 'interrupt' : 'prompt' });
      return events;
    }
    for (const result of results) {
      const id = str(result.tool_use_id);
      const pending = this.#pending(sessionId);
      const subagentId = id && pending.delete(id) ? id : undefined;
      events.push({ ...base, type: 'tool.end', ...(subagentId ? { subagentId } : {}) });
    }
    return events;
  }

  #addUsage(sessionId: string, message: Json): TokenUsage | null {
    const usage = obj(message.usage);
    const messageId = str(message.id);
    if (!usage || !messageId) return null;

    let session = this.#usage.get(sessionId);
    if (!session) {
      session = {
        byMessage: new Map(),
        totals: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      };
      this.#usage.set(sessionId, session);
    }
    const next = tokenUsage(usage);
    const prev = session.byMessage.get(messageId);
    session.byMessage.set(messageId, next);
    const t = session.totals;
    session.totals = {
      input: t.input + next.input - (prev?.input ?? 0),
      output: t.output + next.output - (prev?.output ?? 0),
      cacheRead: t.cacheRead + next.cacheRead - (prev?.cacheRead ?? 0),
      cacheWrite: t.cacheWrite + next.cacheWrite - (prev?.cacheWrite ?? 0),
    };
    return session.totals;
  }

  #pending(sessionId: string): Set<string> {
    let set = this.#pendingSubagents.get(sessionId);
    if (!set) {
      set = new Set();
      this.#pendingSubagents.set(sessionId, set);
    }
    return set;
  }
}

export interface TranscriptTailOptions {
  projectsDir: string;
  /**
   * Every event from one read of a file up to its current end, in order. A transcript replayed
   * at startup arrives as one batch, so the store never shows its intermediate states.
   */
  onEvents: (events: SessionEvent[]) => void;
  /** The last raw lines of each read, for the cook logs. `call`: what started a subagent. */
  onLines?: (lines: string[], sessionId: string, call: string | null) => void;
  /** At startup, only files modified this recently are read. Default: 1 hour. */
  recentMs?: number;
  /** Retry delay while `projectsDir` doesn't exist yet. Default: 5 s. */
  retryMs?: number;
}

/** A replayed transcript can be huge; a cook log only keeps its last entries. */
const MAX_RECENT_LINES = 2_000;

interface TailedFile {
  offset: number;
  /** End of the last complete line: where reading resumes after `release`. */
  lineEnd: number;
  group: TailedSession;
  rest: string;
  decoder: StringDecoder;
  sessionId: string;
  /** Subagent transcripts: the tool call that started it, from the `.meta.json` next to it. */
  call: string | null;
  reading: Promise<void> | null;
  again: boolean;
}

/** A session's transcript and those of its subagents (`<id>.jsonl`, `<id>/subagents/*.jsonl`). */
interface TailedSession {
  files: Map<string, TailedFile>;
  /** Session ids its lines carry. */
  ids: Set<string>;
  lastReadAt: number;
  /** Its parser state was freed: read the files again, up to their offset, before going on. */
  released: boolean;
  restoring: Promise<void> | null;
}

/**
 * Follows transcript files: reads recent ones at startup, then reads appended lines as
 * files change. Files first seen after startup are read from the beginning.
 */
export class TranscriptTail {
  readonly #options: TranscriptTailOptions & { recentMs: number; retryMs: number };
  readonly #parser = new TranscriptParser();
  readonly #files = new Map<string, TailedFile>();
  readonly #sessions = new Map<string, TailedSession>();
  #watcher: FSWatcher | null = null;
  #retry: NodeJS.Timeout | null = null;
  #stopped = false;

  constructor(options: TranscriptTailOptions) {
    this.#options = { recentMs: 60 * 60_000, retryMs: 5_000, ...options };
  }

  async start(): Promise<void> {
    if (this.#stopped) return;
    const { projectsDir, recentMs, retryMs } = this.#options;
    try {
      // Watch before scanning so nothing written during the scan is missed.
      this.#watcher = watch(projectsDir, { recursive: true }, (_event, name) => {
        if (name && name.toString().endsWith('.jsonl')) {
          void this.#read(path.join(projectsDir, name.toString()));
        }
      });
      this.#watcher.on('error', () => this.#restart());
    } catch {
      this.#retry = setTimeout(() => void this.start(), retryMs);
      this.#retry.unref();
      return;
    }

    const cutoff = Date.now() - recentMs;
    for (const file of await listJsonl(projectsDir)) {
      if (this.#stopped) return;
      const info = await stat(file).catch(() => null);
      if (info && info.mtimeMs >= cutoff) await this.#read(file);
    }
  }

  stop(): void {
    this.#stopped = true;
    this.#watcher?.close();
    this.#watcher = null;
    if (this.#retry) clearTimeout(this.#retry);
  }

  /**
   * Frees the token bookkeeping of sessions that are not in the kitchen (`isLive`) and whose
   * files have been quiet for `quietMs`. Only a byte offset per file is kept, so lines already
   * seen never bring a cook back; if the session goes on, its totals are rebuilt first.
   */
  release(isLive: (sessionId: string) => boolean, quietMs: number, now = Date.now()): void {
    const busy = new Set<string>();
    const quiet: TailedSession[] = [];
    for (const s of this.#sessions.values()) {
      if (s.released) continue;
      const reading = s.restoring !== null || [...s.files.values()].some((t) => t.reading);
      if (!reading && now - s.lastReadAt >= quietMs && ![...s.ids].some(isLive)) quiet.push(s);
      else for (const id of s.ids) busy.add(id);
    }
    for (const s of quiet) {
      if ([...s.ids].some((id) => busy.has(id))) continue;
      for (const id of s.ids) this.#parser.forget(id);
      s.ids.clear();
      for (const t of s.files.values()) {
        t.offset = t.lineEnd;
        t.rest = '';
        t.decoder = new StringDecoder('utf8');
      }
      s.released = true;
    }
  }

  /** Resolves once the file has been read up to its current end. */
  #read(file: string): Promise<void> {
    let tailed = this.#files.get(file);
    if (!tailed) {
      const group = this.#sessionOf(file);
      tailed = {
        offset: 0,
        lineEnd: 0,
        group,
        rest: '',
        decoder: new StringDecoder('utf8'),
        sessionId: path.basename(file, '.jsonl'),
        call: null,
        reading: null,
        again: false,
      };
      this.#files.set(file, tailed);
      group.files.set(file, tailed);
    }
    const t = tailed;
    if (t.reading) {
      t.again = true;
      return t.reading;
    }
    t.reading = (async () => {
      do {
        t.again = false;
        await this.#drain(file, t);
      } while (t.again && !this.#stopped);
    })().finally(() => {
      t.reading = null;
    });
    return t.reading;
  }

  #sessionOf(file: string): TailedSession {
    const [project = '', name = ''] = path
      .relative(this.#options.projectsDir, file)
      .split(path.sep);
    const key = path.join(project, path.basename(name, '.jsonl'));
    let session = this.#sessions.get(key);
    if (!session) {
      session = {
        files: new Map(),
        ids: new Set(),
        lastReadAt: 0,
        released: false,
        restoring: null,
      };
      this.#sessions.set(key, session);
    }
    return session;
  }

  /** Rebuilds the parser state of a released session. The events are old news: dropped. */
  #restore(s: TailedSession): Promise<void> {
    s.restoring ??= (async () => {
      for (const [file, t] of s.files) {
        if (t.offset === 0) continue;
        const seen = createReadStream(file, { end: t.offset - 1 });
        try {
          for await (const line of createInterface({ input: seen, crlfDelay: Infinity })) {
            for (const event of this.#parser.parse(line, t.sessionId)) s.ids.add(event.sessionId);
          }
        } catch {
          // Deleted since: its tokens are gone with it.
        }
      }
      s.released = false;
    })().finally(() => {
      s.restoring = null;
    });
    return s.restoring;
  }

  async #drain(file: string, t: TailedFile): Promise<void> {
    const handle = await open(file, 'r').catch(() => null);
    if (!handle) return;
    try {
      const { size } = await handle.stat();
      if (size === t.offset) return;
      if (t.group.released) await this.#restore(t.group);
      t.group.lastReadAt = Date.now();
      if (size < t.offset) {
        // Truncated or replaced: start over.
        t.offset = 0;
        t.lineEnd = 0;
        t.rest = '';
        t.decoder = new StringDecoder('utf8');
      }
      const events: SessionEvent[] = [];
      let recent: string[] = [];
      const chunk = Buffer.alloc(Math.min(Math.max(size - t.offset, 0), 1 << 20));
      while (t.offset < size && !this.#stopped) {
        const { bytesRead } = await handle.read(
          chunk,
          0,
          Math.min(chunk.length, size - t.offset),
          t.offset,
        );
        if (bytesRead === 0) break;
        const newline = chunk.subarray(0, bytesRead).lastIndexOf(0x0a);
        if (newline >= 0) t.lineEnd = t.offset + newline + 1;
        t.offset += bytesRead;
        const lines = (t.rest + t.decoder.write(chunk.subarray(0, bytesRead))).split('\n');
        t.rest = lines.pop() ?? '';
        if (this.#options.onLines) recent = [...recent, ...lines].slice(-MAX_RECENT_LINES);
        for (const line of lines) {
          if (line.trim()) events.push(...this.#parser.parse(line, t.sessionId));
        }
      }
      for (const event of events) t.group.ids.add(event.sessionId);
      this.#emit(events);
      if (recent.length > 0) {
        t.call ??= await startingCall(file);
        this.#emitLines(recent, t);
      }
    } finally {
      await handle.close();
    }
  }

  #emit(events: SessionEvent[]): void {
    if (events.length === 0) return;
    try {
      this.#options.onEvents(events);
    } catch {
      // Keep tailing even if a consumer throws.
    }
  }

  #emitLines(lines: string[], t: TailedFile): void {
    try {
      this.#options.onLines?.(lines, t.sessionId, t.call);
    } catch {
      // Keep tailing even if a consumer throws.
    }
  }

  #restart(): void {
    this.#watcher?.close();
    this.#watcher = null;
    if (this.#stopped) return;
    this.#retry = setTimeout(() => void this.start(), this.#options.retryMs);
    this.#retry.unref();
  }
}

export function tokenUsage(usage: Json): TokenUsage {
  return {
    input: num(usage.input_tokens),
    output: num(usage.output_tokens),
    cacheRead: num(usage.cache_read_input_tokens),
    cacheWrite: num(usage.cache_creation_input_tokens),
  };
}

/** `toolUseId` of `agent-<id>.meta.json`, which Claude Code writes next to `agent-<id>.jsonl`. */
async function startingCall(file: string): Promise<string | null> {
  if (!path.basename(file).startsWith('agent-')) return null;
  try {
    const meta: unknown = JSON.parse(
      await readFile(file.replace(/\.jsonl$/, '.meta.json'), 'utf8'),
    );
    return isObject(meta) ? str(meta.toolUseId) : null;
  } catch {
    return null;
  }
}

export async function listJsonl(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true }).catch(() => [] as string[]);
  return entries.filter((name) => name.endsWith('.jsonl')).map((name) => path.join(dir, name));
}

/** What the last request put in the context: Claude Code's own `/context` counts the same. */
function contextOf(message: Json): { used: number; model: string | null } | null {
  const usage = obj(message.usage);
  if (!usage) return null;
  const used =
    num(usage.input_tokens) +
    num(usage.cache_read_input_tokens) +
    num(usage.cache_creation_input_tokens);
  // 0: a line Claude Code wrote itself, such as an API error.
  return used > 0 ? { used, model: str(message.model) } : null;
}

function blocks(content: unknown): Json[] {
  return Array.isArray(content) ? content.filter(isObject) : [];
}

/** Slash-command echoes and their output are written as user lines; they aren't prompts. */
export function isLocalCommand(content: string): boolean {
  return /^\s*<(command-name|command-message|local-command-stdout|local-command-stderr)>/.test(
    content,
  );
}

/** The line Claude Code writes when the user presses Esc or denies a permission. */
function isInterrupt(text: string): boolean {
  return text.startsWith('[Request interrupted by user');
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
