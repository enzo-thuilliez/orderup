// Screenshots of the ?demo kitchen from fixed cameras: npm run shot -- --out <folder>.
// Same time, same camera, same picture: run it before and after a change and compare.
// Needs Chromium: npx playwright install --only-shell chromium (cloud sessions have one).
// Options: --out dist/shots  --only overview,panel  --no-build
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { launchChromium, serveDir } from './lib/demo-page.mjs';
import { inPairs, shoot } from './lib/shots.mjs';

const root = path.join(import.meta.dirname, '..');
/** `at`: demo time in ms. `key`: pressed at that time. */
const SHOTS = [
  { name: 'overview', width: 1200, height: 720, at: 13_000 },
  { name: 'panel', width: 1200, height: 720, at: 7_000, key: 'n' },
  { name: 'narrow', width: 390, height: 844, at: 7_000 },
  { name: 'busy', width: 1200, height: 720, at: 7_000, cooks: 20 },
];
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

try {
  const shots = SHOTS.filter((shot) => !only || only.includes(shot.name));
  await inPairs(shots, async (shot) => {
    const { png, draws, errors } = await shoot(browser, site.url, shot);
    const file = path.join(out, `${shot.name}.png`);
    writeFileSync(file, png);
    console.log(`${path.relative(process.cwd(), file)}  ${draws} draw calls`);
    for (const error of errors) {
      console.error(`${shot.name}: ${error}`);
      process.exitCode = 1;
    }
  });
} finally {
  await browser.close();
  site.close();
}
