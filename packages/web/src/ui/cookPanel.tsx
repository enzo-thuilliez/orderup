/**
 * The cook panel (F in walk mode, or click a cook in the overview): the order ticket of that cook,
 * hanging from the rail. What it does now, its terminal and its changes. The head chef's also takes
 * orders; every other cook is read-only (ADR-017).
 */
import type { SessionView } from 'orderup-shared';
import type { ComponentChildren, RefObject } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { formatTokens } from '../logic/cook';
import type { Order } from '../logic/orders';
import { resumeCommand } from '../logic/resume';
import { PHONE_WIDTH } from '../logic/room';
import { isTalkingChef, type CookDesk } from '../net/cookDesk';
import { CloseButton } from './closeButton';
import { Changes, Terminal } from './cookLog';
import { CopyButton } from './copyButton';
import { Icon, toolIcon } from './icons';
import { sendOff, useCount, useSheet } from './motion';
import { panelModel, type PanelModel } from './panel';
import { TalkForm } from './talkForm';
import './panel.css';

const TABS = ['Now', 'Terminal', 'Changes'] as const;
type Tab = (typeof TABS)[number];

interface PanelProps {
  now: number;
  desk: CookDesk;
  /** What it made since the page opened. */
  order: Order | undefined;
  onClose: () => void;
}

export function CookPanel(
  props: PanelProps & {
    /** Null when closed. */
    session: SessionView | null;
    /** Changes when the panel should take the focus, so Tab reaches its buttons. */
    focusRequest: number;
  },
) {
  const { session, focusRequest, ...rest } = props;
  const root = useRef<HTMLElement>(null);
  // Kept from one cook to the next.
  const [tab, setTab] = useState<Tab>('Now');
  useLayoutEffect(() => {
    if (focusRequest) root.current?.focus({ preventScroll: true });
  }, [focusRequest]);
  return (
    <aside
      class="panel slip slip-hang"
      ref={root}
      tabIndex={-1}
      aria-label="Cook"
      hidden={!session}
      data-state={session?.failure ? 'waiting' : session?.state}
      data-wide={tab !== 'Now' || undefined}
    >
      {session && (
        <Content key={session.sessionId} {...rest} {...{ session, tab, setTab, panel: root }} />
      )}
    </aside>
  );
}

function Content(
  props: PanelProps & {
    session: SessionView;
    panel: RefObject<HTMLElement | null>;
    tab: Tab;
    setTab: (tab: Tab) => void;
  },
) {
  const { session, now, desk, order, tab, setTab, panel, onClose } = props;
  const [commis, setCommis] = useState<string | null>(null);
  const head = useRef<HTMLElement>(null);
  useSheet(panel, head, (down) => down && onClose());
  // Torn off, once the cook's own data is out of it.
  useLayoutEffect(
    () => () => {
      const el = panel.current;
      if (el?.hidden) sendOff(el, sheetExit());
    },
    [],
  );
  // A commis can leave while you read it.
  const subagentId = session.subagents.some((s) => s.subagentId === commis) ? commis : null;
  const cook = { sessionId: session.sessionId, subagentId };
  const m = panelModel(session, now);
  return (
    <>
      <header class="panel-head" ref={head}>
        <div>
          <h2 class="panel-title tape">{m.title}</h2>
          <div class="panel-sub">
            {m.subtitle} · up {m.uptime}
          </div>
        </div>
        <span class="stamp" key={m.stamp}>
          {m.stamp}
        </span>
        <CloseButton keys="F or Esc" onClose={onClose} />
      </header>
      <div class="panel-tabs" role="group" aria-label="Show">
        {TABS.map((name) => (
          <button type="button" key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
        <i aria-hidden="true" style={{ transform: `translateX(${TABS.indexOf(tab) * 100}%)` }} />
      </div>
      {tab !== 'Now' && session.subagents.length > 0 && (
        <label class="panel-commis">
          Look at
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
        </label>
      )}
      {tab === 'Terminal' && <Terminal desk={desk} cook={cook} />}
      {tab === 'Changes' && <Changes desk={desk} cook={cook} />}
      <div class="panel-body" hidden={tab !== 'Now'}>
        {/* The one line worth reading out when it changes. */}
        <p class="state" role="status">
          {m.stateText}
        </p>
        {m.activity && (
          <div class="activity">
            <Icon name={toolIcon(session.activity!.tool)} />
            <b>{m.activity.tool}</b>
            <span class="activity-time">{m.activity.for}</span>
            {m.activity.target && <code>{m.activity.target}</code>}
          </div>
        )}
        {m.commis.length > 0 && (
          <Section title={`Commis · ${m.commis.length}`}>
            {m.commis.map((c, i) => (
              <div class="item" key={i}>
                <Icon name="hat" />
                <b>{c.name}</b>
                <span>{c.doing}</span>
              </div>
            ))}
          </Section>
        )}
        {order && order.lines.length > 0 && (
          <Section title="Made since you came in">
            {order.lines.map((line) => (
              <div class="item" key={line.tool}>
                <span class="item-count">{line.count}x</span>
                <b>{line.tool}</b>
                <span>{line.target}</span>
              </div>
            ))}
          </Section>
        )}
        {m.context && <Context context={m.context} />}
        <Section title="Tokens">
          <dl class="tokens">
            {m.tokens.map((t) => (
              <div key={t.label}>
                <dt>{t.label}</dt>
                <dd>{t.value}</dd>
              </div>
            ))}
          </dl>
        </Section>
        <div class="small">
          <code>{m.cwd}</code>
        </div>
        {m.kind === 'observed' && (
          <p class="small">You only watch this cook: OrderUp spends no tokens here.</p>
        )}
      </div>
      <div class="panel-actions" hidden={tab !== 'Now'}>
        <Total tokens={m.total} />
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
            <p>Resume is for a session whose terminal is closed.</p>
          </>
        )}
      </div>
      {desk.crew && isTalkingChef(session) && (
        <TalkForm desk={desk} busy={session.state === 'working'} />
      )}
    </>
  );
}

/** Up behind the rail, or down as a sheet. */
function sheetExit(): Keyframe {
  return { transform: window.innerWidth > PHONE_WIDTH ? 'translateY(-105%)' : 'translateY(105%)' };
}

function Section(props: { title: string; children: ComponentChildren }) {
  return (
    <section class="panel-section">
      <h3>{props.title}</h3>
      {props.children}
    </section>
  );
}

function Total({ tokens }: { tokens: number }) {
  const figure = useRef<HTMLElement>(null);
  useCount(figure, tokens, formatTokens);
  return (
    <div class="total">
      <span>Total tokens</span>
      <b ref={figure}>{formatTokens(tokens)}</b>
    </div>
  );
}

function Context({ context }: { context: NonNullable<PanelModel['context']> }) {
  return (
    <Section title="Context">
      <div class="context" data-high={context.nearlyFull || undefined}>
        <div class="context-text">
          {context.text}
          {context.nearlyFull && <b>Nearly full</b>}
        </div>
        {context.share !== null && (
          <div class="gauge" aria-hidden="true">
            <i style={{ transform: `scaleX(${context.share})` }} />
          </div>
        )}
        {context.model && <div class="small">{context.model}</div>}
      </div>
    </Section>
  );
}
