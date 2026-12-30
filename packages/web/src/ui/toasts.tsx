/**
 * Small tickets out of the printer in the corner (`logic/toasts.ts`). The paper feeds out line by
 * line; a ticket that is dealt with goes on the spike, one whose time is up slides off.
 */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { toastText, type Toast, type ToastAction, type ToastText } from '../logic/toasts';
import type { Toaster } from './toaster';
import './toasts.css';

export interface ToastHooks {
  /** Go to a cook, or open a report. */
  onAction: (action: Exclude<ToastAction, { type: 'again' }>) => void;
}

/** How a ticket goes: on the spike, or off the table on one side. */
type Exit = 'spike' | 'left' | 'right';

interface Shown {
  toast: Toast;
  text: ToastText;
  exit?: Exit;
  /** Where it was. */
  place?: Place;
}

/** From the end of the list next to the printer, in px. */
interface Place {
  top: number;
  /** From there to the spike. */
  away: number;
}

const EXIT_MS = 420;
/** How far a finger or the mouse must take a ticket (px). */
const SWIPE = 70;

export function Toasts({ toaster, hooks }: { toaster: Toaster; hooks: ToastHooks }) {
  const { toasts, pausedAt } = toaster.stack.value;
  const root = useRef<HTMLDivElement>(null);
  const [, redraw] = useState(0);
  const spiked = useRef(0);
  const last = useRef<readonly Shown[]>([]);
  const leaving = useRef(new Map<string, Shown>());
  /** Those taken away by hand, and which way. */
  const exits = useRef(new Map<string, Exit>());
  const tops = useSlide(root, toasts);
  useHolds(root, toaster);

  const shown: Shown[] = toasts.map((toast) => ({ toast, text: toastText(toast) }));
  const groups = new Set(toasts.map((t) => t.group));
  // Worked out while drawing, so that a ticket on its way out is still the same element.
  for (const s of last.current) {
    const { group } = s.toast;
    if (groups.has(group)) continue;
    const exit = exits.current.get(group) ?? (served(s) ? 'spike' : 'left');
    const place = tops.current.get(group);
    leaving.current.set(group, { ...s, exit, ...(place && { place }) });
    if (exit === 'spike') spiked.current++;
  }
  exits.current.clear();
  for (const group of groups) leaving.current.delete(group);
  last.current = shown;
  const all = [...leaving.current.values(), ...shown];

  useLayoutEffect(() => {
    const out = [...leaving.current.values()];
    if (!out.length) return;
    // A ticket with the keyboard in it is gone: give the keys back to the kitchen.
    const focused = document.activeElement;
    if (focused?.closest('.toast[data-exit]')) (focused as HTMLElement).blur();
    setTimeout(() => {
      for (const s of out) {
        if (leaving.current.get(s.toast.group) === s) leaving.current.delete(s.toast.group);
      }
      redraw((n) => n + 1);
    }, EXIT_MS);
  }, [toasts]);

  const urgent = shown.filter((s) => s.text.urgent).at(-1);
  const calm = shown.filter((s) => !s.text.urgent).at(-1);
  const act = (s: Shown) => {
    const what = s.text.action!.do;
    exits.current.set(s.toast.group, 'spike');
    toaster.dismiss(s.toast.group);
    if (what.type !== 'again') return hooks.onAction(what);
    const news = s.toast.news.at(-1)!;
    if (news.kind === 'copy-failed') news.again();
  };

  return (
    <div class="toasts" data-busy={all.length > 0 || undefined}>
      <p class="sr-only" role="alert">
        {urgent && spokenText(urgent.text)}
      </p>
      <p class="sr-only" role="status">
        {calm && spokenText(calm.text)}
      </p>
      <div class="toast-list" ref={root} data-paused={pausedAt !== null || undefined}>
        {all.map((s) => (
          <Ticket
            key={s.toast.group}
            {...s}
            onAct={() => act(s)}
            onDismiss={(exit) => {
              exits.current.set(s.toast.group, exit);
              toaster.dismiss(s.toast.group);
            }}
          />
        ))}
      </div>
      <div class="toast-printer" aria-hidden="true">
        <span />
        <Spike papers={Math.min(3, spiked.current)} />
      </div>
    </div>
  );
}

/** Its time was not up: the cook was served, or something else took its place. */
function served({ toast }: Shown): boolean {
  return performance.now() < toast.until - 50;
}

function spokenText({ stamp, names, text, more }: ToastText): string {
  return [`${stamp}:`, names && `${names}.`, text, more].filter(Boolean).join(' ');
}

