/**
 * How much the kitchen spends on looking good. `auto` picks a level from the time frames really
 * take. Pure, except for the few functions at the end that remember the choice.
 */
export const QUALITY_LEVELS = ['low', 'medium', 'high'] as const;
export type QualityLevel = (typeof QUALITY_LEVELS)[number];
export type QualitySetting = 'auto' | QualityLevel;

export interface QualityProfile {
  /** Pixels drawn per CSS pixel, at most. */
  pixelRatio: number;
  /** Side of the shadow map, in pixels. */
  shadowSize: number;
  /** Miniature blur, glow and vignette. */
  finish: boolean;
}

export const PROFILES: Readonly<Record<QualityLevel, QualityProfile>> = {
  low: { pixelRatio: 1, shadowSize: 1024, finish: false },
  medium: { pixelRatio: 1.25, shadowSize: 2048, finish: true },
  high: { pixelRatio: 2, shadowSize: 4096, finish: true },
};

/** A frame that takes longer than this (ms) is a slow one: under 45 per second. */
const SLOW_MS = 22;
/** And one under this has room to spare on a 60 Hz screen. */
const FAST_MS = 18.5;
/** Longer gaps are a hidden tab or a stalled page, not the graphics card. */
const STALL_MS = 250;
/** Frames looked at before changing anything. */
const WINDOW = 90;
/** Good windows in a row before trying the level above. Doubles each time it proves too much. */
const PATIENCE = 8;
const MAX_PATIENCE = 128;

/** Frame times seen so far, and what they led to. */
export interface QualityMeter {
  level: QualityLevel;
  samples: readonly number[];
  good: number;
  patience: number;
  /** The last change was a step up: going back down means the level above is too much. */
  climbed: boolean;
  /** Shortest usual gap between two frames of this screen, when nothing is drawn (ms). */
  screenMs: number;
}

export function startMeter(level: QualityLevel = 'high'): QualityMeter {
  return { level, samples: [], good: 0, patience: PATIENCE, climbed: false, screenMs: 1000 / 60 };
}

/** One gap between two animation callbacks. `drew`: a picture was drawn in it. */
export function measure(meter: QualityMeter, ms: number, drew: boolean): QualityMeter {
  if (ms <= 0 || ms > STALL_MS) return meter;
  // An idle gap is the rhythm of the screen: a laptop saving power may only offer 30 per second.
  if (!drew) return { ...meter, screenMs: meter.screenMs * 0.95 + ms * 0.05 };
  const samples = [...meter.samples, ms];
  if (samples.length < WINDOW) return { ...meter, samples };

  const sorted = samples.sort((a, b) => a - b);
  const typical = sorted[Math.floor(WINDOW * 0.6)]!;
  const pace = Math.max(1, meter.screenMs / (1000 / 60));
  const next = { ...meter, samples: [] };
  if (typical > SLOW_MS * pace) {
    const patience = meter.climbed ? Math.min(MAX_PATIENCE, meter.patience * 2) : meter.patience;
    return { ...next, level: step(meter.level, -1), good: 0, patience, climbed: false };
  }
  if (typical > FAST_MS * pace) return { ...next, good: 0 };
  const good = meter.good + 1;
  if (good < meter.patience || meter.level === 'high') return { ...next, good };
  return { ...next, level: step(meter.level, 1), good: 0, climbed: true };
}

function step(level: QualityLevel, by: number): QualityLevel {
  const i = QUALITY_LEVELS.indexOf(level) + by;
  return QUALITY_LEVELS[Math.min(QUALITY_LEVELS.length - 1, Math.max(0, i))]!;
}

export function parseQuality(raw: string | null | undefined): QualitySetting | null {
  if (raw === 'auto') return raw;
  return QUALITY_LEVELS.find((level) => level === raw) ?? null;
}

// --- The choice ----------------------------------------------------------------------------------

const KEY = 'orderup.quality';
const listeners = new Set<(setting: QualitySetting) => void>();
let current: QualitySetting | null = null;

/** `?quality=low` for this visit, else what was chosen in this browser, else automatic. */
export function getQuality(): QualitySetting {
  current ??= parseQuality(new URLSearchParams(location.search).get('quality')) ?? stored();
  return current;
}

export function setQuality(setting: QualitySetting): void {
  current = setting;
  try {
    localStorage.setItem(KEY, setting);
  } catch {
    // Storage refused: it lasts a visit.
  }
  for (const fn of listeners) fn(setting);
}

/** Called on every change. Returns how to stop. */
export function onQuality(fn: (setting: QualitySetting) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function stored(): QualitySetting {
  try {
    return parseQuality(localStorage.getItem(KEY)) ?? 'auto';
  } catch {
    return 'auto';
  }
}
