/** How paper moves on the page (ADR-021 point 5): `transform` and `opacity` only, off when asked. */
import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { PHONE_WIDTH } from '../logic/room';

const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/** Reduced motion is asked, or the browser can't animate from a script. */
function still(el: Element): boolean {
  return typeof el.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Children with a `data-id` glide to their new place when their order changes. Nothing is measured
 * as long as `order` stays the same.
 */
export function useGlide(root: RefObject<HTMLElement | null>, order: string): void {
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const rows = [...(root.current?.querySelectorAll<HTMLElement>('[data-id]') ?? [])];
    // All reads first: one layout, however many rows.
    const next = new Map(rows.map((row) => [row.dataset.id!, row.offsetTop]));
    for (const row of rows) {
      if (still(row)) break;
      const before = tops.current.get(row.dataset.id!);
      const by = before === undefined ? 0 : before - next.get(row.dataset.id!)!;
      if (before === undefined && tops.current.size > 0) {
        row.animate([{ opacity: 0, transform: 'translateX(14px)' }, {}], {
          duration: 260,
          easing: EASE_OUT,
        });
      } else if (by) {
        row.animate([{ transform: `translateY(${by}px)` }, {}], {
          duration: 320,
          easing: EASE_OUT,
        });
      }
    }
    tops.current = next;
  }, [order]);
}

/** A copy of `el` leaves in its place: the real one is already gone, with its focus and its data. */
export function sendOff(el: HTMLElement | null, to: Keyframe, duration = 240): void {
  const parent = el?.parentElement;
  if (!el || !parent || still(el)) return;
  const ghost = el.cloneNode(true) as HTMLElement;
  ghost.hidden = false;
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.pointerEvents = 'none';
  ghost.style.animation = 'none';
  for (const child of ghost.querySelectorAll('[id]')) child.removeAttribute('id');
  parent.append(ghost);
  const leaving = ghost.animate([{}, to], { duration, easing: 'ease-in', fill: 'forwards' });
  leaving.onfinish = () => ghost.remove();
  leaving.oncancel = () => ghost.remove();
}

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select, textarea, [tabindex="0"]';

/** Takes the focus while it is there, keeps Tab inside, gives the focus back when it goes. */
export function useDialog(root: RefObject<HTMLElement | null>, first?: string): void {
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const before = document.activeElement;
    ((first && el.querySelector<HTMLElement>(first)) || el).focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Tab') return;
      const stops = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((s) => s.tabIndex >= 0);
      const edge = e.shiftKey ? stops[0] : stops.at(-1);
      const at = document.activeElement;
      if (at !== edge && !(e.shiftKey && at === el)) return;
      e.preventDefault();
      (e.shiftKey ? stops.at(-1) : stops[0])?.focus();
    };
    el.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('keydown', onKey);
      const at = document.activeElement;
      const mine = at === null || at === document.body || el.contains(at);
      if (mine && before instanceof HTMLElement && before.isConnected) {
        before.focus({ preventScroll: true });
      }
    };
  }, []);
}

/** Pixels a sheet must be pulled to open or close. */
const PULL = 44;

/**
 * On a phone the lists and panels are sheets: pull `handle` down to put one away, up to open it.
 * Elsewhere, and for a plain tap, this does nothing.
 */
export function useSheet(
  sheet: RefObject<HTMLElement | null>,
  handle: RefObject<HTMLElement | null>,
  onPull: (down: boolean) => void,
): void {
  const pull = useRef(onPull);
  pull.current = onPull;
  useEffect(() => {
    const grip = handle.current;
    if (!grip) return;
    let from: number | null = null;
    let by = 0;
    const start = (e: PointerEvent) => {
      if (window.innerWidth > PHONE_WIDTH || e.button) return;
      from = e.clientY;
      by = 0;
    };
    const move = (e: PointerEvent) => {
      const el = sheet.current;
      if (from === null || !el) return;
      by = e.clientY - from;
      if (Math.abs(by) < 6) return;
      grip.setPointerCapture?.(e.pointerId);
      // Up, it only gives a little: the sheet has nothing below it.
      el.style.translate = `0 ${by > 0 ? by : Math.max(-18, by / 4)}px`;
    };
    const end = () => {
      const el = sheet.current;
      if (from === null || !el) return;
      from = null;
      el.style.translate = '';
      if (Math.abs(by) >= PULL) pull.current(by > 0);
      else if (by && !still(el)) {
        el.animate([{ translate: `0 ${Math.max(-18, by)}px` }, {}], 180);
      }
    };
    // The finger that pulled must not also press the button under it.
    const click = (e: MouseEvent) => {
      if (Math.abs(by) >= 6 && e.detail > 0) e.stopImmediatePropagation();
      by = 0;
    };
    grip.addEventListener('pointerdown', start);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
    grip.addEventListener('click', click, { capture: true });
    return () => {
      grip.removeEventListener('pointerdown', start);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      grip.removeEventListener('click', click, { capture: true });
    };
  }, []);
}

const COUNT_MS = 450;

/** Writes a number that runs up to `value`, as a till does. */
export function useCount(
  el: RefObject<HTMLElement | null>,
  value: number,
  format: (n: number) => string,
): void {
  const shown = useRef(value);
  useLayoutEffect(() => {
    const text = el.current?.firstChild;
    const from = shown.current;
    shown.current = value;
    if (!el.current || !text || from === value || still(el.current)) return;
    let frame = 0;
    const began = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / COUNT_MS);
      text.nodeValue = format(Math.round(from + (value - from) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [value]);
}
