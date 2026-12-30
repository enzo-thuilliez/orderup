/** Ctrl+K: type a few letters to go to a cook, a kitchen or a board, or to change something. */
import type { CookState } from 'orderup-shared';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { rankCommands, type Findable } from '../logic/commands';
import { capName } from './helpCard';
import { Icon, STATE_ICONS, type IconName } from './icons';
import { useDialog } from './motion';
import './commandMenu.css';

export interface Command extends Findable {
  id: string;
  group: string;
  /** What it does now, or where it leads. */
  detail?: string;
  icon?: IconName;
  /** A cook: its state instead of an icon, its name in marker. */
  state?: CookState;
  cap?: string;
  run: () => void;
}

export function CommandMenu(props: { commands: readonly Command[]; onClose: () => void }) {
  const { commands, onClose } = props;
  const root = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  /** By id: the list changes under you while cooks work. */
  const [picked, setPicked] = useState<string | null>(null);
  useDialog(root, 'input');

  const found = rankCommands(query, commands);
  const at = Math.max(
    0,
    found.findIndex((c) => c.id === picked),
  );
  const current = found[at];
  useLayoutEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [current?.id]);

  const run = (command: Command | undefined) => {
    if (!command) return;
    onClose();
    command.run();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    const by = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
    if (by && found.length) {
      e.preventDefault();
      setPicked(found[(at + by + found.length) % found.length]!.id);
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      run(current);
    }
  };

  let group = '';
  return (
    <>
      <div class="scrim command-scrim" onClick={onClose} />
      <section
        class="commands slip"
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-label="Go to anything"
        onKeyDown={onKey}
      >
        <label class="commands-box">
          <Icon name="search" />
          <input
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="commands-list"
            aria-activedescendant={current && `command-${current.id}`}
            aria-label="Go to anything"
            placeholder="A cook, a board, a setting…"
            autocomplete="off"
            spellcheck={false}
            value={query}
            onInput={(e) => {
              setQuery(e.currentTarget.value);
              setPicked(null);
            }}
          />
          <span class="cap" aria-hidden="true">
            Esc
          </span>
        </label>
        <ul id="commands-list" ref={list} role="listbox" aria-label="Commands">
          {found.map((command) => {
            // Ranked answers are one list: groups would hide which is best.
            const title = !query.trim() && command.group !== group ? command.group : null;
            group = command.group;
            return [
              title && (
                <li key={`group ${title}`} class="commands-group" role="presentation">
                  {title}
                </li>
              ),
              <li
                key={command.id}
                id={`command-${command.id}`}
                role="option"
                aria-selected={command === current}
                data-state={command.state}
                onPointerMove={() => command.id !== picked && setPicked(command.id)}
                onClick={() => run(command)}
              >
                {command.state ? (
                  <span class="token">
                    <Icon name={STATE_ICONS[command.state]} />
                  </span>
                ) : (
                  <span class="commands-icon">{command.icon && <Icon name={command.icon} />}</span>
                )}
                <span class={command.state ? 'commands-name' : undefined}>{command.title}</span>
                <span class="commands-detail">{command.detail}</span>
                {command.cap && <kbd class="cap">{capName(command.cap)}</kbd>}
              </li>,
            ];
          })}
        </ul>
        {!found.length && <p role="status">Not on the menu: “{query.trim()}”.</p>}
      </section>
    </>
  );
}
