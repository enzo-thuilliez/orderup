import type { ChefRunTrigger } from 'orderup-shared';
import type { SessionStore } from '../sessions/store.js';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { CookLogs } from '../sources/cook-log.js';
import { isSubagentTool } from '../sources/hooks.js';
import type { Workplace } from './changes.js';
import type { RunnerEvent } from './runner.js';
import { taskBranch } from './worktree.js';

const MAX_KITCHENS = 50;

/**
 * Turns crew runner events into crew cooks in the session store (#19): the head chef's
 * session, and its stations as subagents with their `station`. The runner's stream is their
 * only source; the store then ignores hook and transcript events for those sessions.
 *
 * A station is keyed by the `Agent` call that started it, like an observed commis. It stays
 * at its station until the run ends: a background station's `Agent` result comes back at
 * once, and it is done only at its `system/task_notification` (probe case a).
 */
export class CrewCooks {
  readonly #runs = new Map<
    string,
    {
      cwd: string;
      repo: string;
      branch: string;
      trigger: ChefRunTrigger;
      sessionId: string | null;
    }
  >();

  /** Where each chef session works, kept after its runs so its changes can still be read. */
  readonly #kitchens = new Map<
    string,
    { cwd: string; branch: string; agents: Map<string, string> }
  >();

  /** A run's prompt, until the CLI says which session it belongs to. */
  readonly #prompts = new Map<string, string>();

  constructor(
    private readonly store: SessionStore,
    private readonly now: () => number = Date.now,
    private readonly logs?: CookLogs,
  ) {}

  /** Fills the crew's cook logs from the chef process (`RunnerOptions.terminal`). */
  readonly terminal = {
    prompt: (runId: string, text: string) => {
      this.#prompts.set(runId, text);
    },
    line: (runId: string, line: string) => {
      const run = this.#runs.get(runId);
      if (!run?.sessionId) return;
      const prompt = this.#prompts.get(runId);
      if (prompt !== undefined) this.logs?.addPrompt(run.sessionId, prompt, this.now());
      this.#prompts.delete(runId);
      this.logs?.addStreamLine(line, run.sessionId, run.cwd, this.now());
    },
  };

  onRunnerEvent(event: RunnerEvent): void {
    switch (event.type) {
      case 'run.started':
        this.#runs.set(event.runId, {
          cwd: event.cwd,
          repo: event.repo,
          branch: taskBranch(event.taskId),
          trigger: event.trigger,
          sessionId: null,
        });
        return;
      case 'run.session': {
        const run = this.#runs.get(event.runId);
        if (!run) return;
        run.sessionId = event.sessionId;
        this.#remember(event.sessionId, run);
        const base = { sessionId: event.sessionId, at: this.now(), cwd: run.cwd, repo: run.repo };
        this.store.apply({ ...base, type: 'crew.claim', run: run.trigger }, 'crew');
        this.store.apply({ ...base, type: 'prompt' }, 'crew');
        return;
      }
      case 'run.tool': {
        const sessionId = this.#sessionOf(event.runId);
        if (!sessionId) return;
        const at = this.now();
        if (event.parentToolUseId !== null) {
          this.store.apply(
            {
              sessionId,
              at,
              type: 'subagent.tool',
              subagentId: event.parentToolUseId,
              tool: event.name,
              target: event.target,
            },
            'crew',
          );
          return;
        }
        const isAgent = isSubagentTool(event.name);
        this.store.apply(
          {
            sessionId,
            at,
            type: 'tool.start',
            tool: event.name,
            target: event.target,
            ...(isAgent
              ? { subagent: { id: event.toolUseId, type: event.subagentType ?? null } }
              : {}),
          },
          'crew',
        );
        return;
      }
      case 'run.subagent': {
        const sessionId = this.#sessionOf(event.runId);
        if (sessionId && event.toolUseId !== null) {
          this.#kitchens.get(sessionId)?.agents.set(event.toolUseId, event.agentId);
        }
        return;
      }
      case 'run.subagent.ended': {
        const sessionId = this.#sessionOf(event.runId);
        if (!sessionId) return;
        this.store.apply(
          {
            sessionId,
            at: this.now(),
            type: 'subagent.end',
            subagentId: event.toolUseId,
            ok: event.status === 'completed',
          },
          'crew',
        );
        return;
      }
      case 'run.usage': {
        const sessionId = this.#sessionOf(event.runId);
        if (sessionId) {
          this.store.apply(
            {
              sessionId,
              at: this.now(),
              type: 'usage',
              tokens: event.tokens,
              costUsd: event.costUsd,
            },
            'crew',
          );
        }
        return;
      }
      case 'run.ended': {
        const sessionId = this.#sessionOf(event.runId);
        this.#runs.delete(event.runId);
        this.#prompts.delete(event.runId);
        if (sessionId) {
          this.store.apply(
            { sessionId, at: this.now(), type: 'crew.end', status: event.status },
            'crew',
          );
        }
        return;
      }
      default:
        return;
    }
  }

  /**
   * Where the chef (`subagentId` null) or one of its stations works. A station that writes has its
   * own worktree inside the chef's (ADR-016 point 10); the others have none: `no_worktree`.
   * Undefined when the session is not a crew one.
   */
  workplace(sessionId: string, subagentId: string | null): Workplace | 'no_worktree' | undefined {
    const kitchen = this.#kitchens.get(sessionId);
    if (!kitchen) return undefined;
    if (subagentId === null) return { cwd: kitchen.cwd, against: { kind: 'default-branch' } };
    const agentId = kitchen.agents.get(subagentId);
    // From the CLI's output, and it becomes a path.
    if (agentId === undefined || !/^[A-Za-z0-9_-]+$/.test(agentId)) return 'no_worktree';
    const cwd = path.join(kitchen.cwd, '.claude', 'worktrees', `agent-${agentId}`);
    if (!existsSync(cwd)) return 'no_worktree';
    return { cwd, against: { kind: 'branch', name: kitchen.branch } };
  }

  #remember(sessionId: string, run: { cwd: string; branch: string }): void {
    const agents = this.#kitchens.get(sessionId)?.agents ?? new Map<string, string>();
    this.#kitchens.delete(sessionId);
    this.#kitchens.set(sessionId, { cwd: run.cwd, branch: run.branch, agents });
    const oldest = this.#kitchens.keys().next().value;
    if (this.#kitchens.size > MAX_KITCHENS && oldest !== undefined) this.#kitchens.delete(oldest);
  }

  #sessionOf(runId: string): string | null {
    return this.#runs.get(runId)?.sessionId ?? null;
  }
}
