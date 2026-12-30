/** Finds a command from a few letters. Pure: `ui/commandMenu.tsx` draws the list. */

export interface Findable {
  title: string;
  /** Other words that lead here: `sound` for the settings. */
  words?: string;
}

/** Below a title that has the letters: found by its other words only. */
const WORDS_PENALTY = 40;

/**
 * How well `text` answers `query`, or null when the letters are not all there in that order.
 * Letters at the start of a word and next to each other count more; long texts a little less.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = fold(query);
  if (!q) return 0;
  const t = fold(text);
  const at = t.indexOf(q);
  if (at >= 0) return 100 + (isStart(t, at) ? 50 : 0) + (at === 0 ? 30 : 0) - t.length * 0.1;
  let best: number | null = null;
  // The first letter can be in several places: the best start wins.
  for (let start = t.indexOf(q[0]!); start >= 0; start = t.indexOf(q[0]!, start + 1)) {
    const score = scoreFrom(q, t, start);
    if (score !== null && (best === null || score > best)) best = score;
  }
  return best === null ? null : best - t.length * 0.1;
}

function scoreFrom(q: string, t: string, start: number): number | null {
  let score = 0;
  let at = start;
  let last = start - 1;
  for (const letter of q) {
    if (letter === ' ') continue;
    // A letter that starts a word is more likely the one meant.
    let found = t.indexOf(letter, at);
    if (found < 0) return null;
    if (found !== last + 1) {
      for (let i = found; i >= 0; i = t.indexOf(letter, i + 1)) {
        if (!isStart(t, i)) continue;
        found = i;
        break;
      }
    }
    score += isStart(t, found) ? 10 : found === last + 1 ? 8 : 1;
    if (found !== last + 1) score -= Math.min(5, found - last - 1) * 0.5;
    last = found;
    at = found + 1;
  }
  // Letters scattered over the text are a coincidence.
  return score >= q.replaceAll(' ', '').length * 3 ? score : null;
}

const isStart = (text: string, at: number) => at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]!);

const fold = (text: string) => text.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** Best answer first; equal ones, and everything when nothing is typed, stay in their order. */
export function rankCommands<T extends Findable>(query: string, commands: readonly T[]): T[] {
  if (!query.trim()) return [...commands];
  return commands
    .map((command, i) => {
      const title = fuzzyScore(query, command.title);
      const words = command.words ? fuzzyScore(query, command.words) : null;
      const score = Math.max(
        title ?? -Infinity,
        words === null ? -Infinity : words - WORDS_PENALTY,
      );
      return { command, i, score };
    })
    .filter(({ score }) => score > -Infinity)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ command }) => command);
}
