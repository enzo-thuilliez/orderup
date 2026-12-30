/** A wall board, opened: enamel, with a ticket per issue, pull request or report of the chef. */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Board, BoardItem, BoardName } from '../logic/boards';
import type { CookDesk } from '../net/cookDesk';
import { CloseButton } from './closeButton';
import { Icon, type IconName } from './icons';
import { useDialog } from './motion';
import './boardPanel.css';

type PickCard = (cardId: string) => void;

const TABS: readonly { name: BoardName; title: string; icon: IconName; hotkey: string }[] = [
  { name: 'issues', title: 'Issues', icon: 'issue', hotkey: 'I' },
  { name: 'pulls', title: 'Pull requests', icon: 'pull', hotkey: 'P' },
  { name: 'reports', title: 'Reports', icon: 'receipt', hotkey: 'O' },
];
/** The tags say the same: this is only quicker to find. */
const TONES: Record<NonNullable<BoardItem['tone']>, IconName> = {
  good: 'check',
  bad: 'close',
  busy: 'dots',
};

function Card({ item, onPick }: { item: BoardItem; onPick: PickCard }) {
  const { cardId } = item;
  const opens = Boolean(cardId && !item.ticket);
  const content = (
    <>
      <span class="board-number">{item.label}</span>
      {item.tone && (
        <span class="board-tone" data-tone={item.tone}>
          <Icon name={TONES[item.tone]} />
        </span>
      )}
      <span class="board-title">{item.title}</span>
      {item.tags.length > 0 && <span class="board-tags">{item.tags.join(' · ')}</span>}
    </>
  );
  if (cardId && opens) {
    return (
      <button type="button" class="board-card" onClick={() => onPick(cardId)}>
        {content}
      </button>
    );
  }
  if (!item.url) return <div class="board-card">{content}</div>;
  return (
    <a class="board-card" href={item.url} target="_blank" rel="noopener noreferrer">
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
      <button type="button" class="btn" onClick={() => onPick(cardId)}>
        <Icon name="receipt" />
        Report
      </button>
    );
  }
  if (!ticket || !desk.crew) return null;
  if (!asked) {
    return (
      <button
        type="button"
        class="btn"
        aria-label={`Give ${item.label} to the chef`}
        onClick={() => setAsked(true)}
      >
        <Icon name="hat" />
        To the chef
      </button>
    );
  }
  return (
    <div class="hand" role="group" aria-label={`Give ${item.label} to the chef?`}>
      <span>The chef works on it, on your plan or API credit, and opens a pull request.</span>
      <button type="button" class="btn" onClick={() => setAsked(false)}>
        Cancel
      </button>
      <button
        type="button"
        class="btn btn-primary hand-go"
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

/** The enamel board and what is behind it. Shared with an open report. */
export function BoardFrame(props: {
  label: string;
  class?: string;
  onClose: () => void;
  children: ComponentChildren;
}) {
  const root = useRef<HTMLElement>(null);
  useDialog(root);
  return (
    <>
      <div class="scrim" onClick={props.onClose} />
      <section
        class={['board', props.class].filter(Boolean).join(' ')}
        ref={root}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={props.label}
      >
        {props.children}
      </section>
    </>
  );
}

export function BoardPanel(props: {
  desk: CookDesk;
  name: BoardName;
  boards: Readonly<Record<BoardName, Board>>;
  onSwitch: (name: BoardName) => void;
  onPick: PickCard;
  onClose: () => void;
}) {
  const { name, boards, desk, onSwitch, onPick, onClose } = props;
  const board = boards[name];
  // What was refused elsewhere is old news here.
  useLayoutEffect(() => {
    desk.refusal.value = null;
  }, []);
  return (
    <BoardFrame label={board.title} onClose={onClose}>
      <div class="board-head">
        <h2>
          {board.title}
          {board.items.length > 0 && ` · ${board.items.length}`}
        </h2>
        <CloseButton keys="Esc" onClose={onClose} />
      </div>
      <div class="board-tabs" role="group" aria-label="Boards">
        {TABS.map((tab) => (
          <button
            type="button"
            key={tab.name}
            aria-pressed={tab.name === name}
            onClick={() => onSwitch(tab.name)}
          >
            <Icon name={tab.icon} />
            {tab.title}
            <span class="cap" aria-hidden="true">
              {tab.hotkey}
            </span>
          </button>
        ))}
      </div>
      {desk.refusal.value && (
        <p role="alert" class="board-alert">
          {desk.refusal}
        </p>
      )}
      {board.note && (
        <p role="status" class="board-note">
          {board.note}
        </p>
      )}
      <ul key={name}>
        {board.items.map((item, i) => (
          <li
            key={item.ticket ? item.label : i}
            class={item.ticket ? 'slip board-ticket' : 'slip'}
            style={{ animationDelay: `${Math.min(i, 8) * 28}ms` }}
          >
            <Card item={item} onPick={onPick} />
            {item.ticket && <Hand item={item} desk={desk} onPick={onPick} />}
          </li>
        ))}
      </ul>
    </BoardFrame>
  );
}
