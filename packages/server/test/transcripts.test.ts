import { appendFileSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionEvent } from '../src/sessions/machine.js';
import { TranscriptParser, TranscriptTail } from '../src/sources/transcripts.js';
import { waitFor } from './helpers.js';

const T = '2026-09-25T10:00:00.000Z';
const line = (entry: Record<string, unknown>) =>
  JSON.stringify({ sessionId: 's1', cwd: '/code/app', timestamp: T, ...entry });

const assistant = (id: string, content: unknown[], extra: Record<string, unknown> = {}) =>
  line({
    type: 'assistant',
    message: {
      id,
      role: 'assistant',
      content,
      usage: {
        input_tokens: 10,
        output_tokens: 5,
        cache_read_input_tokens: 100,
        cache_creation_input_tokens: 1,
      },
      ...extra,
    },
  });

describe('TranscriptParser', () => {
  it('turns a user prompt into a prompt event, without its text', () => {
    const events = new TranscriptParser().parse(
      line({ type: 'user', message: { role: 'user', content: 'secret recipe' } }),
      'file',
    );
    expect(events).toEqual([
      { sessionId: 's1', at: Date.parse(T), cwd: '/code/app', type: 'prompt' },
    ]);
  });

  it('reads the category of an API error, not its text', () => {
    const events = new TranscriptParser().parse(
      line({
        type: 'assistant',
        isApiErrorMessage: true,
        error: 'rate_limit',
        message: {
          id: 'm1',
          model: '<synthetic>',
          stop_reason: 'stop_sequence',
          content: [{ type: 'text', text: 'API Error: secret' }],
        },
      }),
      'f',
    );
    expect(events).toEqual([
      {
        sessionId: 's1',
        at: Date.parse(T),
        cwd: '/code/app',
        type: 'failure',
        reason: 'rate_limit',
      },
    ]);
  });

  it('measures the context of the last answer, not the running total', () => {
    const p = new TranscriptParser();
    p.parse(assistant('m1', [], { model: 'claude-x' }), 'f');
    const [usage] = p.parse(assistant('m2', [], { model: 'claude-x' }), 'f');
    expect(usage).toMatchObject({
      tokens: { input: 20 },
      context: { used: 111, model: 'claude-x' },
    });
    const side = { ...JSON.parse(assistant('m3', [])), isSidechain: true };
    expect(p.parse(JSON.stringify(side), 'f')[0]).not.toHaveProperty('context');
  });

  it('sees a compaction, and does not take its summary for a prompt', () => {
    const p = new TranscriptParser();
    const boundary = { type: 'system', subtype: 'compact_boundary' };
    expect(p.parse(line(boundary), 'f').map((e) => e.type)).toEqual(['compact']);
    expect(p.parse(line({ ...boundary, isSidechain: true }), 'f')).toEqual([]);
    const summary = { type: 'user', isCompactSummary: true, message: { content: 'secret' } };
    expect(p.parse(line(summary), 'f')).toEqual([]);
  });

  it('tells an interrupt from a prompt', () => {
    const parse = (content: unknown) =>
      new TranscriptParser().parse(line({ type: 'user', message: { content } }), 'f')[0]?.type;
    const text = (t: string) => [{ type: 'text', text: t }];
    expect(parse(text('[Request interrupted by user for tool use]'))).toBe('interrupt');
    expect(parse(text('[Request interrupted by user]'))).toBe('interrupt');
    expect(parse('[Request interrupted by user]')).toBe('interrupt');
    expect(parse(text('why was my request interrupted by user?'))).toBe('prompt');
  });

  it('ignores meta lines, local command echoes and unknown types', () => {
    const p = new TranscriptParser();
    expect(p.parse(line({ type: 'user', isMeta: true, message: { content: 'x' } }), 'f')).toEqual(
      [],
    );
    expect(
      p.parse(
        line({ type: 'user', message: { content: '<command-name>/clear</command-name>' } }),
        'f',
      ),
    ).toEqual([]);
    expect(p.parse(line({ type: 'summary', summary: 'x' }), 'f')).toEqual([]);
    expect(p.parse('not json', 'f')).toEqual([]);
  });

  it('dedupes usage by message id across split lines and sums messages', () => {
    const p = new TranscriptParser();
    p.parse(assistant('m1', [{ type: 'text', text: 'hi' }]), 'f');
    p.parse(assistant('m1', [{ type: 'tool_use', id: 'u1', name: 'Read', input: {} }]), 'f');
    const events = p.parse(assistant('m2', [{ type: 'text', text: 'ok' }]), 'f');
    expect(events.find((e) => e.type === 'usage')).toMatchObject({
      tokens: { input: 20, output: 10, cacheRead: 200, cacheWrite: 2 },
    });
  });

  it('maps tool_use, tool_result and end_turn, with commis for Task', () => {
    const p = new TranscriptParser();
    const start = p.parse(
      assistant('m1', [
        {
          type: 'tool_use',
          id: 'u1',
          name: 'Task',
          input: { subagent_type: 'Plan', description: 'Plan menu' },
        },
      ]),
      'f',
    );
    expect(start.filter((e) => e.type !== 'usage')).toMatchObject([
      {
        type: 'tool.start',
        tool: 'Task',
        target: 'Plan menu',
        subagent: { id: 'u1', type: 'Plan' },
      },
    ]);

    const end = p.parse(
      line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'u1' }] } }),
      'f',
    );
    expect(end).toMatchObject([{ type: 'tool.end', subagentId: 'u1' }]);

    const stop = p.parse(
      assistant('m2', [{ type: 'text', text: 'Order up!' }], { stop_reason: 'end_turn' }),
      'f',
    );
    expect(stop.map((e) => e.type)).toEqual(['usage', 'stop']);
  });

  it('counts sidechain tokens but ignores their state', () => {
    const events = new TranscriptParser().parse(
      JSON.stringify({
        ...JSON.parse(assistant('m1', [{ type: 'tool_use', id: 'u', name: 'Read', input: {} }])),
        isSidechain: true,
      }),
      'f',
    );
    expect(events.map((e) => e.type)).toEqual(['usage']);
  });

  it('falls back to the file name for the session id', () => {
    const [event] = new TranscriptParser().parse(
      JSON.stringify({ type: 'user', message: { content: 'hi' } }),
      'from-file',
    );
    expect(event?.sessionId).toBe('from-file');
  });
});

