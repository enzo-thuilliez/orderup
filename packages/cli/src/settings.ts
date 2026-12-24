import {
  chmod,
  copyFile,
  mkdir,
  readFile,
  realpath,
  rename,
  stat,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  forwarderHook,
  forwarderNode,
  forwarderPort,
  isForwarderHook,
  type ForwarderOptions,
} from './forwarder.js';

/** Hook events OrderUp listens to (docs/architecture.md#hook-events). */
export const HOOK_EVENTS = [
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
  'Notification',
  'SubagentStart',
  'SubagentStop',
  'Stop',
  'SessionEnd',
] as const;

/**
 * Events for these options. Newer ones are only added when Claude Code is known to have them:
 * before 2.1.101 one unknown event name made it ignore the whole settings file.
 */
export function hookEvents(
  options: Pick<HookOptions, 'interrupt' | 'stopFailure'>,
): readonly string[] {
  return [
    ...HOOK_EVENTS,
    ...(options.stopFailure ? ['StopFailure'] : []),
    ...(options.interrupt ? ['Interrupt'] : []),
  ];
}

/** Claude Code may exit right after SessionEnd, which would cancel a background hook. */
export const SYNC_EVENTS = new Set<string>(['SessionEnd']);

/** Claude Code's own timeout for our hooks, in seconds. The forwarder gives up sooner. */
export const HOOK_TIMEOUT_S = 5;

export const BACKUP_SUFFIX = '.orderup-bak';

type Json = Record<string, unknown>;

export interface HookOptions extends ForwarderOptions {
  /** Run in the background (`async: true`) so Claude Code never waits on OrderUp. */
  async: boolean;
  /** Also listen to `Interrupt` (the user pressed Esc or denied a permission). */
  interrupt?: boolean;
  /** Also listen to `StopFailure` (the turn ended on an API error). */
  stopFailure?: boolean;
}

export interface HookStatus {
  /** At least one OrderUp hook is present. */
  installed: boolean;
  /** Every expected event has an OrderUp hook. */
  complete: boolean;
  /** Expected events without an OrderUp hook. */
  missing: string[];
  /** Ports the installed hooks post to. */
  ports: number[];
  /** Node binaries the installed hooks run (a path, or `node` for a PATH lookup). */
  nodes: string[];
}

export class SettingsError extends Error {}

export function claudeConfigDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

export function settingsPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(claudeConfigDir(env), 'settings.json');
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The hook entry OrderUp installs for one event. */
export function ourHookEntry(
  event: string,
  { async, interrupt: _interrupt, stopFailure: _stopFailure, ...forwarder }: HookOptions,
): Json {
  return {
    type: 'command',
    ...forwarderHook(forwarder),
    timeout: HOOK_TIMEOUT_S,
    ...(async && !SYNC_EVENTS.has(event) ? { async: true } : {}),
  };
}

function isOurs(hook: unknown): boolean {
  return isObject(hook) && hook.type === 'command' && isForwarderHook(hook);
}

/** The `hooks` object of a settings file, validated just enough to edit it safely. */
function hooksOf(settings: Json): Record<string, unknown[]> | undefined {
  const hooks = settings.hooks;
  if (hooks === undefined) return undefined;
  if (!isObject(hooks)) throw new SettingsError('"hooks" in settings.json is not an object');
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) {
      throw new SettingsError(`"hooks.${event}" in settings.json is not an array`);
    }
  }
  return hooks as Record<string, unknown[]>;
}

/** OrderUp's hook entries, with the event each one is under. */
export function ourHooks(settings: Json): { event: string; hook: Json }[] {
  const found: { event: string; hook: Json }[] = [];
  for (const [event, groups] of Object.entries(hooksOf(settings) ?? {})) {
    for (const group of groups) {
      if (!isObject(group) || !Array.isArray(group.hooks)) continue;
      for (const hook of group.hooks) if (isOurs(hook)) found.push({ event, hook: hook as Json });
    }
  }
  return found;
}

