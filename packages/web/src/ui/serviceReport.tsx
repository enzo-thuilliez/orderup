/** Today's receipt (`R`, or the button next to the bell): look at it, save it as a picture. */
import type { Signal } from '@preact/signals';
import type { RecapResponse } from 'orderup-shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { receiptFileName, receiptRows, receiptText } from '../logic/receipt';
import { drawReceipt } from './receiptCanvas';
import './serviceReport.css';

export type LoadRecap = () => Promise<RecapResponse>;

export function ServiceReport(props: { open: Signal<boolean>; load: LoadRecap }) {
  const { open, load } = props;
  const isOpen = open.value;
  const root = useRef<HTMLElement>(null);
  const [recap, setRecap] = useState<RecapResponse | null>(null);
  const [failed, setFailed] = useState(false);

  // Fresh figures on every opening; an answer that comes after closing is dropped.
  useEffect(() => {
    if (!isOpen) return;
    let wanted = true;
    setRecap(null);
    setFailed(false);
    load().then(
      (r) => wanted && setRecap(r),
      () => wanted && setFailed(true),
    );
    return () => {
      wanted = false;
    };
  }, [isOpen]);
  useLayoutEffect(() => {
    if (isOpen) root.current?.focus({ preventScroll: true });
  }, [isOpen]);

  return (
    <>
      <button
        type="button"
        class="report-button"
        title="Today's service report (R)"
        aria-label="Today's service report"
        aria-expanded={isOpen}
        onClick={() => (open.value = !isOpen)}
      >
        🧾
      </button>
      {isOpen && (
        <section class="report" ref={root} tabIndex={-1} role="dialog" aria-label="Service report">
          {recap ? (
            <Receipt recap={recap} onClose={() => (open.value = false)} />
          ) : (
            <p role="status">{failed ? "Couldn't read today's sessions." : 'Adding up the day…'}</p>
          )}
        </section>
      )}
    </>
  );
}

function Receipt({ recap, onClose }: { recap: RecapResponse; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [showRepos, setShowRepos] = useState(false);
  const rows = receiptRows(recap, showRepos);
  useLayoutEffect(() => {
    if (canvas.current) drawReceipt(canvas.current, rows);
  }, [recap, showRepos]);

  const save = () =>
    canvas.current?.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = receiptFileName(recap);
      link.click();
      // After the click has started the download.
      setTimeout(() => URL.revokeObjectURL(link.href), 1_000);
    });

  return (
    <>
      <div class="report-paper">
        <canvas ref={canvas} role="img" aria-label={receiptText(rows)} />
      </div>
      <div class="report-actions">
        <label>
          <input
            type="checkbox"
            checked={showRepos}
            onChange={(e) => setShowRepos(e.currentTarget.checked)}
          />
          Show the names of the kitchens
        </label>
        <button type="button" onClick={save}>
          Save as image
        </button>
        <button type="button" class="report-close" onClick={onClose}>
          Close
        </button>
      </div>
    </>
  );
}
