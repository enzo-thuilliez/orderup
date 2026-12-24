/** What the boards on the walls say (ADR-017 point 6). Pure. */
import type {
  CardStatus,
  CrewRunStatus,
  ReportCard,
  TicketRef,
  TicketSourceStatus,
} from 'orderup-shared';
import type { PullsMessage, TicketsMessage } from '../net/store';
import type { KitchenId } from './kitchens';
import type { Point } from './layout';

export interface BoardItem {
  /** `#12`, or what stands for it. */
  label: string;
  title: string;
  tags: readonly string[];
  /** How its checks, or the chef's run, went. The tags say it too: colour is never alone. */
  tone: 'good' | 'bad' | 'busy' | null;
  /** On GitHub, `https:` only, or null. */
  url: string | null;
  /** The report card to open instead of a page. */
  cardId?: string;
  /** The issue, to hand to the head chef. */
  ticket?: TicketRef;
}

export type BoardName = 'issues' | 'pulls' | 'reports';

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
export function issueBoard(
  tickets: TicketsMessage | null,
  kitchen: KitchenId | undefined,
  cards: ReadonlyMap<string, ReportCard> | null = null,
): Board {
  const taken = new Map<string, ReportCard>();
  // An issue can be given again: the latest card is the one that counts.
  for (const card of [...(cards?.values() ?? [])].sort((a, b) => a.createdAt - b.createdAt)) {
    if (card.ticket) taken.set(ticketKey(card.ticket), card);
  }
  return boardOf('Issues', 'No open issue.', tickets, kitchen, (source) =>
    source.tickets.map((t) => {
      const card = taken.get(ticketKey(t));
      return {
        label: `#${t.number}`,
        title: t.title,
        tags: card ? [`chef: ${CARD_STATUS[card.status]}`, ...t.labels] : t.labels,
        tone: card ? cardTone(card) : null,
        url: webUrl(t.url),
        ticket: { repo: t.repo, number: t.number },
        // Approved, and the issue is still open: the chef can have it again.
        cardId: card?.status === 'approved' ? undefined : card?.id,
      };
    }),
  );
}

function ticketKey({ repo, number }: TicketRef): string {
  return `${repo.toLowerCase()}#${number}`;
}

export function pullBoard(pulls: PullsMessage | null, kitchen: KitchenId | undefined): Board {
  return boardOf('Pull requests', 'No open pull request.', pulls, kitchen, (source) =>
    source.pulls.map((p) => ({
      label: `#${p.number}`,
      title: p.title,
      tags: [
        p.draft ? 'draft' : null,
        p.ci && `checks ${p.ci}`,
        p.review && REVIEWS[p.review],
        p.branch,
      ].filter((tag): tag is string => Boolean(tag)),
      tone: p.ci && TONES[p.ci],
      url: webUrl(p.url),
    })),
  );
}

const REVIEWS = {
  approved: 'approved',
  'changes-requested': 'changes requested',
  required: 'needs a review',
} as const;
const TONES = { passing: 'good', failing: 'bad', running: 'busy' } as const;

function boardOf<M extends TicketsMessage | PullsMessage>(
  title: string,
  empty: string,
  source: M | null,
  kitchen: KitchenId | undefined,
  read: (source: M) => BoardItem[],
): Board {
  if (!source) return { title, items: [], note: WITHOUT_CREW };
  if (kitchen !== undefined && kitchen !== source.repoId) {
    return { title, items: [], note: 'The crew works in another repo: look in its kitchen.' };
  }
  const items = read(source);
  return { title, items, note: boardNote(source, items.length ? null : empty) };
}

/** The head chef's reports (ADR-016 point 5). The crew has one repo: so do its cards. */
export function reportBoard(
  cards: ReadonlyMap<string, ReportCard> | null,
  crewKitchen: KitchenId | undefined,
  kitchen: KitchenId | undefined,
): Board {
  const title = 'Reports';
  if (!cards) return { title, items: [], note: 'Reports of the crew hang here: orderup --crew.' };
  if (kitchen !== undefined && kitchen !== crewKitchen) {
    return { title, items: [], note: 'The crew works in another repo: look in its kitchen.' };
  }
  const items = [...cards.values()]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((card) => ({
      label: card.ticket ? `#${card.ticket.number}` : 'Order',
      title: cardTitle(card),
      tags: cardTags(card),
      tone: cardTone(card),
      url: null,
      cardId: card.id,
    }));
  return { title, items, note: items.length ? null : 'No report yet. Give the chef an order.' };
}

const CARD_STATUS: Record<CardStatus, string> = {
  cooking: 'cooking',
  ready: 'order up!',
  read: 'read',
  approved: 'approved',
  'sent-back': 'sent back',
};

const RUN_TROUBLE: Partial<Record<CrewRunStatus, string>> = {
  error: 'the run failed',
  stopped: 'stopped',
  usage_cap_reached: 'daily budget reached',
};

export function cardTitle(card: ReportCard): string {
  if (card.report) return card.report.summary;
  return card.malformed ? `${cardWork(card)}: no proper report` : cardWork(card);
}

/** What the chef was asked. */
export function cardWork(card: ReportCard): string {
  return card.ticket ? `Issue #${card.ticket.number}` : 'Your order';
}

export function cardTags(card: ReportCard): string[] {
  const trouble = card.status === 'cooking' ? null : card.runStatus && RUN_TROUBLE[card.runStatus];
  return [
    CARD_STATUS[card.status],
    card.report?.unmerged.length ? 'needs you' : null,
    trouble,
    ...(card.report?.stations ?? []),
  ].filter((tag): tag is string => Boolean(tag));
}

function cardTone(card: ReportCard): BoardItem['tone'] {
  if (card.status === 'approved') return 'good';
  if (card.status === 'cooking') return null;
  const trouble = card.malformed || (card.runStatus && RUN_TROUBLE[card.runStatus]);
  if (trouble || card.report?.unmerged.length) return 'bad';
  return card.status === 'ready' ? 'busy' : null;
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
