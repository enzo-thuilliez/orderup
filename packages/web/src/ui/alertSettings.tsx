/** The house rules (the bell on the rail, or `M`): sound, volume, notifications, graphics. */
import type { Signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { getQuality, onQuality, setQuality, type QualitySetting } from '../logic/quality';
import type { AlertSettings } from '../logic/settings';
import { Icon } from './icons';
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
  // Focus moves into the box when it opens, and back where it was when it closes.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const before = document.activeElement;
    first.current?.focus();
    return () => {
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement) || !root.current?.contains(focused)) return;
      focused.blur();
      if (before instanceof HTMLElement) before.focus();
    };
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
      <div
        class="alerts-box slip slip-hang"
        id="alerts-box"
        role="group"
        aria-label="Settings"
        hidden={!isOpen}
      >
        <h2>House rules</h2>
        <label>
          <span>
            Sound
            <small>A bell when a cook needs you</small>
          </span>
          <input
            ref={first}
            type="checkbox"
            checked={sound}
            onChange={(e) => change({ sound: e.currentTarget.checked })}
          />
        </label>
        <div class="alerts-volume">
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
          <button type="button" class="btn" onClick={hooks.onTest}>
            <Icon name="bell" />
            Ring it
          </button>
        </div>
        <label>
          <span>
            Notifications
            <small>When this page is behind another window</small>
          </span>
          <input
            type="checkbox"
            checked={notifications && permission !== 'denied'}
            disabled={permission === 'denied' || permission === 'unsupported'}
            onChange={(e) => void changeNotifications(e.currentTarget.checked)}
          />
        </label>
        {hint && <p class="alerts-hint">{hint}</p>}
        <Graphics />
      </div>
    </div>
  );
}

const QUALITY: readonly { value: QualitySetting; name: string }[] = [
  { value: 'auto', name: 'Auto' },
  { value: 'high', name: 'High' },
  { value: 'medium', name: 'Medium' },
  { value: 'low', name: 'Low' },
];

function Graphics() {
  const [quality, show] = useState(getQuality);
  useEffect(() => onQuality(show), []);
  return (
    <fieldset class="graphics">
      <legend>Graphics quality</legend>
      <div>
        {QUALITY.map(({ value, name }) => (
          <label key={value}>
            <input
              type="radio"
              name="graphics"
              checked={quality === value}
              onChange={() => setQuality(value)}
            />
            <span>{name}</span>
          </label>
        ))}
      </div>
      <small>Auto follows how fast this computer draws.</small>
    </fieldset>
  );
}
