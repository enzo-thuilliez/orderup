import type { SessionView } from 'orderup-shared';
import { describe, expect, it } from 'vitest';
import { trackOrders } from '../src/logic/orders';
import { freeRoom } from '../src/logic/room';

const cook = (tool: string | null, since = 0, target = 'a.ts') =>
  ({ sessionId: 's', activity: tool ? { tool, target, since } : null }) as SessionView;

describe('trackOrders', () => {
  it('counts each tool call once, the latest tool first', () => {
    let orders = trackOrders(new Map(), [cook('Edit', 1)]);
    const first = orders.get('s');
    orders = trackOrders(orders, [cook('Edit', 1)]);
    expect(orders.get('s')).toBe(first);
    orders = trackOrders(orders, [cook('Bash', 2, 'npm test')]);
    orders = trackOrders(orders, [cook(null)]);
    orders = trackOrders(orders, [cook('Edit', 3, 'b.ts')]);
    expect(orders.get('s')!.lines).toMatchObject([
      { tool: 'Edit', count: 2, target: 'b.ts' },
      { tool: 'Bash', count: 1, target: 'npm test' },
    ]);
    expect(trackOrders(orders, []).size).toBe(0);
  });
});

describe('freeRoom', () => {
  it('leaves the side of the list or the panel free, or the bottom on a phone', () => {
    const shut = { list: false, panel: false };
    expect(freeRoom(1600, 900, shut).right).toBeLessThan(0.02);
    expect(freeRoom(1600, 900, { ...shut, list: true }).right).toBeCloseTo(332 / 1600);
    const phone = freeRoom(390, 844, { list: false, panel: true });
    expect(phone.bottom).toBeGreaterThan(0.5);
    expect(phone.right).toBeLessThan(0.05);
  });
});
