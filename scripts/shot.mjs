// Screenshots of the ?demo kitchen from fixed cameras: npm run shot -- --out <folder>.
// Same time, same camera, same picture: run it before and after a change and compare.
// Needs Chromium: npx playwright install --only-shell chromium (cloud sessions have one).
// Options: --out dist/shots  --only overview,panel  --no-build
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { launchChromium, newDemoPage, serveDir } from './lib/demo-page.mjs';

const root = path.join(import.meta.dirname, '..');
/** `at`: demo time in ms. `key`: pressed then, with 2 s for the camera to settle. */
const SHOTS = [
  { name: 'overview', width: 1200, height: 720, at: 13_000 },
  { name: 'panel', width: 1200, height: 720, at: 7_000, key: 'n' },
  { name: 'narrow', width: 390, height: 844, at: 7_000 },
  { name: 'busy', width: 1200, height: 720, at: 7_000, cooks: 20 },
];
/** The kitchen moves at most 250 ms per frame (main.ts): longer steps would lose time. */
const FRAME_MS = 200;
const SETTLE_MS = 2_000;

const { values: opts } = parseArgs({
  options: {
    out: { type: 'string', default: 'dist/shots' },
    only: { type: 'string' },
    'no-build': { type: 'boolean', default: false },
  },
});
const only = opts.only?.split(',');
const unknown = only?.filter((name) => !SHOTS.some((shot) => shot.name === name));
if (unknown?.length) {
  throw new Error(`unknown shot ${unknown.join(', ')}: ${SHOTS.map((s) => s.name).join(', ')}`);
}

if (!opts['no-build']) {
  execFileSync('npm', ['run', 'build', '-w', 'orderup-web'], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit'],
    shell: process.platform === 'win32',
  });
}
const out = path.resolve(opts.out);
mkdirSync(out, { recursive: true });

const site = await serveDir(path.join(root, 'packages/web/dist'));
const browser = await launchChromium();

async function shoot({ name, width, height, at, key, cooks }) {
  const page = await newDemoPage(browser, { width, height, frameMs: FRAME_MS });
  page.on('pageerror', (error) => fail(`${name}: ${error.message}`));
  page.on('console', (m) => m.type() === 'error' && fail(`${name}: ${m.text()}`));
  await page.goto(`${site.url}?demo${cooks ? `=${cooks}` : ''}&fps`);
  await page.clock.runFor(at);
  if (key) {
    await page.keyboard.press(key);
    await page.clock.runFor(SETTLE_MS);
  }
  const perf = page.locator('.hud-perf');
  const draws = /(\d+) draws/.exec(await perf.textContent())?.[1] ?? '?';
  await perf.evaluate((e) => e.remove()); // its timings change on every run
  const file = path.join(out, `${name}.png`);
  await page.screenshot({ path: file });
  await page.close();
  console.log(`${path.relative(process.cwd(), file)}  ${draws} draw calls`);
}

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

try {
  // Two at a time: software WebGL keeps several cores busy.
  const queue = SHOTS.filter((shot) => !only || only.includes(shot.name));
  const worker = async () => {
    for (let shot = queue.shift(); shot; shot = queue.shift()) await shoot(shot);
  };
  await Promise.all([worker(), worker()]);
} finally {
  await browser.close();
  site.close();
}
