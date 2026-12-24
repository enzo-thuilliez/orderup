/** One kitchen per repo (ADR-017): which cooks belong to it, and the list to pick from. Pure. */
import type { RepoSummary, SessionView } from 'orderup-shared';

/** The kitchen on screen: a repo's id, or null for the sessions outside any repo. */
export type KitchenId = string | null;

export interface KitchenEntry {
  id: KitchenId;
  name: string;
  /** Where it is, short enough to tell two repos of the same name apart. */
  place: string | null;
  cooks: number;
  waiting: number;
  /** Epoch ms, or null when unknown. */
  lastUsedAt: number | null;
}

/** `?repo=` in the page address, so a reload or a second tab keeps its kitchen. */
const PARAM = 'repo';
/** Not a path, so never a repo's id. */
const OTHER = 'other';

export const kitchenOf = (session: SessionView): KitchenId => session.repoId ?? null;

export function inKitchen(
  sessions: ReadonlyMap<string, SessionView>,
  id: KitchenId,
): Map<string, SessionView> {
  return new Map([...sessions].filter(([, s]) => kitchenOf(s) === id));
}

const folders = (dir: string) => dir.split(/[\\/]/).filter(Boolean);

export function kitchenName(id: KitchenId): string {
  return id === null ? 'Other sessions' : (folders(id).pop() ?? id).replace(/(.)\.git$/, '$1');
}

function placeOf(id: KitchenId): string | null {
  if (id === null) return 'Outside any git repository';
  const parents = folders(id).slice(0, -1);
  return parents.length > 2 ? `…/${parents.slice(-2).join('/')}` : parents.join('/') || null;
}

/** Kitchens with cooks first, those that need you on top, then the latest used. */
export function kitchenEntries(
  repos: readonly RepoSummary[],
  sessions: Iterable<SessionView>,
): KitchenEntry[] {
  const entries = new Map<KitchenId, KitchenEntry>();
  const entry = (id: KitchenId): KitchenEntry => {
    let found = entries.get(id);
    if (!found) {
      found = {
        id,
        name: kitchenName(id),
        place: placeOf(id),
        cooks: 0,
        waiting: 0,
        lastUsedAt: null,
      };
      entries.set(id, found);
    }
    return found;
  };
  for (const { id, lastUsedAt } of repos) entry(id).lastUsedAt = lastUsedAt;
  for (const s of sessions) {
    const kitchen = entry(kitchenOf(s));
    kitchen.cooks++;
    if (s.state === 'waiting') kitchen.waiting++;
    kitchen.lastUsedAt = Math.max(kitchen.lastUsedAt ?? 0, s.updatedAt);
  }
  return [...entries.values()].sort(
    (a, b) =>
      Number(b.waiting > 0) - Number(a.waiting > 0) ||
      Number(b.cooks > 0) - Number(a.cooks > 0) ||
      (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) ||
      a.name.localeCompare(b.name),
  );
}

/** `2 cooks · 1 needs you`, or when the kitchen was last open. */
export function kitchenStatus(entry: KitchenEntry, now: number): string {
  if (entry.cooks > 0) {
    const cooks = `${entry.cooks} cook${entry.cooks === 1 ? '' : 's'}`;
    if (!entry.waiting) return cooks;
    return `${cooks} · ${entry.waiting} ${entry.waiting === 1 ? 'needs' : 'need'} you`;
  }
  if (entry.lastUsedAt === null) return 'Closed';
  const days = Math.floor((now - entry.lastUsedAt) / 86_400_000);
  if (days < 1) return 'Closed · used in the last 24 hours';
  return days < 60 ? `Closed · ${days} day${days === 1 ? '' : 's'} ago` : 'Closed · a while ago';
}

/** Undefined when the address names no kitchen: ask. */
export function kitchenInUrl(search: string): KitchenId | undefined {
  const value = new URLSearchParams(search).get(PARAM);
  if (!value) return undefined;
  return value === OTHER ? null : value;
}

export function withKitchen(search: string, id: KitchenId | undefined): string {
  const params = new URLSearchParams(search);
  if (id === undefined) params.delete(PARAM);
  else params.set(PARAM, id ?? OTHER);
  const next = params.toString();
  return next ? `?${next}` : '';
}
