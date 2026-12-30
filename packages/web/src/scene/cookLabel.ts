/**
 * What floats above a cook: a flag on a pick, with the name on tape, what they cook on a tiny
 * ticket, or a stamp when they need you. `logic/labels.ts` decides where each one goes and how
 * much it says; this file measures a text once and then only moves things with `transform`.
 */
import type { Activity, CookState, FailureReason } from 'orderup-shared';
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type { Cue } from '../logic/anim';
import { failureText } from '../logic/cook';
import {
  labelBox,
  labelRank,
  placeLabels,
  tinyTarget,
  type LabelItem,
  type LabelLevel,
  type LabelPlace,
  type Size,
} from '../logic/labels';
import { makeIcon, setIcon, STATE_ICONS, toolIcon } from '../ui/icons';
import './cookLabel.css';

export interface View {
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
}

export interface LabelText {
  state: CookState;
  activity: Activity | null;
  failure?: FailureReason;
  /** Null for a commis: they stand next to a cook who has one. */
  name: string | null;
  crew: boolean;
  /** Walking, or nothing to say. */
  quiet: boolean;
}

/** Under these many pixels per metre a cook is small: a full flag would hide the kitchen. */
const SMALL = 27;
const TINY = 15;
/** Between the ticket and the tape. */
const FLAG_GAP = 2;

function div(name: string, ...children: Node[]): HTMLDivElement {
  const el = document.createElement('div');
  el.className = name;
  el.append(...children);
  return el;
}

export class CookLabel {
  readonly object: CSS2DObject;
  /** Asked for by the walker or the mouse: says everything. */
  focused = false;
  state: CookState = 'idle';
  private readonly text = document.createElement('span');
  private readonly icon = makeIcon('whisk');
  private readonly bubble = div('bubble', this.icon, this.text);
  private readonly name = document.createElement('span');
  private readonly nameIcon = makeIcon('cup');
  private readonly dotIcon = makeIcon('cup');
  private readonly tag = div('tag', div('tag-state', this.nameIcon), this.name);
  private readonly flag = div('flag', this.bubble);
  private readonly pick = div('pick');
  private readonly dot = div('token label-dot', this.dotIcon);
  private said = '';
  private drawn = '';
  /** Measured once per text. */
  private sizes: { full: Size; name: Size | null } | null = null;

  constructor(readonly commis: boolean) {
    const el = div(commis ? 'cook-label commis' : 'cook-label', this.pick, this.flag);
    if (!commis) {
      this.flag.append(this.tag);
      el.append(this.dot);
    }
    el.dataset.level = 'none';
    this.object = new CSS2DObject(el);
    this.object.position.set(0, commis ? 2.1 : 2.02, 0);
    // The element has no size: a corner is as good as the middle, and needs no layout.
    this.object.center.set(0, 0);
  }

  say(label: LabelText): void {
    const { state, activity, failure, name, crew, quiet } = label;
    const stamp = failure
      ? failureText(failure)
      : state === 'waiting'
        ? 'Needs you'
        : state === 'done'
          ? 'Order up!'
          : null;
    const working = state === 'working' && activity ? activity : null;
    const text = quiet
      ? null
      : (stamp ?? (working && (tinyTarget(working.target) ?? working.tool)));
    const tool = working?.tool ?? '';
    const said = `${text}|${tool}|${state}|${name}|${crew}`;
    if (said === this.said) return;
    this.said = said;
    this.sizes = null;
    this.state = state;
    const { dataset } = this.object.element;
    dataset.state = state;
    this.bubble.hidden = text === null;
    this.bubble.classList.toggle('stamp', stamp !== null);
    this.text.textContent = text;
    setIcon(this.icon, stamp ? STATE_ICONS[state] : toolIcon(tool));
    setIcon(this.nameIcon, STATE_ICONS[state]);
    setIcon(this.dotIcon, STATE_ICONS[state]);
    this.name.textContent = name;
    this.tag.dataset.kind = crew ? 'crew' : 'observed';
  }

