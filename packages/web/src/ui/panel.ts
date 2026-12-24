/**
 * The cook panel (F in walk mode, or click a cook in the overview): live activity for observed
 * cooks, a chat placeholder for crew cooks until V1.
 */
import type { SessionView } from 'orderup-shared';
import { resumeCommand } from '../logic/resume';
import { contextGauge, type ContextGauge } from '../logic/context';
import { displayName, failureText, formatTokens, shortTarget, totalTokens } from '../logic/cook';
import { copyButton } from './copyButton';

const STATE_TEXT: Record<SessionView['state'], string> = {
  working: 'Cooking at the station',
  waiting: 'Ringing the bell: needs you',
  done: 'Order up! Turn finished',
  idle: 'On a coffee break',
};

export interface PanelModel {
  title: string;
  subtitle: string;
  kind: SessionView['kind'];
  state: SessionView['state'];
  stateText: string;
  activity: { tool: string; target: string | null; for: string } | null;
  context: (ContextGauge & { model: string | null }) | null;
  tokens: { label: string; value: string }[];
  commis: { name: string; doing: string }[];
  cwd: string;
  uptime: string;
}

export function panelModel(s: SessionView, now: number): PanelModel {
  const gauge = contextGauge(s.context);
  return {
    title: displayName(s),
    subtitle: s.agent ? `Crew · ${s.agent.role}` : s.repo ? `Observed · ${s.repo}` : 'Observed',
    kind: s.kind,
    state: s.state,
    stateText: s.failure ? `${failureText(s.failure)}: the turn stopped` : STATE_TEXT[s.state],
    activity: s.activity
      ? {
          tool: s.activity.failed ? `${s.activity.tool} failed` : s.activity.tool,
          target: s.activity.target,
          for: duration(now - s.activity.since),
        }
      : null,
    context: gauge && { ...gauge, model: s.context?.model ?? null },
    tokens: [
      { label: 'Total', value: formatTokens(totalTokens(s.tokens)) },
      { label: 'Input', value: formatTokens(s.tokens.input) },
      { label: 'Output', value: formatTokens(s.tokens.output) },
      { label: 'Cache read', value: formatTokens(s.tokens.cacheRead) },
      { label: 'Cache write', value: formatTokens(s.tokens.cacheWrite) },
    ],
    commis: s.subagents.map((sub) => ({
      name: sub.type ?? 'commis',
      doing: sub.activity
        ? `${sub.activity.tool}${sub.activity.target ? ` · ${shortTarget(sub.activity.target)}` : ''}`
        : sub.state,
    })),
    cwd: s.cwd,
    uptime: duration(now - s.startedAt),
  };
}

/** `42s`, `3m 05s`, `2h 10m`. */
export function duration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

export class Panel {
  private readonly root: HTMLElement;
  private sessionId: string | null = null;
  private renderedKind: string | null = null;
  private body!: HTMLElement;
  /** What the copy buttons act on. */
  private current: SessionView | null = null;
  onClose: () => void = () => {};

  constructor(parent: HTMLElement) {
    this.root = el('aside', 'panel');
    this.root.hidden = true;
    this.root.tabIndex = -1;
    this.root.setAttribute('aria-live', 'polite');
    parent.append(this.root);
  }

  get openId(): string | null {
    return this.sessionId;
  }

  open(session: SessionView, now: number): void {
    this.sessionId = session.sessionId;
    this.renderedKind = null;
    this.root.hidden = false;
    this.render(session, now);
  }

  close(): void {
    if (!this.sessionId) return;
    this.sessionId = null;
    this.root.hidden = true;
    this.onClose();
  }

  /** Move the keyboard into the panel, so Tab reaches its buttons. */
  focus(): void {
    this.root.focus({ preventScroll: true });
  }

  /** Refresh with the latest session, or close if the cook left. */
  update(sessions: ReadonlyMap<string, SessionView>, now: number): void {
    if (!this.sessionId) return;
    const s = sessions.get(this.sessionId);
    if (!s) {
      this.close();
      return;
    }
    this.render(s, now);
  }

