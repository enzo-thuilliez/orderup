import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { pluginEnabled, pluginFiles } from '../src/plugin.js';
import { hookEvents } from '../src/settings.js';

const root = path.join(import.meta.dirname, '../../../plugin');

describe('Claude Code plugin', () => {
  it('has its generated files up to date (npm run plugin)', () => {
    for (const [file, text] of Object.entries(pluginFiles())) {
      expect(readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n')).toBe(text);
    }
  });

  it('listens to every event, the newest one in a file of its own', () => {
    const files = pluginFiles();
    const events = (file: string) =>
      Object.keys((JSON.parse(files[file]!) as { hooks: object }).hooks);
    expect(events('hooks/hooks.json')).not.toContain('Interrupt');
    expect([...events('hooks/hooks.json'), ...events('hooks/interrupt.json')]).toEqual(
      hookEvents({ interrupt: true, stopFailure: true }),
    );
  });

  it('forwards silently when OrderUp is not running', () => {
    const run = spawnSync(process.execPath, [path.join(root, 'scripts/forward.cjs')], {
      input: '{"hook_event_name":"OrderUpDoctor"}',
      encoding: 'utf8',
    });
    expect(run).toMatchObject({ status: 0, stdout: '', stderr: '' });
  });

  it('knows when settings enable it', () => {
    expect(pluginEnabled({ enabledPlugins: { 'orderup@orderup': true } })).toBe(true);
    expect(pluginEnabled({ enabledPlugins: { 'orderup@orderup': false } })).toBe(false);
    expect(pluginEnabled({ enabledPlugins: { 'other@orderup': true } })).toBe(false);
    expect(pluginEnabled({})).toBe(false);
  });
});
