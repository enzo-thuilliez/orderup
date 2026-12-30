/** Alert settings, kept in this browser only (`localStorage`). */
export interface AlertSettings {
  sound: boolean;
  /** 0 to 1. */
  volume: number;
  /** Browser notifications: off until asked for. */
  notifications: boolean;
}

export const DEFAULT_SETTINGS: Readonly<AlertSettings> = {
  sound: true,
  volume: 0.5,
  notifications: false,
};

const KEY = 'orderup.alerts';

/** Anything missing or malformed falls back to its default. */
export function parseSettings(raw: string | null): AlertSettings {
  let data: Partial<Record<keyof AlertSettings, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}');
    if (typeof parsed === 'object' && parsed !== null) data = parsed;
  } catch {
    // keep the defaults
  }
  const { sound, volume, notifications } = data;
  return {
    sound: typeof sound === 'boolean' ? sound : DEFAULT_SETTINGS.sound,
    volume:
      typeof volume === 'number' && Number.isFinite(volume)
        ? Math.min(1, Math.max(0, volume))
        : DEFAULT_SETTINGS.volume,
    notifications:
      typeof notifications === 'boolean' ? notifications : DEFAULT_SETTINGS.notifications,
  };
}

/** Browsers can refuse storage (private windows, blocked cookies): settings then last a visit. */
export function loadSettings(): AlertSettings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AlertSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

/** The settings in words, for the message that they are kept. */
export function settingsText({ sound, volume, notifications }: AlertSettings): string {
  const heard = sound && volume > 0 ? `Sound at ${Math.round(volume * 100)}%` : 'Sound off';
  return `${heard}, notifications ${notifications ? 'on' : 'off'}.`;
}
