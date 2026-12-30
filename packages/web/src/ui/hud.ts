/** Heads-up text: connection status and controls. What went wrong: `logic/screenTexts.ts`. Pure. */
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

/** `touch`: no keyboard to walk with, so its keys aren't worth the room. */
export function helpText(mode: CameraMode, locked: boolean, touch = false): string {
  if (mode === 'orbit') {
    return touch
      ? 'Drag to turn · pinch to zoom · tap a cook for details'
      : 'Drag to orbit · scroll to zoom · click a cook for details · N next waiting · L list · Tab to walk';
  }
  return locked
    ? 'WASD walk · Shift run · mouse look · E wave · F cook panel · Tab overview'
    : 'Click to look around · WASD / arrows walk · E wave · F cook panel · Tab overview';
}
