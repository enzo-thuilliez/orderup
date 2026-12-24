import type {
  ContextUsage,
  CookState,
  CrewCookState,
  CrewRunStatus,
  FailureReason,
  SessionView,
  SubagentView,
  TokenUsage,
  ChefRunTrigger,
} from 'orderup-shared';
import { stationOfAgent } from '../crew/stations.js';

/**
 * Normalized input to the reducer. Produced by hook intake, the transcript tail and the
 * store's timers. `cwd` and `repo` are optional on every event so a session can be created
 * by whichever event arrives first.
 */
export type SessionEvent = {
  sessionId: string;
  /** Epoch ms. */
  at: number;
  cwd?: string;
  repo?: string | null;
  repoId?: string | null;
  /** The chef's model and its context window, when a hook gives them. */
  model?: string;
  contextWindow?: number;
} & (
  | { type: 'session.start' }
  | { type: 'prompt' }
  | {
      type: 'tool.start';
      tool: string;
      target: string | null;
      /** Set when the tool spawns a subagent (Task/Agent): a commis appears. */
      subagent?: { id: string; type: string | null };
      /** `agent_id` of the subagent making the call; absent for the chef's own. */
      by?: string;
    }
  | {
      type: 'tool.end';
      /** Set when a subagent tool call finishes: its commis leaves. */
      subagentId?: string;
      /** `agent_id` of the subagent that call launched, when the result reports it. */
      agentId?: string;
      /** The call only launched the subagent, which keeps running: its commis stays. */
      background?: boolean;
      /** The call failed (not stopped by the user). */
      failed?: boolean;
      /** `agent_id` of the subagent making the call; absent for the chef's own. */
      by?: string;
    }
  | { type: 'waiting'; by?: string }
  /** `running`: `agent_id`s of the subagents still at work, when the hook lists them. */
  | { type: 'stop'; running?: string[] }
  /** The turn ended on an API error: rate limit, login, billing, server. */
  | { type: 'failure'; reason: FailureReason }
  /** `SubagentStart` / `SubagentStop` hooks. */
  | { type: 'subagent.start'; agentId: string; agentType: string }
  | { type: 'subagent.stop'; agentId: string }
  /**
   * The user stopped the turn: Esc, or a denied permission. Nothing is left to answer.
   * Background subagents carry on (checked on Claude Code 2.1.358).
   */
  | { type: 'interrupt' }
  /** Absolute totals for the session, not a delta. */
  | {
      type: 'usage';
      tokens: TokenUsage;
      /** Crew only. */
      costUsd?: number;
      /** The chef's context at its last answer. Absent for a subagent's. */
      context?: { used: number; model: string | null };
    }
  /** The conversation was compacted: its size is unknown until the next answer. */
  | { type: 'compact' }
  | { type: 'idle' }
  | { type: 'end' }
  // Crew only (#19): fed by the crew runner's stream, never by hooks or transcripts.
  /** The session is the head chef's: it becomes a crew cook. */
  | { type: 'crew.claim'; run?: ChefRunTrigger }
  /** A tool call inside a station subagent (`parent_tool_use_id`). */
  | { type: 'subagent.tool'; subagentId: string; tool: string; target: string | null }
  /** A station finished; it stays at its station, done or in error, until the run ends. */
  | { type: 'subagent.end'; subagentId: string; ok: boolean }
  /** The chef's run ended with this status. */
  | { type: 'crew.end'; status: CrewRunStatus }
);

export const EMPTY_TOKENS: TokenUsage = Object.freeze({
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
});

export function createSession(event: SessionEvent): SessionView {
  return {
    sessionId: event.sessionId,
    kind: 'observed',
    agent: null,
    cwd: event.cwd ?? '',
    repo: event.repo ?? null,
    state: 'idle',
    activity: null,
    tokens: EMPTY_TOKENS,
    subagents: [],
    startedAt: event.at,
    updatedAt: event.at,
  };
}

/**
 * Pure session reducer: `(session, event) → session`, or `null` when the session ends.
 * No timers, no I/O: the store decides when `idle` happens.
 */
export function reduce(prev: SessionView | undefined, event: SessionEvent): SessionView | null {
  const next = reduceState(prev, event);
  return next && next.kind === 'crew' ? withCrewState(next, event) : next;
}

