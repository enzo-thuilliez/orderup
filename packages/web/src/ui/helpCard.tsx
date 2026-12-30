/** Every shortcut of the kitchen (`?`), and the short hint of a first visit. */
import { useRef } from 'preact/hooks';
import type { CameraMode } from '../controls/cameraRig';
import { shortcutGroups } from '../logic/shortcuts';
import { CloseButton } from './closeButton';
import type { HintPart } from './hud';
import { Icon } from './icons';
import { useDialog } from './motion';
import './helpCard.css';

/** `Ctrl`, as this keyboard calls it. */
export function capName(cap: string): string {
  return cap === 'Ctrl' && /mac|iphone|ipad/i.test(navigator.platform ?? '') ? '⌘' : cap;
}

export function HelpCard({ kitchens, onClose }: { kitchens: boolean; onClose: () => void }) {
  const root = useRef<HTMLElement>(null);
  useDialog(root);
  return (
    <>
      <div class="scrim" onClick={onClose} />
      <section
        class="help slip"
        ref={root}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
      >
        <header>
          <h2>Kitchen shorthand</h2>
          <CloseButton keys="Esc" onClose={onClose} />
        </header>
        <div class="help-groups">
          {shortcutGroups(kitchens).map((group) => (
            <section key={group.title}>
              <h3>{group.title}</h3>
              <dl>
                {group.items.map(({ keys, does }) => (
                  <div key={does}>
                    <dt>
                      {keys.map((cap) => (
                        <kbd class="cap" key={cap}>
                          {capName(cap)}
                        </kbd>
                      ))}
                    </dt>
                    <dd>{does}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </section>
    </>
  );
}

export function Hint(props: { parts: readonly HintPart[]; mode: CameraMode; onDone: () => void }) {
  const { parts, mode, onDone } = props;
  return (
    <div class="hint slip" data-mode={mode}>
      {parts.map(({ cap, text }) => (
        <span key={text}>
          {cap && <kbd class="cap">{cap}</kbd>}
          {text}
        </span>
      ))}
      {mode === 'orbit' && (
        <button type="button" class="btn-icon" aria-label="Got it, hide this" onClick={onDone}>
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}
