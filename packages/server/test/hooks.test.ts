import { describe, expect, it } from 'vitest';
import { normalizeHook, toolTarget } from '../src/sources/hooks.js';

const base = { session_id: 's1', cwd: '/code/app', transcript_path: '/t.jsonl' };
const hook = (hook_event_name: string, extra: Record<string, unknown> = {}) =>
  normalizeHook({ ...base, hook_event_name, ...extra }, 1000);

describe('normalizeHook', () => {
  it('maps session lifecycle events', () => {
    expect(hook('SessionStart', { source: 'startup' })).toEqual({
      sessionId: 's1',
      at: 1000,
      cwd: '/code/app',
      type: 'session.start',
    });
    expect(hook('Stop')?.type).toBe('stop');
    expect(hook('Interrupt', { reason: 'permission_denied' })?.type).toBe('interrupt');
    expect(hook('SessionEnd', { reason: 'exit' })?.type).toBe('end');
  });

  it('keeps the category of a failed turn, never its message', () => {
    // Recorded on Claude Code 2.1.358, with an API that answers 429.
    const event = hook('StopFailure', {
      prompt_id: '40233e5a-88da-43e9-9b73-422fa66d9210',
      error: 'rate_limit',
      last_assistant_message: 'API Error: Request rejected (429) · secret',
    });
    expect(event).toEqual({
      sessionId: 's1',
      at: 1000,
      cwd: '/code/app',
      type: 'failure',
      reason: 'rate_limit',
    });
    const reason = (error?: unknown) => {
      const e = hook('StopFailure', { error });
      return e?.type === 'failure' ? e.reason : null;
    };
    expect(reason('authentication_failed')).toBe('auth');
    expect(reason('billing_error')).toBe('billing');
    expect(reason('server_error')).toBe('server');
    for (const other of ['unknown', 'toString', 42, undefined]) expect(reason(other)).toBe('other');
    // A subagent's failure is not the chef's.
    expect(hook('StopFailure', { error: 'server_error', agent_id: 'a1' })).toBeNull();
  });

  it("reads the model and its window, but not a subagent's", () => {
    // Recorded on Claude Code 2.1.358.
    const extra = {
      tool_name: 'Bash',
      model: 'claude-x',
      context_window: { context_window_size: 1_000_000 },
    };
    expect(hook('PreToolUse', extra)).toMatchObject({
      model: 'claude-x',
      contextWindow: 1_000_000,
    });
    const sub = hook('PreToolUse', { ...extra, agent_id: 'a1' });
    expect(sub ?? {}).not.toHaveProperty('model');
    expect(sub ?? {}).not.toHaveProperty('contextWindow');
    const odd = hook('PreToolUse', { ...extra, context_window: { context_window_size: 'big' } });
    expect(odd).not.toHaveProperty('contextWindow');
  });

  it('tells a failed tool call from one the user stopped', () => {
    const end = (extra: object) => hook('PostToolUseFailure', { tool_name: 'Bash', ...extra });
    expect(end({ error: 'Exit code 1', is_interrupt: false })).toMatchObject({ failed: true });
    expect(end({ is_interrupt: true })).not.toHaveProperty('failed');
    expect(hook('PostToolUse', { tool_name: 'Bash' })).not.toHaveProperty('failed');
  });

  it('never carries prompt text', () => {
    const event = hook('UserPromptSubmit', { prompt: 'my secret plan' });
    expect(event).toEqual({ sessionId: 's1', at: 1000, cwd: '/code/app', type: 'prompt' });
    expect(JSON.stringify(event)).not.toContain('secret');
  });

  it('maps PreToolUse to a tool start with a cwd-relative file target', () => {
    expect(
      hook('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/code/app/src/a.ts' } }),
    ).toMatchObject({ type: 'tool.start', tool: 'Edit', target: 'src/a.ts' });
  });

  it('spawns a commis for Task/Agent and removes it on PostToolUse', () => {
    const start = hook('PreToolUse', {
      tool_name: 'Task',
      tool_use_id: 'toolu_1',
      tool_input: { subagent_type: 'Explore', description: 'Find the oven' },
    });
    expect(start).toMatchObject({
      type: 'tool.start',
      target: 'Find the oven',
      subagent: { id: 'toolu_1', type: 'Explore' },
    });
    expect(hook('PostToolUse', { tool_name: 'Task', tool_use_id: 'toolu_1' })).toMatchObject({
      type: 'tool.end',
      subagentId: 'toolu_1',
    });
    expect(hook('PostToolUse', { tool_name: 'Edit', tool_use_id: 'toolu_2' })).not.toHaveProperty(
      'subagentId',
    );
  });

  it('rings the bell for permission requests and notifications, but not idle prompts', () => {
    expect(hook('PermissionRequest', { tool_name: 'Bash' })?.type).toBe('waiting');
    expect(
      hook('Notification', { message: 'Claude needs your permission to use Bash' })?.type,
    ).toBe('waiting');
    expect(hook('Notification', { notification_type: 'idle_prompt' })).toBeNull();
    expect(hook('Notification', { message: 'Claude is waiting for your input' })).toBeNull();
  });

  it('says which subagent a hook fired in', () => {
    const inside = { agent_id: 'a1', agent_type: 'Explore', tool_name: 'Read' };
    for (const name of ['PreToolUse', 'PostToolUse', 'PermissionRequest', 'Notification']) {
      expect(hook(name, inside)).toMatchObject({ by: 'a1' });
      expect(hook(name, { tool_name: 'Read' })).not.toHaveProperty('by');
    }
  });

  it('maps SubagentStart and SubagentStop, ignoring internal agents and missing ids', () => {
    expect(hook('SubagentStart', { agent_id: 'a1', agent_type: 'Explore' })).toMatchObject({
      type: 'subagent.start',
      agentId: 'a1',
      agentType: 'Explore',
    });
    expect(hook('SubagentStop', { agent_id: 'a1' })).toMatchObject({
      type: 'subagent.stop',
      agentId: 'a1',
    });
    expect(hook('SubagentStart', { agent_id: 'a1', agent_type: '' })).toBeNull();
    expect(hook('SubagentStart', { agent_type: 'Explore' })).toBeNull();
    expect(hook('SubagentStop')).toBeNull();
  });

  it('tells a background launch from a finished Agent call', () => {
    const call = { tool_name: 'Agent', tool_use_id: 't1' };
    const end = (tool_response?: unknown) => hook('PostToolUse', { ...call, tool_response });
    expect(end({ agentId: 'a1', status: 'async_launched' })).toMatchObject({
      subagentId: 't1',
      agentId: 'a1',
      background: true,
    });
    expect(end({ agentId: 'a1', status: 'completed' })).not.toHaveProperty('background');
    expect(end('text')).not.toHaveProperty('agentId');
  });

  it('reads the ids of background tasks from Stop, never their description', () => {
    const background_tasks = [{ id: 'a1', type: 'subagent', description: 'secret' }, null, {}];
    expect(hook('Stop', { background_tasks })).toEqual({
      sessionId: 's1',
      at: 1000,
      cwd: '/code/app',
      type: 'stop',
      running: ['a1'],
    });
    expect(hook('Stop')).not.toHaveProperty('running');
  });

  it('ignores unknown events and invalid payloads', () => {
    expect(hook('PreCompact')).toBeNull();
    expect(normalizeHook(null)).toBeNull();
    expect(normalizeHook([])).toBeNull();
    expect(normalizeHook({ hook_event_name: 'Stop' })).toBeNull();
    expect(normalizeHook({ session_id: 's1' })).toBeNull();
  });

  it('tolerates a missing cwd', () => {
    expect(normalizeHook({ session_id: 's1', hook_event_name: 'Stop' }, 1)).toEqual({
      sessionId: 's1',
      at: 1,
      type: 'stop',
    });
  });
});

describe('toolTarget', () => {
  it('keeps paths outside cwd absolute', () => {
    expect(toolTarget({ file_path: '/etc/hosts' }, '/code/app')).toBe('/etc/hosts');
  });

  it('shows the first line of a command, truncated', () => {
    expect(toolTarget({ command: '  npm test\n&& echo done' }, null)).toBe('npm test');
    const long = toolTarget({ command: 'x'.repeat(200) }, null);
    expect(long).toHaveLength(80);
    expect(long?.endsWith('…')).toBe(true);
  });

  it('falls back to pattern, url, query, description', () => {
    expect(toolTarget({ pattern: 'TODO' }, null)).toBe('TODO');
    expect(toolTarget({ url: 'https://example.com' }, null)).toBe('https://example.com');
    expect(toolTarget({}, null)).toBeNull();
    expect(toolTarget(null, null)).toBeNull();
  });
});
