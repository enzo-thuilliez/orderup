import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import type { CrewEvent } from 'orderup-shared';
import {
  gitRepoRoot,
  openDatabase,
  Repository,
  startServer,
  type RunningServer,
} from '../src/index.js';
import { connect, FAKE_CLAUDE, git, tempRepo, tmp, waitFor } from './helpers.js';
import {
  githubRepo,
  TicketSource,
  parseIssueList,
  parsePullList,
  PullSource,
  type ExecFn,
  type TicketSourceOptions,
} from '../src/sources/tickets.js';

const issues = (repo: string) =>
  JSON.stringify([
    {
      number: 3,
      title: 'Old one',
      labels: [],
      url: `https://github.com/${repo}/issues/3`,
      updatedAt: '2026-10-01T10:00:00Z',
    },
    {
      number: 7,
      title: 'Fresh one',
      labels: [{ id: 'L1', name: 'v1', color: 'ff0000' }, { name: 'area:server' }],
      url: `https://github.com/${repo}/issues/7`,
      updatedAt: '2026-10-10T10:00:00Z',
    },
  ]);

const execError = (props: Record<string, unknown>) =>
  Object.assign(new Error('Command failed'), props);

function setup(exec: ExecFn, options: Partial<TicketSourceOptions> = {}) {
  const log = vi.fn<(line: string) => void>();
  const onChange = vi.fn();
  const source = new TicketSource({ repos: ['acme/app'], exec, log, onChange, ...options });
  return { source, log, onChange };
}

describe('githubRepo', () => {
  it.each([
    ['https://github.com/acme/app.git', 'acme/app'],
    ['https://github.com/acme/app', 'acme/app'],
    ['https://user@github.com/acme/my.app/', 'acme/my.app'],
    ['git@github.com:acme/app.git', 'acme/app'],
    ['ssh://git@github.com/acme/app.git', 'acme/app'],
    ['https://gitlab.com/acme/app.git', null],
    ['https://evil.example/github.com/acme/app', null],
    ['git@github.com:acme/app/more.git', null],
    ['/srv/git/app.git', null],
    ['', null],
  ])('%s', (remote, repo) => {
    expect(githubRepo(remote)).toBe(repo);
  });
});

describe('PullSource', () => {
  it('keeps the last pull requests when gh goes missing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const row = { number: 9, title: 'Soup', url: 'https://github.com/acme/app/pull/9' };
    const exec = vi
      .fn<ExecFn>()
      .mockResolvedValueOnce({ stdout: JSON.stringify([row]) })
      .mockRejectedValue(Object.assign(new Error('spawn gh ENOENT'), { code: 'ENOENT' }));
    const source = new PullSource({ repos: ['acme/app'], repoId: '/r', exec });
    await source.poll();
    expect(source.snapshot()).toMatchObject({ type: 'crew.pulls', repoId: '/r', status: 'ok' });
    await source.poll();
    expect(source.snapshot()).toMatchObject({ status: 'gh-missing', pulls: [{ number: 9 }] });
  });
});

