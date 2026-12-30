/** Draws a receipt on a canvas: the preview is exactly the picture that gets saved. */
import type { ReceiptRow } from '../logic/receipt';
import { css, palette } from '../palette';

const WIDTH = 320;
const MARGIN = 24;
/** Sharp on a phone, and big enough to post. */
const SCALE = 3;
const TOOTH = 8;
/** The ticket printer (ADR-021). */
const PRINT = "'Martian Mono', ui-monospace, Menlo, Consolas, monospace";
/** Double height, as a ticket printer makes a line bigger. */
const TALL = 1.45;

const HEIGHTS: Record<ReceiptRow['kind'], number> = { title: 44, text: 24, pair: 24, rule: 20 };

/** Ready to draw with, or not coming: the picture is fine either way. */
export async function receiptFonts(): Promise<void> {
  await document.fonts?.load(`800 22px ${PRINT}`).catch(() => []);
}

export function drawReceipt(canvas: HTMLCanvasElement, rows: readonly ReceiptRow[]): void {
  const height = rows.reduce((sum, r) => sum + HEIGHTS[r.kind], 0) + MARGIN * 2;
  canvas.width = WIDTH * SCALE;
  canvas.height = height * SCALE;
  canvas.style.aspectRatio = `${WIDTH} / ${height}`;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.setTransform(SCALE, 0, 0, SCALE, 0, 0);

  // Paper, torn at both ends.
  g.fillStyle = css(palette.ticket);
  g.beginPath();
  g.moveTo(0, TOOTH);
  for (let x = 0; x < WIDTH; x += TOOTH * 2) {
    g.lineTo(x + TOOTH, 0);
    g.lineTo(x + TOOTH * 2, TOOTH);
  }
  for (let x = WIDTH; x > 0; x -= TOOTH * 2) {
    g.lineTo(x, height - TOOTH);
    g.lineTo(x - TOOTH, height);
  }
  g.lineTo(0, height - TOOTH);
  g.closePath();
  g.fill();

  g.textBaseline = 'middle';
  g.fontStretch = 'condensed';
  let y = MARGIN;
  for (const row of rows) {
    const middle = y + HEIGHTS[row.kind] / 2;
    y += HEIGHTS[row.kind];
    g.fillStyle = css(palette.ticketInk);
    if (row.kind === 'rule') {
      g.strokeStyle = css(palette.ticketInk);
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(MARGIN, middle);
      g.lineTo(WIDTH - MARGIN, middle);
      g.stroke();
    } else if (row.kind === 'pair') {
      g.font = `500 13px ${PRINT}`;
      const room = WIDTH - MARGIN * 2 - g.measureText(row.value).width - 12;
      g.textAlign = 'right';
      g.fillText(row.value, WIDTH - MARGIN, middle);
      g.textAlign = 'left';
      g.fillText(fit(g, row.label, room), MARGIN, middle);
    } else {
      const title = row.kind === 'title';
      g.font = `${title ? '800 22px' : '500 13px'} ${PRINT}`;
      g.textAlign = 'center';
      const text = fit(g, row.text, WIDTH - MARGIN * 2);
      g.save();
      g.translate(WIDTH / 2, middle);
      if (title) g.scale(1, TALL);
      g.fillText(text, 0, 0);
      g.restore();
    }
  }
}

function fit(g: CanvasRenderingContext2D, text: string, room: number): string {
  let shown = text;
  while (shown.length > 1 && g.measureText(shown).width > room) shown = `${shown.slice(0, -2)}…`;
  return shown;
}
