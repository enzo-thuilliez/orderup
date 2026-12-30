/**
 * The screens that say what is wrong and what to do (`logic/screens.ts`): a full page with the door
 * sign, a ticket in the middle, or one that hangs from the rail.
 */
import type { ReadonlySignal } from '@preact/signals';
import { render, type ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { handTurn, screenKind, secondsLeft, type ScreenName } from '../logic/screens';
import {
  ISSUES_URL,
  screenText,
  type ScreenText,
  type TextFacts,
  type TextStep,
} from '../logic/screenTexts';
import type { Retry } from '../net/connection';
import { applyTheme } from '../theme';
import '../theme.css';
import { CopyButton } from './copyButton';
import './screens.css';

export interface ScreenState extends TextFacts {
  name: ScreenName;
  retry?: Retry | null;
}

export interface ScreenHooks {
  /** Try the server, or the list of kitchens, again now. */
  onRetry: () => void;
  onDismiss: () => void;
  /** The door opens: the kitchen comes into view behind. */
  onReveal: () => void;
}

/** How long the OPEN sign shows before the page gives way to the kitchen. */
const OPEN_MS = 900;
const LEAVE_MS = 220;
/** The OPEN sign has been seen. */
const REVEAL_MS = 450;

export function Screens({
  screen,
  hooks,
}: {
  screen: ReadonlySignal<ScreenState | null>;
  hooks: ScreenHooks;
}) {
  const current = screen.value;
  const [leaving, setLeaving] = useState<ScreenState | null>(null);
  const last = useRef<ScreenState | null>(null);
  const name = current?.name ?? null;

  // What just left stays a moment, for its exit.
  useLayoutEffect(() => {
    const old = last.current;
    if (!old || old.name === name) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || (name && screenKind(name) === 'full')) return setLeaving(null);
    setLeaving(old);
    const wait = old.name === 'closed' ? OPEN_MS : LEAVE_MS;
    const reveal = old.name === 'closed' && setTimeout(hooks.onReveal, REVEAL_MS);
    const timer = setTimeout(() => setLeaving(null), wait);
    return () => {
      clearTimeout(timer);
      if (reveal) clearTimeout(reveal);
    };
  }, [name]);
  useLayoutEffect(() => {
    last.current = current;
  });

  const text = current && screenText(current.name, current);
  const said = text && `${text.title}. ${text.what} ${text.works ?? ''}`;
  return (
    <>
      {/* Said once: the countdown next to it changes every second. */}
      <p class="sr-only screen-alert" role="alert">
        {name && isTrouble(name) && said}
      </p>
      <p class="sr-only screen-status" role="status">
        {name && !isTrouble(name) && said}
      </p>
      {(name === 'lost' || name === 'lights-out') && <div class="screen-dim" data-name={name} />}
      {current && <Screen key={current.name} state={current} hooks={hooks} />}
      {leaving && leaving.name !== name && (
        <Screen key={leaving.name} state={leaving} hooks={hooks} leaving />
      )}
    </>
  );
}

function isTrouble(name: ScreenName): boolean {
  return !['empty', 'no-kitchen', 'kitchens-loading'].includes(name);
}

interface ScreenProps {
  state: ScreenState;
  hooks: ScreenHooks;
  leaving?: boolean;
}

