/**
 * Every cook as plain text, on the right (`L`), with what the crew spent and the plan limits. The
 * kitchen is a canvas, which says nothing to a screen reader: folded, the list is still there for it.
 */
import type { PlanLimits, SessionView } from 'orderup-shared';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { displayName, failureText, formatTokens, shortTarget, totalTokens } from '../logic/cook';
import { formatUsd, limitBars, sidebarOrder, spendText, spentToday } from '../logic/sidebar';
import type { SpendMessage } from '../net/store';
import './cookList.css';

const STATE_TEXT: Record<SessionView['state'], string> = {
  working: 'cooking',
  waiting: 'needs you',
  done: 'finished its turn',
  idle: 'on a break',
};

/** `cooking, Edit src/a.ts, 2 helpers`. */
export function cookLine(s: SessionView): string {
  const parts = [s.failure ? `stopped, ${failureText(s.failure)}` : STATE_TEXT[s.state]];
  if (s.activity) {
    const { tool, target } = s.activity;
    parts.push(target ? `${tool} ${shortTarget(target)}` : tool);
  }
  const helpers = s.subagents.length;
  if (helpers) parts.push(`${helpers} helper${helpers === 1 ? '' : 's'}`);
  return parts.join(', ');
}

export function CookList(props: {
  sessions: ReadonlyMap<string, SessionView>;
  spend: SpendMessage | null;
  limits: PlanLimits | null;
  now: number;
  open: boolean;
  /** Something else is on that side: out of sight, unless the keyboard is in it. */
  covered: boolean;
  /** Changes when the list should take the focus. */
  focusRequest: number;
  onToggle: () => void;
  onPick: (id: string) => void;
}) {
  const { sessions, spend, open, covered, now } = props;
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (props.focusRequest) list.current?.querySelector('button')?.focus();
  }, [props.focusRequest]);
  const today = spend && spentToday(spend, now);
  const bars = limitBars(props.limits, now);
  return (
    <section class="cook-list" aria-label="Cooks" data-covered={covered || undefined}>
      <button type="button" class="cook-list-toggle" aria-expanded={open} onClick={props.onToggle}>
        Cooks · {sessions.size}
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      <div class="cook-list-body" data-folded={!open || undefined}>
        <ul ref={list}>
          {sidebarOrder(sessions.values()).map((s) => (
            <li key={s.sessionId}>
              <button
                type="button"
                data-state={s.failure ? 'waiting' : s.state}
                onClick={() => props.onPick(s.sessionId)}
              >
                <span class="cook-list-name">{displayName(s)}</span>
                <span class="cook-list-tokens">
                  {s.costUsd !== undefined && `${formatUsd(s.costUsd)} · `}
                  {formatTokens(totalTokens(s.tokens))}
                </span>
                <span class="cook-list-line">{cookLine(s)}</span>
              </button>
            </li>
          ))}
        </ul>
        {spend && (
          <dl title="What the crew's tokens would cost on the API">
            <dt>Crew today</dt>
            <dd>{today ? spendText(today) : '$0.00'}</dd>
            <dt>All time</dt>
            <dd>{spendText(spend.total)}</dd>
          </dl>
        )}
        {bars.length > 0 && (
          <div class="limits">
            <h2>Claude plan</h2>
            {bars.map((bar) => (
              <div key={bar.name} data-high={bar.usedPct >= 90 || undefined}>
                <span>{bar.name}</span>
                <span>{bar.usedPct}%</span>
                <div class="limit-bar" aria-hidden="true">
                  <div style={{ width: `${bar.usedPct}%` }} />
                </div>
                {bar.resets && <small>{bar.resets}</small>}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
