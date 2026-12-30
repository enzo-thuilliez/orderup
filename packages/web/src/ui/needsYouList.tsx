/**
 * Who waits for you, longest wait first: the red copy of the ticket, at the front of the rail. The
 * list of cooks leaves them out, so nobody is asked for twice.
 */
import type { WaitingCook } from '../logic/needsYou';
import { duration } from './panel';
import './needsYouList.css';

export function NeedsYouList(props: {
  cooks: readonly WaitingCook[];
  now: number;
  onPick: (id: string) => void;
}) {
  const { cooks, now, onPick } = props;
  if (!cooks.length) return null;
  return (
    <section class="needs-you slip slip-hang" aria-label="Needs you">
      <h2>
        Needs you <span>{cooks.length}</span>
        <span class="cap" aria-hidden="true" title="N: the next one">
          N
        </span>
      </h2>
      {cooks.length > 1 && (
        <span class="needs-you-more" aria-hidden="true">
          +{cooks.length - 1}
        </span>
      )}
      <ul data-dense={cooks.length > 2 || undefined}>
        {cooks.map((cook) => (
          <li key={cook.id}>
            <button
              type="button"
              title="Go to this cook (N for the next one)"
              onClick={() => onPick(cook.id)}
            >
              <span class="tape">{cook.name}</span>
              <span class="needs-you-time">{duration(now - cook.since)}</span>
              <span class="needs-you-why">{cook.problem ?? 'Asks you something'}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
