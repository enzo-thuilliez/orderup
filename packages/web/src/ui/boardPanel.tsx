/** Everything on a wall board, as a list of links. */
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Board, BoardItem } from '../logic/boards';
import './boardPanel.css';

function Card({ item }: { item: BoardItem }) {
  const content = (
    <>
      <span class="board-number" data-tone={item.tone}>
        #{item.number}
      </span>
      <span>{item.title}</span>
      {item.tags.length > 0 && <span class="board-tags">{item.tags.join(' · ')}</span>}
    </>
  );
  if (!item.url) return <div>{content}</div>;
  return (
    <a href={item.url} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  );
}

export function BoardPanel({ board, onClose }: { board: Board; onClose: () => void }) {
  const root = useRef<HTMLElement>(null);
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
      {board.note && <p role="status">{board.note}</p>}
      <ul>
        {board.items.map((item, i) => (
          <li key={i}>
            <Card item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
