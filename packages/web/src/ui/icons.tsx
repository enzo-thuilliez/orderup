/** The icons of the page, drawn with one pen on 24 units. No emoji, no icon font. */

const PATHS = {
  flame:
    'M12 3c1 3.6 5.5 5.6 5.5 10.6a5.5 5.5 0 0 1-11 0c0-2.2 1-3.6 2.3-4.6.3 1.4 1 2 1.7 2.2C10 8.5 10.4 5.4 12 3z',
  bell: 'M5.5 17h13c-1.5-1.6-2-3.4-2-6.5a4.5 4.5 0 0 0-9 0c0 3.1-.5 4.9-2 6.5zM12 6V3.5M10 20.5h4',
  cloche: 'M3 18.5h18M5 15.5a7 7 0 0 1 14 0zM12 8.5V6.2',
  cup: 'M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H15.6M8 3.5v2M12 3.5v2',
  knife: 'M20 4 10.5 13.5l-2-2L16 4zM10.5 13.5 5 19a1.8 1.8 0 0 1-2.5-2.5l6-5',
  terminal: 'M4 5h16v14H4zM7.5 9.5l3 2.5-3 2.5M13 15h3.5',
  book: 'M12 6.5C10 5 7 4.6 4 5v13c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5zM12 6.5V19',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.3 20.5 20.5',
  globe:
    'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM3.5 12h17M12 3.5c5 5 5 12 0 17-5-5-5-12 0-17z',
  hat: 'M7 13.5V20h10v-6.5M7 13.5A4 4 0 1 1 8.3 6a4 4 0 0 1 7.4 0A4 4 0 1 1 17 13.5M7 17h10',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6v.01M4.5 12v.01M4.5 18v.01',
  whisk:
    'M9.5 14.5 4 20M9.5 14.5c-2-4 2-9.5 9-10.5-1 7-6.5 12.5-9 10.5zM9.5 14.5C10 10 13 6.5 18.5 4M9.5 14.5C14 14 17.5 11 18.5 4',
  soundOff:
    'M8 17H5.5c1.5-1.6 2-3.4 2-6.5M9 7.2a4.5 4.5 0 0 1 7.5 3.3c0 1.5.1 2.7.4 3.7M12 6V3.5M10 20.5h4M4 4l16 16M12.5 17H8',
  receipt:
    'M6 3.5l2 1.5 2-1.5 2 1.5 2-1.5 2 1.5 2-1.5v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5zM9 9.5h6M9 13.5h6',
  help: 'M9 9.2a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 1.9M12 17.3v.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  close: 'M6 6l12 12M18 6 6 18',
  chevron: 'M7 10l5 5 5-5',
  back: 'M14.5 6l-6 6 6 6',
  star: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.7-5 2.7 1.1-5.5L4 9.7 9.6 9z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  dots: 'M6 12v.01M12 12v.01M18 12v.01',
  issue: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 8v5M12 16v.01',
  pull: 'M7 8.5v7M7 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM7 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17 15.5V9a3 3 0 0 0-3-3h-2',
  walk: 'M12.5 5.5a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zM12 8.5l-1.5 6 3.5 2.5 1 5M10.5 14.5 7.5 21M12 8.5l-3.5 1.7L7.5 14M12 8.5l2 3 3.5 1',
  tray: 'M4 7h16v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 7V5h8v2',
  sliders:
    'M4 7h9M17 7h3M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM4 17h3M11 17h9M9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4v5h-5',
  out: 'M10 5H5v14h14v-5M14 4.5h5.5V10M19.5 4.5 11 13',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The same icon for the labels of the scene, which are plain elements. */
export function setIcon(svg: SVGSVGElement, name: IconName): void {
  svg.firstElementChild?.setAttribute('d', PATHS[name]);
}

export function makeIcon(name: IconName): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(document.createElementNS(ns, 'path'));
  setIcon(svg, name);
  return svg;
}

export const STATE_ICONS = {
  working: 'flame',
  waiting: 'bell',
  done: 'cloche',
  idle: 'cup',
} as const satisfies Record<string, IconName>;

const TOOL_ICONS: Record<string, IconName> = {
  Edit: 'knife',
  MultiEdit: 'knife',
  Write: 'knife',
  NotebookEdit: 'knife',
  Bash: 'terminal',
  BashOutput: 'terminal',
  KillShell: 'terminal',
  Read: 'book',
  Grep: 'search',
  Glob: 'search',
  LS: 'search',
  WebFetch: 'globe',
  WebSearch: 'globe',
  TodoWrite: 'list',
  Task: 'hat',
  Agent: 'hat',
};

export function toolIcon(tool: string): IconName {
  return TOOL_ICONS[tool] ?? 'whisk';
}
