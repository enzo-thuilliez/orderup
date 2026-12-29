import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CookLogEntry, CookLogMessage } from 'orderup-shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import {
  CookLogs,
  MAX_LOG_ENTRIES,
  openDatabase,
  Repository,
  startServer,
  type RunningServer,
  type ServerOptions,
} from '../src/index.js';
import { connect, FAKE_CLAUDE, tempRepo, tmp, waitFor } from './helpers.js';

let server: RunningServer | undefined;
const sockets: WebSocket[] = [];
afterEach(async () => {
  for (const ws of sockets.splice(0)) ws.close();
  await server?.close();
  server = undefined;
});

const base = { sessionId: 's1', cwd: '/code/app' };
const line = (type: 'user' | 'assistant', content: unknown, extra: object = {}) =>
  JSON.stringify({
    ...base,
    type,
    timestamp: new Date().toISOString(),
    message: { content },
    ...extra,
  });
const toolUse = (id: string, name: string, input: object) => [
  { type: 'tool_use', id, name, input },
];
const toolResult = (id: string, content: unknown, extra: object = {}) => [
  { type: 'tool_result', tool_use_id: id, content, ...extra },
];

function read(logs: CookLogs, subagentId: string | null = null, prompts = true) {
  const { entries, close } = logs.open('s1', subagentId, { prompts }, () => undefined);
  close();
  return entries;
}
const brief = (entries: CookLogEntry[]) =>
  entries.map((e) => (e.kind === 'tool' ? `${e.tool} ${e.target}` : `${e.kind}: ${e.text}`));

describe('CookLogs', () => {
  it('reads text, calls, results and edits from a transcript', () => {
    const logs = new CookLogs({ prompts: true });
    logs.addTranscript(
      [
        line('user', 'fix the soup'),
        line('user', '<command-name>/clear</command-name>'),
        line('user', 'caveat', { isMeta: true }),
        line('assistant', [
          { type: 'thinking', thinking: 'hmm' },
          { type: 'text', text: 'Looking.' },
        ]),
        line(
          'assistant',
          toolUse('t1', 'Edit', {
            file_path: '/code/app/soup.ts',
            old_string: 'water\n',
            new_string: 'water\nsalt\n',
          }),
        ),
        line('user', toolResult('t1', [{ type: 'text', text: 'Edited' }, { type: 'image' }])),
        line('assistant', toolUse('t2', 'Bash', { command: 'npm test' })),
        line('user', toolResult('t2', 'x'.repeat(9_000), { is_error: true })),
        'not json',
      ],
      's1',
    );
    const entries = read(logs);
    expect(brief(entries.slice(0, -1))).toEqual([
      'prompt: fix the soup',
      'text: Looking.',
      'Edit soup.ts',
      'result: Edited\n[image]',
      'Bash npm test',
    ]);
    expect(entries[2]).toMatchObject({ diff: '-water\n+water\n+salt' });
    expect(entries.at(-1)).toMatchObject({ kind: 'result', isError: true, truncated: true });
    expect(entries.map((e) => e.seq)).toEqual([...entries.map((e) => e.seq)].sort((a, b) => a - b));
  });

  it('keeps the last entries of a cook only', () => {
    const logs = new CookLogs({ prompts: true });
    const lines = Array.from({ length: MAX_LOG_ENTRIES + 20 }, (_, i) =>
      line('assistant', [{ type: 'text', text: `${i}` }]),
    );
    logs.addTranscript(lines.slice(0, 300), 's1');
    logs.addTranscript(lines.slice(300), 's1');
    const entries = read(logs);
    expect(entries).toHaveLength(MAX_LOG_ENTRIES);
    expect(brief(entries)[0]).toBe('text: 20');
  });

  it('finds an observed commis by the call that started it', () => {
    const logs = new CookLogs({ prompts: true });
    const side = { isSidechain: true, agentId: 'a1' };
    logs.addTranscript([line('assistant', [{ type: 'text', text: 'chopping' }], side)], 'x', 't9');
    expect(brief(read(logs, 't9'))).toEqual(['text: chopping']);
    expect(read(logs)).toEqual([]);
  });

  it('hides what the user wrote without the token, answers included', () => {
    const logs = new CookLogs({ prompts: true });
    logs.addTranscript(
      [
        line('user', 'SECRET one'),
        line('assistant', toolUse('q', 'AskUserQuestion', { questions: [] })),
        line('user', toolResult('q', 'SECRET two')),
      ],
      's1',
    );
    expect(JSON.stringify(read(logs, null, false))).not.toContain('SECRET');
    expect(brief(read(logs, null, false))).toEqual([
      'prompt: null',
      'AskUserQuestion null',
      'prompt: null',
    ]);
    expect(brief(read(logs))).toContain('prompt: SECRET two');

    const observer = new CookLogs({ prompts: false });
    observer.addTranscript([line('user', 'SECRET one')], 's1');
    expect(brief(read(observer))).toEqual(['prompt: null']);
  });
});

