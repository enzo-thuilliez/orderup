/**
 * Browser notifications: a cook needs you, or the chef has a report. Cook name, tool and issue
 * number only, never prompt text.
 */
import type { ReportCard, SessionView } from 'orderup-shared';
import { displayName, failureText } from '../logic/cook';

export interface NotificationText {
  title: string;
  body: string;
}

export function cardNotification(card: ReportCard): NotificationText {
  const work = card.ticket ? `issue #${card.ticket.number}` : 'your order';
  return { title: 'Order up!', body: `The head chef has a report on ${work}` };
}

export function notificationText(s: SessionView): NotificationText {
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

  get permission(): NotifyPermission {
    return 'Notification' in window ? Notification.permission : 'unsupported';
  }

  async request(): Promise<NotifyPermission> {
    if (!('Notification' in window)) return 'unsupported';
    return Notification.requestPermission();
  }

  /** `id`: a session or a card. A new notification replaces its last one. */
  show(id: string, { title, body }: NotificationText, silent: boolean, onOpen: () => void): void {
    if (this.permission !== 'granted') return;
    try {
      // Same tag, same notification: two kitchen tabs don't show it twice.
      const n = new Notification(title, { body, tag: `orderup-${id}`, silent });
      n.onclick = () => {
        window.focus();
        onOpen();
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

  /** The cook got its answer, or the report was read: take the notification down. */
  clear(id: string): void {
    this.shown.get(id)?.close();
    this.shown.delete(id);
  }
}
