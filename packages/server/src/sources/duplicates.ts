import { createHash } from 'node:crypto';

/** Long enough for two hooks started together on a busy machine. */
const WINDOW_MS = 5_000;

/**
 * Spots a hook payload that arrives twice: with both the plugin and the hooks in settings.json,
 * Claude Code sends every event through each. Keeps hashes only, for a few seconds.
 */
export class RecentPayloads {
  readonly #seen = new Map<string, number>();

  has(payload: unknown, now = Date.now()): boolean {
    for (const [hash, at] of this.#seen) {
      if (now - at < WINDOW_MS) break; // oldest first
      this.#seen.delete(hash);
    }
    const hash = createHash('sha1')
      .update(JSON.stringify(payload) ?? '')
      .digest('base64');
    if (this.#seen.has(hash)) return true;
    this.#seen.set(hash, now);
    return false;
  }
}