  /** "Order up!" and "Needs you" hit the paper. */
  cue(_cue: Cue, reduced: boolean): void {
    if (reduced || typeof this.bubble.animate !== 'function') return;
    this.bubble.animate(
      [
        { opacity: 0, transform: 'scale(2) rotate(8deg)' },
        { opacity: 1, transform: 'scale(0.92)', offset: 0.55 },
        { transform: 'none' },
      ],
      { duration: 300, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }

  /** Where it stands on screen, or null when it says nothing now. */
  item(id: string, figure: THREE.Object3D, view: View): LabelItem | null {
    if (!this.object.visible || !this.said) return null;
    if (this.commis && this.bubble.hidden) return null;
    const at = project(figure, this.object.position.y, view);
    if (!at.visible) return null;
    const { full, name } = (this.sizes ??= this.measure());
    if (!full.width) {
      // Not laid out yet.
      this.sizes = null;
      return null;
    }
    const rank = labelRank(this.state, this.focused, this.commis);
    return { id, x: at.x, y: at.y, rank, full, name, max: this.most(at.scale) };
  }

  private most(scale: number): LabelLevel {
    if (this.focused) return 'full';
    if (this.commis) return scale < SMALL * 1.5 ? 'none' : 'full';
    if (this.state === 'waiting' || this.state === 'done') return 'full';
    return scale < TINY ? 'dot' : scale < SMALL ? 'name' : 'full';
  }

  private measure(): { full: Size; name: Size | null } {
    const said = this.bubble.hidden
      ? { width: 0, height: 0 }
      : { width: this.bubble.offsetWidth, height: this.bubble.offsetHeight + FLAG_GAP };
    if (this.commis) return { full: said, name: null };
    const name = { width: this.tag.offsetWidth, height: this.tag.offsetHeight };
    const width = Math.max(said.width, name.width);
    return { full: { width, height: said.height + name.height }, name };
  }

  /** The text may be wider now: the fonts have arrived. */
  forget(): void {
    this.sizes = null;
  }

  place({ level, dx, dy }: LabelPlace): void {
    const x = Math.round(dx);
    const y = Math.round(dy);
    const drawn = `${level} ${x} ${y}`;
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    this.object.element.dataset.level = level;
    const move = `translate(${x}px, ${y}px)`;
    this.flag.style.transform = `${move} translate(-50%, -100%)`;
    this.dot.style.transform = `${move} translate(-50%, -100%)`;
    this.pick.style.transform = pickLine(x, y);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.element.remove();
  }
}

/** From the cook's head to the bottom of the flag. A 1 px square, stretched and turned. */
function pickLine(dx: number, dy: number): string {
  const length = Math.hypot(dx, dy);
  if (dy > -4) return 'scale(0)';
  return `rotate(${Math.atan2(dx, -dy).toFixed(3)}rad) scale(1, ${length.toFixed(1)})`;
}

/** Where every label was drawn last. */
export class LabelLayout {
  private places = new Map<string, LabelPlace>();
  private items: LabelItem[] = [];

  /** `labels`: by a name of their own. Reads all sizes before it writes anything. */
  arrange(
    labels: Iterable<{ id: string; label: CookLabel; figure: THREE.Object3D }>,
    view: View,
    edges: { top: number; right: number; bottom: number },
  ): void {
    const all = [...labels];
    this.items = all.flatMap(({ id, label, figure }) => label.item(id, figure, view) ?? []);
    this.places = placeLabels(this.items, this.places, view, edges);
    for (const { id, label } of all) {
      label.place(this.places.get(id) ?? { level: 'none', dx: 0, dy: 0 });
    }
  }

  /** The label under a point of the window. */
  at(x: number, y: number): string | null {
    const hit = this.items.find((item) => {
      const place = this.places.get(item.id);
      const box = place && labelBox(item, place);
      return box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    });
    return hit?.id ?? null;
  }
}

const projected = new THREE.Vector3();

/** Where a point `height` metres above an object's origin lands in the window. */
export function project(o: THREE.Object3D, height: number, view: View) {
  const p = projected.set(0, height, 0).applyMatrix4(o.matrixWorld);
  const away = p.distanceTo(view.camera.position);
  p.project(view.camera);
  const slope = Math.tan((view.camera.fov * Math.PI) / 360);
  return {
    x: ((p.x + 1) / 2) * view.width,
    y: ((1 - p.y) / 2) * view.height,
    visible: Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1,
    /** Pixels per metre there. */
    scale: view.height / (2 * slope * away),
  };
}