function Ticket(props: Shown & { onAct: () => void; onDismiss: (exit: Exit) => void }) {
  const { toast, text, exit, place, onAct, onDismiss } = props;
  const swipe = useSwipe(onDismiss);
  const names = text.names && <span class="tape">{text.names}</span>;
  // Several names need a line of their own.
  const crowd = toast.news.length > 1;
  return (
    <article
      class="toast"
      data-group={toast.group}
      data-exit={exit}
      data-quiet={text.quiet}
      aria-hidden={exit ? true : undefined}
      style={place && { top: fromPrinter(place.top), '--away': `${place.away}px` }}
      {...(exit ? {} : swipe)}
    >
      <div class="paper-shadow">
        <div class="paper" data-state={text.state}>
          <header>
            {/* A new key stamps it again when the message grows. */}
            <span class="stamp" key={toast.round}>
              {text.stamp}
            </span>
            {!crowd && names}
            {text.quiet && <p>{text.text}</p>}
            <button
              type="button"
              class="toast-close"
              aria-label="Dismiss"
              onClick={() => onDismiss('spike')}
            >
              ×
            </button>
          </header>
          {crowd && names}
          {!text.quiet && (
            <div class="toast-row">
              <p>
                <strong>{text.text}</strong> {text.more}
              </p>
              {text.action && (
                <button type="button" class="toast-action" onClick={onAct}>
                  {text.action.label}
                </button>
              )}
            </div>
          )}
          <i class="toast-time" key={toast.round} style={{ '--time': `${toast.time}ms` }} />
        </div>
      </div>
    </article>
  );
}

/** The list ends at the printer: below it, or above on a phone. */
function fromPrinter(top: number): string {
  return top < 0 ? `calc(100% + ${top}px)` : `${top}px`;
}

/** An iron spike next to the till, with what is done. */
function Spike({ papers }: { papers: number }) {
  return (
    <svg viewBox="0 0 40 60">
      <path d="M20 4v50" stroke="var(--steel)" stroke-width="3" stroke-linecap="round" />
      <path d="M7 54h26" stroke="var(--navy)" stroke-width="7" stroke-linecap="round" />
      {Array.from({ length: papers }, (_, i) => (
        <path
          key={i}
          class="spiked"
          d="M7 0h26v9l-4.3-2-4.4 2-4.3-2-4.3 2-4.4-2-4.3 2z"
          fill="var(--paper)"
          stroke="var(--tape)"
          transform={`translate(0 ${39 - i * 9}) rotate(${[-7, 6, -3][i]} 20 4)`}
        />
      ))}
    </svg>
  );
}

// --- Motion and time -----------------------------------------------------------------------------

/** Tickets that stay slide to their new place instead of jumping there. */
function useSlide(root: { current: HTMLElement | null }, toasts: readonly Toast[]) {
  const tops = useRef(new Map<string, Place>());
  useLayoutEffect(() => {
    const list = root.current;
    if (!list) return;
    const next = new Map<string, Place>();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Measured from the end that does not move.
    const end = getComputedStyle(list).flexDirection === 'column' ? list.clientHeight : 0;
    for (const el of list.querySelectorAll<HTMLElement>('.toast:not([data-exit])')) {
      const group = el.dataset.group!;
      const top = el.offsetTop - end;
      const was = tops.current.get(group)?.top;
      next.set(group, { top, away: end ? -top - el.offsetHeight : -top });
      if (was === undefined || was === top || still) continue;
      el.animate?.([{ transform: `translateY(${was - top}px)` }, { transform: 'none' }], {
        duration: 280,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      });
    }
    tops.current = next;
  }, [toasts]);
  return tops;
}

/** Nothing ages under the mouse, with the keyboard inside, or on a page nobody sees. */
function useHolds(root: { current: HTMLElement | null }, toaster: Toaster): void {
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const mouse = (on: boolean) => (e: PointerEvent) => {
      if (e.pointerType === 'mouse') toaster.hold('mouse', on);
    };
    const [enter, leave] = [mouse(true), mouse(false)];
    const focus = () => toaster.hold('keyboard', el.contains(document.activeElement));
    const blur = () => setTimeout(focus);
    const seen = () => toaster.hold('hidden', document.hidden);
    el.addEventListener('pointerover', enter);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('focusin', focus);
    el.addEventListener('focusout', blur);
    document.addEventListener('visibilitychange', seen);
    seen();
    return () => {
      el.removeEventListener('pointerover', enter);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('focusin', focus);
      el.removeEventListener('focusout', blur);
      document.removeEventListener('visibilitychange', seen);
    };
  }, []);
  // The ticket under the mouse went, and the mouse left with it: no event says so.
  const { toasts } = toaster.stack.value;
  useLayoutEffect(() => {
    if (!root.current?.matches(':hover')) toaster.hold('mouse', false);
  }, [toasts.length]);
}

/** Take a ticket by hand and push it aside. */
function useSwipe(onDismiss: (exit: Exit) => void) {
  const from = useRef<number | null>(null);
  const move = (el: HTMLElement, dx: number) => {
    el.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 60}deg)` : '';
    el.style.opacity = dx ? String(1 - Math.min(0.6, Math.abs(dx) / 260)) : '';
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      if ((e.target as Element).closest('button') || e.button !== 0) return;
      from.current = e.clientX;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent) => {
      if (from.current !== null) move(e.currentTarget as HTMLElement, e.clientX - from.current);
    },
    onPointerUp: (e: PointerEvent) => {
      if (from.current === null) return;
      const dx = e.clientX - from.current;
      from.current = null;
      if (Math.abs(dx) > SWIPE) onDismiss(dx < 0 ? 'left' : 'right');
      else move(e.currentTarget as HTMLElement, 0);
    },
    onPointerCancel: (e: PointerEvent) => {
      from.current = null;
      move(e.currentTarget as HTMLElement, 0);
    },
  };
}
