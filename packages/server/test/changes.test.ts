import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CookChangesReply } from 'orderup-shared';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cookChanges,
  CrewCooks,
  ensureChefWorktree,
  MAX_DIFF_BYTES,
  SessionStore,
  startServer,
  type RunningServer,
} from '../src/index.js';
import { connect, git, postHook, tempRepo, tmp, waitFor } from './helpers.js';

let server: RunningServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

function commit(cwd: string, file: string, text: string) {
  writeFileSync(path.join(cwd, file), text);
  git(cwd, ['add', file]);
  git(cwd, ['commit', '-q', '-m', file]);
}

async function changes(...args: Parameters<typeof cookChanges>) {
  const result = await cookChanges(...args);
  if (!result.ok) throw new Error(result.error);
  return result.changes;
}

/** A chef on task `t1` whose station `a1` has its own worktree, as the runner reports them. */
async function crewKitchen() {
  const { repo } = tempRepo();
  const chef = await ensureChefWorktree({ repoPath: repo, taskId: 't1', orderupDir: tmp('ou-') });
  const cooks = new CrewCooks(new SessionStore());
  const run = { runId: 'r1' };
  cooks.onRunnerEvent({
    ...run,
    type: 'run.started',
    trigger: 'assign',
    taskId: 't1',
    cwd: chef.path,
    repo: 'kitchen',
  });
  cooks.onRunnerEvent({ ...run, type: 'run.session', sessionId: 'chef' });
  for (const [toolUseId, agentId] of [
    ['call-1', 'a1'],
    ['call-2', 'a2'],
    ['call-3', '../../..'],
  ] as const) {
    cooks.onRunnerEvent({ ...run, type: 'run.subagent', agentId, agentType: null, toolUseId });
  }
  const station = path.join(chef.path, '.claude/worktrees/agent-a1');
  git(chef.path, ['worktree', 'add', '-q', '-b', 'worktree-agent-a1', station]);
  return { repo, chef, cooks, station };
}

