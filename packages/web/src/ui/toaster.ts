/** The toasts of the page and their clock. One for all, so that any button can say something. */
import { signal } from '@preact/signals';
import {
  dismiss,
  expire,
  nextExpiry,
  NO_TOASTS,
  pause,
  push,
  resolve,
  resume,
  type News,
  type ToastStack,
} from '../logic/toasts';

export class Toaster {
  readonly stack = signal<ToastStack>(NO_TOASTS);
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Why nothing ages right now: the mouse, the keyboard, a hidden page. */
  private readonly holds = new Set<string>();

  constructor(private readonly now: () => number = () => performance.now()) {}

  say(news: News): void {
    this.set(push(this.stack.value, news, this.now()));
  }

  /** What was said about this cook or report is over. */
  resolve(subject: string): void {
    this.set(resolve(this.stack.value, subject));
  }

  dismiss(group: string): void {
    this.set(dismiss(this.stack.value, group));
  }

  clear(): void {
    this.set({ ...this.stack.value, toasts: [] });
  }

  /** Stops the clock for as long as one reason holds. */
  hold(why: string, on: boolean): void {
    if (on) this.holds.add(why);
    else this.holds.delete(why);
    const change = this.holds.size ? pause : resume;
    this.set(change(this.stack.value, this.now()));
  }

  private set(next: ToastStack): void {
    this.stack.value = next;
    clearTimeout(this.timer);
    const wait = nextExpiry(next, this.now());
    if (wait === null) return;
    this.timer = setTimeout(() => this.set(expire(this.stack.value, this.now())), wait);
  }
}

export const toaster = new Toaster();
