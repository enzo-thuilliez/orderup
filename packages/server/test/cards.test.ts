import { readFileSync } from 'node:fs';
import path from 'node:path';
import { STATIONS, type CrewEvent, type ReportCard } from 'orderup-shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import {
  openDatabase,
  readReport,
  ReportCards,
  Repository,
  startServer,
  type Database,
  type RunnerEvent,
  type RunningServer,
} from '../src/index.js';
import { connect, FAKE_CLAUDE, tempRepo, tmp, waitFor } from './helpers.js';

const REPORT = {
  schema: 1,
  taskId: 't1',
  ticket: { repo: 'o/r', number: 31 },
  stations: ['hot', 'pastry'],
  summary: 'Soup is ready.',
  prUrl: 'https://github.com/o/r/pull/7',
  filesChanged: ['soup.ts'],
  unmerged: [],
};
const fenced = (value: unknown) => `Done.\n\n\`\`\`json\n${JSON.stringify(value)}\n\`\`\`\n`;

describe('readReport', () => {
  it('reads exactly one valid block for the task', () => {
    expect(readReport(fenced(REPORT), 't1')).toEqual({ kind: 'report', report: REPORT });
    expect(readReport('Just talking.', 't1')).toEqual({ kind: 'none' });
    expect(readReport('```ts\nconst a = 1;\n```', 't1')).toEqual({ kind: 'none' });
  });

  it.each([
    ['another task', fenced({ ...REPORT, taskId: 't2' })],
    ['two blocks', fenced(REPORT) + fenced(REPORT)],
    ['bad JSON', '```json\n{"schema":1,\n```'],
    ['another schema', fenced({ ...REPORT, schema: 2 })],
    ['a long summary', fenced({ ...REPORT, summary: 'x'.repeat(601) })],
    ['a script link', fenced({ ...REPORT, prUrl: 'javascript:alert(1)' })],
    ['the chef as a station', fenced({ ...REPORT, stations: [STATIONS[0]] })],
    ['a bad ticket', fenced({ ...REPORT, ticket: { repo: 'o/r' } })],
    ['a missing list', fenced({ ...REPORT, unmerged: undefined })],
  ])('refuses %s', (_name, text) => {
    expect(readReport(text, 't1')).toEqual({ kind: 'malformed' });
  });
});

describe('ReportCards', () => {
  const dbs: Database[] = [];
  afterEach(() => {
    for (const db of dbs.splice(0)) db.close();
  });

  function board(file = path.join(tmp('orderup-db-'), 'orderup.db')) {
    const db = openDatabase(file);
    dbs.push(db);
    let now = 1000;
    const repository = new Repository(db, () => now++);
    const cards = new ReportCards(repository);
    const events: string[] = [];
    cards.subscribe(({ type, card }) => events.push(`${type.slice(10)} ${card.status}`));
    const run = (trigger: 'talk' | 'assign' | 'send-back', taskId = 't1') => ({
      start: () =>
        cards.onRunnerEvent({
          type: 'run.started',
          runId: 'r1',
          trigger,
          taskId,
          ticket: trigger === 'talk' ? null : { repo: 'o/r', number: 31 },
          cwd: '/w',
          repo: 'r',
        }),
      end: (
        resultText: string | null,
        status: Extract<RunnerEvent, { type: 'run.ended' }>['status'] = 'success',
      ) =>
        cards.onRunnerEvent({
          type: 'run.ended',
          runId: 'r1',
          status,
          usage: { tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, costUsd: 0 },
          resultText,
          exitCode: 0,
        }),
    });
    return { file, repository, cards, events, run };
  }

  it('follows a task from the order to the approval', () => {
    const { cards, events, repository, run } = board();
    const task = run('assign');
    task.start();
    expect(cards.get('t1')).toMatchObject({ status: 'cooking', runStatus: null, report: null });
    expect(cards.approve('t1')).toBe('invalid_card_status');
    task.end(fenced(REPORT));
    expect(cards.get('t1')).toMatchObject({
      ticket: { repo: 'o/r', number: 31 },
      status: 'ready',
      runStatus: 'success',
      malformed: false,
      report: REPORT,
    });
    expect(cards.read('t1')).toBe('ok');
    expect(cards.read('t1')).toBe('ok');
    cards.sentBack('t1', 'more salt');
    run('send-back').start();
    run('send-back').end(null, 'stopped');
    // Stopped before it said anything: the first report is still there.
    expect(cards.get('t1')).toMatchObject({ runStatus: 'stopped', report: REPORT });
    expect(cards.approve('t1')).toBe('ok');
    expect(cards.approve('t1')).toBe('invalid_card_status');
    expect(cards.approve('nope')).toBe('unknown_card');

    expect(events).toEqual([
      'created cooking',
      'updated ready',
      'updated read',
      'updated cooking',
      'updated ready',
      'updated approved',
    ]);
    expect(repository.cardHistory('t1').map((e) => [e.status, e.actor, e.comment])).toEqual([
      ['cooking', 'chef', null],
      ['ready', 'chef', null],
      ['read', 'user', null],
      ['sent-back', 'user', 'more salt'],
      ['cooking', 'chef', null],
      ['ready', 'chef', null],
      ['approved', 'user', null],
    ]);
  });

  it('keeps the raw text of a report it cannot read', () => {
    const { cards, run } = board();
    run('assign').start();
    run('assign').end('I forgot the block.');
    expect(cards.get('t1')).toMatchObject({
      status: 'ready',
      malformed: true,
      report: null,
      rawText: 'I forgot the block.',
    });
  });

  it('makes a card of a talk only when it reports on its task', () => {
    const { cards, events, run } = board();
    run('talk').start();
    run('talk').end(fenced({ name: 'some package.json' }));
    expect(cards.recent()).toEqual([]);
    run('talk').start();
    run('talk').end(fenced(REPORT));
    expect(events).toEqual(['created ready']);
  });

  it('survives a restart, latest first', () => {
    const { file, run } = board();
    run('assign', 't1').start();
    run('assign', 't2').start();
    const again = new ReportCards(new Repository(openTracked(file)));
    expect(again.recent().map((c) => c.id)).toEqual(['t2', 't1']);
  });

  function openTracked(file: string): Database {
    const db = openDatabase(file);
    dbs.push(db);
    return db;
  }
});

