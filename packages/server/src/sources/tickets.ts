import { execFile } from 'node:child_process';
import type { CrewEvent, PullRequest, Ticket, TicketSourceStatus } from 'orderup-shared';

/** The `crew.tickets` event: the source's whole state, sent as is to clients. */
export type TicketsMessage = Extract<CrewEvent, { type: 'crew.tickets' }>;
/** The same for pull requests. */
export type PullsMessage = Extract<CrewEvent, { type: 'crew.pulls' }>;

/**
 * Runs a program without a shell. Resolves with its stdout, or rejects like `execFile`: an
 * error with `code` (`'ENOENT'` when missing, else the exit code), `killed`, `signal` and
 * `stderr`.
 */
export type ExecFn = (
  file: string,
  args: readonly string[],
  options: { timeout: number; maxBuffer: number },
) => Promise<{ stdout: string }>;

export interface GithubSourceOptions<M> {
  /** GitHub repos as "owner/name": one brigade per working repo (ADR-016). */
  repos: readonly string[];
  /** The kitchen the list belongs to (`SessionView.repoId`). */
  repoId?: string | null;
  /** Poll interval. Default 60 s. */
  intervalMs?: number;
  /** Per `gh` call. Default 15 s. */
  timeoutMs?: number;
  /** Called after a poll that changed the list, status or message. */
  onChange?: (message: M) => void;
  /** Gets one line per status change. Default `console.warn`. */
  log?: (line: string) => void;
  /** Injected in tests. Default: `execFile` on `gh`. */
  exec?: ExecFn;
}

const DEFAULT_INTERVAL_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_BUFFER = 10 * 1024 * 1024;
const REPO_RE = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
/** gh's default is 30; more than this many per repo are not shown. */
const LIMIT = 100;

/** "owner/name", and never an option gh could parse (`-`). */
export function isValidRepo(repo: string): boolean {
  return REPO_RE.test(repo) && !repo.startsWith('-');
}

/** "owner/name" of a github.com remote address, or null. */
export function githubRepo(remote: string): string | null {
  const match =
    /^(?:https:\/\/(?:[^@/]+@)?|ssh:\/\/git@|git@)github\.com[:/](.+?)(?:\.git)?\/?$/.exec(remote);
  const repo = match?.[1];
  return repo && isValidRepo(repo) ? repo : null;
}

/** `execFile` with no shell. The environment is inherited for `gh`'s auth and never logged. */
export const execGh: ExecFn = (file, args, { timeout, maxBuffer }) =>
  new Promise((resolve, reject) => {
    execFile(
      file,
      [...args],
      {
        timeout,
        maxBuffer,
        encoding: 'utf8',
        windowsHide: true,
        env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' },
      },
      (err, stdout, stderr) => {
        if (err) reject(Object.assign(err, { stderr }));
        else resolve({ stdout });
      },
    );
  });

class Failure extends Error {
  constructor(
    readonly status: Exclude<TicketSourceStatus, 'ok'>,
    message: string,
  ) {
    super(message);
  }
}

/** Maps an `execFile` rejection to a status. Never echoes stderr: only fixed, short messages. */
function classify(err: unknown, command: string, repo: string, timeoutMs: number): Failure {
  const e = (typeof err === 'object' && err !== null ? err : {}) as {
    code?: unknown;
    killed?: unknown;
    signal?: unknown;
    stderr?: unknown;
  };
  if (e.code === 'ENOENT') return new Failure('gh-missing', 'gh is not installed or not on PATH');
  const stderr = typeof e.stderr === 'string' ? e.stderr : '';
  // gh exits with 4 when authentication is required.
  if (e.code === 4 || /gh auth login|not logged in/i.test(stderr)) {
    return new Failure('unauthenticated', 'gh is not logged in: run `gh auth login`');
  }
  if (e.killed === true || typeof e.signal === 'string') {
    return new Failure('error', `gh timed out after ${Math.round(timeoutMs / 1000)} s (${repo})`);
  }
  const exit = typeof e.code === 'number' ? ` (exit ${e.code})` : '';
  return new Failure('error', `gh ${command} list failed for ${repo}${exit}`);
}

type Row = Record<string, unknown>;

