/** Everything on a wall board, as a list of links. Issues can be handed to the head chef. */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Board, BoardItem } from '../logic/boards';
import type { CookDesk } from '../net/cookDesk';
import './boardPanel.css';

type PickCard = (cardId: string) => void;

function Card({ item, onPick }: { item: BoardItem; onPick: PickCard }) {
  const content = (
    <>
      <span class="board-number" data-tone={item.tone}>
        {item.label}
      </span>
      <span>{item.title}</span>
      {item.tags.length > 0 && <span class="board-tags">{item.tags.join(' · ')}</span>}
    </>
  );
  const { cardId } = item;
  if (cardId && !item.ticket) {
    return (
      <button type="button" onClick={() => onPick(cardId)}>
        {content}
      </button>
    );
  }
  if (!item.url) return <div>{content}</div>;
  return (
    <a href={item.url} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  );
}

/** Hands an issue to the head chef, after a second click: a run costs tokens. */
function Hand({ item, desk, onPick }: { item: BoardItem; desk: CookDesk; onPick: PickCard }) {
  const [asked, setAsked] = useState(false);
  const { ticket, cardId } = item;
  if (cardId) {
    return (
      <button type="button" onClick={() => onPick(cardId)}>
        Report
      </button>
    );
  }
  if (!ticket || !desk.crew) return null;
  if (!asked) {
    return (
      <button
        type="button"
        aria-label={`Give ${item.label} to the chef`}
        onClick={() => setAsked(true)}
      >
        To the chef
      </button>
    );
  }
  return (
    <div class="hand" role="group" aria-label={`Give ${item.label} to the chef?`}>
      <span>The chef works on it, on your plan or API credit, and opens a pull request.</span>
      <button type="button" onClick={() => setAsked(false)}>
        Cancel
      </button>
      <button
        type="button"
        class="hand-go"
        ref={(button) => button?.focus()}
        disabled={desk.sending.value}
        onClick={() => {
          setAsked(false);
          desk.assign(ticket);
        }}
      >
        Start
      </button>
    </div>
  );
}

export function BoardPanel(props: {
  desk: CookDesk;
  board: Board;
  onPick: PickCard;
  onClose: () => void;
}) {
  const { board, desk, onPick, onClose } = props;
  const root = useRef<HTMLElement>(null);
  // What was refused elsewhere is old news here.
  useLayoutEffect(() => {
    desk.refusal.value = null;
  }, []);
  useLayoutEffect(() => root.current?.focus({ preventScroll: true }), []);
  return (
    <section class="board" ref={root} tabIndex={-1} role="dialog" aria-label={board.title}>
      <div class="board-head">
        <h2>
          {board.title}
          {board.items.length > 0 && ` · ${board.items.length}`}
        </h2>
        <button type="button" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      {desk.refusal.value && (
        <p role="alert" class="board-alert">
          {desk.refusal}
        </p>
      )}
      {board.note && <p role="status">{board.note}</p>}
      <ul>
        {board.items.map((item, i) => (
          <li key={item.ticket ? item.label : i} class={item.ticket && 'board-ticket'}>
            <Card item={item} onPick={onPick} />
            {item.ticket && <Hand item={item} desk={desk} onPick={onPick} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
