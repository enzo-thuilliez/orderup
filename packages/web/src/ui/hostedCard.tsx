/** On the public demo page only: says the cooks are scripted and how to see your own. */
import { CopyButton } from './copyButton';
import './hostedCard.css';

const COMMAND = 'npx orderup-cli';

export function HostedCard() {
  return (
    <div class="hosted">
      <span>This is a demo. Watch your own Claude Code sessions:</span>
      <CopyButton label={COMMAND} text={() => COMMAND} title="Copy the command" what={COMMAND} />
    </div>
  );
}
