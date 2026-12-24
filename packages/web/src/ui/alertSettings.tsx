/** The bell button (top left, or `M`) and its settings: sound, volume, notifications. */
import type { Signal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { AlertSettings } from '../logic/settings';
import type { NotifyPermission } from './notifier';
import './alertSettings.css';

export interface AlertHooks {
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

export function AlertSettingsPanel(props: {
  open: Signal<boolean>;
  settings: Signal<AlertSettings>;
  hooks: AlertHooks;
}) {
  const { open, settings, hooks } = props;
  const { sound, volume, notifications } = settings.value;
  const root = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLInputElement>(null);

  const isOpen = open.value;
  // Focus moves into the box when it opens, and back to the kitchen when it closes.
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (isOpen) first.current?.focus();
    else if (focused instanceof HTMLElement && root.current?.contains(focused)) focused.blur();
  }, [isOpen]);

  const change = (patch: Partial<AlertSettings>) => {
    settings.value = { ...settings.value, ...patch };
  };
  const changeNotifications = async (wanted: boolean) => {
    change({ notifications: wanted });
    if (!wanted || hooks.permission() !== 'default') return;
    // A new object either way: draws the panel again with the answer.
    change({ notifications: (await hooks.requestPermission()) === 'granted' });
  };

  // Read on every render: the user can change it in the browser at any time.
  const permission = hooks.permission();
  const hint = permissionHint(notifications, permission);
  return (
    <div class="alerts" ref={root}>
      <button
        type="button"
        class="alerts-button"
        title="Sound and notifications (M)"
        aria-label="Sound and notifications"
        aria-controls="alerts-box"
        aria-expanded={isOpen}
        onClick={() => (open.value = !isOpen)}
      >
        {sound && volume > 0 ? '🔔' : '🔕'}
      </button>
      <div class="alerts-box" id="alerts-box" hidden={!isOpen}>
        <label>
          Sound
          <input
            ref={first}
            type="checkbox"
            checked={sound}
            onChange={(e) => change({ sound: e.currentTarget.checked })}
          />
        </label>
        <label>
          Volume
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={Math.round(volume * 100)}
            disabled={!sound}
            onInput={(e) => change({ volume: Number(e.currentTarget.value) / 100 })}
          />
        </label>
        <button type="button" class="alerts-test" onClick={hooks.onTest}>
          Ring it
        </button>
        <label>
          Notifications
          <input
            type="checkbox"
            checked={notifications && permission !== 'denied'}
            disabled={permission === 'denied' || permission === 'unsupported'}
            onChange={(e) => void changeNotifications(e.currentTarget.checked)}
          />
        </label>
        {hint && <p class="alerts-hint">{hint}</p>}
      </div>
    </div>
  );
}
