import type { TicketsMessage } from '../net/store';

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
