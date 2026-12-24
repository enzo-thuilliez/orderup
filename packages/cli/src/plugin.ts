/**
 * The Claude Code plugin (ADR-020): the same hooks as `orderup --install-hooks`, without touching
 * settings.json. `npm run plugin` writes these files to `plugin/`; a test keeps them in step.
 */
import { DEFAULT_PORT } from 'orderup-shared';
import { forwarderScript } from './forwarder.js';
import { HOOK_TIMEOUT_S, SYNC_EVENTS, hookEvents } from './settings.js';

const FORWARDER = 'scripts/forward.cjs';

/**
 * A plugin can't know where Node is, so it takes the one on PATH. `; exit 0` works in sh and in
 * PowerShell, and keeps Claude Code quiet when there is none.
 */
const COMMAND = `node "\${CLAUDE_PLUGIN_ROOT}/${FORWARDER}"; exit 0`;

function hooksFile(events: readonly string[]): string {
  const hooks = Object.fromEntries(
    events.map((event) => [
      event,
      [
        {
          hooks: [
            {
              type: 'command',
              command: COMMAND,
              timeout: HOOK_TIMEOUT_S,
              ...(SYNC_EVENTS.has(event) ? {} : { async: true }),
            },
          ],
        },
      ],
    ]),
  );
  return `${JSON.stringify({ hooks }, null, 2)}\n`;
}

/** Generated files, by path under `plugin/`. */
export function pluginFiles(): Record<string, string> {
  return {
    'hooks/hooks.json': hooksFile(hookEvents({ stopFailure: true })),
    // Claude Code drops a whole hooks file for one event it doesn't know, so the newest event
    // has its own (named in plugin.json): older versions only lose that one.
    'hooks/interrupt.json': hooksFile(['Interrupt']),
    [FORWARDER]: `${forwarderScript(DEFAULT_PORT)}\n`,
  };
}

/** Whether these settings enable the plugin, from whatever marketplace. */
export function pluginEnabled(settings: Record<string, unknown>): boolean {
  const plugins = settings.enabledPlugins;
  if (typeof plugins !== 'object' || plugins === null) return false;
  return Object.entries(plugins).some(([id, on]) => id.startsWith('orderup@') && on === true);
}
