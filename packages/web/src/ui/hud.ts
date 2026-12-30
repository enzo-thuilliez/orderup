/** Heads-up text: connection status, empty kitchen and the first-visit hint. Pure. */
import { PROTOCOL_VERSION } from 'orderup-shared';
import type { CameraMode } from '../controls/cameraRig';
import type { ConnectionStatus } from '../net/store';

export interface HudText {
  status: string;
  /** Big centred message, or null when the kitchen has cooks. */
  notice: string | null;
}

export function hudText(
  status: ConnectionStatus,
  cooks: number,
  extra: { serverProtocol?: number | null; kitchen?: string; picking?: boolean } = {},
): HudText {
  const count = `${cooks} cook${cooks === 1 ? '' : 's'}`;
  switch (status) {
    case 'demo':
      return { status: `Demo kitchen · ${count}`, notice: null };
    case 'incompatible':
      return {
        status: 'Protocol mismatch',
        notice: `The server speaks protocol v${extra.serverProtocol ?? '?'}, this kitchen v${PROTOCOL_VERSION}.\nUpdate OrderUp so both match.`,
      };
    case 'connecting':
    case 'closed':
      return {
        status: cooks ? `Reconnecting… · ${count}` : 'Connecting…',
        notice: cooks
          ? null
          : 'Waiting for the OrderUp server on this machine.\nStart it with `npx orderup-cli`, or add ?demo to the URL.',
      };
    case 'open':
      if (extra.picking) return { status: `Live · ${count}`, notice: null };
      return {
        status: `Live · ${count}`,
        notice: cooks
          ? null
          : `The kitchen is quiet.\nStart a Claude Code session${extra.kitchen ? ` in ${extra.kitchen}` : ''} and a cook will walk in.`,
      };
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
