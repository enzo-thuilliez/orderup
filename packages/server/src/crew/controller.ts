import { randomBytes } from 'node:crypto';
import type {
  CrewAck,
  CrewCommand,
  CrewCommandType,
  CrewError,
  CrewErrorCode,
  TicketRef,
} from 'orderup-shared';
import type { Repository } from '../persistence/index.js';
import { isValidRepo } from '../sources/tickets.js';
import type { ReportCards } from './cards.js';
import type { CrewRunner, StartRunOptions, StartRunRefusal } from './runner.js';

/** A crew command as the controller sees it: validated, authorized, and without its token. */
export type CrewRequest<T extends CrewCommandType = CrewCommandType> = T extends CrewCommandType
  ? Omit<Extract<CrewCommand, { type: T }>, 'token'>
  : never;

/** The typed reply to one command: its own `ack`, or an `error`. */
export type CrewResult<T extends CrewCommandType> = Extract<CrewAck, { command: T }> | CrewError;

/**
 * What the command channel hands authorized commands to (ADR-015, ADR-016 point 6). Every
 * command already passed the Host/Origin checks, the token and `parseCrewCommand`. With
 * `--crew` the server uses `RunnerCrewController`; without it, `DisabledCrewController`.
 */
export interface CrewController {
  talk(request: CrewRequest<'talk'>): Promise<CrewResult<'talk'>>;
  assign(request: CrewRequest<'assign'>): Promise<CrewResult<'assign'>>;
  stop(request: CrewRequest<'stop'>): Promise<CrewResult<'stop'>>;
  readCard(request: CrewRequest<'read-card'>): Promise<CrewResult<'read-card'>>;
  approve(request: CrewRequest<'approve'>): Promise<CrewResult<'approve'>>;
  sendBack(request: CrewRequest<'send-back'>): Promise<CrewResult<'send-back'>>;
}

export function crewError(
  requestId: string,
  command: CrewCommandType | null,
  code: CrewErrorCode,
  message: string,
): CrewError {
  return { type: 'error', requestId, command, code, message };
}

/** Answers every command with `crew_disabled`: the server runs without `--crew`. */
export class DisabledCrewController implements CrewController {
  private disabled(request: CrewRequest): Promise<CrewError> {
    return Promise.resolve(
      crewError(
        request.requestId,
        request.type,
        'crew_disabled',
        'the crew runner is not available yet',
      ),
    );
  }
  talk(request: CrewRequest<'talk'>) {
    return this.disabled(request);
  }
  assign(request: CrewRequest<'assign'>) {
    return this.disabled(request);
  }
  stop(request: CrewRequest<'stop'>) {
    return this.disabled(request);
  }
  readCard(request: CrewRequest<'read-card'>) {
    return this.disabled(request);
  }
  approve(request: CrewRequest<'approve'>) {
    return this.disabled(request);
  }
  sendBack(request: CrewRequest<'send-back'>) {
    return this.disabled(request);
  }
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * `t_` + a ULID-style id: 10 Crockford base32 characters of epoch ms, then 16 random ones.
 * Sorts by creation time and passes `isValidTaskId`.
 */
export function newTaskId(now: number = Date.now()): string {
  let time = '';
  for (let t = Math.max(0, Math.floor(now)), i = 0; i < 10; i++, t = Math.floor(t / 32)) {
    time = CROCKFORD[t % 32]! + time;
  }
  let random = '';
  for (const byte of randomBytes(16)) random += CROCKFORD[byte % 32]!;
  return `t_${time}${random}`;
}

/** The stdin prompt of an `assign`: the ticket ref only. The chef reads the issue itself. */
export function assignPrompt(ticket: TicketRef): string {
  const ref = `${ticket.repo}#${ticket.number}`;
  return (
    `Work on the GitHub issue ${ref}.\n` +
    `Read it first with \`gh issue view ${ticket.number} --repo ${ticket.repo} --json title,body,labels,comments\`, ` +
    `then do what it asks and open a pull request with \`Closes #${ticket.number}\` in its body.\n`
  );
}

/** The stdin prompt of a `send-back`. */
export function sendBackPrompt(cardId: string, comment: string): string {
  return (
    `The user read your report on task ${cardId} and sent it back with this comment:\n\n` +
    `${comment}\n\n` +
    'Fix it on the same task branch, update the pull request if there is one, and end with a ' +
    'new report block.\n'
  );
}

const REFUSAL_CODES: Record<StartRunRefusal, CrewErrorCode> = {
  busy: 'busy',
  usage_cap_reached: 'usage_cap_reached',
  no_repo: 'invalid_command',
  invalid: 'invalid_command',
  setup_failed: 'invalid_command',
};

/**
 * Drives the crew runner from the command channel (#20, ADR-016 point 6). Every command goes
 * to the head chef. Each `talk` and `assign` is a new task with its own id; a `talk` continues
 * the chef conversation of the latest `talk`, one `talk` at a time. `read-card`, `approve` and
 * `send-back` act on a report card (#31); only `send-back` starts a run.
 */
export class RunnerCrewController implements CrewController {
  private readonly now: () => number;
  /** A `talk` is in `startRun`, before its run row exists. */
  private talkStarting = false;

  constructor(
    private readonly runner: CrewRunner,
    private readonly repository: Repository,
    private readonly cards: ReportCards,
    private readonly options: {
      now?: () => number;
      /** Why no run may start now, or null (`PlanLimitsWatch.refusal`). */
      refusal?: () => Promise<string | null>;
    } = {},
  ) {
    this.now = options.now ?? Date.now;
  }