async function start(options: ServerOptions = {}) {
  server = await startServer({ port: 0, projectsDir: false, ignoreCwd: () => false, ...options });
  return server;
}

async function openLog(port: number, id: string, request: object) {
  const { ws, messages } = await connect(port);
  sockets.push(ws);
  ws.send(JSON.stringify({ type: 'cook.log.open', id, subagentId: null, ...request }));
  const logs = () => messages as unknown as CookLogMessage[];
  const first = await waitFor(() => logs().find((m) => m.type === 'cook.log' && m.id === id));
  const live = () => logs().flatMap((m) => (m.type === 'cook.log.entries' ? m.entries : []));
  return { ws, messages, first, live };
}

describe('cook log over the WebSocket', () => {
  it('sends an observed session so far, then live, until it is closed', async () => {
    const projectsDir = path.join(tmp('orderup-projects-'), 'projects');
    mkdirSync(path.join(projectsDir, 'app'), { recursive: true });
    const file = path.join(projectsDir, 'app', 's1.jsonl');
    writeFileSync(
      file,
      `${line('user', 'SECRET')}\n${line('assistant', [{ type: 'text', text: 'one' }])}\n`,
    );
    const { port, store } = await start({ projectsDir });
    await waitFor(() => store.get('s1'));

    const page = await openLog(port, 'a', { sessionId: 's1' });
    if (!page.first.id || page.first.type !== 'cook.log' || !page.first.ok)
      throw new Error('no log');
    expect(brief(page.first.entries)).toEqual(['prompt: null', 'text: one']);

    appendFileSync(file, `${line('assistant', [{ type: 'text', text: 'two' }])}\n`);
    await waitFor(() => page.live().length > 0);
    expect(brief(page.live())).toEqual(['text: two']);

    page.ws.send(JSON.stringify({ type: 'cook.log.close' }));
    const other = await openLog(port, 'b', { sessionId: 's1' });
    appendFileSync(file, `${line('user', 'SECRET again')}\n`);
    await waitFor(() => other.live().length > 0);
    expect(page.live()).toHaveLength(1);
    expect(JSON.stringify([page.messages, other.messages])).not.toContain('SECRET');
  });

  it('refuses an unknown cook, a wrong token, and any token without --crew', async () => {
    const { port } = await start();
    const ask = async (request: object) => (await openLog(port, 'a', request)).first;
    expect(await ask({ sessionId: 'nobody' })).toMatchObject({ error: 'unknown_cook' });
    expect(await ask({ sessionId: 3 })).toMatchObject({ error: 'invalid' });
    expect(await ask({ sessionId: 's1', token: 'x' })).toMatchObject({ error: 'unauthorized' });
  });

  it.skipIf(process.platform === 'win32')(
    'shows the chef and its station, prompts only with the token',
    async () => {
      const { repo } = tempRepo();
      const dbPath = path.join(tmp('orderup-db-'), 'orderup.db');
      const db = openDatabase(dbPath);
      new Repository(db).updateBrigadeConfig({ repoPath: repo });
      db.close();
      const tokenFile = path.join(tmp('orderup-token-'), 'token');
      const { port, runner, store } = await start({
        crew: true,
        commandTokenFile: tokenFile,
        dbPath,
        runner: { claudeBin: FAKE_CLAUDE, orderupDir: tmp('orderup-home-') },
      });
      const token = readFileSync(tokenFile, 'utf8').trim();
      const prompt = 'SECRET scenario:background hold';
      await runner!.startRun({ trigger: 'talk', taskId: 't1', prompt });
      // The usage of the fake's last line: everything before it has been read.
      const chef = await waitFor(() => store.snapshot().find((s) => s.tokens.output >= 70), 10_000);

      const { sessionId } = chef;
      const read = async (request: object) => {
        const { first } = await openLog(port, 'x', { sessionId, ...request });
        if (first.type !== 'cook.log' || !first.ok) throw new Error('refused');
        return brief(first.entries);
      };
      expect(await read({ token })).toEqual(
        expect.arrayContaining([`prompt: ${prompt}`, 'Agent Add probe file']),
      );
      expect(await read({ token, subagentId: 'toolu_bg' })).toEqual([
        'prompt: SECRET DISPATCH',
        'Write probe.txt',
      ]);
      expect(await read({ subagentId: 'toolu_bg' })).toEqual(['prompt: null', 'Write probe.txt']);
      expect(JSON.stringify(await read({}))).not.toContain('SECRET');
      await expect(
        openLog(port, 'y', { sessionId, token: 'wrong' }).then((p) => p.first),
      ).resolves.toMatchObject({ error: 'unauthorized' });
      // Nothing of it reaches the disk.
      for (const file of [dbPath, `${dbPath}-wal`]) {
        expect(readFileSync(file).includes('SECRET')).toBe(false);
      }
    },
  );
});