describe('in the kitchen', () => {
  let server: RunningServer | undefined;
  afterEach(() => server?.close());

  async function start(crew: boolean, remote: string) {
    const { repo } = tempRepo();
    git(repo, ['remote', 'set-url', 'origin', remote]);
    const dbPath = path.join(tmp('orderup-db-'), 'orderup.db');
    const db = openDatabase(dbPath);
    new Repository(db).updateBrigadeConfig({ repoPath: repo });
    db.close();
    const exec = vi.fn<ExecFn>(() => Promise.resolve({ stdout: issues('acme/app') }));
    server = await startServer({
      port: 0,
      projectsDir: false,
      crew,
      dbPath,
      commandTokenFile: path.join(tmp('orderup-token-'), 'token'),
      execGh: exec,
      // The plan limits are asked too: never the real CLI.
      runner: { claudeBin: FAKE_CLAUDE },
    });
    const { ws, messages } = await connect(server.port);
    const tickets = () =>
      (messages as unknown as CrewEvent[]).filter((m) => m.type === 'crew.tickets');
    return { repo, exec, ws, messages, tickets };
  }

  it('sends the issues of the crew repo, and asks GitHub only while a page is open', async () => {
    const { repo, exec, ws, tickets } = await start(true, 'git@github.com:acme/app.git');
    const last = await waitFor(() => tickets().find((m) => m.updatedAt !== null));
    expect(last).toMatchObject({ status: 'ok', repoId: gitRepoRoot(repo) });
    expect(last.tickets.map((t) => t.number)).toEqual([7, 3]);
    // Issues and pull requests, each asked once.
    expect(exec.mock.calls.map(([, args]) => args[0])).toEqual(['issue', 'pr']);
    for (const [, args] of exec.mock.calls) expect(args).toContain('acme/app');
    ws.close();
  });

  it('says so when the crew repo is not on GitHub', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { exec, tickets } = await start(true, 'https://gitlab.com/acme/app.git');
    const last = await waitFor(() => tickets().find((m) => m.status === 'error'));
    expect(last.message).toContain('no repo on GitHub');
    expect(exec).not.toHaveBeenCalled();
  });

  it('never runs gh without --crew', async () => {
    const { exec, messages, tickets } = await start(false, 'git@github.com:acme/app.git');
    await waitFor(() => messages.find((m) => m.type === 'snapshot'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(tickets()).toEqual([]);
    expect(exec).not.toHaveBeenCalled();
  });
});

describe('parseIssueList', () => {
  it('maps gh JSON to tickets, most recently updated first', () => {
    expect(parseIssueList(issues('acme/app'), 'acme/app')).toEqual([
      {
        repo: 'acme/app',
        number: 7,
        title: 'Fresh one',
        labels: ['v1', 'area:server'],
        url: 'https://github.com/acme/app/issues/7',
      },
      {
        repo: 'acme/app',
        number: 3,
        title: 'Old one',
        labels: [],
        url: 'https://github.com/acme/app/issues/3',
      },
    ]);
  });

  it('skips malformed items and keeps extra fields off the ticket', () => {
    const out = parseIssueList(
      JSON.stringify([
        null,
        { number: 'x', title: 't', url: 'u' },
        { number: 1, title: 't', url: 'u', labels: 'nope', body: 'secret' },
      ]),
      'acme/app',
    );
    expect(out).toEqual([{ repo: 'acme/app', number: 1, title: 't', labels: [], url: 'u' }]);
  });
});

describe('parsePullList', () => {
  const row = { number: 9, title: 'Soup', url: 'https://github.com/acme/app/pull/9' };
  const parse = (extra: object) =>
    parsePullList(JSON.stringify([{ ...row, ...extra }]), 'acme/app');
  const run = (conclusion: string, status = 'COMPLETED') => ({ status, conclusion });

  it('maps gh JSON to pull requests', () => {
    expect(
      parse({
        headRefName: 'feat/9',
        isDraft: true,
        reviewDecision: 'APPROVED',
        statusCheckRollup: [],
      }),
    ).toEqual([
      { repo: 'acme/app', ...row, branch: 'feat/9', draft: true, review: 'approved', ci: null },
    ]);
    expect(parse({ reviewDecision: '' })[0]).toMatchObject({ review: null, draft: false });
    expect(parsePullList('[null,{"number":0}]', 'acme/app')).toEqual([]);
    expect(() => parsePullList('{}', 'acme/app')).toThrow('unexpected JSON');
  });

  it.each([
    ['passing', [run('SUCCESS'), run('SKIPPED'), { state: 'SUCCESS' }]],
    ['running', [run('SUCCESS'), run('', 'IN_PROGRESS')]],
    ['running', [{ state: 'PENDING' }]],
    ['failing', [run('', 'QUEUED'), run('FAILURE')]],
    ['failing', [run('CANCELLED')]],
    ['failing', [{ state: 'ERROR' }]],
  ])('checks: %s', (ci, statusCheckRollup) => {
    expect(parse({ statusCheckRollup })[0]!.ci).toBe(ci);
  });
});

describe('TicketSource', () => {
  it('runs gh without a shell, with args as an array and a timeout', async () => {
    const exec = vi.fn<ExecFn>(async () => ({ stdout: '[]' }));
    const { source } = setup(exec, { repos: ['acme/app', 'acme/web'], timeoutMs: 5000 });
    await source.poll();
    expect(exec).toHaveBeenCalledTimes(2);
    expect(exec).toHaveBeenNthCalledWith(
      1,
      'gh',
      [
        'issue',
        'list',
        '--repo',
        'acme/app',
        '--state',
        'open',
        '--json',
        'number,title,labels,url,updatedAt',
        '--limit',
        '100',
      ],
      expect.objectContaining({ timeout: 5000 }),
    );
    expect(exec.mock.calls[1]![1]).toContain('acme/web');
  });

  it('exposes the open issues of every repo in state', async () => {
    const exec: ExecFn = async (_file, args) => ({ stdout: issues(args[3]!) });
    const { source, onChange, log } = setup(exec, { repos: ['acme/app', 'acme/web'] });
    await source.poll();
    expect(source.status).toBe('ok');
    expect(source.tickets.map((t) => `${t.repo}#${t.number}`)).toEqual([
      'acme/app#7',
      'acme/app#3',
      'acme/web#7',
      'acme/web#3',
    ]);
    const msg = source.snapshot();
    expect(msg).toMatchObject({ type: 'crew.tickets', status: 'ok', message: null });
    expect(msg.updatedAt).toEqual(expect.any(Number));
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith(msg);
    expect(log).not.toHaveBeenCalled();
  });

  it('skips invalid repos, never passes them to gh, and reports them once', async () => {
    const exec = vi.fn<ExecFn>(async (_file, args) => ({ stdout: issues(args[3]!) }));
    const { source, log } = setup(exec, { repos: ['--web', 'acme/app', 'owner/name;rm'] });
    await source.poll();
    await source.poll();

    expect(exec).toHaveBeenCalledTimes(2);
    for (const [, args] of exec.mock.calls) {
      expect(args).not.toContain('--web');
      expect(args).not.toContain('owner/name;rm');
    }
    expect(source.tickets.map((t) => t.repo)).toEqual(['acme/app', 'acme/app']);
    expect(source.snapshot()).toMatchObject({
      status: 'error',
      message: 'invalid repo "--web", expected "owner/name"',
    });
    expect(log).toHaveBeenCalledOnce();
  });

  it.each(['-acme/app', 'acme', 'a/b/c', 'acme/ app', 'ac_me/app'])(
    'treats %s as invalid',
    async (repo) => {
      const exec = vi.fn<ExecFn>(async () => ({ stdout: '[]' }));
      const { source } = setup(exec, { repos: [repo] });
      await source.poll();
      expect(exec).not.toHaveBeenCalled();
      expect(source.snapshot()).toMatchObject({
        status: 'error',
        message: `invalid repo "${repo}", expected "owner/name"`,
        updatedAt: null,
      });
    },
  );

  it.each([
    ['gh-missing', execError({ code: 'ENOENT' })],
    ['unauthenticated', execError({ code: 4, stderr: 'To get started with GitHub CLI...' })],
    ['unauthenticated', execError({ code: 1, stderr: 'You are not logged in. Run gh auth login' })],
    ['error', execError({ code: 1, stderr: 'error connecting to api.github.com' })],
    ['error', execError({ killed: true, signal: 'SIGTERM' })],
  ] as const)('reports %s and keeps the last good list', async (status, err) => {
    let fail = false;
    const exec: ExecFn = async () => {
      if (fail) throw err;
      return { stdout: issues('acme/app') };
    };
    const { source, log } = setup(exec);
    await source.poll();
    const good = source.tickets;
    const goodAt = source.snapshot().updatedAt;

    fail = true;
    await source.poll();
    expect(source.status).toBe(status);
    expect(source.tickets).toEqual(good);
    const msg = source.snapshot();
    expect(msg.message).toEqual(expect.any(String));
    expect(msg.message!.length).toBeLessThan(80);
    expect(msg.message).not.toContain('api.github.com');
    expect(msg.updatedAt).toBe(goodAt);
    expect(log).toHaveBeenCalledOnce();
  });

  it('reports bad JSON as error', async () => {
    const { source } = setup(async () => ({ stdout: '<html>rate limited</html>' }));
    await source.poll();
    expect(source.snapshot()).toMatchObject({
      status: 'error',
      message: 'gh returned invalid JSON for acme/app',
      tickets: [],
      updatedAt: null,
    });
  });

  it('stops at the first repo when gh is missing', async () => {
    const exec = vi.fn<ExecFn>(async () => {
      throw execError({ code: 'ENOENT' });
    });
    const { source } = setup(exec, { repos: ['acme/app', 'acme/web'] });
    await source.poll();
    expect(exec).toHaveBeenCalledOnce();
  });

  it('logs a status change once, and the recovery', async () => {
    let fail = true;
    const { source, log, onChange } = setup(async () => {
      if (fail) throw execError({ code: 4 });
      return { stdout: '[]' };
    });
    await source.poll();
    await source.poll();
    await source.poll();
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0]![0]).toContain('unauthenticated');
    expect(onChange).toHaveBeenCalledOnce();

    fail = false;
    await source.poll();
    expect(source.status).toBe('ok');
    expect(log).toHaveBeenCalledTimes(2);
  });

  it('never rejects, whatever exec throws', async () => {
    const { source } = setup(async () => {
      throw 'not even an Error';
    });
    await expect(source.poll()).resolves.toBeUndefined();
    expect(source.status).toBe('error');
  });

  describe('timer', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('polls at start, then every 60 s by default, until stop()', async () => {
      const exec = vi.fn<ExecFn>(async () => ({ stdout: '[]' }));
      const { source } = setup(exec);
      source.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(exec).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(59_999);
      expect(exec).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(exec).toHaveBeenCalledTimes(2);

      source.stop();
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(600_000);
      expect(exec).toHaveBeenCalledTimes(2);
    });

    it('takes a custom interval and never overlaps polls', async () => {
      let release: (() => void) | undefined;
      const exec = vi.fn<ExecFn>(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ stdout: '[]' });
          }),
      );
      const { source } = setup(exec, { intervalMs: 1000 });
      source.start();
      await vi.advanceTimersByTimeAsync(5000);
      // The first poll is still running: no second gh call.
      expect(exec).toHaveBeenCalledTimes(1);
      void source.poll();
      expect(exec).toHaveBeenCalledTimes(1);

      release!();
      await vi.advanceTimersByTimeAsync(999);
      expect(exec).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(exec).toHaveBeenCalledTimes(2);
      source.stop();
    });

    it('schedules nothing when stopped during a poll', async () => {
      let release: (() => void) | undefined;
      const exec = vi.fn<ExecFn>(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ stdout: '[]' });
          }),
      );
      const { source } = setup(exec, { intervalMs: 1000 });
      source.start();
      await vi.advanceTimersByTimeAsync(0);
      source.stop();
      release!();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(exec).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
