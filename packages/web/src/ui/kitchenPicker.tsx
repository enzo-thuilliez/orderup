/** The arrival screen: today's kitchens as a bistro menu. Pick one with the arrows or a click. */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { rankCommands } from '../logic/commands';
import { kitchenStatus, type KitchenEntry, type KitchenId } from '../logic/kitchens';
import { Icon } from './icons';
import './kitchenPicker.css';

/** A longer menu gets a search box. */
const LONG = 8;

export function KitchenPicker(props: {
  /** Null while the list is on its way. */
  kitchens: readonly KitchenEntry[] | null;
  now: number;
  onPick: (id: KitchenId) => void;
}) {
  const { kitchens, now, onPick } = props;
  const root = useRef<HTMLElement>(null);
  const [query, setQuery] = useState('');
  const ready = kitchens !== null;
  useLayoutEffect(() => {
    (root.current?.querySelector('button') ?? root.current)?.focus();
  }, [ready]);

  const all = kitchens ?? [];
  const found = rankCommands(
    query,
    all.map((k) => ({ k, title: k.name, words: k.place ?? '' })),
  ).map(({ k }) => k);
  const sections = [
    { title: 'Cooking now', list: found.filter((k) => k.cooks > 0) },
    { title: 'Closed, open any time', list: found.filter((k) => k.cooks === 0) },
  ].filter(({ list }) => list.length > 0);

  const onKey = (e: KeyboardEvent) => {
    const by = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
    if (e.code === 'Escape' && query) return setQuery('');
    if (!by) {
      // Typing anywhere searches, as in a list of files.
      if (/^(Key|Digit)/.test(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        root.current?.querySelector('input')?.focus();
      }
      return;
    }
    const stops = [...(root.current?.querySelectorAll<HTMLElement>('input, button') ?? [])];
    const next = stops[stops.indexOf(document.activeElement as HTMLElement) + by];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  return (
    <section
      class="picker"
      ref={root}
      tabIndex={-1}
      role="dialog"
      aria-label="Choose a kitchen"
      onKeyDown={onKey}
    >
      <div class="menu" data-long={all.length > LONG || undefined}>
        <header>
          <h1>Today’s kitchens</h1>
          <p>One kitchen for each of your repos</p>
        </header>
        {all.length > LONG && (
          <label class="menu-search">
            <Icon name="search" />
            <input
              type="text"
              aria-label="Find a kitchen"
              placeholder="Find a kitchen"
              spellcheck={false}
              value={query}
              onInput={(e) => setQuery(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.code === 'Enter' && found[0]) onPick(found[0].id);
              }}
            />
          </label>
        )}
        {!ready && <p class="menu-note">Reading the menu…</p>}
        {ready && !all.length && (
          <p class="menu-note">
            <b>No kitchen yet.</b> Start a Claude Code session in one of your repos and it opens
            here.
          </p>
        )}
        {all.length > 0 && !found.length && (
          <p class="menu-note" role="status">
            No kitchen called “{query.trim()}”.
          </p>
        )}
        <div class="menu-body">
          {sections.map(({ title, list }) => (
            <section key={title} data-many={list.length > LONG || undefined}>
              <h2>{title}</h2>
              <ul>
                {list.map((k) => (
                  <li key={k.id ?? ''}>
                    <Dish kitchen={k} now={now} onPick={onPick} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}

function Dish(props: { kitchen: KitchenEntry; now: number; onPick: (id: KitchenId) => void }) {
  const { kitchen: k, now, onPick } = props;
  return (
    <button type="button" class="dish" onClick={() => onPick(k.id)}>
      <span class="picker-name" title={k.name}>
        {k.name}
      </span>
      <i aria-hidden="true" />
      <span class="picker-status" data-state={k.waiting ? 'waiting' : undefined}>
        <span class={k.waiting ? 'stamp' : undefined}>{kitchenStatus(k, now)}</span>
      </span>
      {k.place && <span class="picker-place">{k.place}</span>}
    </button>
  );
}

/** In a kitchen: its name on tape, and the way back to the menu. */
export function KitchenButton(props: { name: string; elsewhere: number; onClick: () => void }) {
  const { name, elsewhere, onClick } = props;
  const waiting = elsewhere > 0 ? `${elsewhere} waiting elsewhere` : null;
  return (
    <button
      type="button"
      class="kitchen-button"
      title="Change kitchen (K)"
      aria-label={[name, waiting, 'change kitchen'].filter(Boolean).join(', ')}
      onClick={onClick}
    >
      <span class="tape">{name}</span>
      {waiting && (
        <span class="kitchen-button-elsewhere" title={waiting}>
          {elsewhere}
          <span class="kitchen-button-words"> waiting elsewhere</span>
        </span>
      )}
    </button>
  );
}
