import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Repository } from '../persistence/index.js';
import {
  chefWorktreePath,
  defaultBranch,
  defaultOrderupDir,
  git,
  isValidTaskId,
  taskBranch,
} from './worktree.js';

/**
 * What a crashed server left behind (#54): runs that never ended, and chef worktrees nobody works
 * in. Runs once at startup with `--crew`, before any command is taken.
 */

export interface Recovery {
  /** Runs that were still `running`, now `error`. */
  runs: string[];
  /** Worktrees removed. Their branches stay. */
  removed: string[];
  /** Worktrees left alone, because removing them could lose work. */
  kept: { path: string; reason: 'changes' | 'unpushed' | 'unknown' }[];
}

/**
 * One server owns the crew database at a time. A second one (`--port`) must not declare the
 * first one's runs dead. Returns false when another live process holds the lock.
 */
export function takeCrewLock(orderupDir: string = defaultOrderupDir()): boolean {
  const file = lockFile(orderupDir);
  mkdirSync(orderupDir, { recursive: true, mode: 0o700 });
  if (holderOf(file) !== null) return false;
  writeFileSync(file, `${process.pid}\n`, { mode: 0o600 });
  return true;
}

export function releaseCrewLock(orderupDir: string = defaultOrderupDir()): void {
  const file = lockFile(orderupDir);
  if (readPid(file) === process.pid) rmSync(file, { force: true });
}

export async function recoverCrew(
  repository: Repository,
  orderupDir: string = defaultOrderupDir(),
): Promise<Recovery> {
  const runs = repository.runningRuns();
  for (const run of runs) {
    repository.endRun(run.id, 'error');
    const card = run.taskId === null ? undefined : repository.getCard(run.taskId);
    if (card?.status === 'cooking') {
      repository.moveCard(card.id, 'ready', { actor: 'chef', runStatus: 'error' });
    }
  }
  // Their chef may have outlived the server for a moment: next start will do.
  const busy = new Set(runs.map((run) => run.taskId));
  const recovery: Recovery = { runs: runs.map((run) => run.id), removed: [], kept: [] };
  for (const worktree of await chefWorktrees(orderupDir)) {
    if (busy.has(path.basename(worktree))) continue;
    const reason = await removeIfSafe(worktree, orderupDir).catch(() => 'unknown' as const);
    if (reason === null) recovery.removed.push(worktree);
    else recovery.kept.push({ path: worktree, reason });
  }
  return recovery;
}

/** `~/.orderup/worktrees/<repo>/<taskId>` directories. */
async function chefWorktrees(orderupDir: string): Promise<string[]> {
  const root = path.join(orderupDir, 'worktrees');
  const found: string[] = [];
  for (const repo of await directories(root)) {
    for (const task of await directories(path.join(root, repo))) {
      if (isValidTaskId(task)) found.push(path.join(root, repo, task));
    }
  }
  return found;
}

async function directories(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

/**
 * Removes a worktree that holds nothing of its own: no change, no new file, and no commit that is
 * not on a remote or on the default branch. Its branch is kept, so a card sent back later gets
 * the same worktree again.
 */
async function removeIfSafe(
  worktree: string,
  orderupDir: string,
): Promise<Recovery['kept'][number]['reason'] | null> {
  const task = path.basename(worktree);
  // The user's checkout, listed first by git. Everything below runs from there.
  const list = await git(worktree, ['worktree', 'list', '--porcelain']);
  const main = /^worktree (.+)$/m.exec(list)?.[1];
  const branch = await git(worktree, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!main || branch !== taskBranch(task)) return 'unknown';
  if (path.resolve(chefWorktreePath(main, task, orderupDir)) !== path.resolve(worktree)) {
    return 'unknown';
  }
  if ((await git(worktree, ['status', '--porcelain', '--untracked-files=all'])) !== '') {
    return 'changes';
  }
  const base = await defaultBranch(main);
  const landed = ['--remotes', `--branches=${base}`];
  if ((await git(worktree, ['rev-list', '--max-count=1', 'HEAD', '--not', ...landed])) !== '') {
    return 'unpushed';
  }
  // Without --force: git refuses by itself if something changed in between.
  await git(main, ['worktree', 'remove', worktree]);
  return null;
}

const lockFile = (orderupDir: string) => path.join(orderupDir, 'crew.lock');

function readPid(file: string): number | null {
  try {
    const pid = Number(readFileSync(file, 'utf8').trim());
    return Number.isSafeInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

/** The other live process named in the lock, or null. */
function holderOf(file: string): number | null {
  const pid = readPid(file);
  if (pid === null || pid === process.pid) return null;
  try {
    process.kill(pid, 0);
    return pid;
  } catch (err) {
    // EPERM: it exists, and belongs to someone else.
    return (err as NodeJS.ErrnoException).code === 'EPERM' ? pid : null;
  }
}
