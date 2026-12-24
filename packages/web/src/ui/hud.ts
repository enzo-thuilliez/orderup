/** Heads-up text: connection status, empty kitchen and controls. Pure. */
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
