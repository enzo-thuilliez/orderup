/** Browser notifications for cooks that need you. Cook name and tool only, never prompt text. */
import type { SessionView } from 'orderup-shared';
import { displayName, failureText } from '../logic/cook';

export function notificationText(s: SessionView): { title: string; body: string } {
  return {
    title: `${displayName(s)} needs you`,
    body: s.failure
      ? `The turn stopped: ${failureText(s.failure).toLowerCase()}`
      : s.activity
        ? `Waiting at the pass: ${s.activity.tool}`
        : 'Waiting at the pass',
  };
}

export type NotifyPermission = NotificationPermission | 'unsupported';

export class Notifier {
  private readonly shown = new Map<string, Notification>();

  constructor(private readonly onOpen: (sessionId: string) => void) {}

  get permission(): NotifyPermission {
    return 'Notification' in window ? Notification.permission : 'unsupported';
  }

  async request(): Promise<NotifyPermission> {
    if (!('Notification' in window)) return 'unsupported';
    return Notification.requestPermission();
  }

  show(session: SessionView, silent: boolean): void {
    if (this.permission !== 'granted') return;
    const id = session.sessionId;
    const { title, body } = notificationText(session);
    try {
      // Same tag, same notification: two kitchen tabs don't show it twice.
      const n = new Notification(title, { body, tag: `orderup-${id}`, silent });
      n.onclick = () => {
        window.focus();
        this.onOpen(id);
        n.close();
      };
      n.onclose = () => {
        if (this.shown.get(id) === n) this.shown.delete(id);
      };
      this.shown.set(id, n);
    } catch {
      // Chrome on Android only allows notifications from a service worker.
    }
  }

  /** The cook got its answer: take the notification down. */
  clear(sessionId: string): void {
    this.shown.get(sessionId)?.close();
    this.shown.delete(sessionId);
  }
}
