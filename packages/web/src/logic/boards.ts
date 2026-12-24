/** What the boards on the walls say (ADR-017 point 6). Pure. */
import type { TicketSourceStatus } from 'orderup-shared';
import type { TicketsMessage } from '../net/store';
import type { KitchenId } from './kitchens';
import type { Point } from './layout';

export interface BoardItem {
  number: number;
  title: string;
  tags: readonly string[];
  /** On GitHub, `https:` only, or null. */
  url: string | null;
}

export interface Board {
  title: string;
  items: readonly BoardItem[];
  /** Why the list is empty, or not up to date. */
  note: string | null;
}

const WITHOUT_CREW =
  'OrderUp only talks to GitHub with its crew on. Start it with orderup --crew to see your repo here.';

/** Why a board has nothing to show, or nothing fresh. */
export function boardNote(
  source: { status: TicketSourceStatus; message: string | null; updatedAt: number | null },
  empty: string | null,
): string | null {
  switch (source.status) {
    case 'gh-missing':
      return 'Install the GitHub CLI (gh) to see your repo here.';
    case 'unauthenticated':
      return 'Run gh auth login to see your repo here.';
    case 'error':
      return `Couldn't read GitHub${source.message ? `: ${source.message}` : ''}.`;
    case 'ok':
      return source.updatedAt === null ? 'Asking GitHub…' : empty;
  }
}

/** `kitchen` undefined: the demo, where every repo shares one kitchen. */
export function issueBoard(tickets: TicketsMessage | null, kitchen: KitchenId | undefined): Board {
  const title = 'Issues';
  if (!tickets) return { title, items: [], note: WITHOUT_CREW };
  if (kitchen !== undefined && kitchen !== tickets.repoId) {
    return { title, items: [], note: 'The crew works in another repo: its issues are there.' };
  }
  const items = tickets.tickets.map((t) => ({
    number: t.number,
    title: t.title,
    tags: t.labels,
    url: webUrl(t.url),
  }));
  return { title, items, note: boardNote(tickets, items.length ? null : 'No open issue.') };
}

/** The address becomes a link: never anything but a web page. */
export function webUrl(url: string): string | null {
  return URL.canParse(url) && new URL(url).protocol === 'https:' ? url : null;
}

/** Whether someone at `at`, looking towards `ahead`, is reading a board hung at `board`. */
export function isReading(at: Point, ahead: Point, board: Point): boolean {
  const look = { x: ahead.x - at.x, z: ahead.z - at.z };
  const to = { x: board.x - at.x, z: board.z - at.z };
  const away = Math.hypot(to.x, to.z);
  return away < 3 && look.x * to.x + look.z * to.z > 0.8 * Math.hypot(look.x, look.z) * away;
}

/** Splits a title over at most `max` lines, cutting the last one short. */
export function wrap(text: string, fits: (line: string) => boolean, max: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  while (words.length > 0) {
    let line = words.shift()!;
    while (words.length > 0 && fits(`${line} ${words[0]}`)) line += ` ${words.shift()}`;
    if (!fits(line) || (words.length > 0 && lines.length === max - 1)) {
      line = [line, ...words].join(' ');
      while (line.length > 1 && !fits(`${line}…`)) line = line.slice(0, -1);
      return [...lines, `${line.trimEnd()}…`];
    }
    lines.push(line);
  }
  return lines;
}
