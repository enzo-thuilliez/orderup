/** One card of the report board: what the chef did, and the user's decision (#31, ADR-016). */
import type { ReportCard } from 'orderup-shared';
import { useEffect, useState } from 'preact/hooks';
import { cardTags, cardWork, webUrl } from '../logic/boards';
import type { CookDesk } from '../net/cookDesk';
import { BoardFrame } from './boardPanel';
import { CloseButton } from './closeButton';
import { Icon } from './icons';
import './reportCard.css';

export function ReportCardView(props: {
  card: ReportCard;
  desk: CookDesk;
  onBack: () => void;
  onClose: () => void;
}) {
  const { card, desk, onBack, onClose } = props;
  useEffect(() => desk.openCard(card), [card.id, card.status]);
  const { report } = card;
  const pr = report?.prUrl ? webUrl(report.prUrl) : null;
  return (
    <BoardFrame label="Report" class="report-card" onClose={onClose}>
      <div class="board-head">
        <button type="button" class="btn report-back" onClick={onBack}>
          <Icon name="back" />
          Reports
        </button>
        <CloseButton keys="Esc" onClose={onClose} />
      </div>
      <div class="report-ticket slip">
        <div class="report-body">
          <h2>{cardWork(card)}</h2>
          <p class="report-tags" role="status">
            {cardTags(card).join(' · ')}
          </p>
          {report && report.unmerged.length > 0 && (
            <p class="report-warning">
              Needs you: the chef could not merge {report.unmerged.join(', ')}.
            </p>
          )}
          {report && <p class="report-text">{report.summary}</p>}
          {card.malformed && (
            <>
              <p>The chef left no proper report. Their last words:</p>
              <p class="report-text">{card.rawText || '(nothing)'}</p>
            </>
          )}
          {pr && (
            <a class="btn" href={pr} target="_blank" rel="noopener noreferrer">
              <Icon name="out" />
              Open the pull request
            </a>
          )}
          {report && report.filesChanged.length > 0 && (
            <details>
              <summary>
                {report.filesChanged.length} {report.filesChanged.length === 1 ? 'file' : 'files'}{' '}
                changed
              </summary>
              <ul>
                {report.filesChanged.map((file) => (
                  <li key={file}>{file}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
        {desk.crew && (card.status === 'ready' || card.status === 'read') && (
          <Decision card={card} desk={desk} />
        )}
      </div>
    </BoardFrame>
  );
}

function Decision({ card, desk }: { card: ReportCard; desk: CookDesk }) {
  const [comment, setComment] = useState('');
  const sending = desk.sending.value;
  return (
    <form
      class="talk"
      onSubmit={(e) => {
        e.preventDefault();
        if (comment.trim()) desk.sendBack(card.id, comment.trim());
      }}
    >
      <textarea
        rows={2}
        maxLength={20_000}
        aria-label="What is wrong"
        placeholder="Not right? Say what to change."
        value={comment}
        onInput={(e) => setComment(e.currentTarget.value)}
      />
      {desk.refusal.value && <p role="alert">{desk.refusal}</p>}
      <div class="talk-actions">
        <button type="submit" class="btn" disabled={sending || !comment.trim()}>
          Send back
        </button>
        <button
          type="button"
          class="btn btn-primary"
          disabled={sending}
          onClick={() => desk.approve(card.id)}
        >
          Approve
        </button>
      </div>
      <small>Sending back starts the chef again, on your plan or API credit.</small>
    </form>
  );
}