/** The well-formed rows of a `gh … list --json` answer, most recently updated first. */
function readRows(
  stdout: string,
  repo: string,
): (Row & { number: number; title: string; url: string })[] {
  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Failure('error', `gh returned invalid JSON for ${repo}`);
  }
  if (!Array.isArray(data)) throw new Failure('error', `gh returned unexpected JSON for ${repo}`);
  const at = (row: Row) => {
    const time = typeof row.updatedAt === 'string' ? Date.parse(row.updatedAt) : NaN;
    return Number.isNaN(time) ? 0 : time;
  };
  return (data as unknown[])
    .filter(
      (row): row is Row & { number: number; title: string; url: string } =>
        isRow(row) &&
        Number.isSafeInteger(row.number) &&
        (row.number as number) >= 1 &&
        typeof row.title === 'string' &&
        typeof row.url === 'string',
    )
    .sort((a, b) => at(b) - at(a));
}

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;

/** Maps `gh issue list --json` output to tickets. */
export function parseIssueList(stdout: string, repo: string): Ticket[] {
  return readRows(stdout, repo).map(({ number, title, labels, url }) => ({
    repo,
    number,
    title,
    labels: (Array.isArray(labels) ? (labels as unknown[]) : [])
      .map((label) => (isRow(label) ? label.name : undefined))
      .filter((name): name is string => typeof name === 'string'),
    url,
  }));
}

const REVIEWS: Record<string, PullRequest['review']> = {
  APPROVED: 'approved',
  CHANGES_REQUESTED: 'changes-requested',
  REVIEW_REQUIRED: 'required',
};

/** Maps `gh pr list --json` output to pull requests. */
export function parsePullList(stdout: string, repo: string): PullRequest[] {
  return readRows(stdout, repo).map((row) => ({
    repo,
    number: row.number,
    title: row.title,
    branch: typeof row.headRefName === 'string' ? row.headRefName : '',
    draft: row.isDraft === true,
    review: REVIEWS[String(row.reviewDecision)] ?? null,
    ci: checksOf(row.statusCheckRollup),
    url: row.url,
  }));
}

const PASSED = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);
const RUNNING = new Set(['PENDING', 'EXPECTED']);

/** One failure is enough to fail. Actions report a `conclusion`, commit statuses a `state`. */
function checksOf(rollup: unknown): PullRequest['ci'] {
  if (!Array.isArray(rollup) || rollup.length === 0) return null;
  const results = rollup.filter(isRow).map((check) => {
    if (typeof check.state === 'string') return check.state;
    return check.status === 'COMPLETED' ? String(check.conclusion) : 'PENDING';
  });
  if (results.some((result) => !PASSED.has(result) && !RUNNING.has(result))) return 'failing';
  return results.some((result) => RUNNING.has(result)) ? 'running' : 'passing';
}

/** What one kind of list asks `gh` for, and how it reads the answer. */
interface GithubList<T, M> {
  command: 'issue' | 'pr';
  /** For `--json`. */
  fields: string;
  parse: (stdout: string, repo: string) => T[];
  message: (items: T[], state: SourceState) => M;
}

type SourceState = Pick<TicketsMessage, 'repoId' | 'status' | 'message' | 'updatedAt'>;

/**
 * Polls `gh <issue|pr> list` for each repo and keeps the open ones in memory. On failure it keeps
 * each repo's last good list and reports a status; it never throws. Crew only: the observer path
 * never starts it.
 */
class GithubSource<T, M> {
  readonly #repos: string[];
  /** Skipped, never passed to gh; reported as an `error` status. */
  readonly #invalid: string[];
  readonly #repoId: string | null;
  readonly #intervalMs: number;
  readonly #timeoutMs: number;
  readonly #exec: ExecFn;
  readonly #log: (line: string) => void;
  #onChange: ((message: M) => void) | undefined;

  readonly #byRepo = new Map<string, T[]>();
  #status: TicketSourceStatus = 'ok';
  #message: string | null = null;
  #updatedAt: number | null = null;
  #inFlight: Promise<void> | null = null;
  #timer: NodeJS.Timeout | null = null;
  /** Bumped by start/stop so a poll that ends after stop() schedules nothing. */
  #generation = 0;
  #running = false;

  constructor(
    private readonly list: GithubList<T, M>,
    options: GithubSourceOptions<M>,
  ) {
    const repos = [...new Set(options.repos)];
    const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
    if (!(intervalMs > 0)) throw new TypeError('intervalMs must be positive');

    this.#repos = repos.filter(isValidRepo);
    this.#invalid = repos.filter((r) => !isValidRepo(r));
    this.#repoId = options.repoId ?? null;
    this.#intervalMs = intervalMs;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.#exec = options.exec ?? execGh;
    this.#log = options.log ?? ((line) => console.warn(line));
    this.#onChange = options.onChange;
  }

