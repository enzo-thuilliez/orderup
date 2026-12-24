import type { SessionView } from 'orderup-shared';
import { describe, expect, it } from 'vitest';
import {
  inKitchen,
  kitchenEntries,
  kitchenInUrl,
  kitchenName,
  kitchenStatus,
  withKitchen,
} from '../src/logic/kitchens';

const DAY = 86_400_000;
const s = (sessionId: string, repoId?: string, state: SessionView['state'] = 'working') =>
  ({ sessionId, ...(repoId ? { repoId } : {}), state, updatedAt: 5 }) as SessionView;

describe('kitchens', () => {
  it('keeps the cooks of one repo, or those of none', () => {
    const all = new Map([s('a', '/r/one'), s('b', '/r/two'), s('c')].map((x) => [x.sessionId, x]));
    expect([...inKitchen(all, '/r/one').keys()]).toEqual(['a']);
    expect([...inKitchen(all, null).keys()]).toEqual(['c']);
    expect(inKitchen(all, '/r/three').size).toBe(0);
  });

  it('puts who needs you first, then open kitchens, then the latest used', () => {
    const list = kitchenEntries(
      [
        { id: '/r/old', lastUsedAt: 1 },
        { id: '/r/recent', lastUsedAt: 2 },
        { id: '/r/busy', lastUsedAt: 0 },
      ],
      [s('a', '/r/busy'), s('b', '/r/new', 'waiting'), s('c', '/r/new')],
    );
    expect(list.map((k) => k.name)).toEqual(['new', 'busy', 'recent', 'old']);
    expect(list[0]).toMatchObject({ cooks: 2, waiting: 1 });
  });

  it('names a repo by its folder, and says where it is', () => {
    expect(kitchenName('/home/me/code/app')).toBe('app');
    expect(kitchenName('C:\\code\\app')).toBe('app');
    expect(kitchenName('/srv/app.git')).toBe('app');
    expect(kitchenName(null)).toBe('Other sessions');
    const [entry] = kitchenEntries([{ id: '/home/me/code/app', lastUsedAt: null }], []);
    expect(entry!.place).toBe('…/me/code');
  });

  it('says how busy a kitchen is', () => {
    const entry = { id: null, name: '', place: null, cooks: 0, waiting: 0, lastUsedAt: null };
    expect(kitchenStatus({ ...entry, cooks: 1 }, 0)).toBe('1 cook');
    expect(kitchenStatus({ ...entry, cooks: 3, waiting: 2 }, 0)).toBe('3 cooks · 2 need you');
    expect(kitchenStatus(entry, 0)).toBe('Closed');
    expect(kitchenStatus({ ...entry, lastUsedAt: DAY }, 2.5 * DAY)).toBe('Closed · 1 day ago');
  });

  it('keeps the choice in the address, next to the rest', () => {
    expect(kitchenInUrl('?fps')).toBeUndefined();
    const url = withKitchen('?fps=1', '/r/a b&c');
    expect(kitchenInUrl(url)).toBe('/r/a b&c');
    expect(url).toContain('fps=1');
    expect(kitchenInUrl(withKitchen('', null))).toBeNull();
    expect(withKitchen(withKitchen('', '/r/a'), undefined)).toBe('');
  });
});
