/**
 * Every cook as plain text. The kitchen is a canvas, which says nothing to a screen reader. Out of
 * sight until the keyboard is in it (`L`).
 */
import type { SessionView } from 'orderup-shared';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { displayName, failureText, shortTarget } from '../logic/cook';
import './cookList.css';

const STATE_TEXT: Record<SessionView['state'], string> = {
  working: 'cooking',
  waiting: 'needs you',
  done: 'finished its turn',
  idle: 'on a break',
};

/** `orderup: cooking, Edit src/a.ts, 2 helpers`. */
export function cookLine(s: SessionView): string {
  const parts = [s.failure ? `stopped, ${failureText(s.failure)}` : STATE_TEXT[s.state]];
  if (s.activity) {
    const { tool, target } = s.activity;
    parts.push(target ? `${tool} ${shortTarget(target)}` : tool);
  }
  const helpers = s.subagents.length;
  if (helpers) parts.push(`${helpers} helper${helpers === 1 ? '' : 's'}`);
  return `${displayName(s)}: ${parts.join(', ')}`;
}

export function CookList(props: {
  sessions: ReadonlyMap<string, SessionView>;
  /** Changes when the list should take the focus. */
  focusRequest: number;
  onPick: (id: string) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (props.focusRequest) list.current?.querySelector('button')?.focus();
  }, [props.focusRequest]);
  return (
    <section class="cook-list" aria-label="Cooks">
      <ul ref={list}>
        {[...props.sessions.values()].map((s) => (
          <li key={s.sessionId}>
            <button type="button" onClick={() => props.onPick(s.sessionId)}>
              {cookLine(s)}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
