import type { CookState, SessionView } from 'orderup-shared';
import { describe, expect, it } from 'vitest';
import { needsYou, nextWaiting, trackWaiting } from '../src/logic/needsYou';
import { quotePosix, quotePowerShell, resumeCommand } from '../src/logic/resume';

function view(sessionId: string, state: CookState, updatedAt: number): SessionView {
  return {
    sessionId,
    kind: 'observed',
    agent: null,
    cwd: `/code/${sessionId}`,
    repo: null,
    state,
    activity: null,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    subagents: [],
    startedAt: 0,
    updatedAt,
  };
}

const byId = (...views: SessionView[]) => new Map(views.map((s) => [s.sessionId, s]));

describe('needsYou', () => {
  it('lists waiting cooks, longest wait first', () => {
    const sessions = byId(
      view('a', 'waiting', 30),
      view('b', 'working', 1),
      view('c', 'waiting', 10),
    );
    const list = needsYou(sessions, trackWaiting(new Map(), sessions.values()));
    expect(list).toEqual([
      { id: 'c', name: 'c', since: 10 },
      { id: 'a', name: 'a', since: 30 },
    ]);
  });

  it('keeps the start of a wait through later updates, and starts over for a new one', () => {
    let since = trackWaiting(new Map(), [view('a', 'waiting', 10)]);
    since = trackWaiting(since, [view('a', 'waiting', 500)]);
    expect(since.get('a')).toBe(10);
    since = trackWaiting(since, [view('a', 'working', 600)]);
    expect(since.size).toBe(0);
    expect(trackWaiting(since, [view('a', 'waiting', 700)]).get('a')).toBe(700);
  });

  it('goes round the list', () => {
    const list = ['a', 'b'].map((id, since) => ({ id, name: id, since }));
    expect(nextWaiting(list, null)).toBe('a');
    expect(nextWaiting(list, 'a')).toBe('b');
    expect(nextWaiting(list, 'b')).toBe('a');
    expect(nextWaiting(list, 'someone else')).toBe('a');
    expect(nextWaiting([], 'a')).toBeNull();
  });
});

describe('resumeCommand', () => {
  it('is for a POSIX shell on macOS, Linux and WSL', () => {
    expect(resumeCommand('/home/me/api', 'abc-123')).toBe(
      "cd '/home/me/api' && claude --resume abc-123",
    );
  });

  it('is for PowerShell on Windows paths, without && for version 5.1', () => {
    expect(resumeCommand("C:\\Users\\O'Neil\\my $app", 'abc-123')).toBe(
      "cd -LiteralPath 'C:\\Users\\O''Neil\\my $app'; if ($?) { claude --resume abc-123 }",
    );
    expect(resumeCommand('\\\\server\\share', 'x')).toMatch(/^cd -LiteralPath/);
  });

  it('quotes a session id that is not a plain id', () => {
    expect(resumeCommand('/a', 'x; rm y')).toBe("cd '/a' && claude --resume 'x; rm y'");
  });

  it('keeps quotes, $ and backticks literal in a POSIX shell', () => {
    expect(quotePosix('it\'s $HOME `id` "x"')).toBe(`'it'\\''s $HOME \`id\` "x"'`);
  });

  it('doubles the typographic quotes PowerShell treats as quotes', () => {
    expect(quotePowerShell('l\u2019app "$x"')).toBe('\'l\u2019\u2019app "$x"\'');
  });
});
