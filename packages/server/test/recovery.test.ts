import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  chefWorktreePath,
  ensureChefWorktree,
  openDatabase,
  recoverCrew,
  releaseCrewLock,
  Repository,
  startServer,
  takeCrewLock,
  type Database,
} from '../src/index.js';
import { git, tempRepo, tmp } from './helpers.js';

const dbs: Database[] = [];
afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
});

function setup() {
  const { repo } = tempRepo();
  const orderupDir = path.join(tmp('orderup-home-'), '.orderup');
  const dbPath = path.join(tmp('orderup-db-'), 'orderup.db');
  const db = openDatabase(dbPath);
  dbs.push(db);
  const repository = new Repository(db);
  repository.updateBrigadeConfig({ repoPath: repo });
  const worktree = async (taskId: string) =>
    (await ensureChefWorktree({ repoPath: repo, taskId, orderupDir })).path;
  return { repo, orderupDir, dbPath, repository, worktree };
}

function commit(cwd: string, file: string) {
  writeFileSync(path.join(cwd, file), 'x\n');
  git(cwd, ['add', file]);
  git(cwd, ['commit', '-q', '-m', file]);
}

describe('recovery after a crash', () => {
  it('ends the runs left running and gives their cards back to the user', async () => {
    const { repository, orderupDir, worktree } = setup();
    repository.startRun({ id: 'r0', trigger: 'talk', taskId: 't0' });
    repository.endRun('r0', 'success');
    repository.startRun({ id: 'r1', trigger: 'assign', taskId: 't1' });
    repository.createCard({ taskId: 't1', ticket: { repo: 'o/r', number: 1 } });
    repository.startRun({ id: 'r2', trigger: 'talk', taskId: 't2' });
    // Its chef may still be alive: not touched this time.
    const busy = await worktree('t1');

    const recovery = await recoverCrew(repository, orderupDir);
    expect(recovery).toEqual({ runs: ['r1', 'r2'], removed: [], kept: [] });
    expect(repository.getRun('r0')?.status).toBe('success');
    expect(repository.getRun('r1')).toMatchObject({ status: 'error', endedAt: expect.any(Number) });
    expect(repository.getCard('t1')).toMatchObject({ status: 'ready', runStatus: 'error' });
    expect(existsSync(busy)).toBe(true);

    expect((await recoverCrew(repository, orderupDir)).removed).toEqual([busy]);
  });

  it('removes only the worktrees that hold no work of their own', async () => {
    const { repo, repository, orderupDir, worktree } = setup();
    const empty = await worktree('empty');
    const pushed = await worktree('pushed');
    commit(pushed, 'a.txt');
    git(pushed, ['push', '-q', 'origin', 'orderup/pushed']);
    const unpushed = await worktree('unpushed');
    commit(unpushed, 'b.txt');
    const edited = await worktree('edited');
    writeFileSync(path.join(edited, 'new.txt'), 'x\n');
    const moved = await worktree('moved');
    git(moved, ['checkout', '-q', '-b', 'something-else']);

    const { removed, kept } = await recoverCrew(repository, orderupDir);
    expect(removed.sort()).toEqual([empty, pushed].sort());
    expect(Object.fromEntries(kept.map((k) => [path.basename(k.path), k.reason]))).toEqual({
      unpushed: 'unpushed',
      edited: 'changes',
      moved: 'unknown',
    });
    expect(existsSync(empty)).toBe(false);
    expect(existsSync(path.join(edited, 'new.txt'))).toBe(true);
    // The branch stays: a card sent back gets its work again.
    expect(git(repo, ['branch', '--list', 'orderup/pushed'])).toContain('orderup/pushed');
    expect(existsSync(path.join(await worktree('pushed'), 'a.txt'))).toBe(true);
  });

  it('leaves another repo with the same name alone', async () => {
    const first = setup();
    const theirs = await first.worktree('t1');
    // Someone else's directory where a worktree is expected.
    const stray = chefWorktreePath(first.repo, 'stray', first.orderupDir);
    git(tmp('elsewhere-'), ['init', '-q', '-b', 'orderup/stray', stray]);
    const { removed, kept } = await recoverCrew(first.repository, first.orderupDir);
    expect(removed).toEqual([theirs]);
    expect(kept).toEqual([{ path: stray, reason: 'unknown' }]);
  });
});

describe('one crew at a time', () => {
  it('sees a live owner, and takes over from a dead one', async () => {
    const dir = path.join(tmp('orderup-home-'), '.orderup');
    const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      stdio: 'ignore',
    });
    const gone = new Promise((resolve) => other.once('exit', resolve));
    expect(takeCrewLock(dir)).toBe(true);
    writeFileSync(path.join(dir, 'crew.lock'), `${other.pid}\n`);
    expect(takeCrewLock(dir)).toBe(false);
    releaseCrewLock(dir);
    expect(existsSync(path.join(dir, 'crew.lock'))).toBe(true);
    other.kill();
    await gone;
    expect(takeCrewLock(dir)).toBe(true);
    releaseCrewLock(dir);
    expect(existsSync(path.join(dir, 'crew.lock'))).toBe(false);
  });

  it('recovers at startup with --crew, and only when no other crew is running', async () => {
    const { dbPath, orderupDir, repository } = setup();
    const options = {
      port: 0,
      projectsDir: false as const,
      crew: true,
      dbPath,
      commandTokenFile: path.join(tmp('orderup-token-'), 'token'),
      runner: { orderupDir },
    };
    repository.startRun({ id: 'r1', trigger: 'talk', taskId: 't1' });
    const owner = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      stdio: 'ignore',
    });
    const gone = new Promise((resolve) => owner.once('exit', resolve));
    takeCrewLock(orderupDir);
    writeFileSync(path.join(orderupDir, 'crew.lock'), `${owner.pid}\n`);
    const second = await startServer(options);
    expect(second.recovery).toBeNull();
    expect(repository.getRun('r1')?.status).toBe('running');
    await second.close();

    owner.kill();
    await gone;
    const next = await startServer(options);
    expect(next.recovery?.runs).toEqual(['r1']);
    await next.close();
  });
});
