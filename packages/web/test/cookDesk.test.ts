import { expect, it, vi } from 'vitest';
import type { CrewCommandDraft } from '../src/net/connection';
import { CookDesk, parseDeskMessage, type DeskRequest } from '../src/net/cookDesk';

function setup() {
  const send = vi.fn((_: DeskRequest) => true);
  const sendCrew = vi.fn((_: CrewCommandDraft) => true);
  return { send, sendCrew, desk: new CookDesk({ send, sendCrew, crew: true }) };
}

it('opens the log again after a reconnection, and only while someone reads it', () => {
  const { desk, send } = setup();
  const stop = desk.read({ sessionId: 's1', subagentId: null });
  desk.reconnected();
  expect(send.mock.calls.map(([m]) => m.type)).toEqual(['cook.log.open', 'cook.log.open']);
  // The answer to the first request comes late: it is not the one shown.
  const [first, second] = send.mock.calls.map(([m]) => (m as { id: string }).id);
  desk.receive({ type: 'cook.log', id: first!, ok: false, error: 'unknown_cook' });
  expect(desk.log.value).toEqual({ state: 'loading' });
  desk.receive({ type: 'cook.log', id: second!, ok: true, entries: [] });
  expect(desk.log.value).toEqual({ state: 'open', entries: [] });
  stop();
  desk.reconnected();
  expect(send).toHaveBeenCalledTimes(3);
  expect(send).toHaveBeenLastCalledWith({ type: 'cook.log.close' });
});

it('never repeats an order by itself: it costs tokens', () => {
  const { desk, sendCrew } = setup();
  desk.talk('soup');
  expect(desk.sending.value).toBe(true);
  desk.disconnected();
  desk.reconnected();
  expect(desk.sending.value).toBe(false);
  expect(desk.refusal.value).toContain('Check the kitchen');
  expect(sendCrew).toHaveBeenCalledTimes(1);
  sendCrew.mockReturnValue(false);
  desk.talk('soup');
  expect(desk.sending.value).toBe(false);
  expect(desk.refusal.value).toContain('Not connected');
});

it('parseDeskMessage keeps well-formed answers only', () => {
  const parse = (value: unknown) => parseDeskMessage(JSON.stringify(value));
  expect(parse({ type: 'ack', requestId: 'a', command: 'stop' })).not.toBeNull();
  expect(parse({ type: 'cook.log', id: 'a', ok: true })).toBeNull();
  expect(parse({ type: 'cook.log.entries', id: 'a', entries: [] })).not.toBeNull();
  expect(parse({ type: 'cook.changes', id: 'a', ok: true, changes: {} })).toBeNull();
  expect(parse({ type: 'cook.changes', id: 'a', ok: false, error: 'gone' })).not.toBeNull();
  expect(parse({ type: 'crew.limits' })).toBeNull();
  expect(parse(null)).toBeNull();
  expect(parseDeskMessage('{')).toBeNull();
});
