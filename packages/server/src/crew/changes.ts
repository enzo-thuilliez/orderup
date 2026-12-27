import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { ChangedFile, CookChanges, CookChangesError } from 'orderup-shared';
import { defaultBranch, withoutGitConfigEnv } from './worktree.js';

/**
 * What a cook changed (#52, ADR-017 point 4): `git diff` of its working directory. Read-only git,
 * no shell. Clients name a cook, never a path: `Workplace` comes from the server's own state.
 */

export const MAX_DIFF_BYTES = 200 * 1024;
const MAX_FILES = 500;
const GIT_TIMEOUT_MS = 10_000;

/** Where a cook works, and what its changes are measured against. */
export interface Workplace {
  cwd: string;
  /** `head`: uncommitted changes. `default-branch`: a chef's task. `branch`: a station's part. */
  against: { kind: 'head' } | { kind: 'default-branch' } | { kind: 'branch'; name: string };
}

type Result = { ok: true; changes: CookChanges } | { ok: false; error: CookChangesError };

export async function cookChanges(workplace: Workplace): Promise<Result> {
  const { cwd, against } = workplace;
  if (!path.isAbsolute(cwd) || !existsSync(cwd)) return { ok: false, error: 'gone' };
  try {
    if ((await git(cwd, ['rev-parse', '--is-inside-work-tree'])).out.trim() !== 'true') {
      return { ok: false, error: 'not_a_repo' };
    }
  } catch {
    return { ok: false, error: 'not_a_repo' };
  }
  try {
    const { base, commit } = await resolveBase(cwd, against);
    const [stat, diff, untracked] = await Promise.all([
      git(cwd, [...DIFF, '--numstat', '-z', commit, '--']),
      git(cwd, [...DIFF, commit, '--']),
      git(cwd, ['ls-files', '--others', '--exclude-standard', '--full-name', '-z', ':/']),
    ]);
    const files = [...parseNumstat(stat.out), ...parseUntracked(untracked.out)];
    return {
      ok: true,
      changes: {
        base,
        files: files.slice(0, MAX_FILES),
        diff: diff.cut ? diff.out.slice(0, diff.out.lastIndexOf('\n') + 1) : diff.out,
        truncated: diff.cut || stat.cut || untracked.cut || files.length > MAX_FILES,
      },
    };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

/** Never runs a program named by the repo's config: no external diff, no textconv. */
const DIFF = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames'];

async function resolveBase(
  cwd: string,
  against: Workplace['against'],
): Promise<{ base: string; commit: string }> {
  if (against.kind === 'head') return { base: 'HEAD', commit: 'HEAD' };
  const name = against.kind === 'branch' ? against.name : await defaultBranch(cwd);
  // Since the branches parted: what the base got meanwhile is not this cook's work.
  for (const ref of [`refs/heads/${name}`, `refs/remotes/origin/${name}`]) {
    const found = await git(cwd, ['merge-base', ref, 'HEAD']).catch(() => null);
    if (found) return { base: name, commit: found.out.trim() };
  }
  throw new Error(`no common commit with ${name}`);
}

function parseNumstat(out: string): ChangedFile[] {
  return out
    .split('\0')
    .map((line) => /^(\d+|-)\t(\d+|-)\t(.+)$/s.exec(line))
    .filter((match) => match !== null)
    .map(([, added, deleted, file]) => ({
      path: file!,
      // `-` for binary files.
      added: added === '-' ? null : Number(added),
      deleted: deleted === '-' ? null : Number(deleted),
      untracked: false,
    }));
}

/** New files git doesn't follow yet: their names only, their content may be private. */
function parseUntracked(out: string): ChangedFile[] {
  return out
    .split('\0')
    .filter(Boolean)
    .map((file) => ({ path: file, added: null, deleted: null, untracked: true }));
}

/** Git with its output cut at `MAX_DIFF_BYTES`. */
function git(cwd: string, args: readonly string[]): Promise<{ out: string; cut: boolean }> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      ['-c', 'core.fsmonitor=false', '-C', cwd, ...args],
      {
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: MAX_DIFF_BYTES,
        encoding: 'utf8',
        windowsHide: true,
        // No index refresh on disk: the cook may be running git at the same time.
        env: { ...withoutGitConfigEnv(process.env), GIT_OPTIONAL_LOCKS: '0' },
      },
      (err, stdout) => {
        const cut = (err as NodeJS.ErrnoException | null)?.code;
        if (cut === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') resolve({ out: stdout, cut: true });
        else if (err) reject(err);
        else resolve({ out: stdout, cut: false });
      },
    );
  });
}
