/**
 * The cook panel (F in walk mode, or click a cook in the overview): what it does now, its terminal
 * and its changes. The head chef's also takes orders; every other cook is read-only (ADR-017).
 */
import type { SessionView } from 'orderup-shared';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { resumeCommand } from '../logic/resume';
import { isTalkingChef, type CookDesk } from '../net/cookDesk';
import { Changes, Terminal } from './cookLog';
import { CopyButton } from './copyButton';
import { panelModel, type PanelModel } from './panel';
import { TalkForm } from './talkForm';
import './panel.css';

const TABS = ['Now', 'Terminal', 'Changes'] as const;
type Tab = (typeof TABS)[number];

export function CookPanel(props: {
  /** Null when closed. */
  session: SessionView | null;
  now: number;
  desk: CookDesk;
  /** Changes when the panel should take the focus, so Tab reaches its buttons. */
  focusRequest: number;
  onClose: () => void;
}) {
  const { session, now, desk, focusRequest, onClose } = props;
  const root = useRef<HTMLElement>(null);
  // Kept from one cook to the next.
  const [tab, setTab] = useState<Tab>('Now');
  useLayoutEffect(() => {
    if (focusRequest) root.current?.focus({ preventScroll: true });
  }, [focusRequest]);
  return (
    <aside
      class="panel"
      ref={root}
      tabIndex={-1}
      aria-label="Cook"
      hidden={!session}
      data-state={session?.state}
      data-wide={tab !== 'Now' || undefined}
    >
      {session && (
        <Content key={session.sessionId} {...{ session, now, desk, tab, setTab, onClose }} />
      )}
    </aside>
  );
}

function Content(props: {
  session: SessionView;
  now: number;
  desk: CookDesk;
  tab: Tab;
  setTab: (tab: Tab) => void;
  onClose: () => void;
}) {
  const { session, now, desk, tab, setTab, onClose } = props;
  const [commis, setCommis] = useState<string | null>(null);
  // A commis can leave while you read it.
  const subagentId = session.subagents.some((s) => s.subagentId === commis) ? commis : null;
  const cook = { sessionId: session.sessionId, subagentId };
  const m = panelModel(session, now);
  return (
    <>
      <header class="panel-head">
        <div>
          <h2 class="panel-title">{m.title}</h2>
          <div class="panel-sub">{m.subtitle}</div>
        </div>
        <button
          type="button"
          class="panel-close"
          title="Close (F or Esc)"
          aria-label="Close"
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <div class="panel-tabs" role="group" aria-label="Show">
        {TABS.map((name) => (
          <button type="button" key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
        {tab !== 'Now' && session.subagents.length > 0 && (
          <select
            aria-label="Cook"
            value={subagentId ?? ''}
            onChange={(e) => setCommis(e.currentTarget.value || null)}
          >
            <option value="">{m.title}</option>
            {session.subagents.map((s) => (
              <option key={s.subagentId} value={s.subagentId}>
                {s.station ?? s.type ?? 'commis'}
              </option>
            ))}
          </select>
        )}
      </div>
      {tab === 'Terminal' && <Terminal desk={desk} cook={cook} />}
      {tab === 'Changes' && <Changes desk={desk} cook={cook} />}
      <div class="panel-body" hidden={tab !== 'Now'}>
        <Section title="Now">
          {/* The one line worth reading out when it changes. */}
          <div class={`state state-${m.state}`} role="status">
            {m.stateText}
          </div>
        </Section>
        {m.activity && (
          <Section title="Activity">
            <div class="activity">
              <span class="tool">{m.activity.tool}</span>
              {m.activity.target && <code class="target">{m.activity.target}</code>}
              <span class="muted">for {m.activity.for}</span>
            </div>
          </Section>
        )}
        {m.commis.length > 0 && (
          <Section title={`Commis (${m.commis.length})`}>
            {m.commis.map((c, i) => (
              <div class="commis-row" key={i}>
                <span class="tool">{c.name}</span>
                <span class="muted">{c.doing}</span>
              </div>
            ))}
          </Section>
        )}
        {m.context && <Context context={m.context} />}
        <Section title="Ticket">
          <dl class="tokens">
            {m.tokens.map((t) => [<dt key={t.label}>{t.label}</dt>, <dd>{t.value}</dd>])}
          </dl>
        </Section>
        <div class="muted small">
          <code>{m.cwd}</code> · up {m.uptime}
        </div>
        {m.kind === 'observed' && (
          <p class="muted small">Observed cook: read-only, OrderUp spends no tokens here.</p>
        )}
      </div>
      <div class="panel-actions" hidden={tab !== 'Now'}>
        {/* Keyed by session: "Copied" must not stay when the panel moves to another cook. */}
        <CopyButton key={`cwd ${session.sessionId}`} label="Copy directory" text={() => m.cwd} />
        {/* The crew's sessions belong to the server (ADR-015): nobody else may resume them. */}
        {m.kind === 'observed' && (
          <>
            <CopyButton
              key={`resume ${session.sessionId}`}
              label="Copy resume command"
              text={() => resumeCommand(session.cwd, session.sessionId)}
            />
            <p class="muted">Resume is for a session whose terminal is closed.</p>
          </>
        )}
      </div>
      {desk.crew && isTalkingChef(session) && (
        <TalkForm desk={desk} busy={session.state === 'working'} />
      )}
    </>
  );
}

function Section(props: { title: string; children: ComponentChildren }) {
  return (
    <section class="panel-section">
      <h3>{props.title}</h3>
      {props.children}
    </section>
  );
}

function Context({ context }: { context: NonNullable<PanelModel['context']> }) {
  return (
    <Section title="Context">
      <div class="context-text">{context.text}</div>
      {context.share !== null && (
        <div class={`context-bar${context.nearlyFull ? ' nearly-full' : ''}`}>
          <div style={{ width: `${context.share * 100}%` }} />
        </div>
      )}
      {context.model && <div class="muted small">{context.model}</div>}
    </Section>
  );
}