  private actions(kind: SessionView['kind']): HTMLElement {
    const actions = el('div', 'panel-actions');
    actions.append(copyButton('Copy directory', () => this.current?.cwd ?? ''));
    // The crew's sessions belong to the server (ADR-015): nobody else may resume them.
    if (kind === 'observed') {
      actions.append(
        copyButton('Copy resume command', () =>
          this.current ? resumeCommand(this.current.cwd, this.current.sessionId) : '',
        ),
        el('p', 'muted', 'Resume is for a session whose terminal is closed.'),
      );
    }
    return actions;
  }

  private render(s: SessionView, now: number): void {
    const m = panelModel(s, now);
    this.current = s;
    // Rebuild the frame only when the kind changes, so buttons and the chat input keep focus.
    if (this.renderedKind !== m.kind) {
      this.renderedKind = m.kind;
      this.root.replaceChildren();
      const head = el('header', 'panel-head');
      const titles = el('div');
      titles.append(el('h2', 'panel-title'), el('div', 'panel-sub'));
      const close = el('button', 'panel-close', '×');
      close.title = 'Close (F or Esc)';
      close.addEventListener('click', () => this.close());
      head.append(titles, close);
      this.body = el('div', 'panel-body');
      this.root.append(head, this.body, this.actions(m.kind));
      if (m.kind === 'crew') this.root.append(chatBox());
    }
    this.root.dataset.state = m.state;
    this.root.querySelector('.panel-title')!.textContent = m.title;
    this.root.querySelector('.panel-sub')!.textContent = m.subtitle;

    const rows: HTMLElement[] = [];
    rows.push(section('Now', [el('div', `state state-${m.state}`, m.stateText)]));
    if (m.activity) {
      const act = el('div', 'activity');
      act.append(el('span', 'tool', m.activity.tool));
      if (m.activity.target) act.append(el('code', 'target', m.activity.target));
      act.append(el('span', 'muted', `for ${m.activity.for}`));
      rows.push(section('Activity', [act]));
    }
    if (m.commis.length) {
      rows.push(
        section(
          `Commis (${m.commis.length})`,
          m.commis.map((c) => {
            const row = el('div', 'commis-row');
            row.append(el('span', 'tool', c.name), el('span', 'muted', c.doing));
            return row;
          }),
        ),
      );
    }
    if (m.context) {
      const lines: HTMLElement[] = [el('div', 'context-text', m.context.text)];
      if (m.context.share !== null) {
        const bar = el('div', `context-bar${m.context.nearlyFull ? ' nearly-full' : ''}`);
        const fill = el('div');
        fill.style.width = `${m.context.share * 100}%`;
        bar.append(fill);
        lines.push(bar);
      }
      if (m.context.model) lines.push(el('div', 'muted small', m.context.model));
      rows.push(section('Context', lines));
    }
    const table = el('dl', 'tokens');
    for (const t of m.tokens) table.append(el('dt', '', t.label), el('dd', '', t.value));
    rows.push(section('Ticket', [table]));
    const where = el('div', 'muted small');
    where.append(el('code', '', m.cwd), document.createTextNode(` · up ${m.uptime}`));
    rows.push(where);
    if (m.kind === 'observed') {
      rows.push(el('p', 'muted small', 'Observed cook: read-only, OrderUp spends no tokens here.'));
    }
    this.body.replaceChildren(...rows);
  }
}

function chatBox(): HTMLElement {
  const chat = el('div', 'chat');
  const log = el('div', 'chat-log');
  log.append(
    el(
      'div',
      'chat-msg system',
      'Crew cooks take orders in V1. For now this chat is a preview: messages are not sent.',
    ),
  );
  const form = el('form', 'chat-form');
  const input = el('input') as HTMLInputElement;
  input.type = 'text';
  input.placeholder = 'Talk to the crew (coming in V1)';
  input.disabled = true;
  const send = el('button', '', 'Send') as HTMLButtonElement;
  send.disabled = true;
  form.append(input, send);
  form.addEventListener('submit', (e) => e.preventDefault());
  chat.append(log, form);
  return chat;
}

function section(title: string, children: HTMLElement[]): HTMLElement {
  const s = el('section', 'panel-section');
  s.append(el('h3', '', title), ...children);
  return s;
}

function el(tag: string, className = '', text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
