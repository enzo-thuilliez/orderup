/** What the page covers, so the kitchen can be framed in what is left. Pure. */
import type { Insets } from './framing';

/** Pixels, as in the style sheets. */
export const RAIL_HEIGHT = 52;
const LIST_WIDTH = 300;
const PANEL_WIDTH = 392;
const EDGE = 16;
/** The folded list of a phone. */
const PEEK_HEIGHT = 64;
const STRIP_HEIGHT = 60;
/** The open sheet of a phone covers this share of it. */
const SHEET_SHARE = 0.56;
/** Under this the list and the panel are sheets at the bottom. */
export const PHONE_WIDTH = 760;

export function freeRoom(
  width: number,
  height: number,
  /** `asking`: someone waits. On a phone that is one line under the rail. */
  open: { list: boolean; panel: boolean; asking?: boolean },
): Insets {
  const top = (RAIL_HEIGHT + EDGE) / height;
  if (width <= PHONE_WIDTH) {
    const sheet = open.panel || open.list;
    const bottom = sheet ? SHEET_SHARE : (PEEK_HEIGHT + EDGE) / height;
    const strip = open.asking ? STRIP_HEIGHT / height : 0;
    return { top: top + strip, right: 0.03, bottom, left: 0.03 };
  }
  const covered = open.panel ? PANEL_WIDTH + EDGE : open.list ? LIST_WIDTH + EDGE : 0;
  const side = EDGE / width;
  // A narrow window would leave the kitchen no bigger than a stamp.
  return { top, right: Math.min(0.42, covered / width) + side, bottom: 0.05, left: side };
}
