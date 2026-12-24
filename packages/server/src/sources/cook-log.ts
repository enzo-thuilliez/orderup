import type { CookLogEntry } from 'orderup-shared';
import { isObject, isSubagentTool, obj, str, toolTarget } from './hooks.js';
import { isLocalCommand } from './transcripts.js';

/**
 * The last things each cook said and did (#51, ADR-017 points 4 and 5), read from transcript lines
 * or from the head chef's stream-json output, which share their message format. In memory only:
 * never stored, never logged, and sent only to a client that opened that cook.
 */

type Json = Record<string, unknown>;

export const MAX_LOG_ENTRIES = 500;
/** Cooks remembered; the ones quiet for longest go first. */
const MAX_COOKS = 100;
const MAX_TEXT = 8_000;
const MAX_RESULT = 4_000;
const MAX_DIFF = 6_000;

type Listener = (entries: readonly CookLogEntry[]) => void;

interface CookLog {
  entries: CookLogEntry[];
  listeners: Set<Listener>;
}

export class CookLogs {
  readonly #logs = new Map<string, CookLog>();
  /** Observed sessions: a subagent's `agentId` → the tool call that started it. */
  readonly #agents = new Map<string, string>();
  /** Calls whose result is the user's own words. */
  readonly #questions = new Set<string>();
  readonly #prompts: boolean;
  #seq = 0;

  /** `prompts`: keep prompt text. False without `--crew`: it is then not even held in memory. */
  constructor(options: { prompts: boolean }) {
    this.#prompts = options.prompts;
  }

