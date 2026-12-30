/** A cork board on the left wall: the first cards of a list, drawn on a canvas. */
import * as THREE from 'three';
import { wrap, type Board, type BoardItem } from '../logic/boards';
import { ROOM, type Point } from '../logic/layout';
import { css, palette } from '../palette';

const WIDTH = 1.5;
const HEIGHT = 1.15;
const W = 900;
const H = (W * HEIGHT) / WIDTH;
const COLUMNS = 3;
const ROWS = 3;
const HEADER = 92;
const GAP = 18;
const FONT = 'system-ui, sans-serif';
const TONES = { good: palette.leaf, bad: palette.tomato, busy: palette.brass };

const paper = new THREE.PlaneGeometry(WIDTH, HEIGHT);
const frame = frameGeometry(WIDTH, HEIGHT, 0.055);
const frameMaterial = new THREE.MeshStandardMaterial({ color: palette.wood, roughness: 0.55 });
const PIN = [palette.tomato, palette.mustard, palette.blue, palette.basil];

export class WallBoard {
  readonly object = new THREE.Group();
  /** Where a reader looks at. */
  readonly spot: Point;
  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  /** What is on it, to redraw only a change. */
  private drawn = '';

  constructor(z: number) {
    this.spot = { x: ROOM.minX, z };
    this.canvas.width = W;
    this.canvas.height = H;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    const cork = new THREE.Mesh(
      paper,
      new THREE.MeshStandardMaterial({ map: this.texture, roughness: 1 }),
    );
    cork.position.z = 0.02;
    cork.receiveShadow = true;
    const wood = new THREE.Mesh(frame, frameMaterial);
    wood.castShadow = true;
    this.object.add(wood, cork);
    this.object.position.set(ROOM.minX + 0.03, 1.75, z);
    this.object.rotation.y = Math.PI / 2;
  }

  isHit(ray: THREE.Raycaster): boolean {
    return this.object.visible && ray.intersectObject(this.object).length > 0;
  }

  draw(board: Board): void {
    const next = JSON.stringify(board);
    if (next === this.drawn) return;
    this.drawn = next;
    const g = this.canvas.getContext('2d');
    if (!g) return;
    g.fillStyle = css(palette.blueDeep);
    g.fillRect(0, 0, W, H);
    // A line of enamel around it, like on the tray.
    g.strokeStyle = css(palette.tape);
    g.lineWidth = 4;
    g.strokeRect(12, 12, W - 24, H - 24);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = css(palette.ticket);
    g.font = `bold 48px ${FONT}`;
    g.fillText(board.title, GAP * 2, HEADER / 2 + 10);
    if (board.items.length) {
      g.textAlign = 'right';
      g.fillText(String(board.items.length), W - GAP * 2, HEADER / 2 + 10);
      drawCards(g, board.items);
    } else if (board.note) {
      g.textAlign = 'center';
      g.font = `34px ${FONT}`;
      const fits = (line: string) => g.measureText(line).width <= W * 0.8;
      wrap(board.note, fits, 5).forEach((line, i, all) =>
        g.fillText(line, W / 2, H / 2 + (i - (all.length - 1) / 2) * 46),
      );
    }
    this.texture.needsUpdate = true;
  }
}

function drawCards(g: CanvasRenderingContext2D, items: readonly BoardItem[]): void {
  const side = GAP * 1.7;
  const w = (W - side * 2 - GAP * (COLUMNS - 1)) / COLUMNS;
  const h = (H - HEADER - side - GAP * (ROWS - 1)) / ROWS;
  const room = COLUMNS * ROWS;
  // The last card counts the ones without room.
  const shown = items.length > room ? room - 1 : items.length;
  const fits = (line: string) => g.measureText(line).width <= w - 28;
  for (let i = 0; i < Math.min(items.length, room); i++) {
    const x = side + (i % COLUMNS) * (w + GAP);
    const y = HEADER + Math.floor(i / COLUMNS) * (h + GAP);
    g.fillStyle = css(palette.navy);
    g.fillRect(x + 4, y + 6, w, h);
    g.fillStyle = css(palette.ticket);
    g.fillRect(x, y, w, h);
    g.fillStyle = css(PIN[i % PIN.length]!);
    g.beginPath();
    g.arc(x + w - 18, y + 16, 8, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = css(palette.ticketInk);
    if (i >= shown) {
      g.textAlign = 'center';
      g.font = `bold 34px ${FONT}`;
      g.fillText(`+${items.length - shown} more`, x + w / 2, y + h / 2);
      return;
    }
    const item = items[i]!;
    if (item.tone) {
      g.fillStyle = css(TONES[item.tone]);
      g.fillRect(x, y, 8, h);
      g.fillStyle = css(palette.ticketInk);
    }
    g.textAlign = 'left';
    g.font = `bold 30px ${FONT}`;
    g.fillText(item.label, x + 14, y + 26);
    g.font = `25px ${FONT}`;
    wrap(item.title, fits, 3).forEach((line, n) => g.fillText(line, x + 14, y + 62 + n * 30));
    g.fillStyle = css(palette.ticketAccent);
    g.font = `bold 20px ${FONT}`;
    const [tags] = wrap(item.tags.join(' · '), fits, 1);
    if (tags) g.fillText(tags, x + 14, y + h - 18);
  }
}

/** A wooden frame with round corners around a hole of `w` by `h`, bevelled towards the reader. */
function frameGeometry(w: number, h: number, width: number): THREE.BufferGeometry {
  const outline = (shape: THREE.Path, x: number, y: number, r: number) => {
    shape
      .moveTo(-x + r, -y)
      .lineTo(x - r, -y)
      .quadraticCurveTo(x, -y, x, -y + r);
    shape.lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y);
    shape.lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r);
    shape.lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  };
  const wood = new THREE.Shape();
  outline(wood, w / 2 + width, h / 2 + width, 0.05);
  const hole = new THREE.Path();
  outline(hole, w / 2 - 0.005, h / 2 - 0.005, 0.02);
  wood.holes.push(hole);
  return new THREE.ExtrudeGeometry(wood, {
    depth: 0.035,
    bevelSize: 0.01,
    bevelThickness: 0.01,
    bevelSegments: 2,
    curveSegments: 5,
  });
}
