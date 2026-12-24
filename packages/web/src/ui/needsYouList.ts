/** The "Needs you" list: waiting cooks, longest wait first. Click one to go to it. */
import type { WaitingCook } from '../logic/needsYou';
import { duration } from './panel';

export class NeedsYouList {
  private readonly root = document.createElement('section');
  private readonly title = document.createElement('h2');
  private readonly list = document.createElement('ul');
  private readonly rows = new Map<
    string,
    { item: HTMLLIElement; name: Text; time: HTMLElement; problem: HTMLElement }
  >();

  constructor(
    parent: HTMLElement,
    private readonly onPick: (id: string) => void,
  ) {
    this.root.className = 'needs-you';
    this.root.hidden = true;
    this.root.append(this.title, this.list);
    parent.append(this.root);
  }

  /** Rows are kept and moved, never rebuilt, so the one with the focus keeps it. */
  update(cooks: readonly WaitingCook[], now: number): void {
    this.root.hidden = !cooks.length;
    const title = `Needs you (${cooks.length})`;
    if (this.title.textContent !== title) this.title.textContent = title;

    const ids = new Set(cooks.map((c) => c.id));
    for (const [id, row] of this.rows) {
      if (ids.has(id)) continue;
      row.item.remove();
      this.rows.delete(id);
    }
    cooks.forEach((cook, i) => {
      let row = this.rows.get(cook.id);
      if (!row) {
        row = this.row(cook.id);
        this.rows.set(cook.id, row);
      }
      row.name.data = cook.name;
      row.problem.textContent = cook.problem ?? '';
      row.problem.hidden = !cook.problem;
      row.time.textContent = duration(now - cook.since);
      if (this.list.children[i] !== row.item) {
        this.list.insertBefore(row.item, this.list.children[i] ?? null);
      }
    });
  }

  private row(id: string) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    const label = document.createElement('span');
    const name = document.createTextNode('');
    const time = document.createElement('span');
    button.type = 'button';
    button.title = 'Go to this cook (N for the next one)';
    time.className = 'needs-you-time';
    const problem = document.createElement('small');
    label.append(name, problem);
    button.append(label, time);
    button.addEventListener('click', () => this.onPick(id));
    item.append(button);
    return { item, name, time, problem };
  }
}