  onChange(listener: (message: M) => void): void {
    this.#onChange = listener;
  }

  get status(): TicketSourceStatus {
    return this.#status;
  }

  /** Those of every repo, in repo order. */
  protected get items(): T[] {
    return this.#repos.flatMap((r) => this.#byRepo.get(r) ?? []);
  }

  snapshot(): M {
    return this.list.message(this.items, {
      repoId: this.#repoId,
      status: this.#status,
      message: this.#message,
      updatedAt: this.#updatedAt,
    });
  }

  /** Polls now, then every interval. Polls never overlap: the next one is timed from the end of the last. */
  start(): void {
    if (this.#running) return;
    this.#running = true;
    const generation = ++this.#generation;
    void this.#loop(generation);
  }

  stop(): void {
    this.#running = false;
    this.#generation++;
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
  }

  /** One poll of every repo. Joins the poll in flight, if any. */
  poll(): Promise<void> {
    this.#inFlight ??= this.#pollAll().finally(() => {
      this.#inFlight = null;
    });
    return this.#inFlight;
  }

  async #loop(generation: number): Promise<void> {
    await this.poll();
    if (generation !== this.#generation) return;
    this.#timer = setTimeout(() => void this.#loop(generation), this.#intervalMs);
    this.#timer.unref();
  }

  async #pollAll(): Promise<void> {
    const before = JSON.stringify(this.snapshot());
    let failure: Failure | null = null;

    for (const repo of this.#repos) {
      try {
        const { stdout } = await this.#exec(
          'gh',
          [
            this.list.command,
            'list',
            '--repo',
            repo,
            '--state',
            'open',
            '--json',
            this.list.fields,
            '--limit',
            String(LIMIT),
          ],
          { timeout: this.#timeoutMs, maxBuffer: MAX_BUFFER },
        );
        this.#byRepo.set(repo, this.list.parse(stdout, repo));
      } catch (err) {
        failure ??=
          err instanceof Failure ? err : classify(err, this.list.command, repo, this.#timeoutMs);
        // Every other repo would fail the same way.
        if (failure.status !== 'error') break;
      }
    }

    // A gh failure is more actionable, so it wins over a bad repo.
    const bad = this.#invalid[0];
    if (!failure && bad !== undefined) {
      failure = new Failure('error', `invalid repo "${bad.slice(0, 100)}", expected "owner/name"`);
    }
    if (!failure && this.#repos.length === 0) {
      failure = new Failure('error', 'the crew has no repo on GitHub');
    }
    if (!failure) this.#updatedAt = Date.now();
    this.#setStatus(failure?.status ?? 'ok', failure?.message ?? null);

    const after = this.snapshot();
    if (JSON.stringify(after) !== before) this.#onChange?.(after);
  }

  #setStatus(status: TicketSourceStatus, message: string | null): void {
    const changed = status !== this.#status;
    this.#status = status;
    this.#message = message;
    if (!changed) return;
    this.#log(
      status === 'ok'
        ? `orderup: GitHub ${this.list.command} list is back`
        : `orderup: GitHub ${this.list.command} list unavailable (${status}): ${message}`,
    );
  }
}

export type TicketSourceOptions = GithubSourceOptions<TicketsMessage>;

/** The open issues, as order tickets. */
export class TicketSource extends GithubSource<Ticket, TicketsMessage> {
  constructor(options: TicketSourceOptions) {
    super(
      {
        command: 'issue',
        fields: 'number,title,labels,url,updatedAt',
        parse: parseIssueList,
        message: (tickets, { repoId, ...state }) => ({
          type: 'crew.tickets',
          repoId,
          tickets,
          ...state,
        }),
      },
      options,
    );
  }

  get tickets(): Ticket[] {
    return this.items;
  }
}

/** The open pull requests. Asked less often: their checks make it a heavier question. */
export class PullSource extends GithubSource<PullRequest, PullsMessage> {
  constructor(options: GithubSourceOptions<PullsMessage>) {
    super(
      {
        command: 'pr',
        fields: 'number,title,headRefName,isDraft,reviewDecision,statusCheckRollup,url,updatedAt',
        parse: parsePullList,
        message: (pulls, { repoId, ...state }) => ({ type: 'crew.pulls', repoId, pulls, ...state }),
      },
      { intervalMs: 90_000, ...options },
    );
  }
}