  /**
   * One `talk` at a time: the chef conversation is one session, and two processes must never
   * write it. A `talk` while another is starting or running is `busy`; `assign` runs do not
   * count, they have sessions of their own.
   */
  async talk(request: CrewRequest<'talk'>): Promise<CrewResult<'talk'>> {
    if (this.talkStarting || this.talkRunning()) {
      return crewError(request.requestId, 'talk', 'busy', 'the head chef is still answering');
    }
    const taskId = newTaskId(this.now());
    const resumeSessionId = this.repository.latestRunWithSession('talk')?.chefSessionId;
    // Set before the first await, so a second talk sent at the same time sees it.
    this.talkStarting = true;
    let started;
    try {
      started = await this.start(request, {
        trigger: 'talk',
        taskId,
        prompt: request.text,
        ...(resumeSessionId ? { resumeSessionId } : {}),
      });
    } finally {
      this.talkStarting = false;
    }
    if (!started.ok) return started.error;
    return { type: 'ack', requestId: request.requestId, command: 'talk', runId: started.runId };
  }

  async assign(request: CrewRequest<'assign'>): Promise<CrewResult<'assign'>> {
    // The repo goes into the chef's prompt and its `gh --repo` argument: never one that
    // could read as an option or carry anything but `owner/name`.
    if (!isValidRepo(request.ticket.repo)) {
      return crewError(request.requestId, 'assign', 'invalid_command', 'invalid ticket repo');
    }
    const taskId = newTaskId(this.now());
    const started = await this.start(request, {
      trigger: 'assign',
      taskId,
      prompt: assignPrompt(request.ticket),
      ticket: request.ticket,
    });
    if (!started.ok) return started.error;
    // One card per task (#31): the card id is the task id.
    return {
      type: 'ack',
      requestId: request.requestId,
      command: 'assign',
      runId: started.runId,
      cardId: taskId,
    };
  }

  /** Stops the most recently started run that is still active. */
  async stop(request: CrewRequest<'stop'>): Promise<CrewResult<'stop'>> {
    const runId = this.runner.activeRunIds.at(-1) ?? null;
    const stopped = runId !== null && (await this.runner.stop(runId));
    return {
      type: 'ack',
      requestId: request.requestId,
      command: 'stop',
      runId: stopped ? runId : null,
    };
  }

  readCard(request: CrewRequest<'read-card'>): Promise<CrewResult<'read-card'>> {
    const { requestId, cardId } = request;
    const result = this.cards.read(cardId);
    return Promise.resolve(
      result === 'ok'
        ? { type: 'ack', requestId, command: 'read-card', cardId }
        : this.cardError(request, result),
    );
  }

  approve(request: CrewRequest<'approve'>): Promise<CrewResult<'approve'>> {
    const { requestId, cardId } = request;
    const result = this.cards.approve(cardId);
    return Promise.resolve(
      result === 'ok'
        ? { type: 'ack', requestId, command: 'approve', cardId }
        : this.cardError(request, result),
    );
  }

  /** The chef resumes the card's own session, in the task's worktree, with the comment. */
  async sendBack(request: CrewRequest<'send-back'>): Promise<CrewResult<'send-back'>> {
    const { requestId, cardId, comment } = request;
    const result = this.cards.decidable(cardId);
    if (result !== 'ok') return this.cardError(request, result);
    const session = this.repository.runsForTask(cardId).findLast((run) => run.chefSessionId);
    const started = await this.start(request, {
      trigger: 'send-back',
      taskId: cardId,
      prompt: sendBackPrompt(cardId, comment),
      ticket: this.cards.get(cardId)?.ticket ?? null,
      ...(session?.chefSessionId ? { resumeSessionId: session.chefSessionId } : {}),
    });
    if (!started.ok) return started.error;
    this.cards.sentBack(cardId, comment);
    return { type: 'ack', requestId, command: 'send-back', cardId, runId: started.runId };
  }

  /** Whether an active run is a `talk`. Its row exists once `startRun` has returned. */
  private talkRunning(): boolean {
    return this.runner.activeRunIds.some((id) => this.repository.getRun(id)?.trigger === 'talk');
  }

  private async start(
    request: CrewRequest,
    options: StartRunOptions,
  ): Promise<{ ok: true; runId: string } | { ok: false; error: CrewError }> {
    const refusal = await this.options.refusal?.();
    if (refusal) {
      const { requestId, type } = request;
      return { ok: false, error: crewError(requestId, type, 'usage_cap_reached', refusal) };
    }
    const result = await this.runner.startRun(options);
    if (result.ok) return result;
    return {
      ok: false,
      error: crewError(request.requestId, request.type, REFUSAL_CODES[result.code], result.message),
    };
  }

  private cardError(
    request: CrewRequest<'read-card' | 'approve' | 'send-back'>,
    code: 'unknown_card' | 'invalid_card_status',
  ): CrewError {
    const message =
      code === 'unknown_card' ? 'no such report card' : 'the card is not waiting for your decision';
    return crewError(request.requestId, request.type, code, message);
  }
}

/** Routes one authorized command to its controller method. The token never reaches it. */
export function dispatchCrewCommand(
  controller: CrewController,
  command: CrewCommand,
): Promise<CrewAck | CrewError> {
  switch (command.type) {
    case 'talk': {
      const { token: _token, ...request } = command;
      return controller.talk(request);
    }
    case 'assign': {
      const { token: _token, ...request } = command;
      return controller.assign(request);
    }
    case 'stop': {
      const { token: _token, ...request } = command;
      return controller.stop(request);
    }
    case 'read-card': {
      const { token: _token, ...request } = command;
      return controller.readCard(request);
    }
    case 'approve': {
      const { token: _token, ...request } = command;
      return controller.approve(request);
    }
    case 'send-back': {
      const { token: _token, ...request } = command;
      return controller.sendBack(request);
    }
  }
}
