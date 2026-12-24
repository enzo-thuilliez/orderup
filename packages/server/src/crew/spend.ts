import type { CrewEvent } from 'orderup-shared';
import { localDay, type Repository } from '../persistence/index.js';

export type SpendEvent = Extract<CrewEvent, { type: 'crew.spend' }>;

/** What the crew spent, today and since the first run. Observed sessions are not in it. */
export class CrewSpend {
  readonly #listeners = new Set<(event: SpendEvent) => void>();

  constructor(
    private readonly repository: Repository,
    private readonly now: () => number = Date.now,
  ) {}

  snapshot(): SpendEvent {
    const day = localDay(this.now());
    return {
      type: 'crew.spend',
      day,
      today: this.repository.usageTotalForDay(day),
      total: this.repository.usageTotalEver(),
    };
  }

  onChange(listener: (event: SpendEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** A run just reported its usage, already in the database. */
  changed(): void {
    if (!this.#listeners.size) return;
    const event = this.snapshot();
    for (const listener of this.#listeners) listener(event);
  }
}