function Screen(props: ScreenProps) {
  const { state, leaving = false } = props;
  const kind = screenKind(state.name);
  const text = screenText(state.name, state);
  const root = useRef<HTMLElement>(null);
  // A full page takes the keyboard, and gives it back.
  useLayoutEffect(() => {
    if (kind === 'full' && !leaving) root.current?.focus({ preventScroll: true });
    if (leaving && root.current?.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  }, [kind, leaving]);

  const Kind = { full: FullScreen, card: Card, banner: Banner }[kind];
  return (
    <section
      class={`screen screen-${kind}`}
      data-name={state.name}
      data-leaving={leaving || undefined}
      aria-label={text.title}
      aria-hidden={leaving || undefined}
      tabIndex={-1}
      ref={root}
    >
      <Kind {...props} text={text} />
    </section>
  );
}

type BodyProps = ScreenProps & { text: ScreenText };

function FullScreen({ state, hooks, leaving, text }: BodyProps) {
  const closed = state.name === 'closed';
  return (
    <>
      <div class="cloth" />
      <div class="screen-page">
        <div class="screen-side">
          <Sign name={state.name} open={leaving && closed} />
          {closed && state.retry && <RetryTimer retry={state.retry} onRetry={hooks.onRetry} />}
        </div>
        <Ticket>
          <h1 class="print-tall">{text.title}</h1>
          <p>{text.what}</p>
          <p class="screen-works">{text.works}</p>
          <hr class="perforation" />
          <Steps steps={text.steps} />
          <Actions name={state.name} />
          {text.note && <p class="screen-note print">{text.note.text}</p>}
        </Ticket>
      </div>
    </>
  );
}

function Card({ state, text }: BodyProps) {
  return (
    <Ticket>
      <h1 class="print-tall">{text.title}</h1>
      <p>{text.what}</p>
      {text.works && <p class="screen-works">{text.works}</p>}
      <hr class="perforation" />
      <Steps steps={text.steps} />
      {state.name === 'lights-out' && <Actions name={state.name} />}
      {text.note && (
        <p class="screen-note">
          {text.note.text} {text.note.command && <Command text={text.note.command} />}
        </p>
      )}
    </Ticket>
  );
}

function Banner({ state, hooks, text }: BodyProps) {
  if (state.name === 'kitchens-loading') {
    return (
      <Ticket>
        <p class="screen-wait print">
          <Bell /> {text.title}
        </p>
      </Ticket>
    );
  }
  return (
    <Ticket>
      <div class="screen-row">
        {state.name === 'lost' && state.retry && <Dial retry={state.retry} />}
        <div>
          <h1 class="print-tall">{text.title}</h1>
          <p>{text.what}</p>
          <p class="screen-works">{text.works}</p>
        </div>
      </div>
      <div class="screen-actions">
        {state.name === 'models-failed' ? (
          <>
            <button type="button" class="screen-button" onClick={() => location.reload()}>
              Reload
            </button>
            <button type="button" class="screen-link" onClick={hooks.onDismiss}>
              Fine without it
            </button>
          </>
        ) : (
          <RetryButton retry={state.retry} onRetry={hooks.onRetry} />
        )}
        {text.note?.command && <Command text={text.note.command} />}
      </div>
    </Ticket>
  );
}

function Actions({ name }: { name: ScreenName }) {
  if (name === 'closed') {
    return (
      <p class="screen-note">
        Only curious? <a href="?demo">Step into the demo kitchen</a>
      </p>
    );
  }
  return (
    <div class="screen-actions">
      <button type="button" class="screen-button" onClick={() => location.reload()}>
        Reload this page
      </button>
      {name === 'broken' && (
        <a href={ISSUES_URL} target="_blank" rel="noreferrer">
          Tell us
        </a>
      )}
    </div>
  );
}

function Ticket({ children }: { children: ComponentChildren }) {
  return (
    <div class="paper-shadow screen-ticket">
      <div class="paper">{children}</div>
    </div>
  );
}

function Steps({ steps }: { steps: TextStep[] | undefined }) {
  return (
    <ol class="screen-steps">
      {steps?.map((step) => (
        <li key={step.text}>
          <span>{step.text}</span>
          {step.command && <Command text={step.command} />}
        </li>
      ))}
    </ol>
  );
}

function Command({ text }: { text: string }) {
  return (
    <span class="screen-command">
      <code class="print">{text}</code>
      <CopyButton label="Copy" text={() => text} title={`Copy ${text}`} what={text} />
    </span>
  );
}

// --- The door sign -------------------------------------------------------------------------------

const SIGNS: Partial<Record<ScreenName, [string, string]>> = {
  closed: ['Closed', 'Sorry, we are'],
  mismatch: ['New menu', 'We have a'],
  'no-webgl': ['No stove', 'Sorry, we have'],
  broken: ['Oops', 'Mind the floor'],
};

/** Enamel, on a string, swinging. Its back says OPEN. */
function Sign({ name, open }: { name: ScreenName; open: boolean | undefined }) {
  const [word, above] = SIGNS[name] ?? ['', ''];
  return (
    <div class="sign" aria-hidden="true">
      <svg viewBox="0 0 320 90">
        <path d="M46 92 160 14l114 78" fill="none" stroke="var(--paper)" stroke-width="4" />
        <circle cx="160" cy="13" r="9" fill="var(--steel)" stroke="var(--navy)" stroke-width="3" />
      </svg>
      <div class="sign-board" data-open={open || undefined}>
        <div class="sign-face">
          <small>{above}</small>
          <strong>{word}</strong>
        </div>
        <div class="sign-face sign-back">
          <small>Come in, we are</small>
          <strong>Open</strong>
        </div>
      </div>
    </div>
  );
}

// --- The kitchen timer ---------------------------------------------------------------------------

/** Redraws a few times a second while something counts down. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

const TICKS = Array.from({ length: 24 }, (_, i) => i);

function Dial({ retry }: { retry: Retry }) {
  const clock = useNow(retry.at !== null);
  // The wait may have started since the last tick.
  const now = Math.max(clock, (retry.at ?? 0) - retry.wait);
  const left = retry.at === null ? 0 : secondsLeft(retry.at, now);
  const turn = retry.at === null ? 0 : handTurn(retry.at, retry.wait, now);
  return (
    <svg
      class="dial"
      viewBox="-60 -60 120 120"
      data-trying={retry.at === null || undefined}
      aria-hidden="true"
    >
      <circle r="57" fill="var(--navy)" />
      <circle r="53" fill="var(--enamel)" />
      <circle
        class="dial-left"
        r="38"
        fill="none"
        stroke="var(--blue)"
        stroke-width="11"
        pathLength="1"
        stroke-dasharray={`${turn} 1`}
        transform="rotate(-90)"
      />
      {TICKS.map((i) => (
        <path
          key={i}
          d={i % 6 ? 'M0-51v5' : 'M0-52v8'}
          stroke="var(--navy)"
          stroke-width={i % 6 ? 1.6 : 3}
          transform={`rotate(${i * 15})`}
        />
      ))}
      <g class="dial-hand" style={{ transform: `rotate(${turn * 360}deg)` }}>
        <path d="M-5-12 0-46 5-12z" fill="var(--navy)" />
      </g>
      <circle r="23" fill="var(--navy)" />
      <text class="print" text-anchor="middle" y="8" fill="var(--paper)">
        {retry.at === null ? '…' : left}
      </text>
    </svg>
  );
}

function RetryButton({
  retry,
  onRetry,
}: {
  retry?: Retry | null | undefined;
  onRetry: () => void;
}) {
  const trying = retry?.at === null;
  return (
    <button type="button" class="screen-button" aria-disabled={trying} onClick={onRetry}>
      {trying ? 'Knocking…' : 'Retry now'}
    </button>
  );
}

function RetryTimer({ retry, onRetry }: { retry: Retry; onRetry: () => void }) {
  const { at, tries } = retry;
  return (
    <div class="retry">
      <Dial retry={retry} />
      <div>
        <p class="print">{at === null ? 'Trying the door now' : 'Seconds to the next try'}</p>
        <p class="print retry-count">{tries === 1 ? '1 try so far' : `${tries} tries so far`}</p>
        <RetryButton retry={retry} onRetry={onRetry} />
      </div>
    </div>
  );
}

function Bell() {
  return (
    <svg class="wait-bell" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 18a9 9 0 0 1 18 0z" fill="var(--blue)" />
      <path d="M1.5 20.5h21" stroke="var(--navy)" stroke-width="3" stroke-linecap="round" />
      <circle cx="12" cy="6.6" r="2" fill="var(--navy)" />
    </svg>
  );
}

// --- When the kitchen itself can't start ---------------------------------------------------------

/** Called instead of `Overlay`, by the script that failed to load the rest. */
export function showBroken(parent: HTMLElement, error: unknown): void {
  applyTheme(document.documentElement.style);
  const state: ScreenState = hasWebGL()
    ? { name: 'broken', error: error instanceof Error ? error.message : String(error) }
    : { name: 'no-webgl' };
  const hooks = { onRetry: () => location.reload(), onDismiss: () => {}, onReveal: () => {} };
  const screen = { value: state } as ReadonlySignal<ScreenState>;
  render(<Screens screen={screen} hooks={hooks} />, parent);
}

function hasWebGL(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}
