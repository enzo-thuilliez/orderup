import type { SessionView } from 'orderup-shared';
import { describe, expect, it } from 'vitest';
import { reduce, type SessionEvent } from '../src/sessions/machine.js';

type EventInput = SessionEvent extends infer E
  ? E extends SessionEvent
    ? Omit<E, 'sessionId' | 'at'> & { at?: number }
    : never
  : never;

/** Replays events for one session, returning every intermediate view. */
function run(...events: EventInput[]): (SessionView | null)[] {
  let session: SessionView | undefined;
  return events.map((e, i) => {
    const next = reduce(session, { sessionId: 's1', at: e.at ?? 1000 + i, ...e } as SessionEvent);
    session = next ?? undefined;
    return next;
  });
}

describe('reduce', () => {
  it('creates an observed session from the first event, with cwd and repo', () => {
    const [s] = run({ type: 'session.start', cwd: '/code/app', repo: 'app' });
    expect(s).toMatchObject({
      sessionId: 's1',
      kind: 'observed',
      agent: null,
      cwd: '/code/app',
      repo: 'app',
      state: 'idle',
      subagents: [],
      tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    });
  });

  it('walks working → waiting → working → done', () => {
    const states = run(
      { type: 'prompt' },
      { type: 'tool.start', tool: 'Edit', target: 'src/a.ts' },
      { type: 'waiting' },
      { type: 'tool.end' },
      { type: 'stop' },
    ).map((s) => s?.state);
    expect(states).toEqual(['working', 'working', 'waiting', 'working', 'done']);
  });

  it('follows the context: size from usage, window from hooks, unknown after a compaction', () => {
    const tokens = { input: 1, output: 0, cacheRead: 0, cacheWrite: 0 };
    const views = run(
      { type: 'session.start' },
      { type: 'usage', tokens, context: { used: 35_200, model: 'm1' } },
      { type: 'tool.start', tool: 'Bash', target: null, model: 'm1', contextWindow: 1_000_000 },
      { type: 'usage', tokens },
      { type: 'compact' },
      { type: 'usage', tokens, context: { used: 9_000, model: 'm2' } },
    );
    expect(views[0]).not.toHaveProperty('context');
    expect(views[1]?.context).toEqual({ used: 35_200, window: null, model: 'm1' });
    expect(views[2]?.context).toEqual({ used: 35_200, window: 1_000_000, model: 'm1' });
    // A subagent's usage has no context: the chef's is unchanged.
    expect(views[3]?.context).toEqual(views[2]?.context);
    expect(views[4]).toMatchObject({ state: 'working', context: { used: null } });
    expect(views[5]?.context).toEqual({ used: 9_000, window: 1_000_000, model: 'm2' });
  });

  it('shows a turn that failed until the chef goes on', () => {
    const failure = { type: 'failure', reason: 'rate_limit' } as const;
    const views = run(
      { type: 'prompt' },
      { type: 'tool.start', tool: 'Bash', target: 'npm test' },
      failure,
      { type: 'usage', tokens: { input: 1, output: 0, cacheRead: 0, cacheWrite: 0 } },
      { type: 'waiting' },
      { type: 'prompt' },
    );
    expect(views[2]).toMatchObject({ state: 'waiting', failure: 'rate_limit', activity: null });
    expect(views[4]).toMatchObject({ state: 'waiting', failure: 'rate_limit' });
    expect(views[5]?.state).toBe('working');
    expect(views[5]).not.toHaveProperty('failure');
    for (const type of ['tool.end', 'stop', 'interrupt', 'idle'] as const) {
      expect(run({ type: 'prompt' }, failure, { type }).at(-1)).not.toHaveProperty('failure');
    }
  });

  it('keeps background subagents through a failure: only the chef stopped', () => {
    const last = run(
      { type: 'prompt' },
      { type: 'subagent.start', agentId: 'a1', agentType: 'Explore' },
      { type: 'tool.start', tool: 'Agent', target: null, subagent: { id: 't2', type: 'Plan' } },
      { type: 'failure', reason: 'server' },
    ).at(-1);
    expect(last?.subagents.map((a) => a.subagentId)).toEqual(['a1']);
  });

  it('marks a failed tool call until the next one, without leaving the station', () => {
    const start = { type: 'tool.start', tool: 'Bash', target: 'npm test' } as const;
    const [, failed, next] = run(start, { type: 'tool.end', failed: true }, start);
    expect(failed).toMatchObject({ state: 'working', activity: { tool: 'Bash', failed: true } });
    expect(next?.activity).not.toHaveProperty('failed');
  });

  it('shows the current tool and clears it when the turn ends', () => {
    const [, cooking, done] = run(
      { type: 'prompt' },
      { type: 'tool.start', tool: 'Bash', target: 'npm test', at: 5000 },
      { type: 'stop' },
    );
    expect(cooking?.activity).toEqual({ tool: 'Bash', target: 'npm test', since: 5000 });
    expect(done?.activity).toBeNull();
  });

  it('adds a commis for a subagent tool call and removes it when the call ends', () => {
    const [, withCommis, withoutCommis] = run(
      { type: 'prompt' },
      {
        type: 'tool.start',
        tool: 'Task',
        target: 'explore',
        subagent: { id: 't1', type: 'Explore' },
      },
      { type: 'tool.end', subagentId: 't1' },
    );
    expect(withCommis?.subagents).toEqual([
      { subagentId: 't1', type: 'Explore', state: 'working', activity: null },
    ]);
    expect(withoutCommis?.subagents).toEqual([]);
  });

  it('does not duplicate a commis for the same subagent id', () => {
    const [, , s] = run(
      { type: 'prompt' },
      { type: 'tool.start', tool: 'Task', target: null, subagent: { id: 't1', type: null } },
      { type: 'tool.start', tool: 'Task', target: null, subagent: { id: 't1', type: null } },
    );
    expect(s?.subagents).toHaveLength(1);
  });

  it('sends commis home when the turn stops', () => {
    const [, , s] = run(
      { type: 'prompt' },
      { type: 'tool.start', tool: 'Agent', target: null, subagent: { id: 't1', type: null } },
      { type: 'stop' },
    );
    expect(s?.subagents).toEqual([]);
  });

  it('replaces token totals without changing state', () => {
    const tokens = { input: 10, output: 20, cacheRead: 30, cacheWrite: 40 };
    const [, s] = run({ type: 'stop' }, { type: 'usage', tokens });
    expect(s?.tokens).toEqual(tokens);
    expect(s?.state).toBe('done');
  });

  it('goes idle and returns null on end', () => {
    const [, idle, ended] = run({ type: 'stop' }, { type: 'idle' }, { type: 'end' });
    expect(idle?.state).toBe('idle');
    expect(ended).toBeNull();
  });

  it('keeps the first cwd and repo, and never moves updatedAt backwards', () => {
    const [, s] = run(
      { type: 'prompt', cwd: '/a', repo: 'a', at: 2000 },
      { type: 'tool.end', cwd: '/b', repo: 'b', at: 1500 },
    );
    expect(s).toMatchObject({ cwd: '/a', repo: 'a', updatedAt: 2000, startedAt: 2000 });
  });

  it('ignores end for an unknown session', () => {
    expect(reduce(undefined, { sessionId: 'x', at: 1, type: 'end' })).toBeNull();
  });

  describe('subagents with SubagentStart / SubagentStop', () => {
    const launch = (id: string, type = 'Explore'): EventInput => ({
      type: 'tool.start',
      tool: 'Agent',
      target: null,
      subagent: { id, type },
    });
    const start = (agentId: string): EventInput => ({
      type: 'subagent.start',
      agentId,
      agentType: 'Explore',
    });
    const launched = (subagentId: string, agentId: string): EventInput => ({
      type: 'tool.end',
      subagentId,
      agentId,
      background: true,
    });
    const read = (by: string, target: string): EventInput => ({
      type: 'tool.start',
      tool: 'Read',
      target,
      by,
    });
    const last = (...events: EventInput[]) => run(...events).at(-1)!;
    const ids = (s: SessionView) => s.subagents.map((a) => [a.subagentId, a.agentId]);

    it('keeps a background commis, whichever of the two hooks comes first', () => {
      expect(ids(last(launch('t1'), start('a1'), launched('t1', 'a1')))).toEqual([['t1', 'a1']]);
      expect(ids(last(launch('t1'), launched('t1', 'a1'), start('a1')))).toEqual([['t1', 'a1']]);
      expect(ids(last(start('a1'), launch('t1'), launched('t1', 'a1')))).toEqual([['a1', 'a1']]);
    });

    it('shows each parallel subagent its own work, and leaves the chef alone', () => {
      const s = last(
        launch('t1'),
        launch('t2'),
        start('a1'),
        start('a2'),
        read('a2', 'b.ts'),
        read('a1', 'a.ts'),
      );
      expect(s.activity?.tool).toBe('Agent');
      expect(s.subagents.map((a) => a.activity?.target)).toEqual(['a.ts', 'b.ts']);
    });

    it('sends the right commis home when parallel starts were linked crosswise', () => {
      const s = last(launch('t1'), launch('t2'), start('a2'), start('a1'), {
        type: 'tool.end',
        subagentId: 't1',
        agentId: 'a1',
      });
      expect(s.subagents.map((a) => a.agentId)).toEqual(['a2']);
    });

    it('leaves the chef done while a subagent works after the turn', () => {
      const s = last(
        launch('t1'),
        start('a1'),
        launched('t1', 'a1'),
        { type: 'stop' },
        read('a1', 'a.ts'),
      );
      expect(s).toMatchObject({ state: 'done', activity: null });
      expect(s.subagents).toMatchObject([{ state: 'working', activity: { target: 'a.ts' } }]);
      const after = reduce(s, { sessionId: 's1', at: 9000, type: 'subagent.stop', agentId: 'a1' });
      expect(after).toMatchObject({ state: 'done', subagents: [] });
    });

    it('drops commis that Stop no longer lists as running', () => {
      const s = last(launch('t1'), launch('t2'), start('a1'), start('a2'), {
        type: 'stop',
        running: ['a2'],
      });
      expect(s.subagents.map((a) => a.agentId)).toEqual(['a2']);
    });

    it('ignores the stop of an unknown subagent', () => {
      const before = [launch('t1'), start('a1')];
      expect(ids(last(...before, { type: 'subagent.stop', agentId: 'other' }))).toEqual(
        ids(last(...before)),
      );
    });

    it('shows work of an unknown subagent as the chef’s, as before', () => {
      expect(last({ type: 'prompt' }, read('other', 'a.ts'))).toMatchObject({
        state: 'working',
        activity: { target: 'a.ts' },
        subagents: [],
      });
    });

    it('rings for a waiting subagent until that one goes on', () => {
      const waiting = [
        launch('t1'),
        launch('t2'),
        start('a1'),
        start('a2'),
        { type: 'waiting', by: 'a1' } as const,
      ];
      expect(last(...waiting, read('a2', 'b.ts')).state).toBe('waiting');
      expect(last(...waiting, { type: 'tool.end', by: 'a1' }).state).toBe('working');
      expect(last(...waiting, { type: 'subagent.stop', agentId: 'a1' }).state).toBe('working');
      expect(last(launch('t1'), start('a1'), { type: 'waiting' }, read('a1', 'a.ts')).state).toBe(
        'waiting',
      );
    });
  });
});
