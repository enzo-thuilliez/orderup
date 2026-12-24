// Writes the generated files of the Claude Code plugin: npm run plugin.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pluginFiles } from '../packages/cli/src/plugin.js';

const root = path.join(import.meta.dirname, '../plugin');
for (const [file, text] of Object.entries(pluginFiles())) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
  console.log(`plugin/${file}`);
}
