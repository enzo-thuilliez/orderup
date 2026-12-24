import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from 'orderup-server';
import { describe, expect, it } from 'vitest';
import { computeRecap } from '../src/recap.js';
import { rawRequest } from './helpers.js';

/** Local time on the day of the report, or another one. */
const at = (h: number, m = 0, day = 15) => new Date(2026, 5, day, h, m).getTime();
const NOW = at(18);

let ids = 0;
interface Extra {
  id?: string;
  uuid?: string;
  cwd?: string;
  sidechain?: boolean;
}
const line = (time: number, type: string, message: object, x: Extra = {}) =>
  JSON.stringify({
    type,
    message,
    uuid: x.uuid ?? `u${ids++}`,
    sessionId: x.id ?? 's1',
    cwd: x.cwd ?? '/code/menu',
    isSidechain: x.sidechain ?? false,
    timestamp: new Date(time).toISOString(),
  });
const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100 };
const prompt = (time: number, x?: Extra) => line(time, 'user', { content: 'secret plan' }, x);
const tool = (time: number, name: string, x?: Extra) => {
  const content = [{ type: 'tool_use', id: 't', name, input: { command: 'secret command' } }];
  return line(time, 'assistant', { id: `m${ids++}`, content, usage }, x);
};
const result = (time: number, x?: Extra) =>
  line(time, 'user', { content: [{ type: 'tool_result', tool_use_id: 't' }] }, x);
const stop = (time: number, x?: Extra) =>
  line(time, 'assistant', { id: `m${ids++}`, content: [], stop_reason: 'end_turn', usage }, x);

function recap(files: Record<string, string[]>, mtime = NOW) {
  const projectsDir = mkdtempSync(path.join(os.tmpdir(), 'recap-'));
  for (const [name, lines] of Object.entries(files)) {
    const file = path.join(projectsDir, `${name}.jsonl`);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, lines.join('\n') + '\n');
    utimesSync(file, mtime / 1000, mtime / 1000);
  }
  return computeRecap({ projectsDir, now: NOW, ignoreCwd: () => false, repoOf: () => null });
}
const min = (n: number) => n * 60_000;

describe('computeRecap', () => {
  it('adds up a simple day', async () => {
    const r = await recap({
      'p/s1': [
        prompt(at(10)),
        tool(at(10, 5), 'Bash'),
        result(at(10, 15)),
        tool(at(10, 16), 'Bash'),
        result(at(10, 17)),
        stop(at(10, 20)),
        prompt(at(10, 30)),
        tool(at(10, 31), 'Edit'),
        result(at(10, 31)),
        stop(at(10, 35)),
      ],
      'q/s2': [prompt(at(14), { id: 's2', cwd: '/code/bar' }), stop(at(14, 2), { id: 's2' })],
    });
    expect(r).toMatchObject({
      from: at(0),
      to: at(0, 0, 16),
      sessions: 2,
      repos: ['menu', 'bar'],
      turns: 3,
      helpers: 0,
      cookingMs: min(20 + 5 + 2),
      waitingMs: min(10),
      tools: [
        { name: 'Bash', count: 2 },
        { name: 'Edit', count: 1 },
      ],
      busiestHour: 10,
      longestTurn: { repo: 'menu', ms: min(20) },
    });
    expect(r.tokens).toEqual({ input: 60, output: 30, cacheRead: 600, cacheWrite: 0 });
  });

  it('cuts sessions at midnight', async () => {
    const r = await recap({
      'p/s1': [
        prompt(at(23, 50, 14)),
        tool(at(23, 55, 14), 'Bash'),
        result(at(0, 10)),
        stop(at(0, 15)),
      ],
    });
    expect(r).toMatchObject({ sessions: 1, turns: 0, cookingMs: min(15), busiestHour: 0 });
    // Only what ended today: the tool call and its tokens belong to yesterday.
    expect(r.tools).toEqual([]);
    expect(r.tokens.input).toBe(10);
    expect(r.longestTurn?.ms).toBe(min(15));
  });

  it('counts a question as waiting, and nobody as waiting overnight', async () => {
    const r = await recap({
      'p/s1': [
        prompt(at(9)),
        tool(at(9, 1), 'AskUserQuestion'),
        result(at(9, 6)),
        stop(at(9, 7)),
        prompt(at(16)),
        stop(at(16, 1)),
      ],
    });
    expect(r).toMatchObject({ cookingMs: min(3), waitingMs: min(5) });
  });

  it('does not count a closed laptop as cooking', async () => {
    const r = await recap({ 'p/s1': [prompt(at(9)), tool(at(12), 'Bash'), result(at(12, 1))] });
    expect(r.cookingMs).toBe(min(31));
  });

  it('counts copied lines of a forked session once, and subagent tokens', async () => {
    const shared = { uuid: 'same' };
    const first = [prompt(at(9), shared), stop(at(9, 5), { uuid: 'same2' })];
    const r = await recap({
      'p/s1': first,
      'p/s2': first,
      'p/s1/subagents/agent-a': [tool(at(9, 2), 'Read', { sidechain: true })],
    });
    expect(r).toMatchObject({ sessions: 1, turns: 1, cookingMs: min(5), tools: [] });
    expect(r.tokens.input).toBe(20);
  });

  it('is empty on a quiet day, and skips broken lines', async () => {
    const quiet = await recap({ 'p/s1': [prompt(at(9, 0, 14))] }, at(9, 0, 14));
    expect(quiet).toMatchObject({ sessions: 0, repos: [], busiestHour: null, longestTurn: null });
    const broken = await recap({ 'p/s1': ['{"timestamp":', 'null', prompt(at(9))] });
    expect(broken.turns).toBe(1);
  });

  it('carries no prompt, command or path', async () => {
    const r = await recap({ 'p/s1': [prompt(at(9)), tool(at(9, 1), 'Bash'), stop(at(9, 2))] });
    expect(JSON.stringify(r)).not.toMatch(/secret|\/code/);
  });
});

describe('GET /recap', () => {
  it('answers the kitchen only', async () => {
    const projectsDir = mkdtempSync(path.join(os.tmpdir(), 'recap-'));
    const server = await startServer({ port: 0, projectsDir });
    try {
      const ok = await rawRequest(server.port, { path: '/recap' });
      expect(ok.status).toBe(200);
      expect(JSON.parse(ok.body)).toMatchObject({ sessions: 0, turns: 0 });
      const headers = { origin: 'https://evil.example' };
      expect((await rawRequest(server.port, { path: '/recap', headers })).status).toBe(403);
    } finally {
      await server.close();
    }
  });
});
