/** Talk to the head chef: the only cook who takes orders (ADR-016 point 6). */
import { useEffect, useRef } from 'preact/hooks';
import type { CookDesk } from '../net/cookDesk';
import { CloseButton } from './closeButton';

export function TalkForm(props: { desk: CookDesk; busy: boolean; autoFocus?: boolean }) {
  const { desk, busy, autoFocus } = props;
  const box = useRef<HTMLTextAreaElement>(null);
  const taken = desk.taken.value;
  const known = useRef(taken);
  // Emptied only once the chef has the order: a refused one can be sent again.
  useEffect(() => {
    if (taken !== known.current && box.current) box.current.value = '';
    known.current = taken;
  }, [taken]);
  useEffect(() => {
    if (autoFocus) box.current?.focus({ preventScroll: true });
  }, []);
  const send = () => {
    const text = box.current?.value.trim();
    if (text && !busy && !desk.sending.value) desk.talk(text);
  };
  return (
    <form
      class="talk"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <textarea
        ref={box}
        rows={3}
        maxLength={20_000}
        aria-label="Your order"
        placeholder="What should the crew cook?"
        onKeyDown={(e) => {
          if (e.code !== 'Enter' || e.shiftKey || e.isComposing) return;
          e.preventDefault();
          send();
        }}
      />
      {desk.refusal.value && <p role="alert">{desk.refusal}</p>}
      <div class="talk-actions">
        <span>{busy ? 'The chef is cooking.' : 'Uses your Claude plan or API credit.'}</span>
        {busy ? (
          <button
            type="button"
            class="btn"
            disabled={desk.sending.value}
            onClick={() => desk.stop()}
          >
            Stop
          </button>
        ) : (
          <button type="submit" class="btn btn-primary" disabled={desk.sending.value}>
            {desk.sending.value ? 'Sending…' : 'Send'}
          </button>
        )}
      </div>
    </form>
  );
}

/** The chef is not in the kitchen yet: the first order brings them in. */
export function ChefCard({ desk, onClose }: { desk: CookDesk; onClose: () => void }) {
  return (
    <aside class="panel slip slip-hang chef-card" aria-label="Head chef">
      <header class="panel-head">
        <div>
          <h2 class="panel-title tape">Head chef</h2>
          <div class="panel-sub">Splits your order between the stations</div>
        </div>
        <CloseButton keys="Esc" onClose={onClose} />
      </header>
      <TalkForm desk={desk} busy={false} autoFocus />
    </aside>
  );
}
