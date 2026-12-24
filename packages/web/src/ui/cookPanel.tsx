/**
 * The cook panel (F in walk mode, or click a cook in the overview): live activity for observed
 * cooks, a chat placeholder for crew cooks until V1.
 */
import type { SessionView } from 'orderup-shared';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { resumeCommand } from '../logic/resume';
import { CopyButton } from './copyButton';
import { panelModel, type PanelModel } from './panel';
import './panel.css';

export function CookPanel(props: {
  /** Null when closed. */
  session: SessionView | null;
  now: number;
  /** Changes when the panel should take the focus, so Tab reaches its buttons. */
  focusRequest: number;
  onClose: () => void;
}) {
  const { session, now, focusRequest, onClose } = props;
  const root = useRef<HTMLElement>(null);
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
    >
      {session && <Content session={session} now={now} onClose={onClose} />}
    </aside>
  );
}

function Content(props: { session: SessionView; now: number; onClose: () => void }) {
  const { session, now, onClose } = props;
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
      <div class="panel-body">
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
      <div class="panel-actions">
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
      {m.kind === 'crew' && <ChatPreview />}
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

function ChatPreview() {
  return (
    <div class="chat">
      <div class="chat-log">
        <div class="chat-msg system">
          Crew cooks take orders in V1. For now this chat is a preview: messages are not sent.
        </div>
      </div>
      <form class="chat-form" onSubmit={(e) => e.preventDefault()}>
        <input type="text" placeholder="Talk to the crew (coming in V1)" disabled />
        <button type="submit" disabled>
          Send
        </button>
      </form>
    </div>
  );
}
