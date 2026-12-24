/** The "Needs you" list: waiting cooks, longest wait first. Click one to go to it. */
import type { WaitingCook } from '../logic/needsYou';
import { duration } from './panel';
import './needsYouList.css';

export function NeedsYouList(props: {
  cooks: readonly WaitingCook[];
  now: number;
  onPick: (id: string) => void;
}) {
  const { cooks, now, onPick } = props;
  return (
    <section class="needs-you" hidden={!cooks.length}>
      <h2>Needs you ({cooks.length})</h2>
      <ul>
        {cooks.map((cook) => (
          <li key={cook.id}>
            <button
              type="button"
              title="Go to this cook (N for the next one)"
              onClick={() => onPick(cook.id)}
            >
              <span>
                {cook.name}
                {cook.problem && <small>{cook.problem}</small>}
              </span>
              <span class="needs-you-time">{duration(now - cook.since)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
