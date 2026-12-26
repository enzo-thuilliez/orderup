/** The bell button (top left, or `M`) and its settings: sound, volume, notifications. */
import type { AlertSettings } from '../logic/settings';
import type { NotifyPermission } from './notifier';

export interface AlertSettingsHooks {
  onChange: (settings: AlertSettings) => void;
  onTest: () => void;
  requestPermission: () => Promise<NotifyPermission>;
  permission: () => NotifyPermission;
}

/** Why notifications are off or won't show, or null when there is nothing to explain. */
export function permissionHint(wanted: boolean, permission: NotifyPermission): string | null {
  if (permission === 'unsupported') return "This browser can't show notifications.";
  if (permission === 'denied') return 'Blocked for this page: allow them in the browser settings.';
  if (wanted && permission === 'default') return 'Waiting for your permission.';
  return null;
}

export class AlertSettingsPanel {
  private readonly root = document.createElement('div');
  private readonly button = document.createElement('button');
  private readonly box = document.createElement('div');
  private readonly sound = input('checkbox');
  private readonly volume = input('range');
  private readonly notifications = input('checkbox');
  private readonly hint = document.createElement('p');

  constructor(
    parent: HTMLElement,
    private settings: AlertSettings,
    private readonly hooks: AlertSettingsHooks,
  ) {
    this.root.className = 'alerts';
    this.button.className = 'alerts-button';
    this.button.type = 'button';
    this.button.title = 'Sound and notifications (M)';
    this.button.setAttribute('aria-label', 'Sound and notifications');
    this.button.addEventListener('click', () => this.toggle());

    this.box.className = 'alerts-box';
    this.box.id = 'alerts-box';
    this.button.setAttribute('aria-controls', this.box.id);
    this.volume.min = '0';
    this.volume.max = '100';
    this.volume.step = '5';
    const test = document.createElement('button');
    test.type = 'button';
    test.className = 'alerts-test';
    test.textContent = 'Ring it';
    test.addEventListener('click', () => hooks.onTest());
    this.hint.className = 'alerts-hint';
    this.box.append(
      row('Sound', this.sound),
      row('Volume', this.volume),
      test,
      row('Notifications', this.notifications),
      this.hint,
    );

    this.sound.addEventListener('change', () => this.change({ sound: this.sound.checked }));
    this.volume.addEventListener('input', () =>
      this.change({ volume: Number(this.volume.value) / 100 }),
    );
    this.notifications.addEventListener('change', () => void this.changeNotifications());

    this.root.append(this.button, this.box);
    parent.append(this.root);
    this.setOpen(false);
    this.render();
  }

  get open(): boolean {
    return !this.box.hidden;
  }

  /** Focus moves into the box when it opens, and back to the kitchen when it closes. */
  toggle(): void {
    this.setOpen(!this.open);
    if (this.open) this.sound.focus();
  }

  close(): void {
    if (this.open) this.setOpen(false);
  }

  private setOpen(open: boolean): void {
    this.box.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    if (open) this.render();
    else if (this.root.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  }

  private async changeNotifications(): Promise<void> {
    this.change({ notifications: this.notifications.checked });
    if (this.settings.notifications && this.hooks.permission() === 'default') {
      const answer = await this.hooks.requestPermission();
      if (answer !== 'granted') this.change({ notifications: false });
    }
    this.render();
  }

  private change(patch: Partial<AlertSettings>): void {
    this.settings = { ...this.settings, ...patch };
    this.hooks.onChange(this.settings);
    this.render();
  }

  private render(): void {
    const { sound, volume, notifications } = this.settings;
    const permission = this.hooks.permission();
    this.button.textContent = sound && volume > 0 ? '🔔' : '🔕';
    this.sound.checked = sound;
    this.volume.value = String(Math.round(volume * 100));
    this.volume.disabled = !sound;
    this.notifications.checked = notifications && permission !== 'denied';
    this.notifications.disabled = permission === 'denied' || permission === 'unsupported';
    const hint = permissionHint(notifications, permission);
    this.hint.hidden = !hint;
    this.hint.textContent = hint ?? '';
  }
}

function input(type: string): HTMLInputElement {
  const e = document.createElement('input');
  e.type = type;
  return e;
}

function row(text: string, control: HTMLInputElement): HTMLLabelElement {
  const label = document.createElement('label');
  label.append(text, control);
  return label;
}
