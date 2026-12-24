// Starts Chrome DevTools MCP for .mcp.json, at a pinned version: headless, with a throwaway
// profile and without its usage statistics. Your installed Chrome, or a cloud session's Chromium.
import { spawn } from 'node:child_process';
import { cloudChromium, SOFTWARE_GL } from './lib/demo-page.mjs';

const VERSION = '1.17.0';
const args = ['--headless', '--isolated', '--no-usage-statistics', '--no-performance-crux'];
const chromium = cloudChromium();
if (chromium) {
  args.push(`--executablePath=${chromium}`);
  // No GPU there, and Chromium refuses its sandbox to root.
  args.push(...[...SOFTWARE_GL, '--no-sandbox'].map((arg) => `--chromeArg=${arg}`));
}

const child = spawn('npx', ['-y', `chrome-devtools-mcp@${VERSION}`, ...args], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 1));
