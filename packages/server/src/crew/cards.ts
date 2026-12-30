import type { CardStatus, CrewEvent, ReportCard } from 'orderup-shared';
import type { Repository } from '../persistence/index.js';
import { readReport } from './report.js';
import type { RunnerEvent } from './runner.js';

/** Cards sent to a page when it connects, newest first. Older ones stay in the database. */
const MAX_CARDS = 100;

export type CardEvent = Extract<CrewEvent, { type: 'crew.card.created' | 'crew.card.updated' }>;

/** What the user may do with a card, by status. A card that is cooking belongs to the chef. */
const OPEN_FOR_DECISION: readonly CardStatus[] = ['ready', 'read'];

/**
 * The report whiteboard (#31, ADR-016 point 5): one card per task, moved by the runner's events and
 * by the user's decisions, stored in sqlite and announced to every page.
 */
export class ReportCards {
  readonly #listeners = new Set<(event: CardEvent) => void>();
  /** Active runs: `run.ended` does not say which task it was. */
  readonly #tasks = new Map<string, Extract<RunnerEvent, { type: 'run.started' }>>();

  constructor(private readonly repository: Repository) {}

  recent(): ReportCard[] {
    return this.repository.recentCards(MAX_CARDS);
  }

  get(cardId: string): ReportCard | undefined {
    return this.repository.getCard(cardId);
  }

  subscribe(listener: (event: CardEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  onRunnerEvent(event: RunnerEvent): void {
    if (event.type === 'run.started') {
      this.#tasks.set(event.runId, event);
      if (event.trigger === 'assign') {
        this.repository.createCard({ taskId: event.taskId, ticket: event.ticket });
        this.#announce('crew.card.created', event.taskId);
      }
    } else if (event.type === 'run.ended') {
      const run = this.#tasks.get(event.runId);
      this.#tasks.delete(event.runId);
      if (run) this.#runEnded(run, event);
    }
  }

  /** The user opened it. Only a `ready` card changes: opening it again is not news. */
  read(cardId: string): 'ok' | 'unknown_card' {
    const card = this.get(cardId);
    if (!card) return 'unknown_card';
    if (card.status === 'ready') this.#move(cardId, 'read', 'user');
    return 'ok';
  }

  /** Records the decision only: it starts no run, merges nothing and deletes no branch. */
  approve(cardId: string): 'ok' | 'unknown_card' | 'invalid_card_status' {
    const allowed = this.decidable(cardId);
    if (allowed === 'ok') this.#move(cardId, 'approved', 'user');
    return allowed;
  }

  /** The chef started again on this card, with the user's comment. */
  sentBack(cardId: string, comment: string): void {
    this.repository.moveCard(cardId, 'sent-back', { actor: 'user', comment });
    this.#move(cardId, 'cooking', 'chef');
  }

  decidable(cardId: string): 'ok' | 'unknown_card' | 'invalid_card_status' {
    const card = this.get(cardId);
    if (!card) return 'unknown_card';
    return OPEN_FOR_DECISION.includes(card.status) ? 'ok' : 'invalid_card_status';
  }

  #runEnded(
    { taskId, trigger, ticket }: Extract<RunnerEvent, { type: 'run.started' }>,
    { status, resultText }: Extract<RunnerEvent, { type: 'run.ended' }>,
  ): void {
    const text = resultText ?? '';
    const result = readReport(text, taskId);
    let created = false;
    if (trigger === 'talk') {
      // Conversation, unless the chef reports on a task. It may well show some other JSON.
      if (result.kind === 'none' || !text.includes('"taskId"')) return;
      this.repository.createCard({ taskId, ticket });
      created = true;
    }
    if (result.kind === 'report') this.repository.setCardReport(taskId, result.report);
    // A run cut short has said nothing yet: the card keeps what it had.
    else if (status === 'success' || text !== '') this.repository.setCardRawText(taskId, text);
    this.repository.moveCard(taskId, 'ready', { actor: 'chef', runStatus: status });
    this.#announce(created ? 'crew.card.created' : 'crew.card.updated', taskId);
  }

  #move(cardId: string, status: CardStatus, actor: 'user' | 'chef'): void {
    this.repository.moveCard(cardId, status, { actor });
    this.#announce('crew.card.updated', cardId);
  }

  #announce(type: CardEvent['type'], cardId: string): void {
    const card = this.get(cardId);
    if (!card) return;
    for (const listener of this.#listeners) listener({ type, card });
  }
}
