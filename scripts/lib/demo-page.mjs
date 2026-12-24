// Shared by the scripts that look at the ?demo kitchen in a headless browser.
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

/** Chromium that Claude Code cloud sessions ship, whatever Playwright version the repo uses. */
const CLOUD_CHROMIUM = '/opt/pw-browsers/chromium';

/** Software WebGL, so machines without a GPU draw the same frames as the others. */
export const SOFTWARE_GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

/** The cloud Chromium when Playwright's own is not installed, else undefined. */
export function cloudChromium() {
  return !existsSync(chromium.executablePath()) && existsSync(CLOUD_CHROMIUM)
    ? CLOUD_CHROMIUM
    : undefined;
}

export function launchChromium() {
  return chromium.launch({ args: SOFTWARE_GL, executablePath: cloudChromium() });
}

/**
 * A page whose time only moves with `page.clock.runFor()`, one drawn frame per `frameMs`, so
 * pictures don't depend on how fast this machine renders (ADR-014).
 */
export async function newDemoPage(browser, { width, height, frameMs, reducedMotion }) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
    reducedMotion: reducedMotion ?? 'no-preference',
  });
  // Fakes Date, timers, performance.now and requestAnimationFrame from the first script on.
  // Paused before the page loads: page time then never moves with the real time spent loading
  // or taking screenshots.
  const start = new Date('2026-01-01T12:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 1000));
  // The fake clock ticks rAF every 16 ms; software WebGL would then render frames nobody keeps.
  // Draw exactly once per `frameMs` instead (setTimeout is the fake one).
  // CSS animations and transitions (bell, bubbles) run on the real compositor clock, so
  // each one is paused when first seen and driven from fake time on every frame.
  await page.addInitScript((ms) => {
    const born = new WeakMap();
    const syncCss = () => {
      const now = performance.now();
      for (const anim of globalThis.document.getAnimations()) {
        if (!born.has(anim)) {
          born.set(anim, now);
          anim.pause();
        }
        anim.currentTime = now - born.get(anim);
      }
    };
    globalThis.requestAnimationFrame = (cb) =>
      setTimeout(() => {
        syncCss();
        cb(performance.now());
        syncCss();
      }, ms);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  }, frameMs);
  return page;
}

/** Opens the kitchen and waits for its models, which load in real time. */
export async function openKitchen(page, url) {
  await page.goto(url);
  await page.locator('#loading').waitFor({ state: 'detached' });
}

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.jpg': 'image/jpeg',
};

/** Serves a built kitchen on 127.0.0.1, without the OrderUp server. */
export async function serveDir(dir) {
  const root = path.resolve(dir);
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
    if (!file.startsWith(root + path.sep) || !existsSync(file)) return res.writeHead(404).end();
    const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
    res.writeHead(200, { 'content-type': type }).end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}
