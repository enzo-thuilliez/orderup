/** What Ctrl+K offers: the cooks first, those who wait on top, then places and settings. */
import type { SessionView } from 'orderup-shared';
import type { Board, BoardName } from '../logic/boards';
import { displayName } from '../logic/cook';
import type { WaitingCook } from '../logic/needsYou';
import { sidebarOrder } from '../logic/sidebar';
import type { Command } from './commandMenu';
import { cookLine } from './cookList';

export interface CommandContext {
  sessions: ReadonlyMap<string, SessionView>;
  waiting: readonly WaitingCook[];
  boards: Readonly<Record<BoardName, Board>> | null;
  walking: boolean;
  /** One kitchen among others: it can be changed. */
  kitchen: boolean;
  /** There is a head chef to talk to. */
  chef: boolean;
  actions: {
    onPick: (id: string) => void;
    onBoard: (name: BoardName) => void;
    onWalk: () => void;
    onLeaveKitchen: () => void;
    onChef: () => void;
    onList: () => void;
    onReport: () => void;
    onSettings: () => void;
    onHelp: () => void;
  };
}

export function kitchenCommands(context: CommandContext): Command[] {
  const { sessions, waiting, boards, actions } = context;
  const first = waiting.flatMap(({ id }) => sessions.get(id) ?? []);
  const others = sidebarOrder(sessions.values()).filter((s) => !first.includes(s));
  const cooks = [...first, ...others].map((s): Command => ({
    id: `cook-${s.sessionId}`,
    group: 'Cooks',
    title: displayName(s),
    words: `${s.repo ?? ''} ${cookLine(s)}`,
    detail: cookLine(s),
    state: s.failure ? 'waiting' : s.state,
    run: () => actions.onPick(s.sessionId),
  }));
  const count = (name: BoardName) => (boards?.[name].items.length || '').toString();
  return [
    ...cooks,
    {
      id: 'issues',
      group: 'Boards',
      title: 'Issues',
      words: 'board tickets github',
      icon: 'issue',
      detail: count('issues'),
      cap: 'I',
      run: () => actions.onBoard('issues'),
    },
    {
      id: 'pulls',
      group: 'Boards',
      title: 'Pull requests',
      words: 'board pr github checks',
      icon: 'pull',
      detail: count('pulls'),
      cap: 'P',
      run: () => actions.onBoard('pulls'),
    },
    {
      id: 'reports',
      group: 'Boards',
      title: 'Reports of the chef',
      words: 'board cards crew approve',
      icon: 'cloche',
      detail: count('reports'),
      cap: 'O',
      run: () => actions.onBoard('reports'),
    },
    {
      id: 'service',
      group: 'Boards',
      title: "Today's service report",
      words: 'receipt recap daily tokens',
      icon: 'receipt',
      cap: 'R',
      run: actions.onReport,
    },
    ...(context.chef
      ? [
          {
            id: 'chef',
            group: 'Kitchen',
            title: 'Talk to the head chef',
            words: 'crew order',
            icon: 'hat' as const,
            cap: 'C',
            run: actions.onChef,
          },
        ]
      : []),
    {
      id: 'list',
      group: 'Kitchen',
      title: 'List of cooks',
      words: 'sidebar sessions spend limits',
      icon: 'list',
      cap: 'L',
      run: actions.onList,
    },
    {
      id: 'walk',
      group: 'Kitchen',
      title: context.walking ? 'Back to the overview' : 'Walk in the kitchen',
      words: 'camera view first person',
      icon: context.walking ? 'tray' : 'walk',
      cap: 'Tab',
      run: actions.onWalk,
    },
    ...(context.kitchen
      ? [
          {
            id: 'kitchens',
            group: 'Kitchen',
            title: 'Change kitchen',
            words: 'repo project switch',
            icon: 'back' as const,
            cap: 'K',
            run: actions.onLeaveKitchen,
          },
        ]
      : []),
    {
      id: 'settings',
      group: 'Page',
      title: 'Settings',
      words: 'sound volume notifications alerts graphics quality mute',
      icon: 'sliders',
      cap: 'M',
      run: actions.onSettings,
    },
    {
      id: 'help',
      group: 'Page',
      title: 'Keyboard shortcuts',
      words: 'help keys',
      icon: 'help',
      cap: '?',
      run: actions.onHelp,
    },
  ];
}