describe('TranscriptTail', () => {
  let tail: TranscriptTail | undefined;
  afterEach(() => tail?.stop());

  function setup() {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orderup-projects-'));
    const project = path.join(dir, '-code-app');
    mkdirSync(project);
    const events: SessionEvent[] = [];
    tail = new TranscriptTail({ projectsDir: dir, onEvents: (e) => events.push(...e) });
    return { dir, project, events };
  }

  it('reads recent transcripts at startup and skips old ones', async () => {
    const { project, events } = setup();
    writeFileSync(
      path.join(project, 'recent.jsonl'),
      line({ type: 'user', message: { content: 'hi' } }) + '\n',
    );
    const old = path.join(project, 'old.jsonl');
    writeFileSync(old, line({ type: 'user', sessionId: 'old', message: { content: 'hi' } }) + '\n');
    const twoHoursAgo = (Date.now() - 2 * 3600_000) / 1000;
    utimesSync(old, twoHoursAgo, twoHoursAgo);

    await tail!.start();
    expect(events.map((e) => e.sessionId)).toEqual(['s1']);
  });

  it('follows appended lines, including a line split across writes', async () => {
    const { project, events } = setup();
    const file = path.join(project, 's1.jsonl');
    writeFileSync(file, '');
    await tail!.start();

    const full = line({ type: 'user', message: { content: 'hi' } }) + '\n';
    appendFileSync(file, full.slice(0, 20));
    appendFileSync(file, full.slice(20));
    await waitFor(() => events.length === 1 || undefined);
    expect(events[0]).toMatchObject({ sessionId: 's1', type: 'prompt' });
  });

  it('picks up transcripts created after startup', async () => {
    const { project, events } = setup();
    await tail!.start();
    writeFileSync(
      path.join(project, 'new.jsonl'),
      line({ type: 'user', sessionId: 'new', message: { content: 'hi' } }) + '\n',
    );
    await waitFor(() => events.find((e) => e.sessionId === 'new'));
  });

  it('waits for a projects directory that does not exist yet', async () => {
    const dir = path.join(mkdtempSync(path.join(os.tmpdir(), 'orderup-missing-')), 'projects');
    tail = new TranscriptTail({ projectsDir: dir, onEvents: () => undefined, retryMs: 10 });
    await expect(tail.start()).resolves.toBeUndefined();
  });

  describe('release', () => {
    const LATER = 3600_000;
    const usage = (events: SessionEvent[]) => events.filter((e) => e.type === 'usage');

    /** A session of one main and one subagent transcript, read to the end. */
    async function session() {
      const s = setup();
      const main = path.join(s.project, 's1.jsonl');
      const sub = path.join(s.project, 's1', 'subagents', 'agent-a1.jsonl');
      mkdirSync(path.dirname(sub), { recursive: true });
      writeFileSync(main, assistant('m1', []) + '\n');
      writeFileSync(sub, assistant('m2', []).replace('{', '{"isSidechain":true,') + '\n');
      await tail!.start();
      expect(usage(s.events)).toHaveLength(2);
      s.events.length = 0;
      return { ...s, main };
    }

    it('keeps totals right, subagents included, when the session comes back', async () => {
      const { events, main } = await session();
      tail!.release(() => false, 0, Date.now() + LATER);
      appendFileSync(main, assistant('m3', []) + '\n');
      await waitFor(() => usage(events).length > 0 || undefined);
      // Three messages of 10 input tokens, and only the new line's event.
      expect(events).toMatchObject([{ type: 'usage', tokens: { input: 30, output: 15 } }]);
    });

    it('does not bring a cook back for a line without news', async () => {
      const { events, main } = await session();
      tail!.release(() => false, 0, Date.now() + LATER);
      appendFileSync(main, line({ type: 'last-prompt' }) + '\n');
      appendFileSync(main, line({ type: 'user', message: { content: 'hi' } }) + '\n');
      await waitFor(() => events.length > 0 || undefined);
      expect(events.map((e) => e.type)).toEqual(['prompt']);
    });

    it('resumes a line that was half written when released', async () => {
      const { events, main } = await session();
      const next = assistant('m3', [{ type: 'text', text: 'crème brûlée' }]) + '\n';
      const cut = Buffer.from(next).indexOf(Buffer.from('è')) + 1;
      appendFileSync(main, Buffer.from(next).subarray(0, cut));
      await new Promise((r) => setTimeout(r, 100));
      tail!.release(() => false, 0, Date.now() + LATER);
      appendFileSync(main, Buffer.from(next).subarray(cut));
      await waitFor(() => usage(events).length > 0 || undefined);
      expect(usage(events)).toMatchObject([{ tokens: { input: 30 } }]);
    });

    it('frees only quiet sessions that left the kitchen', async () => {
      await session();
      const forget = vi.spyOn(TranscriptParser.prototype, 'forget');
      try {
        tail!.release((id) => id === 's1', 0, Date.now() + LATER);
        tail!.release(() => false, LATER);
        expect(forget).not.toHaveBeenCalled();
        tail!.release(() => false, 0, Date.now() + LATER);
        tail!.release(() => false, 0, Date.now() + LATER);
        expect(forget.mock.calls).toEqual([['s1']]);
      } finally {
        forget.mockRestore();
      }
    });
  });
});
