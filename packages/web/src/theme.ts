/** The palette as CSS variables (ADR-021). `index.html` repeats the few its first paint needs. */
import { css, palette, stateColors } from './palette';

export const cssColors: Readonly<Record<string, string>> = {
  navy: css(palette.navy),
  'blue-deep': css(palette.blueDeep),
  blue: css(palette.blue),
  'blue-light': css(palette.blueLight),
  tape: css(palette.tape),
  enamel: css(palette.enamel),
  paper: css(palette.paper),
  ink: css(palette.ticketInk),
  'ink-soft': css(palette.inkSoft),
  basil: css(palette.basil),
  tomato: css(palette.tomato),
  mustard: css(palette.mustard),
  'state-working': css(stateColors.working),
  'state-waiting': css(stateColors.waiting),
  'state-done': css(stateColors.done),
  'state-idle': css(stateColors.idle),
  // Names from before ADR-021.
  night: css(palette.night),
  cream: css(palette.cream),
  copper: css(palette.blue),
  ticket: css(palette.ticket),
  leaf: css(palette.leaf),
  brass: css(palette.mustard),
  steel: css(palette.steel),
};

export function applyTheme(style: Pick<CSSStyleDeclaration, 'setProperty'>): void {
  for (const [name, value] of Object.entries(cssColors)) style.setProperty(`--${name}`, value);
}
