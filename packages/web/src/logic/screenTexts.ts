/**
 * What the screens of `screens.ts` say: what happened, what still works, what to do. Short, plain,
 * no jargon. Pure.
 */
import { PROTOCOL_VERSION } from 'orderup-shared';
import type { ScreenName } from './screens';

export const START_COMMAND = 'npx orderup-cli';
export const UPDATE_COMMAND = 'npx orderup-cli@latest';
export const DOCTOR_COMMAND = 'npx orderup-cli --doctor';
export const ISSUES_URL = 'https://github.com/enzo-thuilliez/orderup/issues';

export interface TextStep {
  text: string;
  /** Shown with a button to copy it. */
  command?: string;
}

export interface ScreenText {
  title: string;
  /** What happened. */
  what: string;
  /** What still works. */
  works?: string;
  /** What to do, in order. */
  steps?: TextStep[];
  /** Small print. */
  note?: TextStep;
}

export interface TextFacts {
  /** The open kitchen. */
  kitchen?: string | null;
  /** `12:04`: when the server was last there. */
  asOf?: string | null;
  serverProtocol?: number | null;
  /** False: OrderUp got nothing from Claude Code since it started. Null when unknown. */
  hooksHeard?: boolean | null;
  /** The error that stopped the page. */
  error?: string | null;
}

export function screenText(name: ScreenName, facts: TextFacts = {}): ScreenText {
  switch (name) {
    case 'closed':
      return {
        title: 'The kitchen is closed',
        what: 'OrderUp is not running on this computer.',
        works: 'Your Claude Code sessions are fine: OrderUp only watches them.',
        steps: [
          { text: 'Open a terminal.' },
          { text: 'Start OrderUp:', command: START_COMMAND },
          { text: 'Come back here. The door opens by itself.' },
        ],
      };
    case 'lost':
      return {
        title: 'Connection lost',
        what: facts.asOf
          ? `Showing the kitchen as it was at ${facts.asOf}.`
          : 'Showing the kitchen as it was.',
        works: 'Your sessions keep running. If you stopped OrderUp, start it again:',
        note: { text: '', command: START_COMMAND },
      };
    case 'mismatch': {
      const newer = (facts.serverProtocol ?? Infinity) > PROTOCOL_VERSION;
      return {
        title: newer ? 'This page is out of date' : 'OrderUp is out of date',
        what: newer
          ? 'OrderUp was updated while this page was open.'
          : 'This page is newer than the OrderUp that runs on this computer.',
        works: 'Your sessions are fine, and nothing is lost.',
        steps: [
          { text: 'Reload this page.' },
          { text: 'Still here? Stop OrderUp and start the latest one:', command: UPDATE_COMMAND },
        ],
        note: { text: `Page v${PROTOCOL_VERSION}, server v${facts.serverProtocol ?? '?'}` },
      };
    }
    case 'no-webgl':
      return {
        title: 'No 3D in this browser',
        what: 'The kitchen is drawn in 3D, and this browser refuses to do it.',
        works: 'Your sessions are fine, and OrderUp keeps running.',
        steps: [
          { text: 'In the browser settings, turn on graphics (hardware) acceleration.' },
          { text: 'Restart the browser and open this page again.' },
          { text: 'No luck? Try another browser.' },
        ],
      };
    case 'broken':
      return {
        title: 'We dropped a plate',
        what: 'Something broke while the page was starting.',
        works: 'Your sessions are fine: OrderUp only watches them.',
        steps: [
          { text: 'Reload this page.' },
          { text: 'Same again? Tell us, with the line below.' },
        ],
        ...(facts.error ? { note: { text: facts.error } } : {}),
      };
    case 'lights-out':
      return {
        title: 'The lights went out',
        what: 'The browser took the graphics card back.',
        works: 'The cooks keep cooking, and the lists still work.',
        steps: [
          { text: 'Wait a moment: the picture usually comes back.' },
          { text: 'Still dark? Reload this page.' },
        ],
      };
    case 'kitchens-loading':
      return { title: 'Looking for your kitchens…', what: '' };
    case 'kitchens-failed':
      return {
        title: 'Some kitchens are missing',
        what: 'The list of your past repos did not load.',
        works: 'Every kitchen with a cook in it is still here.',
      };
    case 'no-kitchen':
    case 'empty':
      return {
        title: 'The stoves are hot',
        what: 'All this kitchen needs is a cook. Each Claude Code session is one.',
        steps: [
          {
            text: facts.kitchen
              ? `Open a terminal in ${facts.kitchen}.`
              : 'Open a terminal in one of your projects.',
          },
          { text: 'Start a session:', command: 'claude' },
          { text: 'Ask for something. A cook walks in.' },
        ],
        note: {
          text:
            facts.hooksHeard === false
              ? 'No news from Claude Code since OrderUp started. Already cooking? Find out why:'
              : 'Already cooking? A cook shows up at its next move. If not:',
          command: DOCTOR_COMMAND,
        },
      };
    case 'models-failed':
      return {
        title: 'Some furniture is missing',
        what: 'Part of the 3D kitchen did not load.',
        works: 'Cooks, tickets and lists work as usual. Reload to try again.',
      };
  }
}
