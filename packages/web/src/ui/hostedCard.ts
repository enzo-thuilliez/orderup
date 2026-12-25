/** On the public demo page only: says the cooks are scripted and how to see your own. */
import { copyButton } from './copyButton';

const COMMAND = 'npx orderup-cli';

export function addHostedCard(parent: HTMLElement): void {
  const card = document.createElement('div');
  card.className = 'hosted';
  const text = document.createElement('span');
  text.textContent = 'This is a demo. Watch your own Claude Code sessions:';
  const copy = copyButton(COMMAND, () => COMMAND);
  copy.title = 'Copy the command';
  card.append(text, copy);
  parent.append(card);
}
