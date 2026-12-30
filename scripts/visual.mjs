// Checks what the kitchen draws: npm run test:visual. Needs a built packages/web/dist.
// - The 3D scene, without any text on top, against the pictures in test/visual. Text would tie
//   them to the fonts of one machine.
// - The interface by its layout: labels on screen, panel open, nothing in the console.
// - A ceiling on draw calls.
// After a change you meant: npm run test:visual -- --update, look at the pictures, commit them.
// Pictures that differ go to dist/visual: what was drawn, and the difference in red.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';
import { launchChromium, serveDir } from './lib/demo-page.mjs';
import { inPairs, shoot } from './lib/shots.mjs';

const root = path.join(import.meta.dirname, '..');
const baselines = path.join(root, 'test/visual');
const out = path.join(root, 'dist/visual');

const wide = { width: 800, height: 450 };
const SHOTS = [
  // 7 s: cooks at work, one ringing the bell, one plating up. 13 s: coffee breaks.
  { name: 'service', ...wide, at: 7_000, maxDraws: 100 },
  { name: 'break', ...wide, at: 13_000, maxDraws: 100 },
  { name: 'panel', ...wide, at: 5_200, key: 'n', maxDraws: 100, panel: true },
  { name: 'narrow', width: 320, height: 640, at: 7_000, maxDraws: 100 },
  { name: 'still', ...wide, at: 7_000, reducedMotion: 'reduce', maxDraws: 100 },
  { name: 'busy', ...wide, at: 7_000, cooks: 20, maxDraws: 220 },
];
/** A pixel differs when a channel moves by more than this (0-255): drivers round differently. */
const CHANNEL_TOLERANCE = 32;
/** Share of pixels allowed to differ. */
const MAX_DIFFERENT = 0.001;

const { values: opts } = parseArgs({ options: { update: { type: 'boolean', default: false } } });
const dist = path.join(root, 'packages/web/dist');
if (!existsSync(path.join(dist, 'index.html'))) throw new Error('run npm run build first.');
mkdirSync(opts.update ? baselines : out, { recursive: true });

/** Layout checks, then hide the interface: only the scene is compared by pixels. */
async function inspect(page, errors, shot) {
  const found = await page.evaluate(() => {
    const { document, innerWidth, innerHeight } = globalThis;
    const box = (e) => e.getBoundingClientRect();
    // Labels slide to their place: look at where they end up.
    for (const a of document.getAnimations()) {
      const inLabel = a.effect?.target?.closest('.cook-label');
      if (inLabel && a.effect.getComputedTiming().endTime !== Infinity) a.finish();
    }
    // A label has no size of its own: what shows depends on the room around it (logic/labels.ts).
    const shown = { full: '.flag', name: '.tag', dot: '.label-dot' };
    const labels = [...document.querySelectorAll('.cook-label')]
      .map((e) => shown[e.dataset.level] && e.querySelector(shown[e.dataset.level]))
      .filter((e) => e && box(e).width > 0);
    const full = labels.filter((e) => !e.matches('.label-dot')).map(box);
    const slack = 3; // stamps are a little askew
    const touching = full.filter((a, i) =>
      full.some(
        (b, j) =>
          j > i &&
          a.left < b.right - slack &&
          b.left < a.right - slack &&
          a.top < b.bottom - slack &&
          b.top < a.bottom - slack,
      ),
    );
    const off = labels.filter((e) => {
      const { left, right, top, bottom } = box(e);
      return left < 0 || top < 0 || right > innerWidth || bottom > innerHeight;
    });
    const panel = document.querySelector('.panel');
    return {
      labels: labels.length,
      touching: touching.length,
      off: off.length,
      panel: box(panel).width > 0,
    };
  });
  if (found.labels === 0) errors.push('no cook label on screen');
  if (found.touching > 0) errors.push(`${found.touching} cook labels on top of another`);
  if (!shot.panel && found.off > 0) errors.push(`${found.off} cook labels off screen`);
  if (found.panel !== Boolean(shot.panel)) errors.push(`panel open: ${found.panel}`);
  await page.addStyleTag({
    content: '#overlay, #overlay *, .labels, .labels * { visibility: hidden !important; }',
  });
}

/** The tickets on the rail are drawn on a canvas: keep the paper, drop the words. */
async function withoutTicketText(page) {
  await page.addInitScript(() => {
    globalThis.CanvasRenderingContext2D.prototype.fillText = () => {};
  });
}

/** Share of different pixels, and a picture of them in red over the dimmed baseline. */
function compare(expected, actual) {
  const { width, height } = expected;
  if (actual.width !== width || actual.height !== height) return { share: 1, diff: actual };
  const diff = new PNG({ width, height });
  let different = 0;
  for (let i = 0; i < expected.data.length; i += 4) {
    let delta = 0;
    for (let c = 0; c < 3; c++) {
      delta = Math.max(delta, Math.abs(expected.data[i + c] - actual.data[i + c]));
      diff.data[i + c] = expected.data[i + c] / 3;
    }
    diff.data[i + 3] = 255;
    if (delta > CHANNEL_TOLERANCE) {
      different++;
      diff.data[i] = 255;
    }
  }
  return { share: different / (width * height), diff };
}

const site = await serveDir(dist);
const browser = await launchChromium();
const failures = [];
try {
  await inPairs(SHOTS, async (shot) => {
    const { name, maxDraws } = shot;
    const { png, draws, errors } = await shoot(browser, site.url, shot, {
      prepare: withoutTicketText,
      inspect: (page, list) => inspect(page, list, shot),
    });
    if (!(draws <= maxDraws)) errors.push(`${draws} draw calls, ${maxDraws} allowed`);
    const file = path.join(baselines, `${name}.png`);
    let result = `${draws} draw calls`;
    if (opts.update) {
      writeFileSync(file, png);
    } else if (!existsSync(file)) {
      errors.push('no picture in test/visual: run with --update');
    } else {
      const { share, diff } = compare(PNG.sync.read(readFileSync(file)), PNG.sync.read(png));
      result += `, ${(share * 100).toFixed(3)}% of pixels differ`;
      if (share > MAX_DIFFERENT) {
        errors.push(`the scene changed: ${(share * 100).toFixed(3)}% of pixels differ`);
        writeFileSync(path.join(out, `${name}.png`), png);
        writeFileSync(path.join(out, `${name}-diff.png`), PNG.sync.write(diff));
      }
    }
    console.log(`${errors.length ? 'FAIL' : 'ok  '} ${name}: ${result}`);
    failures.push(...errors.map((error) => `${name}: ${error}`));
  });
} finally {
  await browser.close();
  site.close();
}
if (failures.length) {
  // `::error::` shows on the PR when this runs in GitHub Actions.
  for (const f of failures) console.error(process.env.GITHUB_ACTIONS ? `::error::${f}` : f);
  console.error('Meant to change the picture? npm run test:visual -- --update');
  process.exitCode = 1;
}
