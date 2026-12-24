import type { CookLogEntry, SessionView } from 'orderup-shared';
import { CookDesk, type DeskMessage } from '../net/cookDesk';

type Undated<T> = T extends unknown ? Omit<T, 'seq' | 'at'> : never;

/** A made-up terminal and diff around what the cook is doing. No server behind them. */
export function demoDesk(session: (id: string) => SessionView | undefined): CookDesk {
  const answer = (msg: DeskMessage) => setTimeout(() => desk.receive(msg));
  const desk = new CookDesk({
    crew: false,
    sendCrew: () => false,
    send: (msg) => {
      if (msg.type === 'cook.log.close') return true;
      const target = session(msg.sessionId)?.activity?.target;
      const file = target && /^[\w./-]+\/[\w.-]+$/.test(target) ? target : 'src/soup.ts';
      if (msg.type === 'cook.changes') {
        const files = [{ path: file, added: 1, deleted: 1, untracked: false }];
        const changes = { base: 'HEAD', files, diff: demoDiff(file), truncated: false };
        answer({ type: 'cook.changes', id: msg.id, ok: true, changes });
      } else {
        answer({ type: 'cook.log', id: msg.id, ok: true, entries: demoLog(file) });
      }
      return true;
    },
  });
  return desk;
}

const demoDiff = (file: string) => `--- a/${file}
+++ b/${file}
@@ -12,3 +12,3 @@
 const pot = fill(water);
-season(pot, 3);
+season(pot, 1);
 simmer(pot);`;

function demoLog(file: string): CookLogEntry[] {
  const entries: Undated<CookLogEntry>[] = [
    { kind: 'prompt', text: 'The soup is too salty. Can you fix it?', truncated: false },
    { kind: 'text', text: 'Let me taste it first.', truncated: false },
    { kind: 'tool', toolUseId: '1', tool: 'Read', target: file, diff: null },
    {
      kind: 'result',
      toolUseId: '1',
      text: 'const pot = fill(water);\nseason(pot, 3);\nsimmer(pot);',
      isError: false,
      truncated: false,
    },
    { kind: 'text', text: 'Three spoons of salt is two too many.', truncated: false },
    {
      kind: 'tool',
      toolUseId: '2',
      tool: 'Edit',
      target: file,
      diff: '-season(pot, 3);\n+season(pot, 1);',
    },
    { kind: 'result', toolUseId: '2', text: '', isError: false, truncated: false },
  ];
  return entries.map((entry, i) => ({ ...entry, seq: i, at: 0 }));
}
