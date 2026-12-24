import { mkdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { gitRepoRoot, listRepos, startServer, type RunningServer } from '../src/index.js';
import { git, postHook, rawRequest, tempRepo, tmp } from './helpers.js';

const real = (dir: string) => realpathSync(dir);

/** A transcript in a project folder, last written at `at` (seconds). */
function transcript(projectsDir: string, folder: string, cwd: string | null, at: number) {
  const dir = path.join(projectsDir, folder);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${at}.jsonl`);
  const lines = [{ type: 'summary' }, ...(cwd ? [{ type: 'user', cwd }] : [])];
  writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n'));
  utimesSync(file, at, at);
}

describe('gitRepoRoot', () => {
  it('gives a checkout and all its worktrees the same root', () => {
    const { repo } = tempRepo();
    const inside = path.join(repo, '.claude', 'worktrees', 'agent-1');
    git(repo, ['worktree', 'add', '-q', '-b', 'one', inside]);
    const outside = path.join(tmp('elsewhere-'), 'two');
    git(repo, ['worktree', 'add', '-q', '-b', 'two', outside]);
    mkdirSync(path.join(outside, 'src'));
    for (const dir of [repo, inside, outside, path.join(outside, 'src')]) {
      expect(gitRepoRoot(dir)).toBe(real(repo));
    }
    // Once a worktree inside the repo is gone, its folder still says where it was.
    rmSync(inside, { recursive: true });
    expect(gitRepoRoot(inside)).toBe(real(repo));
  });

  it('handles a bare repo, a submodule and a folder outside any repo', () => {
    const { repo } = tempRepo();
    const dir = tmp('bare-');
    git(dir, ['clone', '-q', '--bare', repo, 'app.git']);
    git(path.join(dir, 'app.git'), ['worktree', 'add', '-q', '-b', 'w', path.join(dir, 'w')]);
    expect(gitRepoRoot(path.join(dir, 'w'))).toBe(real(path.join(dir, 'app.git')));

    git(repo, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', repo, 'lib']);
    expect(gitRepoRoot(path.join(repo, 'lib'))).toBe(real(path.join(repo, 'lib')));
    expect(gitRepoRoot(dir)).toBeNull();
  });

  it.skipIf(process.platform === 'win32')('follows symlinks', () => {
    const { repo } = tempRepo();
    const link = path.join(tmp('link-'), 'shortcut');
    symlinkSync(repo, link);
    expect(gitRepoRoot(link)).toBe(real(repo));
  });
});

describe('listRepos', () => {
  it('lists each repo once, latest first', async () => {
    const [a, b, crew] = [tempRepo().repo, tempRepo().repo, tempRepo().repo];
    const worktree = path.join(a, 'wt');
    git(a, ['worktree', 'add', '-q', '-b', 'wt', worktree]);
    const plain = tmp('plain-');
    const hidden = tempRepo().repo;
    const projectsDir = tmp('projects-');
    transcript(projectsDir, 'a', a, 100);
    transcript(projectsDir, 'a-wt', worktree, 400);
    transcript(projectsDir, 'b', b, 300);
    // The latest file holds no session.
    transcript(projectsDir, 'b', null, 350);
    transcript(projectsDir, 'plain', plain, 200);
    transcript(projectsDir, 'gone', path.join(plain, 'deleted'), 500);
    transcript(projectsDir, 'hidden', hidden, 600);

    expect(
      await listRepos({ projectsDir, ignoreCwd: (cwd) => cwd === hidden, extra: crew }),
    ).toEqual([
      { id: real(a), lastUsedAt: 400_000 },
      { id: real(b), lastUsedAt: 300_000 },
      { id: null, lastUsedAt: 200_000 },
      { id: real(crew), lastUsedAt: null },
    ]);
  });

  it('is empty without Claude Code', async () => {
    const projectsDir = path.join(tmp('projects-'), 'nope');
    expect(await listRepos({ projectsDir, ignoreCwd: () => false })).toEqual([]);
  });
});

describe('GET /repos', () => {
  let server: RunningServer | undefined;
  afterEach(() => server?.close());

  it('matches the repoId of the sessions, and refuses other sites', async () => {
    const { repo } = tempRepo();
    const projectsDir = tmp('projects-');
    transcript(projectsDir, 'a', repo, 100);
    server = await startServer({ port: 0, projectsDir, ignoreCwd: () => false });
    await postHook(server.port, {
      hook_event_name: 'SessionStart',
      session_id: 's1',
      cwd: path.join(repo),
    });
    const res = await rawRequest(server.port, { path: '/repos' });
    expect(JSON.parse(res.body)).toEqual([{ id: real(repo), lastUsedAt: 100_000 }]);
    expect(server.store.get('s1')?.repoId).toBe(real(repo));

    const evil = { path: '/repos', headers: { origin: 'https://evil.example' } };
    expect((await rawRequest(server.port, evil)).status).toBe(403);
  });
});