/** Brigade state of a crew cook, from its cook state. */
const CREW_STATE: Record<CookState, CrewCookState> = {
  working: 'working',
  waiting: 'needs-you',
  done: 'done',
  idle: 'idle',
};

function crewSubagent(a: SubagentView): SubagentView {
  return {
    ...a,
    station: a.station ?? stationOfAgent(a.type ?? ''),
    crewState: a.crewState ?? CREW_STATE[a.state],
  };
}

/** Crew fields of a crew session: `head-chef`, its brigade state, its stations. */
function withCrewState(s: SessionView, event: SessionEvent): SessionView {
  const failed =
    event.type === 'crew.end' && event.status !== 'success' && event.status !== 'stopped';
  return {
    ...s,
    agent: null,
    station: 'head-chef',
    // A run that failed shows its error until the next one starts.
    crewState:
      failed || (s.crewState === 'error' && s.state === 'done') ? 'error' : CREW_STATE[s.state],
    subagents: s.subagents.map(crewSubagent),
  };
}

/** The commis linked to this `agent_id`, if any. */
function commisOf(s: SessionView, agentId: string | undefined): SubagentView | undefined {
  return agentId === undefined ? undefined : s.subagents.find((a) => a.agentId === agentId);
}

function withoutCommis(s: SessionView, gone: SubagentView): SessionView {
  return afterAnswer(s, { ...s, subagents: s.subagents.filter((a) => a !== gone) });
}

function withCommis(s: SessionView, commis: SubagentView, patch: Partial<SubagentView>) {
  const subagents = s.subagents.map((a) => (a === commis ? { ...a, ...patch } : a));
  return afterAnswer(s, { ...s, subagents });
}

/**
 * The bell a commis rang stops once no commis waits any more. The chef then shows as working:
 * Claude Code prompts it again when its subagents finish, and that turn ends with a `stop`.
 */
function afterAnswer(before: SessionView, after: SessionView): SessionView {
  const waits = (s: SessionView) => s.subagents.some((a) => a.state === 'waiting');
  return after.state === 'waiting' && waits(before) && !waits(after)
    ? { ...after, state: 'working' }
    : after;
}

/** `SubagentStart`: links the oldest unlinked commis of that type, or adds one. */
function startSubagent(s: SessionView, agentId: string, type: string): SessionView {
  if (commisOf(s, agentId)) return s;
  const pending = s.subagents.find((a) => a.agentId === undefined && a.type === type);
  if (pending) return withCommis(s, pending, { agentId });
  const commis = { subagentId: agentId, agentId, type, state: 'working' as const, activity: null };
  return { ...s, subagents: [...s.subagents, commis] };
}

/**
 * The end of an `Agent` call. Hooks run in the background, so it may arrive before or after
 * the `SubagentStart` of the subagent it launched.
 */
function endSubagentCall(
  s: SessionView,
  event: Extract<SessionEvent, { type: 'tool.end' }>,
): SubagentView[] {
  const { subagentId, agentId, background } = event;
  const linked = commisOf(s, agentId);
  // Parallel subagents of one type may be linked crosswise: `agent_id` wins over the call id.
  const called = s.subagents.find(
    (a) => a.subagentId === subagentId && (agentId === undefined || a.agentId === undefined),
  );
  if (background && agentId !== undefined && !linked) {
    return s.subagents.map((a) => (a === called ? { ...a, agentId } : a));
  }
  return s.subagents.filter((a) => (a === linked ? background : a !== called));
}

function contextOf(
  before: ContextUsage | undefined,
  event: SessionEvent,
): { context?: ContextUsage } {
  const { used, window, model } = before ?? { used: null, window: null, model: null };
  const next: ContextUsage = {
    used: event.type === 'compact' ? null : (event.type === 'usage' && event.context?.used) || used,
    window: event.contextWindow ?? window,
    model: event.model ?? ((event.type === 'usage' && event.context?.model) || model),
  };
  const known = next.used !== null || next.window !== null || next.model !== null;
  return known ? { context: next } : {};
}

/** Events that say nothing about the chef's own turn: a failure stays on display. */
const KEEPS_FAILURE: ReadonlySet<SessionEvent['type']> = new Set([
  'session.start',
  'waiting',
  'subagent.start',
  'subagent.stop',
  'usage',
  'compact',
]);

