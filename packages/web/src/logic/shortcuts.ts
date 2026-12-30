/** Every key of the kitchen, once: the `?` card and the command menu both read this. */
export interface Shortcut {
  keys: readonly string[];
  does: string;
}
export interface ShortcutGroup {
  title: string;
  items: readonly Shortcut[];
}

export function shortcutGroups(kitchens: boolean): ShortcutGroup[] {
  return [
    {
      title: 'Cooks',
      items: [
        { keys: ['N'], does: 'Next cook who needs you' },
        { keys: ['L'], does: 'List of cooks' },
        { keys: ['C'], does: 'Talk to the head chef' },
        { keys: ['Esc'], does: 'Close what is open' },
      ],
    },
    {
      title: 'Boards',
      items: [
        { keys: ['I'], does: 'Issues' },
        { keys: ['P'], does: 'Pull requests' },
        { keys: ['O'], does: 'Reports of the chef' },
        { keys: ['R'], does: "Today's service report" },
      ],
    },
    {
      title: 'Page',
      items: [
        { keys: ['Ctrl', 'K'], does: 'Go to anything' },
        ...(kitchens ? [{ keys: ['K'], does: 'Change kitchen' }] : []),
        { keys: ['M'], does: 'Sound, alerts, graphics' },
        { keys: ['?'], does: 'This card' },
      ],
    },
    {
      title: 'Overview',
      items: [
        { keys: ['Drag'], does: 'Turn around the tray' },
        { keys: ['Scroll'], does: 'Come closer' },
        { keys: ['Click'], does: 'Open a cook or a board' },
        { keys: ['Tab'], does: 'Walk in the kitchen' },
      ],
    },
    {
      title: 'Walking',
      items: [
        { keys: ['W', 'A', 'S', 'D'], does: 'Walk, or the arrows' },
        { keys: ['Shift'], does: 'Run' },
        { keys: ['E'], does: 'Wave at the cook in front' },
        { keys: ['F'], does: 'Open the cook or the board' },
        { keys: ['Tab'], does: 'Back to the overview' },
      ],
    },
  ];
}

const KEY = 'orderup.hint';

/** The hint at the bottom of the page is for the first visit only. */
export function hintSeen(): boolean {
  try {
    return localStorage.getItem(KEY) === 'seen';
  } catch {
    return false;
  }
}

export function rememberHint(): void {
  try {
    localStorage.setItem(KEY, 'seen');
  } catch {
    // It comes back next time.
  }
}
