// @vitest-environment happy-dom
import html from '../index.html?raw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  followServer,
  loadedNote,
  outcome,
  PATIENCE_MS,
  spoken,
  startTicket,
  stepTo,
  type BootTicket,
} from '../src/logic/bootTicket';

const upTo = (...ok: (keyof BootTicket)[]) =>
  ok.reduce((ticket, name) => stepTo(ticket, name, 'ok', 100), startTicket());

describe('the boot ticket', () => {
  it('prints how long each step took', () => {
    let ticket = stepTo(startTicket(), 'page', 'ok', 340);
    expect(ticket.page.note).toBe('OK 0.3s');
    ticket = stepTo(ticket, 'models', 'now', 400, loadedNote(1, 3, 214_300));
    expect(ticket.models.note).toBe('1/3 214 kB');
    ticket = stepTo(ticket, 'models', 'ok', 1_600);
    expect(ticket.models.note).toBe('OK 1.2s');
    // Over is over.
    expect(stepTo(ticket, 'models', 'failed', 9_000)).toBe(ticket);
  });

  it('follows the server, then its cooks', () => {
    let ticket = followServer(startTicket(), 'connecting', null, 10);
    expect(ticket.server.state).toBe('now');
    ticket = followServer(ticket, 'open', null, 30);
    expect([ticket.server.state, ticket.cooks.state]).toEqual(['ok', 'now']);
    ticket = followServer(ticket, 'open', 2, 40);
    expect(ticket.cooks.note).toBe('2 IN');
    expect(followServer(startTicket(), 'demo', 5, 0).server.note).toBe('DEMO');
  });

  it('lifts as soon as everything is in, and not before', () => {
    expect(outcome(startTicket(), 0)).toBeNull();
    expect(outcome(upTo('page', 'models', 'server'), 0)).toBeNull();
    expect(outcome(upTo('models', 'cooks'), 0)).toBe('lift');
    expect(outcome(stepTo(upTo('cooks'), 'models', 'failed', 1), 0)).toBe('lift');
    expect(outcome(startTicket(), PATIENCE_MS)).toBe('lift');
  });

  it('gives way to a screen that explains when the server is not there or too old', () => {
    for (const status of ['closed', 'incompatible'] as const) {
      expect(outcome(followServer(startTicket(), status, null, 0), 0)).toBe('swap');
    }
  });

  it('says each step once', () => {
    const [a, b] = [upTo('page'), upTo('page', 'models')];
    expect(spoken(a, b)).toBe('Kitchen: ready.');
    expect(spoken(b, b)).toBeNull();
  });
});

describe('the boot screen', () => {
  beforeEach(() => {
    vi.resetModules();
    document.body.innerHTML = /<body>([\s\S]*)<script/.exec(html)![1]!;
  });
  const line = (i: number) => document.querySelectorAll<HTMLElement>('.boot li')[i]!;

  it('fills in the ticket of the page and leaves at once when ready', async () => {
    const { boot } = await import('../src/ui/boot');
    const lifted = vi.fn();
    boot.whenLifted(lifted);
    boot.step('page', 'ok');
    expect(line(0).textContent).toMatch(/PAGEOK/);
    const read = boot.counting(() => Promise.resolve(new ArrayBuffer(2_000)));
    await read('a.glb');
    expect(line(1).textContent).toContain('1/1 2 kB');
    boot.server('open', 2);
    expect(document.getElementById('loading')).not.toBeNull();
    boot.step('models', 'ok');
    expect(document.getElementById('loading')).toBeNull();
    expect(lifted).toHaveBeenCalledOnce();
    expect(document.querySelector('.boot-out [role=status]')).toBeNull();
  });

  it('uncovers the closed sign without lifting', async () => {
    const { boot } = await import('../src/ui/boot');
    const lifted = vi.fn();
    boot.whenLifted(lifted);
    boot.server('closed', null);
    expect(document.getElementById('loading')).toBeNull();
    expect(lifted).not.toHaveBeenCalled();
  });
});
