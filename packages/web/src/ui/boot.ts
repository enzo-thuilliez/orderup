/**
 * The boot screen of `index.html`: fills in the real steps on its ticket, then gets out of the
 * way. Plain DOM and no imports to speak of, so it runs long before the kitchen.
 */
import {
  followServer,
  loadedNote,
  outcome,
  spoken,
  startTicket,
  stepTo,
  STEPS,
  type BootTicket,
  type StepName,
  type StepState,
} from '../logic/bootTicket';
import type { ConnectionStatus } from '../net/store';
import './boot.css';

/** The longest exit in boot.css. */
const EXIT_MS = 1_000;

class Boot {
  private readonly root = document.getElementById('loading');
  private ticket: BootTicket = startTicket();
  private files = { asked: 0, done: 0, bytes: 0 };
  private onLift: () => void = () => {};

  /** The page's own scripts are here. */
  start(): void {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const corner = this.root?.querySelector('small');
    if (corner) corner.textContent = time;
    // Nothing else would look at the clock if everything hangs.
    setTimeout(() => this.settle(), 8_100);
  }

  /** Called once, when the kitchen comes into view. */
  whenLifted(fn: () => void): void {
    this.onLift = fn;
  }

  step(name: StepName, state: StepState, note?: string): void {
    this.print(stepTo(this.ticket, name, state, performance.now(), note));
  }

  /** `cooks`: null until the server said who is there. */
  server(status: ConnectionStatus, cooks: number | null): void {
    this.print(followServer(this.ticket, status, cooks, performance.now()));
  }

  /** Counts what `read` brings in. Every file is asked for at once, so the total is known. */
  counting(read: (file: string) => Promise<ArrayBuffer>) {
    return async (file: string): Promise<ArrayBuffer> => {
      const { files } = this;
      files.asked++;
      const data = await read(file);
      files.done++;
      files.bytes += data.byteLength;
      this.step('models', 'now', loadedNote(files.done, files.asked, files.bytes));
      return data;
    };
  }

  /** `lift`: the cloche goes up on the kitchen. `swap`: fade to the screen drawn below. */
  finish(how: 'lift' | 'swap'): void {
    const { root } = this;
    if (root?.id !== 'loading') return;
    // The same elements play the exit, without a jump. By its id the page still counts as loading.
    root.removeAttribute('id');
    root.querySelector('[role="status"]')?.remove();
    root.ariaHidden = 'true';
    if (how === 'lift') this.onLift();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return root.remove();
    root.classList.add('boot-out');
    // Two frames: the kitchen draws itself behind, then the cloche goes up.
    requestAnimationFrame(() => requestAnimationFrame(() => (root.dataset.exit = how)));
    setTimeout(() => root.remove(), EXIT_MS + 100);
  }

  /** Not even the error screen loads. */
  stuck(): void {
    this.step('page', 'failed');
    const late = this.root?.querySelector<HTMLElement>('.boot-slow');
    if (!late) return;
    late.dataset.late = '';
    late.textContent = 'The page did not load completely. Is OrderUp still running? Then reload.';
  }

  private print(next: BootTicket): void {
    const before = this.ticket;
    if (next === before || this.root?.id !== 'loading') return;
    this.ticket = next;
    const lines = this.root.querySelectorAll('li');
    STEPS.forEach((name, i) => {
      const line = lines[i];
      if (!line || next[name] === before[name]) return;
      line.dataset.step = next[name].state;
      line.lastElementChild!.textContent = next[name].note;
    });
    const words = spoken(before, next);
    const live = this.root.querySelector('[role="status"]');
    if (words && live) live.textContent = words;
    this.settle();
  }

  private settle(): void {
    const how = outcome(this.ticket, performance.now());
    if (how) this.finish(how);
  }
}

export const boot = new Boot();
