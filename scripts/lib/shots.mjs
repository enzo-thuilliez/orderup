// One picture of the ?demo kitchen at a given demo time, with what the page said about it.
import { newDemoPage, openKitchen } from './demo-page.mjs';

/** The kitchen moves at most 250 ms per frame (main.ts): longer steps would lose time. */
const FRAME_MS = 200;
/** After a key press, for the camera to settle. */
const SETTLE_MS = 2_000;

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
  await prepare?.(page);
  await openKitchen(page, `${url}?demo${cooks ? `=${cooks}` : ''}&fps&quality=${quality}`);
  await page.clock.runFor(at);
  if (key) {
    await page.keyboard.press(key);
    await page.clock.runFor(SETTLE_MS);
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