describe.skipIf(process.platform === 'win32')('report cards end to end', () => {
  let server: RunningServer | undefined;
  const sockets: WebSocket[] = [];
  afterEach(async () => {
    for (const ws of sockets.splice(0)) ws.close();
    await server?.close();
    server = undefined;
  });

  it('assign, read, send back, approve, then restart', async () => {
    const { repo } = tempRepo();
    const dbPath = path.join(tmp('orderup-db-'), 'orderup.db');
    const db = openDatabase(dbPath);
    new Repository(db).updateBrigadeConfig({ repoPath: repo });
    db.close();
    const tokenFile = path.join(tmp('orderup-token-'), 'token');
    const options = {
      port: 0,
      projectsDir: false as const,
      crew: true,
      dbPath,
      commandTokenFile: tokenFile,
      runner: { claudeBin: FAKE_CLAUDE, orderupDir: tmp('orderup-home-') },
    };
    server = await startServer(options);

    const page = async () => {
      const { ws, messages } = await connect(server!.port);
      sockets.push(ws);
      return { ws, events: messages as unknown as CrewEvent[] };
    };
    const { ws, events } = await page();
    const token = readFileSync(tokenFile, 'utf8').trim();
    let sent = 0;
    const send = async (command: object) => {
      const requestId = `r${++sent}`;
      ws.send(JSON.stringify({ to: 'head-chef', token, requestId, ...command }));
      type Reply = { requestId?: string; type: string; cardId?: string; code?: string };
      const replies = events as unknown as Reply[];
      return waitFor(() => replies.find((m) => m.requestId === requestId), 10_000);
    };
    const card = (check: (card: ReportCard) => boolean) =>
      waitFor(
        () =>
          events
            .flatMap((e) =>
              e.type === 'crew.card.created' || e.type === 'crew.card.updated' ? [e.card] : [],
            )
            .find(check),
        10_000,
      );

    const ack = await send({ type: 'assign', ticket: { repo: 'o/scenario-report', number: 3 } });
    const cardId = ack.cardId!;
    const ready = await card((c) => c.id === cardId && c.status === 'ready');
    expect(ready).toMatchObject({ malformed: false, report: { summary: 'Soup is ready.' } });

    expect(await send({ type: 'read-card', cardId })).toMatchObject({ type: 'ack' });
    events.length = 0;
    const comment = 'scenario:broken-report please';
    expect(await send({ type: 'send-back', cardId, comment })).toMatchObject({ type: 'ack' });
    expect(await card((c) => c.status === 'cooking')).toBeTruthy();
    expect(await card((c) => c.status === 'ready')).toMatchObject({ malformed: true });
    expect(await send({ type: 'approve', cardId })).toMatchObject({ type: 'ack', cardId });
    expect(await send({ type: 'send-back', cardId, comment })).toMatchObject({
      code: 'invalid_card_status',
    });
    // Each run says what it cost as it goes.
    expect(events.some((e) => e.type === 'crew.spend')).toBe(true);
    // The comment is stored for the card's history, and never sent to a page.
    expect(JSON.stringify(events)).not.toContain('please');

    await server.close();
    server = await startServer(options);
    const again = await page();
    const first = await waitFor(() => again.events.find((e) => e.type === 'crew.cards'));
    expect(first).toMatchObject({ cards: [{ id: cardId, status: 'approved' }] });
    const spend = await waitFor(() => again.events.find((e) => e.type === 'crew.spend'));
    expect(spend.today.costUsd).toBeGreaterThan(0);
    expect(spend.total).toEqual(spend.today);
  });
});
