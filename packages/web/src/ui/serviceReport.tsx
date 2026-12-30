/** Today's receipt (`R`, or the button on the rail): look at it, save it as a picture. */
import type { Signal } from '@preact/signals';
import type { RecapResponse } from 'orderup-shared';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { receiptFileName, receiptRows, receiptText } from '../logic/receipt';
import { sendOff, useDialog } from './motion';
import { drawReceipt, receiptFonts } from './receiptCanvas';
import './serviceReport.css';

export type LoadRecap = () => Promise<RecapResponse>;

export function ServiceReport(props: { open: Signal<boolean>; load: LoadRecap }) {
  const { open, load } = props;
  const isOpen = open.value;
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
  if (!isOpen) return null;
  return (
    <Frame onClose={() => (open.value = false)}>
      {recap ? (
        <Receipt recap={recap} onClose={() => (open.value = false)} />
      ) : (
        <p class="slip" role="status">
          {failed ? "Couldn't read today's sessions." : 'Adding up the day…'}
        </p>
      )}
    </Frame>
  );
}

function Frame({ onClose, children }: { onClose: () => void; children: ComponentChildren }) {
  const root = useRef<HTMLElement>(null);
  useDialog(root);
  useLayoutEffect(() => () => sendOff(root.current, { transform: 'translateY(-105%)' }), []);
  return (
    <>
      <div class="scrim" onClick={onClose} />
      <section
        class="report"
        ref={root}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Service report"
      >
        {children}
      </section>
    </>
  );
}

function Receipt({ recap, onClose }: { recap: RecapResponse; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [showRepos, setShowRepos] = useState(false);
  const rows = receiptRows(recap, showRepos);
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let wanted = true;
    drawReceipt(el, rows);
    // A canvas doesn't wait for the page's fonts.
    void receiptFonts().then(() => wanted && drawReceipt(el, rows));
    return () => {
      wanted = false;
    };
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
      <div class="report-actions slip">
        <label>
          <input
            type="checkbox"
            checked={showRepos}
            onChange={(e) => setShowRepos(e.currentTarget.checked)}
          />
          Show the names of the kitchens
        </label>
        <button type="button" class="btn btn-primary" onClick={save}>
          Save as image
        </button>
        <button type="button" class="btn report-close" onClick={onClose}>
          Close
        </button>
      </div>
    </>
  );
}
