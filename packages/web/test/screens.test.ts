import { PROTOCOL_VERSION } from 'orderup-shared';
import { describe, expect, it } from 'vitest';
import {
  handTurn,
  screenFor,
  screenKind,
  secondsLeft,
  type ScreenName,
  type Situation,
} from '../src/logic/screens';
import { screenText } from '../src/logic/screenTexts';

const fine: Situation = {
  status: 'open',
  retry: null,
  cooks: 3,
  shown: 2,
  heard: true,
  lightsOut: false,
  modelsFailed: false,
};
const on = (over: Partial<Situation>) => screenFor({ ...fine, ...over });
const NAMES: ScreenName[] = [
  'no-webgl',
  'broken',
  'mismatch',
  'closed',
  'lost',
  'lights-out',
  'kitchens-loading',
  'kitchens-failed',
  'no-kitchen',
  'empty',
  'models-failed',
];

describe('screenFor', () => {
  it('stays out of the way of a kitchen that works', () => {
    expect(on({})).toBeNull();
    expect(on({ status: 'demo' })).toBeNull();
    expect(on({ kitchens: { list: 'ready', count: 2 } })).toBeNull();
  });

  it('leaves the first try to the boot screen', () => {
    expect(on({ status: 'connecting', cooks: 0, shown: 0, heard: false })).toBeNull();
    expect(on({ cooks: 0, shown: 0, heard: false })).toBeNull();
  });

  it('says closed without cooks, lost with some, through every retry', () => {
    const none = { cooks: 0, shown: 0, retry: { tries: 1 } };
    for (const status of ['closed', 'connecting'] as const) {
      expect(on({ ...none, status, heard: false })).toBe('closed');
      expect(on({ ...none, status })).toBe('closed');
      expect(on({ status, retry: { tries: 0 } })).toBe('lost');
      // In another kitchen, or while choosing one.
      expect(on({ status, shown: 0, retry: { tries: 0 } })).toBe('lost');
    }
  });

  it('puts the worst first', () => {
    const all = { lightsOut: true, modelsFailed: true, retry: { tries: 2 } };
    expect(on({ ...all, status: 'incompatible' })).toBe('mismatch');
    expect(on({ ...all, status: 'closed', cooks: 0 })).toBe('closed');
    expect(on({ ...all, status: 'closed' })).toBe('lights-out');
    expect(on({ ...all, status: 'closed', lightsOut: false })).toBe('lost');
    expect(on({ modelsFailed: true, shown: 0 })).toBe('empty');
    expect(on({ modelsFailed: true })).toBe('models-failed');
  });

  it('follows the list of kitchens', () => {
    const list = (state: 'loading' | 'ready' | 'failed', count: number) =>
      on({ shown: 0, kitchens: { list: state, count } });
    expect(list('loading', 0)).toBe('kitchens-loading');
    expect(list('failed', 0)).toBe('kitchens-failed');
    expect(list('failed', 1)).toBe('kitchens-failed');
    expect(list('ready', 0)).toBe('no-kitchen');
  });

  it('answers something for every situation', () => {
    const bools = [true, false];
    for (const status of ['connecting', 'open', 'closed', 'incompatible', 'demo'] as const)
      for (const heard of bools)
        for (const lightsOut of bools)
          for (const modelsFailed of bools)
            for (const cooks of [0, 2])
              for (const retry of [null, { tries: 1 }]) {
                const now = { status, heard, lightsOut, modelsFailed, cooks, shown: cooks, retry };
                const name = screenFor(now);
                // A page with cooks to show is never covered, unless the versions differ.
                if (cooks && status !== 'incompatible' && name) {
                  expect(screenKind(name), JSON.stringify(now)).not.toBe('full');
                }
              }
  });
});

describe('screenText', () => {
  const texts = NAMES.map((name) => ({ name, ...screenText(name) }));

  it('says what happened, and what works or what to do', () => {
    for (const { name, title, what, works, steps } of texts) {
      expect(title, name).not.toBe('');
      if (name === 'kitchens-loading') continue;
      expect(what, name).toMatch(/\.$/);
      expect(works || steps?.length, name).toBeTruthy();
    }
  });

  it('uses short words and no jargon', () => {
    for (const { name, title, what, works, steps } of texts) {
      const words = [title, what, works, ...(steps ?? []).map((s) => s.text)].join(' ');
      expect(words, name).not.toMatch(/websocket|protocol|webgl|hook|socket|context|127\.0/i);
      expect(what.length, name).toBeLessThan(100);
    }
  });

  it('knows which side is old', () => {
    const at = (serverProtocol: number) => screenText('mismatch', { serverProtocol }).title;
    expect(at(PROTOCOL_VERSION + 1)).toBe('This page is out of date');
    expect(at(PROTOCOL_VERSION - 1)).toBe('OrderUp is out of date');
  });

  it('says so when Claude Code never called', () => {
    expect(screenText('empty', { hooksHeard: false }).note!.text).toMatch(/No news/);
    expect(screenText('empty').note!.text).not.toMatch(/No news/);
  });
});

describe('the kitchen timer', () => {
  it('counts down to zero and stays there', () => {
    expect([0, 1, 1_500, 2_000, 9_000].map((now) => secondsLeft(2_000, now))).toEqual([
      2, 2, 1, 0, 0,
    ]);
    expect(handTurn(2_000, 2_000, 0)).toBe(1);
    expect(handTurn(2_000, 2_000, 1_500)).toBe(0.25);
    expect(handTurn(2_000, 2_000, 5_000)).toBe(0);
    expect(handTurn(9_000, 0, 0)).toBe(0);
  });
});
