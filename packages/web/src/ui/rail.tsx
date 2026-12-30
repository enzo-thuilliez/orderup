/** The steel rail across the top: who we are, how the kitchen is doing, and every tool. */
import type { ComponentChildren } from 'preact';
import type { CookState } from 'orderup-shared';
import type { ConnectionStatus } from '../net/store';
import { Icon, STATE_ICONS, type IconName } from './icons';
import './rail.css';

const STATES: readonly CookState[] = ['waiting', 'working', 'done', 'idle'];
const STATE_WORDS: Record<CookState, string> = {
  waiting: 'need you',
  working: 'cooking',
  done: 'order up',
  idle: 'on a break',
};

const LINK_WORDS: Record<ConnectionStatus, string> = {
  demo: 'Demo',
  open: 'Live',
  connecting: 'Connecting',
  closed: 'Reconnecting',
  incompatible: 'Update needed',
};

export function Logo() {
  return (
    <span class="logo">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="7" />
        <circle cx="16" cy="7.5" r="2" />
        <path d="M16 9.5A10 10 0 0 0 6 19.5h20A10 10 0 0 0 16 9.5z" />
        <rect class="logo-plate" x="4" y="21.5" width="24" height="3.5" rx="1.75" />
      </svg>
      <span class="logo-name">OrderUp</span>
    </span>
  );
}

export function Rail(props: {
  link: ConnectionStatus;
  /** The same in full, for a tooltip and a screen reader. */
  status: string;
  counts: Readonly<Record<CookState, number>>;
  onCycle: (state: CookState) => void;
  /** The name of the kitchen, and the chef. */
  children?: ComponentChildren;
  tools: ComponentChildren;
}) {
  const { link, status, counts, onCycle, children, tools } = props;
  return (
    <header class="rail">
      <Logo />
      <span class="rail-link" data-link={link} title={status}>
        <i aria-hidden="true" />
        <span aria-hidden="true">{LINK_WORDS[link]}</span>
        <span class="sr-only" role="status">
          {status}
        </span>
      </span>
      {children}
      <div class="counts" role="group" aria-label="Cooks by state">
        {STATES.map((state) => {
          const n = counts[state];
          const words = state === 'waiting' && n === 1 ? 'needs you' : STATE_WORDS[state];
          return (
            <button
              type="button"
              key={state}
              data-state={state}
              data-none={n === 0 || undefined}
              title={`${n} ${words}${n ? ': go to the next one' : ''}`}
              aria-label={`${n} ${words}`}
              disabled={n === 0}
              onClick={() => onCycle(state)}
            >
              <span class="token">
                <Icon name={STATE_ICONS[state]} />
              </span>
              {/* Drawn again when it changes, so the figure stamps in. */}
              <b key={n}>{n}</b>
              <span class="count-words">{words}</span>
            </button>
          );
        })}
      </div>
      <div class="rail-tools">{tools}</div>
    </header>
  );
}

export function RailButton(props: {
  icon: IconName;
  label: string;
  hotkey: string;
  expanded?: boolean;
  controls?: string;
  /** On a phone it is in the menu. */
  wide?: boolean;
  class?: string;
  onClick: () => void;
}) {
  const { icon, label, hotkey, expanded, controls, wide, onClick } = props;
  return (
    <button
      type="button"
      class={['btn-icon', wide && 'rail-wide', props.class].filter(Boolean).join(' ')}
      title={`${label} (${hotkey})`}
      aria-label={label}
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}
