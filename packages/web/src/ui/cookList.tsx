/**
 * Every cook as plain text, on the right (`L`): one long guest check, with what the crew spent and
 * the plan limits as the bill at its foot. The kitchen is a canvas, which says nothing to a screen
 * reader: folded, the list is still there for it.
 */
import type { PlanLimits, SessionView } from 'orderup-shared';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { displayName, failureText, formatTokens, shortTarget, totalTokens } from '../logic/cook';
import {
  formatUsd,
  limitBars,
  sidebarOrder,
  spendText,
  spentToday,
  type LimitBar,
} from '../logic/sidebar';
import type { SpendMessage } from '../net/store';
import { Icon, STATE_ICONS, toolIcon } from './icons';
import { useGlide, useSheet } from './motion';
import { duration } from './panel';
import './cookList.css';

const STATE_TEXT: Record<SessionView['state'], string> = {
  working: 'cooking',
  waiting: 'needs you',
  done: 'finished its turn',
  idle: 'on a break',
};
/** More cooks than this take one line each. */
const DENSE = 9;

/** `cooking, Edit src/a.ts, 2 helpers`. */
export function cookLine(s: SessionView): string {
  const parts = [s.failure ? `stopped, ${failureText(s.failure)}` : STATE_TEXT[s.state]];
  if (s.activity) {
    const { tool, target } = s.activity;
    parts.push(target ? `${tool} ${shortTarget(target)}` : tool);
  }
  const helpers = helpersText(s);
  if (helpers) parts.push(helpers);
  return parts.join(', ');
}

function helpersText(s: SessionView): string | null {
  const n = s.subagents.length;
  return n ? `${n} helper${n === 1 ? '' : 's'}` : null;
}

export function CookList(props: {
  /** Without the ones who wait: they hang in front. */
  sessions: ReadonlyMap<string, SessionView>;
  /** Everyone in the kitchen. */
  total: number;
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
  const { sessions, total, spend, open, covered, now, onToggle, onPick } = props;
  const root = useRef<HTMLElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (props.focusRequest) (list.current?.querySelector('button') ?? handle.current)?.focus();
  }, [props.focusRequest]);
  useSheet(root, handle, (down) => down === open && onToggle());
  const cooks = sidebarOrder(sessions.values());
  useGlide(list, cooks.map((s) => s.sessionId).join(' '));
  const bars = limitBars(props.limits, now);
  return (
    <section
      class="cook-list slip slip-hang"
      ref={root}
      aria-label="Cooks"
      data-covered={covered || undefined}
      data-folded={!open || undefined}
    >
      <button
        type="button"
        class="cook-list-toggle"
        ref={handle}
        title="Show or hide the cooks"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span class="cook-list-title">Cooks</span>
        <span class="cook-list-count">{total}</span>
        <Icon name="chevron" />
      </button>
      <div class="cook-list-body" data-folded={!open || undefined}>
        {total === 0 && <p class="cook-list-empty">Nobody in the kitchen yet.</p>}
        <ul ref={list} data-dense={cooks.length > DENSE || undefined}>
          {cooks.map((s) => (
            <li key={s.sessionId} data-id={s.sessionId}>
              <Row session={s} now={now} onPick={onPick} />
            </li>
          ))}
        </ul>
        {(spend || bars.length > 0) && (
          <div class="bill">
            {spend && <CrewBill spend={spend} now={now} />}
            {bars.length > 0 && (
              <div class="limits">
                <h2>Claude plan</h2>
                {bars.map((bar) => (
                  <Limit key={bar.name} bar={bar} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Row(props: { session: SessionView; now: number; onPick: (id: string) => void }) {
  const { session: s, now, onPick } = props;
  const state = s.failure ? 'waiting' : s.state;
  const { activity } = s;
  const helpers = helpersText(s);
  return (
    <button type="button" data-state={state} onClick={() => onPick(s.sessionId)}>
      <span class="token">
        <Icon name={STATE_ICONS[state]} />
      </span>
      <span class="cook-list-name">
        {s.kind === 'crew' && <Icon name="star" />}
        {displayName(s)}
      </span>
      <span class="cook-list-tokens">
        {s.costUsd !== undefined && `${formatUsd(s.costUsd)} · `}
        {formatTokens(totalTokens(s.tokens))}
      </span>
      <span class="cook-list-line">
        <span class="sr-only">{cookLine(s)}</span>
        <span aria-hidden="true" data-tool={activity ? '' : undefined}>
          {activity && <Icon name={toolIcon(activity.tool)} />}
          <span>
            {activity
              ? (shortTarget(activity.target) ?? activity.tool)
              : s.state === 'done'
                ? 'order up!'
                : STATE_TEXT[s.state]}
            {helpers && ` + ${helpers}`}
          </span>
        </span>
      </span>
      <span class="cook-list-time" aria-hidden="true">
        {duration(now - (activity?.since ?? s.updatedAt))}
      </span>
    </button>
  );
}

function CrewBill({ spend, now }: { spend: SpendMessage; now: number }) {
  const today = spentToday(spend, now);
  return (
    <dl title="What the crew's tokens would cost on the API">
      <div>
        <dt>Crew today</dt>
        <dd>{today ? spendText(today) : '$0.00'}</dd>
      </div>
      <div>
        <dt>All time</dt>
        <dd>{spendText(spend.total)}</dd>
      </div>
    </dl>
  );
}

function Limit({ bar }: { bar: LimitBar }) {
  return (
    <div class="limit" data-high={bar.usedPct >= 90 || undefined}>
      <span>{bar.name}</span>
      <span>{bar.usedPct}%</span>
      <div class="gauge" aria-hidden="true">
        <i style={{ transform: `scaleX(${bar.usedPct / 100})` }} />
      </div>
      {bar.resets && <small>{bar.resets}</small>}
    </div>
  );
}