  /**
   * New lines of an observed session's transcript, or of one of its subagents': `call` is then the
   * tool call that started it, when known.
   */
  addTranscript(lines: readonly string[], fallbackSessionId: string, call?: string | null): void {
    const added = new Map<string, CookLogEntry[]>();
    for (const line of lines) {
      const entry = parse(line);
      if (!entry || entry.isMeta === true || entry.isCompactSummary === true) continue;
      const sessionId = str(entry.sessionId) ?? fallbackSessionId;
      const agentId = entry.isSidechain === true ? str(entry.agentId) : null;
      if (entry.isSidechain === true && !agentId) continue;
      if (agentId && call) this.#agents.set(agentId, call);
      const result = obj(entry.toolUseResult);
      this.#read(entry, {
        added,
        sessionId,
        subagentId: agentId,
        at: Date.parse(str(entry.timestamp) ?? '') || Date.now(),
        cwd: str(entry.cwd),
        startedAgent: str(result?.agentId),
        stream: false,
      });
    }
    this.#publish(added);
  }

  /** One stream-json line of the head chef's process. Stations carry the call that started them. */
  addStreamLine(line: string, sessionId: string, cwd: string | null, at = Date.now()): void {
    const entry = parse(line);
    if (!entry) return;
    const added = new Map<string, CookLogEntry[]>();
    const subagentId = str(entry.parent_tool_use_id);
    this.#read(entry, { added, sessionId, subagentId, at, cwd, startedAgent: null, stream: true });
    this.#publish(added);
  }

  /** What the user told the head chef: the CLI does not echo it. */
  addPrompt(sessionId: string, text: string, at = Date.now()): void {
    this.#publish(new Map([[key(sessionId, null), [this.#prompt(text, at)]]]));
  }

  /** The log so far, then each new batch, until the returned function is called. */
  open(
    sessionId: string,
    subagentId: string | null,
    options: { prompts: boolean },
    listener: Listener,
  ): { entries: CookLogEntry[]; close: () => void } {
    const log = this.#log(this.#keyOf(sessionId, subagentId));
    const visible = (entries: readonly CookLogEntry[]) =>
      options.prompts
        ? [...entries]
        : entries.map((e) => (e.kind === 'prompt' ? { ...e, text: null } : e));
    const send: Listener = (entries) => listener(visible(entries));
    log.listeners.add(send);
    return { entries: visible(log.entries), close: () => log.listeners.delete(send) };
  }

  /** Forgets a session that left the kitchen, with its subagents. */
  forget(sessionId: string): void {
    for (const [id, log] of this.#logs) {
      if (!id.startsWith(`${sessionId}\n`)) continue;
      // Someone is still reading it: they keep what they have, and a comeback goes on from there.
      if (log.listeners.size > 0) log.entries = [];
      else this.#logs.delete(id);
    }
  }

  #read(
    entry: Json,
    context: {
      added: Map<string, CookLogEntry[]>;
      sessionId: string;
      subagentId: string | null;
      at: number;
      cwd: string | null;
      startedAgent: string | null;
      stream: boolean;
    },
  ): void {
    const { added, sessionId, subagentId, at, cwd } = context;
    const add = (of: string | null, item: CookLogEntry) => {
      const id = key(sessionId, of);
      added.set(id, [...(added.get(id) ?? []), item]);
    };
    const content = obj(entry.message)?.content;
    // In the stream, a station's prompt is read from the call that started it, below.
    const prompts = entry.type === 'user' && !(context.stream && subagentId !== null);
    if (entry.type !== 'user' && entry.type !== 'assistant') return;
    if (typeof content === 'string') {
      if (prompts && !isLocalCommand(content)) {
        add(subagentId, this.#prompt(content, at));
      }
      return;
    }
    for (const block of Array.isArray(content) ? content.filter(isObject) : []) {
      const text = str(block.text);
      if (block.type === 'text' && text) {
        if (entry.type === 'assistant') {
          add(subagentId, { seq: this.#next(), at, kind: 'text', ...cut(text, MAX_TEXT) });
        } else if (prompts) add(subagentId, this.#prompt(text, at));
      } else if (block.type === 'tool_use' && str(block.id)) {
        const id = str(block.id)!;
        const tool = str(block.name) ?? 'tool';
        const input = obj(block.input);
        const target = toolTarget(input, cwd);
        const diff = diffOf(input);
        if (tool === 'AskUserQuestion') this.#questions.add(id);
        add(subagentId, {
          seq: this.#next(),
          at,
          kind: 'tool',
          toolUseId: id,
          tool,
          target,
          diff: diff === null ? null : cut(diff, MAX_DIFF).text,
        });
        // The chef's order belongs to the cook that gets it, as its prompt.
        const order = isSubagentTool(tool) ? str(input?.prompt) : null;
        if (order && context.stream) add(id, this.#prompt(order, at));
      } else if (block.type === 'tool_result' && str(block.tool_use_id)) {
        const id = str(block.tool_use_id)!;
        if (context.startedAgent) this.#agents.set(context.startedAgent, id);
        const output = resultText(block.content);
        if (this.#questions.delete(id)) add(subagentId, this.#prompt(output, at));
        else {
          add(subagentId, {
            seq: this.#next(),
            at,
            kind: 'result',
            toolUseId: id,
            isError: block.is_error === true,
            ...cut(output, MAX_RESULT),
          });
        }
      }
    }
  }

  #prompt(text: string, at: number): CookLogEntry {
    const kept = this.#prompts ? cut(text, MAX_TEXT) : { text: null, truncated: false };
    return { seq: this.#next(), at, kind: 'prompt', ...kept };
  }

  #next(): number {
    return ++this.#seq;
  }

  /** An observed subagent is asked for by its tool call, and its transcript has its `agentId`. */
  #keyOf(sessionId: string, subagentId: string | null): string {
    const own = key(sessionId, subagentId);
    if (subagentId === null || this.#logs.has(own)) return own;
    for (const [agentId, call] of this.#agents) {
      if (call === subagentId) return key(sessionId, agentId);
    }
    return own;
  }

  #log(id: string): CookLog {
    const log = this.#logs.get(id) ?? { entries: [], listeners: new Set<Listener>() };
    this.#logs.delete(id);
    this.#logs.set(id, log);
    if (this.#logs.size > MAX_COOKS) {
      const quiet = [...this.#logs].find(([, { listeners }]) => listeners.size === 0);
      if (quiet && quiet[0] !== id) this.#logs.delete(quiet[0]);
    }
    return log;
  }

  #publish(added: Map<string, CookLogEntry[]>): void {
    for (const [id, entries] of added) {
      const log = this.#log(id);
      log.entries = [...log.entries, ...entries].slice(-MAX_LOG_ENTRIES);
      for (const listener of log.listeners) listener(entries.slice(-MAX_LOG_ENTRIES));
    }
  }
}

const key = (sessionId: string, subagentId: string | null) => `${sessionId}\n${subagentId ?? ''}`;

function parse(line: string): Json | null {
  try {
    return obj(JSON.parse(line));
  } catch {
    return null;
  }
}

function cut(text: string, max: number): { text: string; truncated: boolean } {
  return text.length > max
    ? { text: `${text.slice(0, max)}…`, truncated: true }
    : { text, truncated: false };
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter(isObject)
    .map((block) => str(block.text) ?? (block.type === 'image' ? '[image]' : ''))
    .filter(Boolean)
    .join('\n');
}

/** What an edit replaces and writes, as `-` and `+` lines. Null for other tools. */
function diffOf(input: Json | null): string | null {
  if (!input) return null;
  const edits = Array.isArray(input.edits) ? input.edits.filter(isObject) : [input];
  const parts = edits.flatMap((edit) => [
    ...signed('-', edit.old_string),
    ...signed('+', edit.new_string ?? (str(input.file_path) ? edit.content : undefined)),
  ]);
  return parts.length > 0 ? parts.join('\n') : null;
}

function signed(sign: string, text: unknown): string[] {
  if (typeof text !== 'string' || text === '') return [];
  return text
    .replace(/\n$/, '')
    .split('\n')
    .map((line) => sign + line);
}
