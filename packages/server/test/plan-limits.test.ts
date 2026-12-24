import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { CrewEvent, PlanLimits } from 'orderup-shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import {
  askPlanLimits,
  openDatabase,
  PLAN_GUARD_PCT,
  PlanLimitsWatch,
  Repository,
  startServer,
  type RunningServer,
} from '../src/index.js';
import { connect, FAKE_CLAUDE, tempRepo, tmp, waitFor } from './helpers.js';

const RESET = '2026-12-24T20:00:00Z';
const plan = (usedPct: number) =>
  JSON.stringify({
    five_hour: { utilization: usedPct, resets_at: RESET },
    seven_day: { utilization: 12, resets_at: null },
    model_scoped: [{ display_name: 'Big', utilization: 3, resets_at: null }, { utilization: 1 }],
  });
const limits = (usedPct: number, resetsAt: number | null = null): PlanLimits => ({
  fiveHour: { usedPct, resetsAt },
  week: null,
  models: [],
});

describe.skipIf(process.platform === 'win32')('askPlanLimits', () => {
  const ask = (env: NodeJS.ProcessEnv, claudeBin = FAKE_CLAUDE) =>
    askPlanLimits({ claudeBin, orderupDir: tmp('orderup-home-'), env: { ...process.env, ...env } });

  it('reads the windows', async () => {
    expect(await ask({ FAKE_CLAUDE_PLAN: plan(42) })).toEqual({
      fiveHour: { usedPct: 42, resetsAt: Date.parse(RESET) },
      week: { usedPct: 12, resetsAt: null },
      models: [{ name: 'Big', usedPct: 3, resetsAt: null }],
    });
  });

  it('has none on an API key, and fails without claude', async () => {
    expect(await ask({})).toBeNull();
    await expect(ask({}, '/nowhere/claude')).rejects.toThrow();
    await expect(ask({}, '/bin/true')).rejects.toThrow('without an answer');
  });
});

describe('PlanLimitsWatch', () => {
  beforeEach(() => void vi.useFakeTimers({ now: 0 }));
  afterEach(() => void vi.useRealTimers());
  const MINUTE = 60_000;

  it('asks while someone watches, and backs off after failures', async () => {
    const ask = vi.fn(() => Promise.resolve<PlanLimits | null>(limits(10)));
    const watch = new PlanLimitsWatch(ask);
    const seen: (PlanLimits | null)[] = [];
    watch.onChange((l) => seen.push(l));
    watch.watch(true);
    await vi.advanceTimersByTimeAsync(4 * MINUTE);
    expect(ask).toHaveBeenCalledTimes(3);
    expect(seen).toEqual([limits(10)]);

    ask.mockRejectedValue(new Error('no'));
    await vi.advanceTimersByTimeAsync(2 * MINUTE);
    expect(ask).toHaveBeenCalledTimes(4);
    expect(seen.at(-1)).toBeNull();
    await vi.advanceTimersByTimeAsync(3 * MINUTE);
    expect(ask).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(1 * MINUTE);
    expect(ask).toHaveBeenCalledTimes(5);

    watch.watch(false);
    await vi.advanceTimersByTimeAsync(60 * MINUTE);
    expect(ask).toHaveBeenCalledTimes(5);
  });

  it('refuses a run at the threshold only, until the window resets', async () => {
    let answer: PlanLimits | null = limits(PLAN_GUARD_PCT - 1);
    const watch = new PlanLimitsWatch(() => Promise.resolve(answer));
    expect(await watch.refusal()).toBeNull();
    answer = limits(PLAN_GUARD_PCT, 10 * MINUTE);
    // Still the figure of a moment ago.
    expect(await watch.refusal()).toBeNull();
    await vi.advanceTimersByTimeAsync(4 * MINUTE);
    expect(await watch.refusal()).toContain('90%');
    await vi.advanceTimersByTimeAsync(7 * MINUTE);
    expect(await watch.refusal()).toBeNull();
    answer = null;
    await vi.advanceTimersByTimeAsync(4 * MINUTE);
    expect(await watch.refusal()).toBeNull();
  });

  it('lets a run start when the limits cannot be read', async () => {
    const watch = new PlanLimitsWatch(() => Promise.reject(new Error('no')));
    expect(await watch.refusal()).toBeNull();
  });
});

describe.skipIf(process.platform === 'win32')('plan limits in the kitchen', () => {
  let server: RunningServer | undefined;
  const sockets: WebSocket[] = [];
  afterEach(async () => {
    for (const ws of sockets.splice(0)) ws.close();
    await server?.close();
    server = undefined;
  });

  it('shows the limits, and refuses an order when the window is almost used up', async () => {
    const { repo } = tempRepo();
    const dbPath = path.join(tmp('orderup-db-'), 'orderup.db');
    const db = openDatabase(dbPath);
    new Repository(db).updateBrigadeConfig({ repoPath: repo });
    db.close();
    const commandTokenFile = path.join(tmp('orderup-token-'), 'token');
    const future = JSON.parse(plan(95)) as { five_hour: { resets_at: string } };
    future.five_hour.resets_at = new Date(Date.now() + 3_600_000).toISOString();
    server = await startServer({
      port: 0,
      projectsDir: false,
      crew: true,
      dbPath,
      commandTokenFile,
      runner: {
        claudeBin: FAKE_CLAUDE,
        orderupDir: tmp('orderup-home-'),
        env: { ...process.env, FAKE_CLAUDE_PLAN: JSON.stringify(future) },
      },
    });
    const { ws, messages } = await connect(server.port);
    sockets.push(ws);
    const events = messages as unknown as CrewEvent[];
    const shown = await waitFor(() => events.find((e) => e.type === 'crew.limits'), 10_000);
    expect(shown).toMatchObject({ limits: { fiveHour: { usedPct: 95 } } });

    const token = readFileSync(commandTokenFile, 'utf8').trim();
    ws.send(JSON.stringify({ type: 'talk', requestId: 'r1', to: 'head-chef', token, text: 'hi' }));
    const reply = await waitFor(
      () => (messages as unknown as { requestId?: string }[]).find((m) => m.requestId === 'r1'),
      10_000,
    );
    expect(reply).toMatchObject({ type: 'error', code: 'usage_cap_reached' });
    expect(server.runner!.activeRunIds).toEqual([]);
  });
});
