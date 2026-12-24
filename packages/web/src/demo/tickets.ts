import type { PullRequest, ReportCard } from 'orderup-shared';
import { localDay } from '../logic/sidebar';
import type {
  CardsMessage,
  LimitsMessage,
  PullsMessage,
  SpendMessage,
  TicketsMessage,
} from '../net/store';

const ISSUES: readonly [number, string, string[]][] = [
  [48, 'The soup is too salty after a resume', ['bug']],
  [47, 'Add a dessert menu', ['feature', 'menu']],
  [45, 'Oven timer drifts by a minute a day', ['bug', 'oven']],
  [42, 'Explain how to season a new pan', ['docs']],
  [39, 'Faster vegetable prep on busy nights', ['performance']],
  [31, 'Print the wine list', ['feature']],
];

/** A made-up list for the demo. No links: these issues don't exist. */
export function demoTickets(): TicketsMessage {
  return {
    type: 'crew.tickets',
    repoId: null,
    tickets: ISSUES.map(([number, title, labels]) => ({
      repo: 'demo/kitchen',
      number,
      title,
      labels,
      url: '',
    })),
    status: 'ok',
    message: null,
    updatedAt: 0,
  };
}

const PULLS: readonly Pick<
  PullRequest,
  'number' | 'title' | 'branch' | 'draft' | 'review' | 'ci'
>[] = [
  {
    number: 50,
    title: 'Less salt after a resume',
    branch: 'fix/48-salt',
    draft: false,
    review: 'approved',
    ci: 'passing',
  },
  {
    number: 49,
    title: 'Dessert menu',
    branch: 'feat/47-dessert',
    draft: false,
    review: 'required',
    ci: 'running',
  },
  {
    number: 46,
    title: 'Rewire the oven timer',
    branch: 'fix/45-oven',
    draft: true,
    review: null,
    ci: 'failing',
  },
];

export function demoPulls(): PullsMessage {
  return {
    type: 'crew.pulls',
    repoId: null,
    pulls: PULLS.map((pull) => ({ repo: 'demo/kitchen', ...pull, url: '' })),
    status: 'ok',
    message: null,
    updatedAt: 0,
  };
}

function demoCard(
  number: number,
  status: ReportCard['status'],
  report: { stations: ('hot' | 'pastry' | 'commis')[]; summary: string; files: string[] } | null,
): ReportCard {
  const taskId = `demo-${number}`;
  const ticket = { repo: 'demo/kitchen', number };
  return {
    id: taskId,
    taskId,
    ticket,
    status,
    runStatus: report ? 'success' : null,
    createdAt: 0,
    updatedAt: number,
    malformed: false,
    report: report && {
      schema: 1,
      taskId,
      ticket,
      stations: report.stations,
      summary: report.summary,
      prUrl: null,
      filesChanged: report.files,
      unmerged: [],
    },
  };
}

export function demoCards(): Extract<CardsMessage, { type: 'crew.cards' }> {
  return {
    type: 'crew.cards',
    cards: [
      demoCard(48, 'ready', {
        stations: ['hot', 'commis'],
        summary: 'The soup takes one spoon of salt again after a resume. Tests added.',
        files: ['src/soup.ts', 'test/soup.test.ts'],
      }),
      demoCard(47, 'cooking', null),
      demoCard(42, 'approved', {
        stations: ['pastry'],
        summary: 'The guide says how to season a new pan.',
        files: ['docs/pans.md'],
      }),
    ],
  };
}

export function demoSpend(now: number): SpendMessage {
  const tokens = { input: 41_000, output: 63_000, cacheRead: 1_900_000, cacheWrite: 210_000 };
  return {
    type: 'crew.spend',
    day: localDay(now),
    today: { costUsd: 3.42, tokens },
    total: { costUsd: 58.1, tokens: { ...tokens, cacheRead: 31_000_000 } },
  };
}

export function demoLimits(now: number): LimitsMessage {
  const hours = (n: number) => now + n * 3_600_000;
  return {
    type: 'crew.limits',
    limits: {
      fiveHour: { usedPct: 42, resetsAt: hours(2) },
      week: { usedPct: 63, resetsAt: hours(70) },
      models: [],
    },
  };
}
