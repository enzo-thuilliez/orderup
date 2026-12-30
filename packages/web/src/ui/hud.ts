/** Heads-up text: connection status and the hint of a first visit. What went wrong: `logic/screenTexts.ts`. Pure. */
import type { CameraMode } from '../controls/cameraRig';
import type { ConnectionStatus } from '../net/store';

export function hudStatus(status: ConnectionStatus, cooks: number): string {
  const count = `${cooks} cook${cooks === 1 ? '' : 's'}`;
  switch (status) {
    case 'demo':
      return `Demo kitchen · ${count}`;
    case 'incompatible':
      return 'Out of date';
    case 'connecting':
    case 'closed':
      return cooks ? `Reconnecting… · ${count}` : 'Connecting…';
    case 'open':
      return `Live · ${count}`;
  }
}

/** One cap and what it does; no cap for what has none. */
export interface HintPart {
  cap?: string;
  text: string;
}

/** Just enough to start: `?` has the rest. `touch`: no keyboard, so no caps. */
export function hintParts(mode: CameraMode, locked: boolean, touch = false): HintPart[] {
  if (mode === 'orbit') {
    return touch
      ? [{ text: 'Drag to turn' }, { text: 'pinch to zoom' }, { text: 'tap a cook' }]
      : [
          { text: 'Drag to turn, click a cook' },
          { cap: 'N', text: 'who needs you' },
          { cap: '?', text: 'every shortcut' },
        ];
  }
  return [
    locked ? { cap: 'WASD', text: 'walk' } : { text: 'Click to look around' },
    { cap: 'E', text: 'wave' },
    { cap: 'F', text: 'open' },
    { cap: 'Tab', text: 'overview' },
  ];
}
