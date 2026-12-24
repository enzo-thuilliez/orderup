import path from 'node:path';
import type { FailureReason } from 'orderup-shared';
import type { SessionEvent } from '../sessions/machine.js';

type Json = Record<string, unknown>;

/** Tools that spawn a subagent (a commis cook). */
const SUBAGENT_TOOLS = new Set(['Task', 'Agent']);

const MAX_TARGET = 80;

/**
 * Turns a Claude Code hook payload into a session event, or null when OrderUp doesn't care.
 * Every field except `session_id` and `hook_event_name` is optional: payloads vary across
 * Claude Code versions. Prompt text is never read.
 */
export function normalizeHook(payload: unknown, now = Date.now()): SessionEvent | null {
  if (!isObject(payload)) return null;
  const sessionId = str(payload.session_id);
  const name = str(payload.hook_event_name);
  if (!sessionId || !name) return null;

  const cwd = str(payload.cwd);
  // Set on every hook that fires inside a subagent (Claude Code 2.1.69+).
  const agentId = str(payload.agent_id);
  const base = {
    sessionId,
    at: now,
    ...(cwd ? { cwd } : {}),
    // A subagent may run another model, in a context of its own.
    ...(agentId ? {} : modelOf(payload)),
  };
  const by = agentId ? { by: agentId } : {};

  switch (name) {
    case 'SessionStart':
      return { ...base, type: 'session.start' };
    case 'UserPromptSubmit':
      return { ...base, type: 'prompt' };
    case 'PreToolUse': {
      const tool = str(payload.tool_name) ?? 'tool';
      const input = obj(payload.tool_input);
      const subagent = SUBAGENT_TOOLS.has(tool)
        ? { id: str(payload.tool_use_id) ?? `${sessionId}:${now}`, type: str(input?.subagent_type) }
        : undefined;
      return {
        ...base,
        type: 'tool.start',
        tool,
        target: toolTarget(input, cwd),
        ...(subagent ? { subagent } : {}),
        ...by,
      };
    }
    case 'PostToolUse':
    case 'PostToolUseFailure': {
      const tool = str(payload.tool_name);
      const toolUseId = str(payload.tool_use_id);
      const subagentId = tool && SUBAGENT_TOOLS.has(tool) && toolUseId ? toolUseId : undefined;
      return {
        ...base,
        type: 'tool.end',
        ...(subagentId ? { subagentId, ...launched(obj(payload.tool_response)) } : {}),
        ...(name === 'PostToolUseFailure' && payload.is_interrupt !== true ? { failed: true } : {}),
        ...by,
      };
    }
    case 'PermissionRequest':
      return { ...base, type: 'waiting', ...by };
    case 'Notification':
      return isIdlePrompt(payload) ? null : { ...base, type: 'waiting', ...by };
    case 'SubagentStart': {
      // Claude Code's internal agents have no type: they never get a commis.
      const agentType = str(payload.agent_type);
      return agentId && agentType ? { ...base, type: 'subagent.start', agentId, agentType } : null;
    }
    case 'SubagentStop':
      return agentId ? { ...base, type: 'subagent.stop', agentId } : null;
    case 'Stop':
      return { ...base, type: 'stop', ...stillRunning(payload.background_tasks) };
    case 'StopFailure':
      // A subagent that failed reports to its chef, whose turn goes on.
      return agentId ? null : { ...base, type: 'failure', reason: failureReason(payload.error) };
    case 'Interrupt':
      return { ...base, type: 'interrupt' };
    case 'SessionEnd':
      return { ...base, type: 'end' };
    default:
      return null;
  }
}

/** Model and context window, on the hooks of a turn once it has called the API. */
function modelOf(payload: Json): { model?: string; contextWindow?: number } {
  const model = str(payload.model);
  const size = obj(payload.context_window)?.context_window_size;
  return {
    ...(model ? { model } : {}),
    ...(typeof size === 'number' && size > 0 ? { contextWindow: size } : {}),
  };
}

const FAILURES: Record<string, FailureReason> = {
  rate_limit: 'rate_limit',
  authentication_failed: 'auth',
  oauth_org_not_allowed: 'auth',
  cloud_credential_error: 'auth',
  billing_error: 'billing',
  account_on_hold: 'billing',
  server_error: 'server',
};

/** The category Claude Code gives. Its message is never read: it can quote the API's answer. */
export function failureReason(error: unknown): FailureReason {
  const key = str(error);
  return key !== null && Object.hasOwn(FAILURES, key) ? FAILURES[key]! : 'other';
}

/** What the result of an `Agent` call says about the subagent it launched. */
function launched(response: Json | null): { agentId?: string; background?: true } {
  const agentId = str(response?.agentId);
  if (!agentId) return {};
  return response?.status === 'async_launched' ? { agentId, background: true } : { agentId };
}

/** Ids of the background tasks `Stop` lists (2.1.145+); a subagent's is its `agent_id`. */
function stillRunning(tasks: unknown): { running?: string[] } {
  if (!Array.isArray(tasks)) return {};
  return { running: tasks.flatMap((task) => str(obj(task)?.id) ?? []) };
}

/** "Claude is waiting for your input" after a finished turn: the plate is already at the pass. */
function isIdlePrompt(payload: Json): boolean {
  if (payload.notification_type === 'idle_prompt') return true;
  return /waiting for your input/i.test(str(payload.message) ?? '');
}

/** What to show in the cook's bubble: a file (relative to cwd), a command, or a query. */
export function toolTarget(input: Json | null, cwd: string | null): string | null {
  if (!input) return null;
  const file = str(input.file_path) ?? str(input.notebook_path) ?? str(input.path);
  if (file) return truncate(relativeTo(file, cwd));
  const text =
    str(input.command) ??
    str(input.pattern) ??
    str(input.url) ??
    str(input.query) ??
    str(input.description);
  return text ? truncate(firstLine(text)) : null;
}

function relativeTo(file: string, cwd: string | null): string {
  if (!cwd || !path.isAbsolute(file)) return file;
  const rel = path.relative(cwd, file);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : file;
}

function firstLine(text: string): string {
  return text.trimStart().split('\n', 1)[0] ?? '';
}

function truncate(text: string): string {
  return text.length > MAX_TARGET ? `${text.slice(0, MAX_TARGET - 1)}…` : text;
}

export function isSubagentTool(tool: string): boolean {
  return SUBAGENT_TOOLS.has(tool);
}

export function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function obj(value: unknown): Json | null {
  return isObject(value) ? value : null;
}

export function str(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}
