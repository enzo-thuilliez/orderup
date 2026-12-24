import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import type { PlanLimits, PlanWindow } from 'orderup-shared';
import { defaultOrderupDir } from './worktree.js';

/**
 * The Claude plan limits (#50, ADR-017 point 3), asked to the user's own `claude` with the
 * `get_usage` control request: no conversation, no tokens, and OrderUp never sees a credential.
 * Crew path only. The request is experimental in the CLI, so anything unexpected reads as unknown.
 */

const ASK_TIMEOUT_MS = 15_000;
const POLL_MS = 2 * 60_000;
const MAX_BACKOFF_MS = 30 * 60_000;
/** A run is checked against figures at most this old. */
const FRESH_MS = 3 * 60_000;

/** New runs are refused from this share of the 5-hour window on. */
export const PLAN_GUARD_PCT = 90;

const ARGS = [
  '-p',
  '--input-format',
  'stream-json',
  '--output-format',
  'stream-json',
  '--verbose',
  '--no-session-persistence',
  // Asked every 2 minutes: the user's hooks and MCP servers must not start each time.
  '--strict-mcp-config',
  '--settings',
  '{"disableAllHooks":true}',
];

export interface AskOptions {
  claudeBin?: string;
  env?: NodeJS.ProcessEnv;
  orderupDir?: string;
}

/** Null when the account has no plan limits (API key, signed out). Rejects when it can't tell. */
export function askPlanLimits(options: AskOptions = {}): Promise<PlanLimits | null> {
  return new Promise((resolve, reject) => {
    const cwd = options.orderupDir ?? defaultOrderupDir();
    mkdirSync(cwd, { recursive: true, mode: 0o700 });
    const child = spawn(options.claudeBin ?? 'claude', ARGS, {
      cwd,
      env: options.env ?? process.env,
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      child.kill();
      settle();
    };
    const timer = setTimeout(
      () => finish(() => reject(new Error('claude did not answer get_usage'))),
      ASK_TIMEOUT_MS,
    );
    child.once('error', (err) => finish(() => reject(err)));
    child.once('close', () => finish(() => reject(new Error('claude ended without an answer'))));
    child.stdin.on('error', () => undefined);
    createInterface({ input: child.stdout }).on('line', (line) => {
      const answer = readAnswer(line);
      if (answer === undefined) return;
      finish(() => (answer instanceof Error ? reject(answer) : resolve(answer)));
    });
    child.stdin.write(
      `${JSON.stringify({
        type: 'control_request',
        request_id: 'orderup-usage',
        request: { subtype: 'get_usage', skip_behaviors: true },
      })}\n`,
    );
  });
}

/** Undefined for any other line. */
function readAnswer(line: string): PlanLimits | null | Error | undefined {
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!isObj(message) || message.type !== 'control_response') return undefined;
  const { response } = message;
  if (!isObj(response) || response.subtype !== 'success' || !isObj(response.response)) {
    return new Error('claude refused get_usage');
  }
  const { rate_limits: limits, rate_limits_available: available } = response.response;
  if (available === false) return null;
  if (!isObj(limits)) return new Error('no limits in the answer');
  const models = Array.isArray(limits.model_scoped) ? limits.model_scoped.filter(isObj) : [];
  return {
    fiveHour: toWindow(limits.five_hour),
    week: toWindow(limits.seven_day),
    models: models.flatMap((model) => {
      const window = toWindow(model);
      return window && typeof model.display_name === 'string'
        ? [{ name: model.display_name, ...window }]
        : [];
    }),
  };
}

function toWindow(value: unknown): PlanWindow | null {
  if (!isObj(value) || typeof value.utilization !== 'number') return null;
  const resetsAt = typeof value.resets_at === 'string' ? Date.parse(value.resets_at) : NaN;
  return { usedPct: value.utilization, resetsAt: Number.isNaN(resetsAt) ? null : resetsAt };
}

const isObj = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Keeps the limits fresh while a page is open, and tells whether a run may start. */
export class PlanLimitsWatch {
  /** Undefined until the first answer; null when the account has no plan limits. */
  #limits: PlanLimits | null | undefined;
  #readAt = -Infinity;
  #asking: Promise<void> | null = null;
  #timer: NodeJS.Timeout | null = null;
  #failures = 0;
  #watched = false;
  #listener: (limits: PlanLimits | null) => void = () => undefined;

  constructor(
    private readonly ask: () => Promise<PlanLimits | null>,
    private readonly now: () => number = Date.now,
  ) {}

  get current(): PlanLimits | null | undefined {
    return this.#limits;
  }

  onChange(listener: (limits: PlanLimits | null) => void): void {
    this.#listener = listener;
  }

  /** Polls only while someone looks at the kitchen. */
  watch(watched: boolean): void {
    if (watched === this.#watched) return;
    this.#watched = watched;
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    if (watched) void this.#poll();
  }

  /**
   * Why a new run must wait, or null. When the limits can't be read, runs go on: the daily $ cap
   * still holds, and Claude Code stops by itself at the limit.
   */
  async refusal(): Promise<string | null> {
    await this.#refresh(FRESH_MS);
    const window = this.#limits?.fiveHour;
    if (!window || window.usedPct < PLAN_GUARD_PCT) return null;
    if (window.resetsAt !== null && window.resetsAt <= this.now()) return null;
    return `${Math.round(window.usedPct)}% of your 5-hour Claude limit is used`;
  }

  async #poll(): Promise<void> {
    await this.#refresh(0);
    if (!this.#watched || this.#timer) return;
    const delay = Math.min(POLL_MS * 2 ** this.#failures, MAX_BACKOFF_MS);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      void this.#poll();
    }, delay);
    this.#timer.unref();
  }

  #refresh(maxAgeMs: number): Promise<void> {
    if (this.now() - this.#readAt < maxAgeMs) return Promise.resolve();
    this.#asking ??= this.ask()
      .then(
        (limits) => {
          const changed = JSON.stringify(limits) !== JSON.stringify(this.#limits);
          this.#limits = limits;
          this.#failures = 0;
          if (changed) this.#listener(limits);
        },
        () => {
          this.#failures++;
          // Better nothing than old figures.
          if (this.#limits) this.#listener(null);
          this.#limits = undefined;
        },
      )
      .finally(() => {
        this.#readAt = this.now();
        this.#asking = null;
      });
    return this.#asking;
  }
}