function reduceState(prev: SessionView | undefined, event: SessionEvent): SessionView | null {
  if (event.type === 'end') return null;

  const { failure, ...base } = prev ?? createSession(event);
  const repoId = base.repoId ?? event.repoId;
  const s: SessionView = {
    ...base,
    ...(failure && KEEPS_FAILURE.has(event.type) ? { failure } : {}),
    cwd: base.cwd || (event.cwd ?? ''),
    repo: base.repo ?? event.repo ?? null,
    ...(repoId ? { repoId } : {}),
    updatedAt: Math.max(base.updatedAt, event.at),
    ...contextOf(base.context, event),
  };

  switch (event.type) {
    case 'session.start':
      return s;
    case 'prompt':
      return { ...s, state: 'working', activity: null };
    case 'tool.start': {
      const { subagent } = event;
      const by = commisOf(s, event.by);
      if (by) {
        const activity = { tool: event.tool, target: event.target, since: event.at };
        return withCommis(s, by, { state: 'working', activity });
      }
      const subagents =
        subagent && !s.subagents.some((a) => a.subagentId === subagent.id)
          ? [
              ...s.subagents,
              {
                subagentId: subagent.id,
                type: subagent.type,
                state: 'working' as const,
                activity: null,
              },
            ]
          : s.subagents;
      return {
        ...s,
        state: 'working',
        activity: { tool: event.tool, target: event.target, since: event.at },
        subagents,
      };
    }
    case 'tool.end': {
      const by = commisOf(s, event.by);
      if (by) return withCommis(s, by, { state: 'working' });
      const subagents = event.subagentId ? endSubagentCall(s, event) : s.subagents;
      const activity =
        s.activity && event.failed ? { ...s.activity, failed: true as const } : s.activity;
      return { ...s, state: 'working', activity, subagents };
    }
    case 'waiting': {
      // Whoever asks, the user answers in the chef's terminal: the bell rings for the chef.
      const by = commisOf(s, event.by);
      return { ...(by ? withCommis(s, by, { state: 'waiting' }) : s), state: 'waiting' };
    }
    case 'stop': {
      const { running } = event;
      const subagents = s.subagents.filter(
        ({ agentId }) => agentId !== undefined && (running?.includes(agentId) ?? true),
      );
      return { ...s, state: 'done', activity: null, subagents };
    }
    case 'failure': {
      // Nothing goes on without the user, so it rings like any other cook who needs them.
      const subagents = s.subagents.filter((a) => a.agentId !== undefined);
      return { ...s, state: 'waiting', failure: event.reason, activity: null, subagents };
    }
    case 'subagent.start':
      return startSubagent(s, event.agentId, event.agentType);
    case 'subagent.stop': {
      // Claude Code also sends it for internal agents that never had a commis.
      const gone = commisOf(s, event.agentId);
      return gone ? withoutCommis(s, gone) : s;
    }
    case 'usage':
      return {
        ...s,
        tokens: event.tokens,
        ...(event.costUsd !== undefined ? { costUsd: event.costUsd } : {}),
      };
    case 'compact':
      return s;
    case 'interrupt': {
      const subagents = s.subagents.filter((a) => a.agentId !== undefined);
      return { ...s, state: 'idle', activity: null, subagents };
    }
    case 'idle':
      return { ...s, state: 'idle', activity: null, subagents: [] };
    case 'crew.claim':
      // A new task of the same conversation has a worktree of its own.
      return {
        ...s,
        kind: 'crew',
        cwd: event.cwd ?? s.cwd,
        ...(event.run ? { run: event.run } : {}),
      };
    case 'subagent.tool': {
      const activity = { tool: event.tool, target: event.target, since: event.at };
      const subagents = s.subagents.map((a) =>
        a.subagentId === event.subagentId
          ? { ...a, state: 'working' as const, crewState: 'working' as const, activity }
          : a,
      );
      return { ...s, subagents };
    }
    case 'subagent.end': {
      const subagents = s.subagents.map((a) =>
        a.subagentId === event.subagentId
          ? {
              ...a,
              state: 'done' as const,
              crewState: event.ok ? ('done' as const) : ('error' as const),
              activity: null,
            }
          : a,
      );
      return { ...s, subagents };
    }
    case 'crew.end':
      return { ...s, state: 'done', activity: null, subagents: [] };
  }
}
