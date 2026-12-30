/** What the cook panel says about a session. Pure: `cookPanel.tsx` draws it. */
import type { SessionView } from 'orderup-shared';
import { contextGauge, type ContextGauge } from '../logic/context';
import { displayName, failureText, formatTokens, shortTarget, totalTokens } from '../logic/cook';

const STATE_TEXT: Record<SessionView['state'], string> = {
  working: 'Cooking at the station',
  waiting: 'Ringing the bell: needs you',
  done: 'Order up! Turn finished',
  idle: 'On a coffee break',
};

const STAMPS: Record<SessionView['state'], string> = {
  working: 'Cooking',
  waiting: 'Needs you',
  done: 'Order up!',
  idle: 'On a break',
};

export interface PanelModel {
  title: string;
  subtitle: string;
  kind: SessionView['kind'];
  state: SessionView['state'];
  stateText: string;
  /** The state in two words, for the stamp. */
  stamp: string;
  activity: { tool: string; target: string | null; for: string } | null;
  context: (ContextGauge & { model: string | null }) | null;
  tokens: { label: string; value: string }[];
  total: number;
  commis: { name: string; doing: string }[];
  cwd: string;
  uptime: string;
}

export function panelModel(s: SessionView, now: number): PanelModel {
  const gauge = contextGauge(s.context);
  return {
    title: displayName(s),
    subtitle: s.agent
      ? `Crew · ${s.agent.role}`
      : [s.kind === 'crew' ? 'Crew' : 'Observed', s.repo].filter(Boolean).join(' · '),
    kind: s.kind,
    state: s.state,
    stateText: s.failure ? `${failureText(s.failure)}: the turn stopped` : STATE_TEXT[s.state],
    stamp: s.failure ? 'Stopped' : STAMPS[s.state],
    activity: s.activity
      ? {
          tool: s.activity.failed ? `${s.activity.tool} failed` : s.activity.tool,
          target: s.activity.target,
          for: duration(now - s.activity.since),
        }
      : null,
    context: gauge && { ...gauge, model: s.context?.model ?? null },
    tokens: [
      { label: 'Input', value: formatTokens(s.tokens.input) },
      { label: 'Output', value: formatTokens(s.tokens.output) },
      { label: 'Cache read', value: formatTokens(s.tokens.cacheRead) },
      { label: 'Cache write', value: formatTokens(s.tokens.cacheWrite) },
    ],
    total: totalTokens(s.tokens),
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
