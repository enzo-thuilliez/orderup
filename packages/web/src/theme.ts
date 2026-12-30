/** The palette as CSS variables (ADR-021). `index.html` repeats the few its first paint needs. */
import { css, palette, stateColors } from './palette';

export const cssColors: Readonly<Record<string, string>> = {
  void: css(palette.void),
  night: css(palette.night),
  plum: css(palette.plum),
  'plum-light': css(palette.plumLight),
  violet: css(palette.violet),
  lilac: css(palette.lilac),
  saffron: css(palette.saffron),
  tomato: css(palette.tomato),
  basil: css(palette.basil),
  blueberry: css(palette.blueberry),
  cream: css(palette.cream),
  ticket: css(palette.ticket),
  ink: css(palette.ticketInk),
  copper: css(palette.copper),
  leaf: css(palette.leaf),
  brass: css(palette.brass),
  steel: css(palette.steel),
  'state-working': css(stateColors.working),
  'state-waiting': css(stateColors.waiting),
  'state-done': css(stateColors.done),
  'state-idle': css(stateColors.idle),
};

export function applyTheme(style: Pick<CSSStyleDeclaration, 'setProperty'>): void {
  for (const [name, value] of Object.entries(cssColors)) style.setProperty(`--${name}`, value);
}