export function hookStatus(settings: Json, events: readonly string[] = HOOK_EVENTS): HookStatus {
  const found = ourHooks(settings);
  const covered = new Set(found.map(({ event }) => event));
  const ports = new Set<number>();
  const nodes = new Set<string>();
  for (const { hook } of found) {
    const port = forwarderPort(hook);
    if (port !== null) ports.add(port);
    const node = forwarderNode(hook);
    if (node !== null) nodes.add(node);
  }
  const missing = events.filter((event) => !covered.has(event));
  return {
    installed: found.length > 0,
    complete: missing.length === 0,
    missing,
    ports: [...ports],
    nodes: [...nodes],
  };
}

/**
 * Takes OrderUp's hooks out of each event, keeping every key where it was. Events emptied
 * by that stay (as `[]`) and are reported, so callers decide whether to drop or refill them.
 */
function stripOurs(hooks: Record<string, unknown[]>) {
  const next: Record<string, unknown[]> = {};
  const emptied = new Set<string>();
  let changed = false;
  for (const [event, groups] of Object.entries(hooks)) {
    const kept: unknown[] = [];
    let eventChanged = false;
    for (const group of groups) {
      if (isObject(group) && Array.isArray(group.hooks) && group.hooks.some(isOurs)) {
        eventChanged = true;
        const rest = group.hooks.filter((hook) => !isOurs(hook));
        if (rest.length > 0) kept.push({ ...group, hooks: rest });
      } else {
        kept.push(group);
      }
    }
    changed ||= eventChanged;
    if (eventChanged && kept.length === 0) emptied.add(event);
    next[event] = kept;
  }
  return { next, emptied, changed };
}

/** Removes exactly OrderUp's hooks, and only the containers that removal left empty. */
export function withoutOurHooks(settings: Json): Json {
  const hooks = hooksOf(settings);
  if (!hooks) return settings;
  const { next, emptied, changed } = stripOurs(hooks);
  if (!changed) return settings;
  for (const event of emptied) delete next[event];
  if (Object.keys(next).length > 0) return { ...settings, hooks: next };
  const { hooks: _hooks, ...rest } = settings;
  return rest;
}

/**
 * Adds OrderUp's hooks after the user's own, one group per event. Existing OrderUp hooks are
 * replaced where they are, so keys keep their order and installing twice changes nothing.
 */
export function withOurHooks(settings: Json, options: HookOptions): Json {
  const { next, emptied } = stripOurs(hooksOf(settings) ?? {});
  for (const event of hookEvents(options)) {
    next[event] = [...(next[event] ?? []), { hooks: [ourHookEntry(event, options)] }];
    emptied.delete(event);
  }
  for (const event of emptied) delete next[event];
  // Spreading keeps "hooks" at its original position when it exists.
  return { ...settings, hooks: next };
}

/** Are exactly the hooks `options` describe installed, one per event? */
export function hasOurHooks(settings: Json, options: HookOptions): boolean {
  const found = ourHooks(settings);
  const events = hookEvents(options);
  return (
    found.length === events.length &&
    events.every((event) =>
      found.some(
        (f) => f.event === event && isDeepStrictEqual(f.hook, ourHookEntry(event, options)),
      ),
    )
  );
}

export interface SettingsFile {
  path: string;
  /** Raw file contents, or null when the file doesn't exist yet. */
  text: string | null;
  settings: Json;
}

export async function readSettings(file: string): Promise<SettingsFile> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { path: file, text: null, settings: {} };
    }
    throw err;
  }
  let settings: unknown;
  try {
    settings = text.trim() === '' ? {} : JSON.parse(text);
  } catch (err) {
    throw new SettingsError(`${file} is not valid JSON (${(err as Error).message})`);
  }
  if (!isObject(settings)) throw new SettingsError(`${file} does not contain a JSON object`);
  return { path: file, text, settings };
}

/**
 * Writes settings.json atomically, after copying the current file to settings.json.orderup-bak.
 * Follows a symlinked settings.json (dotfile managers) instead of replacing the link.
 */
export async function writeSettings(file: SettingsFile, text: string): Promise<void> {
  let target = file.path;
  let mode = 0o644;
  if (file.text !== null) {
    target = await realpath(file.path);
    mode = (await stat(target)).mode & 0o777;
    await copyFile(target, `${file.path}${BACKUP_SUFFIX}`);
  } else {
    await mkdir(path.dirname(target), { recursive: true });
  }
  const tmp = `${target}.orderup-tmp-${process.pid}`;
  await writeFile(tmp, text, { mode });
  await chmod(tmp, mode);
  await rename(tmp, target);
}