describe('a cook changes', () => {
  it('shows an observed session against HEAD, untracked files by name only', async () => {
    const { repo } = tempRepo();
    commit(repo, 'soup.txt', 'water\n');
    writeFileSync(path.join(repo, 'soup.txt'), 'water\nsalt\n');
    writeFileSync(path.join(repo, 'staged.txt'), 'x\n');
    git(repo, ['add', 'staged.txt']);
    writeFileSync(path.join(repo, 'notes.txt'), 'private\n');
    mkdirSync(path.join(repo, 'sub'));

    const result = await changes({ cwd: path.join(repo, 'sub'), against: { kind: 'head' } });
    expect(result).toMatchObject({ base: 'HEAD', truncated: false });
    expect(result.files).toEqual([
      { path: 'soup.txt', added: 1, deleted: 0, untracked: false },
      { path: 'staged.txt', added: 1, deleted: 0, untracked: false },
      { path: 'notes.txt', added: null, deleted: null, untracked: true },
    ]);
    expect(result.diff).toContain('+salt');
    expect(result.diff).not.toContain('private');
  });

  it('shows the chef against the default branch, and a station against the task', async () => {
    const { repo, chef, cooks, station } = await crewKitchen();
    commit(chef.path, 'chef.txt', 'plan\n');
    commit(station, 'dish.txt', 'noodles\n');
    commit(repo, 'later.txt', 'not the crew\n');

    const ofChef = cooks.workplace('chef', null);
    if (typeof ofChef !== 'object') throw new Error('no chef');
    const chefChanges = await changes(ofChef);
    expect(chefChanges.base).toBe('main');
    expect(chefChanges.files.filter((f) => !f.untracked).map((f) => f.path)).toEqual(['chef.txt']);

    const ofStation = cooks.workplace('chef', 'call-1');
    if (typeof ofStation !== 'object') throw new Error('no station');
    const stationChanges = await changes(ofStation);
    expect(stationChanges.base).toBe('orderup/t1');
    expect(stationChanges.files.map((f) => f.path)).toEqual(['dish.txt']);
  });

  it('has nothing for a station without a worktree, or with an id that is a path', async () => {
    const { cooks } = await crewKitchen();
    expect(cooks.workplace('chef', 'call-2')).toBe('no_worktree');
    expect(cooks.workplace('chef', 'call-3')).toBe('no_worktree');
    expect(cooks.workplace('chef', 'nobody')).toBe('no_worktree');
    expect(cooks.workplace('someone', null)).toBeUndefined();
  });

  it('cuts a huge diff at a line end', async () => {
    const { repo } = tempRepo();
    commit(repo, 'big.txt', '');
    writeFileSync(path.join(repo, 'big.txt'), 'a line of text\n'.repeat(30_000));
    const result = await changes({ cwd: repo, against: { kind: 'head' } });
    expect(result.truncated).toBe(true);
    expect(result.diff.length).toBeLessThanOrEqual(MAX_DIFF_BYTES);
    expect(result.diff.endsWith('+a line of text\n')).toBe(true);
  });

  it('never runs a diff program of the repo', async () => {
    const { repo } = tempRepo();
    commit(repo, 'soup.txt', 'water\n');
    git(repo, ['config', 'diff.external', 'touch ran-external']);
    git(repo, ['config', 'diff.evil.textconv', 'touch ran-textconv; cat']);
    commit(repo, '.gitattributes', '*.txt diff=evil\n');
    writeFileSync(path.join(repo, 'soup.txt'), 'salt\n');
    const result = await changes({ cwd: repo, against: { kind: 'head' } });
    // An untracked `ran-…` file would be listed here.
    expect(result.files.map((f) => f.path)).toEqual(['soup.txt']);
    expect(existsSync(path.join(repo, 'ran-external'))).toBe(false);
    expect(existsSync(path.join(repo, 'ran-textconv'))).toBe(false);
    expect(result.diff).toContain('+salt');
  });

  it('answers the client that asks, and takes no path from it', async () => {
    const { repo } = tempRepo();
    commit(repo, 'soup.txt', 'water\n');
    writeFileSync(path.join(repo, 'soup.txt'), 'salt\n');
    const outside = tempRepo().repo;
    server = await startServer({ port: 0, projectsDir: false, ignoreCwd: () => false });
    await postHook(server.port, { session_id: 's1', hook_event_name: 'SessionStart', cwd: repo });
    await postHook(server.port, {
      session_id: 's2',
      hook_event_name: 'SessionStart',
      cwd: tmp('not-a-repo-'),
    });
    const asking = await connect(server.port);
    const other = await connect(server.port);
    const ask = async (id: string, request: object) => {
      asking.ws.send(JSON.stringify({ type: 'cook.changes', id, subagentId: null, ...request }));
      const isReply = (m: { type: string }): m is CookChangesReply => m.type === 'cook.changes';
      return waitFor(() => asking.messages.filter(isReply).find((m) => m.id === id));
    };

    const first = await ask('1', { sessionId: 's1', cwd: outside });
    expect(first).toMatchObject({
      ok: true,
      changes: { files: [{ path: 'soup.txt', added: 1, deleted: 1 }] },
    });
    expect(await ask('2', { sessionId: outside })).toMatchObject({ error: 'unknown_cook' });
    expect(await ask('3', { sessionId: 's2' })).toMatchObject({ error: 'not_a_repo' });
    expect(await ask('4', { sessionId: 's1', subagentId: 'x' })).toMatchObject({
      error: 'no_worktree',
    });
    expect(await ask('5', { sessionId: 7 })).toMatchObject({ error: 'invalid' });
    expect(other.messages.some((m) => m.type === 'cook.changes')).toBe(false);
    asking.ws.close();
    other.ws.close();
  });
});
