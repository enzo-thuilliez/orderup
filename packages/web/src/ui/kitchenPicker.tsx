/** The arrival screen: which repo's kitchen to open. */
import { useLayoutEffect, useRef } from 'preact/hooks';
import { kitchenStatus, type KitchenEntry, type KitchenId } from '../logic/kitchens';
import './kitchenPicker.css';

export function KitchenPicker(props: {
  /** Null while the list is on its way. */
  kitchens: readonly KitchenEntry[] | null;
  now: number;
  onPick: (id: KitchenId) => void;
}) {
  const { kitchens, now, onPick } = props;
  const root = useRef<HTMLElement>(null);
  const ready = kitchens !== null;
  useLayoutEffect(() => {
    (root.current?.querySelector('button') ?? root.current)?.focus();
  }, [ready]);
  return (
    <section class="picker" ref={root} tabIndex={-1} role="dialog" aria-label="Choose a kitchen">
      <h1>Which kitchen?</h1>
      {kitchens?.length === 0 && (
        <p>No kitchen yet. Start a Claude Code session in one of your repos and it opens here.</p>
      )}
      <ul>
        {kitchens?.map((k) => (
          <li key={k.id ?? ''}>
            <button type="button" onClick={() => onPick(k.id)}>
              <span class="picker-name">{k.name}</span>
              <span class={k.waiting ? 'picker-status waiting' : 'picker-status'}>
                {kitchenStatus(k, now)}
              </span>
              {k.place && <span class="picker-place">{k.place}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** In a kitchen: its name, and the way back to the list. */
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
      <span class="kitchen-button-name">{name}</span>
      {waiting && (
        <span class="kitchen-button-elsewhere" title={waiting}>
          {elsewhere}
          <span class="kitchen-button-words"> waiting elsewhere</span>
        </span>
      )}
    </button>
  );
}
