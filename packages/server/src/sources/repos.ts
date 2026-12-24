/** The repos the user works in, for the picker (ADR-017 point 1). Local files only. */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { open, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { RepoSummary } from 'orderup-shared';
import { isObject } from './hooks.js';

/** Far enough into a transcript to meet a line with its `cwd`. */
const HEAD_BYTES = 64 * 1024;

/**
 * The main checkout of the repo containing `cwd`, or null. A checkout and all its worktrees give
 * the same path. Read from git's own files (gitrepository-layout) rather than by running git: the
 * session store asks for it while it handles a hook.
 */
export function gitRepoRoot(cwd: string): string | null {
  let dir = path.resolve(cwd);
  for (;;) {
    const dotGit = path.join(dir, '.git');
    if (existsSync(dotGit)) return mainCheckout(dir, dotGit);
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function mainCheckout(dir: string, dotGit: string): string {
  try {
    if (statSync(dotGit).isDirectory()) return realpathSync(dir);
    // A linked worktree or a submodule: `.git` is a file naming its git directory.
    const gitDir = /^gitdir: (.+)$/m.exec(readFileSync(dotGit, 'utf8'))?.[1];
    if (!gitDir) return realpathSync(dir);
    const own = path.resolve(dir, gitDir.trim());
    const common = path.join(own, 'commondir');
    // Only worktrees have one: a submodule is a repo of its own.
    if (!existsSync(common)) return realpathSync(dir);
    const shared = realpathSync(path.resolve(own, readFileSync(common, 'utf8').trim()));
    // A bare repo with worktrees has no main checkout: it stands for itself.
    return path.basename(shared) === '.git' ? path.dirname(shared) : shared;
  } catch {
    return dir;
  }
}

export interface ListReposOptions {
  projectsDir: string;
  ignoreCwd: (cwd: string) => boolean;
  repoRootOf?: (cwd: string) => string | null;
  /** Shown even without a session: the crew's repo. */
  extra?: string | null;
}

/** Latest used first. The entry with a null `id` stands for the sessions outside any repo. */
export async function listRepos(options: ListReposOptions): Promise<RepoSummary[]> {
  const { projectsDir, ignoreCwd, repoRootOf = gitRepoRoot, extra } = options;
  const repos = new Map<string | null, number>();
  const extraRoot = extra ? repoRootOf(extra) : null;
  if (extraRoot) repos.set(extraRoot, 0);

  const folders = await readdir(projectsDir, { withFileTypes: true }).catch(() => []);
  const used = await Promise.all(
    folders
      .filter((folder) => folder.isDirectory())
      .map((folder) => latestSession(path.join(projectsDir, folder.name))),
  );
  for (const session of used) {
    // A deleted folder can't be opened, and git can't tell which repo it was in.
    if (!session || ignoreCwd(session.cwd) || !existsSync(session.cwd)) continue;
    const root = repoRootOf(session.cwd);
    repos.set(root, Math.max(repos.get(root) ?? 0, session.at));
  }
  return [...repos]
    .map(([id, at]) => ({ id, lastUsedAt: at || null }))
    .sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0));
}

/** Claude Code keeps one folder of transcripts per working directory. */
async function latestSession(folder: string): Promise<{ cwd: string; at: number } | null> {
  const names = (await readdir(folder).catch(() => [])).filter((n) => n.endsWith('.jsonl'));
  const files = await Promise.all(
    names.map(async (name) => {
      const file = path.join(folder, name);
      const info = await stat(file).catch(() => null);
      return { file, at: info?.mtimeMs ?? 0 };
    }),
  );
  files.sort((a, b) => b.at - a.at);
  // Some files hold no session, only a summary.
  for (const { file, at } of files.slice(0, 5)) {
    const cwd = await cwdOf(file).catch(() => null);
    if (cwd) return { cwd, at };
  }
  return null;
}

async function cwdOf(file: string): Promise<string | null> {
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0);
    for (const line of buffer.toString('utf8', 0, bytesRead).split('\n')) {
      if (!line.includes('"cwd"')) continue;
      try {
        const entry: unknown = JSON.parse(line);
        if (isObject(entry) && typeof entry.cwd === 'string' && entry.cwd) return entry.cwd;
      } catch {
        // Cut at the end of the buffer.
      }
    }
    return null;
  } finally {
    await handle.close();
  }
}
