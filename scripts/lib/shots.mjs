// One picture of the ?demo kitchen at a given demo time, with what the page said about it.
import { newDemoPage, openKitchen } from './demo-page.mjs';

/** The kitchen moves at most 250 ms per frame (main.ts): longer steps would lose time. */
const FRAME_MS = 200;
/** After a key press, for the camera to settle. */
const SETTLE_MS = 2_000;
/** What is really drawn before the picture: enough for the shadows, redrawn 10 times a second. */
const DRAWN_MS = 1_000;

/**
 * Lets the kitchen run without drawing. Software WebGL draws slower than the fake clock runs, and
 * the picture would wait for every frame in the queue. three.js still counts its draw calls.
 */
async function canSkipDrawing(page) {
  await page.addInitScript(() => {
    const gl = globalThis.WebGL2RenderingContext.prototype;
    for (const name of [
      'drawArrays',
      'drawArraysInstanced',
      'drawElements',
      'drawElementsInstanced',
    ]) {
      const draw = gl[name];
      gl[name] = function (...args) {
        if (!globalThis.skipDrawing) draw.apply(this, args);
      };
    }
  });
}

/** Moves the clock by `ms`, drawing only the end. */
async function run(page, ms) {
  await page.evaluate(() => void (globalThis.skipDrawing = true));
  await page.clock.runFor(Math.max(0, ms - DRAWN_MS));
  await page.evaluate(() => void (globalThis.skipDrawing = false));
  await page.clock.runFor(Math.min(ms, DRAWN_MS));
}

/**
 * `shot`: `{ name, width, height, at, key?, cooks?, reducedMotion?, quality? }`, `at` in ms of demo
 * time. The quality is fixed: this machine's speed must not change the picture.
 * `prepare(page)` runs before the page loads, `inspect(page, errors)` before the picture is taken.
 */
export async function shoot(browser, url, shot, { prepare, inspect } = {}) {
  const { width, height, at, key, cooks, reducedMotion, quality = 'high' } = shot;
  const page = await newDemoPage(browser, { width, height, frameMs: FRAME_MS, reducedMotion });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await canSkipDrawing(page);
  await prepare?.(page);
  await openKitchen(page, `${url}?demo${cooks ? `=${cooks}` : ''}&fps&quality=${quality}`);
  await run(page, at);
  if (key) {
    await page.keyboard.press(key);
    await run(page, SETTLE_MS);
  }
  const perf = page.locator('.hud-perf');
  const draws = Number(/(\d+) draws/.exec(await perf.textContent())?.[1]);
  await perf.evaluate((e) => e.remove()); // its timings change on every run
  await inspect?.(page, errors);
  const png = await page.screenshot({ type: 'png' });
  await page.close();
  return { png, draws, errors };
}

/** Runs `job` on every item, two at a time: software WebGL keeps several cores busy. */
export async function inPairs(items, job) {
  const queue = [...items];
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) await job(item);
  };
  await Promise.all([worker(), worker()]);
}
