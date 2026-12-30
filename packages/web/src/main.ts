import type { RecapResponse, ReportCard, RepoSummary, SessionView } from 'orderup-shared';
import { effect } from '@preact/signals';
import * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { Chimes } from './audio/chimes';
import { CameraRig } from './controls/cameraRig';
import { demoRecap } from './demo/recap';
import { demoCards, demoLimits, demoPulls, demoSpend, demoTickets } from './demo/tickets';
import { demoDesk } from './demo/desk';
import { DemoFeed, demoCount, isDemo } from './demo/script';
import {
  badgeIcon,
  initialAlerts,
  stepAlerts,
  tabTitle,
  waitingCount,
  type Alerts,
} from './logic/alerts';
import { isReading, issueBoard, pullBoard, reportBoard, type BoardName } from './logic/boards';
import { displayName, nearest } from './logic/cook';
import {
  inKitchen,
  kitchenEntries,
  kitchenInUrl,
  kitchenName,
  kitchenOf,
  withKitchen,
  type KitchenId,
} from './logic/kitchens';
import { ROOM } from './logic/layout';
import { needsYou, nextWaiting, trackWaiting } from './logic/needsYou';
import { frameDue, frameInterval } from './logic/pace';
import { freeRoom } from './logic/room';
import { loadSettings, saveSettings } from './logic/settings';
import { Connection, readCommandToken, socketUrl } from './net/connection';
import { CookDesk, isTalkingChef } from './net/cookDesk';
import {
  applyMessage,
  initialState,
  withStatus,
  type ConnectionStatus,
  type KitchenMessage,
} from './net/store';
import { css, palette } from './palette';
import { Cooks } from './scene/cooks';
import { buildKitchen } from './scene/kitchen';
import { Stage } from './scene/stage';
import { Table } from './scene/table';
import { WallBoard } from './scene/wallBoard';
import { applyTheme } from './theme';
import './theme.css';
import { hintParts, hudText } from './ui/hud';
import { cardNotification, notificationText, Notifier } from './ui/notifier';
import { Overlay } from './ui/overlay';

/** How close (px) to a cook the mouse has to be. */
const HOVER_PIXELS = 26;
/** How close (m) a cook must be to the spot in front of the walker to be waved at or opened. */
const REACH = 2.4;

applyTheme(document.documentElement.style);

const container = document.getElementById('app')!;
const overlayRoot = document.getElementById('overlay')!;

const scene = new THREE.Scene();
scene.background = new THREE.Color(palette.night);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
const stage = new Stage(scene, camera);
const { renderer } = stage;
container.appendChild(renderer.domElement);

const labels = new CSS2DRenderer();
labels.domElement.className = 'labels';
container.appendChild(labels.domElement);

const kitchen = buildKitchen();
scene.add(kitchen.group);
const table = new Table();
scene.add(table.group);
// Loaded on the side: the kitchen already runs without its models, and keeps running if they fail.
void import('./scene/props')
  .then(({ fetchAsset, loadProps }) => loadProps(fetchAsset))
  .then((props) => {
    kitchen.addProps(props);
    table.addProps(props);
  })
  .then(() => stage.refreshShadows())
  .catch((err: unknown) => console.warn('The kitchen could not load its models.', err))
  .finally(() => {
    document.getElementById('loading')?.remove();
    if (!reducedMotion) rig.intro();
  });
const cooks = new Cooks(scene, kitchen.rail);
const boards: Record<BoardName, WallBoard> = {
  issues: new WallBoard(-0.8),
  pulls: new WallBoard(0.84),
  reports: new WallBoard(5.3),
};
const BOARD_KEYS: Partial<Record<string, BoardName>> = {
  KeyI: 'issues',
  KeyP: 'pulls',
  KeyO: 'reports',
};
const BOARD_NAMES = { issues: 'issues', pulls: 'pull requests', reports: 'reports' } as const;
const boardNames = Object.keys(boards) as BoardName[];
for (const name of boardNames) scene.add(boards[name].object);
const rig = new CameraRig(camera, renderer.domElement);
/** The page on GitHub Pages (`npm run build:pages`): always the demo, there is no server to reach. */
const hosted = import.meta.env.MODE === 'pages';

// Honour the OS "reduce motion" setting, live.
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = motionQuery.matches;
cooks.setReducedMotion(reducedMotion);
motionQuery.addEventListener('change', (e) => {
  reducedMotion = e.matches;
  cooks.setReducedMotion(reducedMotion);
  dirty = true;
});

// --- Alerts ------------------------------------------------------------------------------------

const chimes = new Chimes();
for (const gesture of ['pointerdown', 'keydown']) {
  window.addEventListener(gesture, () => chimes.unlock(), { capture: true });
}
const notifier = new Notifier();
const savedSettings = loadSettings();
const demo = hosted || isDemo(location.search);
const commandToken = readCommandToken(document);
/** Null in the demo: there is no server. */
let conn: Connection | null = null;
const desk = demo
  ? demoDesk((id) => state.sessions.get(id))
  : new CookDesk({
      send: (msg) => conn?.ask(msg) ?? false,
      sendCrew: (command) => conn?.sendCrew(command) ?? false,
      crew: commandToken !== null,
    });
const overlay = new Overlay(overlayRoot, {
  settings: savedSettings,
  hosted,
  loadRecap: async () => {
    if (demo) return demoRecap();
    const res = await fetch('/recap');
    if (!res.ok) throw new Error(`/recap answered ${res.status}`);
    return (await res.json()) as RecapResponse;
  },
  desk,
  onChef: () => toggleChef(),
  onPick: (id) => visit(id),
  onPickKitchen: (id) => openKitchen(id),
  onLeaveKitchen: () => openKitchen(undefined),
  onBoard: (name) => toggleBoard(name),
  onWalk: () => {
    closePanel();
    rig.toggle();
  },
  alerts: {
    onTest: () => chimes.play('bell', overlay.settings.value.volume),
    requestPermission: () => notifier.request(),
    permission: () => notifier.permission,
  },
});
overlay.settings.subscribe((next) => {
  if (next !== savedSettings) saveSettings(next);
});

let waitingSince: ReadonlyMap<string, number> = new Map();

const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!;
const plainIcon = icon.href;
const plainTitle = document.title;
let badge = 0;

function announce(alerts: Alerts): void {
  const settings = overlay.settings.value;
  if (alerts.sound && settings.sound) chimes.play(alerts.sound, settings.volume);
  for (const id of alerts.resolved) notifier.clear(id);
  const session = alerts.waiting ? state.sessions.get(alerts.waiting) : undefined;
  const card = alerts.card ? state.cards?.get(alerts.card) : undefined;
  if (settings.notifications && !demo && !document.hasFocus()) {
    // Our own bell already rang: no second sound from the system.
    if (session) {
      const id = session.sessionId;
      notifier.show(id, notificationText(session), settings.sound, () => visit(id));
    }
    if (card) {
      notifier.show(card.id, cardNotification(card), settings.sound, () => openReport(card));
    }
  }
  const waiting = waitingCount(state.sessions.values());
  if (waiting === badge) return;
  badge = waiting;
  document.title = tabTitle(plainTitle, waiting);
  icon.href = badgeIcon(plainIcon, waiting, {
    badge: css(palette.tomato),
    text: css(palette.ticket),
  });
}

// --- Data: the server's WebSocket, or the scripted demo ---------------------------------------

let state = initialState(demo ? 'demo' : 'connecting');
let dirty = true;
let alertState = initialAlerts();

function dispatch(msg: KitchenMessage): void {
  state = applyMessage(state, msg);
  waitingSince = trackWaiting(waitingSince, state.sessions.values());
  dirty = true;
  // Not in the frame loop: a background tab draws no frame, and that is when you need the bell.
  if (state.status === 'incompatible') return;
  const step = stepAlerts(alertState, msg, performance.now());
  alertState = step.state;
  // Read, here or in another tab.
  if (msg.type === 'crew.card.updated' && msg.card.status !== 'ready') notifier.clear(msg.card.id);
  announce(step.alerts);
}

function setStatus(status: ConnectionStatus): void {
  state = withStatus(state, status);
  dirty = true;
  if (status === 'open') desk.reconnected();
  else desk.disconnected();
}

if (demo) {
  new DemoFeed(dispatch, undefined, undefined, demoCount(location.search)).start();
  dispatch(demoTickets());
  dispatch(demoPulls());
  dispatch(demoCards());
  dispatch(demoSpend(Date.now()));
  dispatch(demoLimits(Date.now()));
} else {
  conn = new Connection({
    url: socketUrl(location),
    onMessage: dispatch,
    onStatus: setStatus,
    onDesk: (msg) => desk.receive(msg),
    commandToken,
  });
  conn.start();
}

// --- Kitchens: one per repo (ADR-017). The demo shows all its cooks together. ------------------

/** Undefined: not chosen yet. */
let kitchenId = demo ? undefined : kitchenInUrl(location.search);
let repos: RepoSummary[] | null = null;
/** The cooks of the open kitchen. The bell and the tab's count follow every session. */
let shown: ReadonlyMap<string, SessionView> = new Map();

async function loadRepos(): Promise<void> {
  try {
    const res = await fetch('/repos');
    repos = res.ok ? ((await res.json()) as RepoSummary[]) : [];
  } catch {
    // The live sessions are still there to pick from.
    repos ??= [];
  }
  dirty = true;
}

function showKitchen(id: KitchenId | undefined): void {
  kitchenId = id;
  cooks.clear();
  table.clear();
  closePanel();
  overlay.chefOpen.value = false;
  rig.releaseKeys();
  overlay.boardOpen.value = null;
  if (id === undefined) {
    rig.unlock();
    overlay.alertsOpen.value = false;
    overlay.reportOpen.value = false;
    void loadRepos();
  } else if (!reducedMotion) rig.intro();
  refresh();
}

function openKitchen(id: KitchenId | undefined): void {
  if (demo || id === kitchenId) return;
  history.pushState(null, '', location.pathname + withKitchen(location.search, id));
  showKitchen(id);
}
window.addEventListener('popstate', () => {
  if (!demo) showKitchen(kitchenInUrl(location.search));
});
if (!demo && kitchenId === undefined) void loadRepos();

/** Draw at full rate for a moment: poses blend, labels pop, the camera eases out. */
const AWAKE_MS = 400;
let awakeUntil = 0;
function wake(): void {
  awakeUntil = performance.now() + AWAKE_MS;
}
rig.onMove(wake);

function updateOverlay(): void {
  overlay.update(shown, needsYou(shown, waitingSince), Date.now());
}

function refresh(): void {
  dirty = false;
  wake();
  const picking = !demo && kitchenId === undefined;
  if (demo) shown = state.sessions;
  else shown = kitchenId === undefined ? new Map() : inKitchen(state.sessions, kitchenId);
  cooks.sync(shown);
  table.sync(shown, (id) => cooks.destination(id), reducedMotion);
  updateOverlay();
  const lists = {
    issues: issueBoard(state.tickets, kitchenId, state.cards),
    pulls: pullBoard(state.pulls, kitchenId),
    reports: reportBoard(state.cards, state.tickets?.repoId ?? undefined, kitchenId),
  };
  for (const name of boardNames) boards[name].draw(lists[name]);
  overlay.boards.value = lists;
  overlay.cards.value = state.cards;
  overlay.spend.value = state.spend;
  overlay.limits.value = state.limits;
  overlay.chef.value = desk.crew && kitchenId !== undefined && kitchenId === state.tickets?.repoId;
  // The order is in: from the card to the chef who took it.
  const chef = talkingChef();
  if (overlay.chefOpen.value && chef) {
    overlay.chefOpen.value = false;
    visit(chef);
  }
  const all = [...state.sessions.values()];
  const reachable = state.status === 'open' || (state.status === 'closed' && all.length > 0);
  overlay.picker.value = picking && reachable ? repos && kitchenEntries(repos, all) : undefined;
  overlay.kitchen.value =
    kitchenId === undefined
      ? null
      : {
          name: kitchenName(kitchenId),
          elsewhere: waitingCount(all) - waitingCount(shown.values()),
        };
  overlay.link.value = state.status;
  overlay.hud.value = hudText(state.status, picking ? all.length : shown.size, {
    serverProtocol: state.serverProtocol,
    picking,
    ...(kitchenId ? { kitchen: kitchenName(kitchenId) } : {}),
  });
}

// --- Input -------------------------------------------------------------------------------------

const MOVE_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
]);

/** The cook in front of the walker, if any. */
function focusedCook(): string | null {
  if (rig.mode !== 'walk') return null;
  return nearest(rig.lookPoint(1.4), cooks.list(), REACH);
}

function openPanel(id: string): void {
  if (!shown.has(id)) return;
  updateOverlay();
  overlay.boardOpen.value = null;
  overlay.openId.value = id;
  rig.releaseKeys();
  rig.unlock();
}

function talkingChef(): string | undefined {
  return [...shown.values()].find(isTalkingChef)?.sessionId;
}

/** The head chef's panel, or the card that calls them in. */
function toggleChef(): void {
  if (!overlay.chef.value) return;
  rig.releaseKeys();
  rig.unlock();
  const chef = talkingChef();
  if (chef) return visit(chef);
  closePanel();
  overlay.boardOpen.value = null;
  overlay.chefOpen.value = !overlay.chefOpen.value;
}

function toggleBoard(name: BoardName): void {
  const open = overlay.boardOpen.value === name ? null : name;
  rig.releaseKeys();
  rig.unlock();
  closePanel();
  overlay.chefOpen.value = false;
  overlay.cardOpen.value = null;
  overlay.boardOpen.value = open;
}

/** From a notification: the crew's kitchen may not be the one on screen. */
function openReport(card: ReportCard): void {
  const crewKitchen = state.tickets?.repoId;
  if (crewKitchen) openKitchen(crewKitchen);
  if (dirty) refresh();
  if (overlay.boardOpen.value !== 'reports') toggleBoard('reports');
  overlay.cardOpen.value = card.id;
}

/** The board in front of the walker, if any: the nearest to where they look. */
function readingBoard(): BoardName | null {
  if (rig.mode !== 'walk') return null;
  const { feet } = rig;
  const ahead = rig.lookPoint(1);
  const off = (name: BoardName) => {
    const { spot } = boards[name];
    // Where the look meets the wall, against the middle of the board.
    const reach = (spot.x - feet.x) / (ahead.x - feet.x);
    return Math.abs(feet.z + reach * (ahead.z - feet.z) - spot.z);
  };
  const seen = boardNames.filter((name) => isReading(feet, ahead, boards[name].spot));
  return seen.sort((a, b) => off(a) - off(b))[0] ?? null;
}

function closePanel(): void {
  overlay.openId.value = null;
}

/** Fly to a cook in the overview and open its panel. */
function visit(id: string): void {
  // From a notification: the cook may be in another kitchen.
  const session = state.sessions.get(id);
  if (session && !demo) openKitchen(kitchenOf(session));
  // The scene may lag behind the data: a background tab draws no frame.
  if (dirty) refresh();
  const spot = cooks.destination(id);
  if (!spot) return;
  // First the panel: the camera then knows what it leaves of the window.
  openPanel(id);
  rig.visit(spot, reducedMotion);
}

/** Whether the keyboard is in the overlay. A mouse click doesn't put it there (see below). */
function inOverlay(): boolean {
  return document.activeElement !== null && overlayRoot.contains(document.activeElement);
}

// A clicked button keeps the focus, and Tab would then move on from it instead of walking.
overlayRoot.addEventListener('click', (e) => {
  const focused = document.activeElement;
  if (e.detail === 0 || overlay.alertsOpen.value) return;
  if (focused?.matches('input, textarea, select')) return;
  if (inOverlay()) (focused as HTMLElement).blur();
});

const touchQuery = window.matchMedia('(hover: none) and (pointer: coarse)');
const updateHelp = () => {
  overlay.mode.value = rig.mode;
  overlay.hint.value = hintParts(rig.mode, rig.locked, touchQuery.matches);
};
rig.onChange(updateHelp);
touchQuery.addEventListener('change', updateHelp);
updateHelp();

window.addEventListener('keydown', (e) => {
  // The arrival screen is a plain list of buttons: leave the keyboard to the browser.
  if (overlay.picker.value !== undefined) return;
  if (e.code === 'KeyK' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    rig.releaseKeys();
    rig.unlock();
    overlay.helpOpen.value = false;
    overlay.commandsOpen.value = !overlay.commandsOpen.value;
    return;
  }
  if (overlay.busy) {
    if (e.code === 'Escape') overlay.dismiss();
    return;
  }
  const typing = e.target instanceof HTMLElement && e.target.matches('input, textarea, select');
  // Tab moves through the overlay once the keyboard is in it.
  if (e.code === 'Tab' && (overlay.alertsOpen.value || inOverlay())) return;
  if (e.code === 'Tab') {
    e.preventDefault();
    closePanel();
    rig.toggle();
    return;
  }
  if (typing && e.code !== 'Escape') return;
  if (e.code === 'Escape') {
    (document.activeElement as HTMLElement | null)?.blur();
    overlay.dismiss();
    return;
  }
  if (e.code === 'KeyN' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const id = nextWaiting(needsYou(shown, waitingSince), overlay.openId.value);
    if (id) {
      visit(id);
      overlay.focusPanel();
    }
    return;
  }
  // The typed character: `?` moves from one keyboard layout to the next.
  const { key: typed } = e;
  if (typed === '?') {
    e.preventDefault();
    rig.releaseKeys();
    rig.unlock();
    overlay.helpOpen.value = true;
    return;
  }
  if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    rig.releaseKeys();
    rig.unlock();
    overlay.reportOpen.value = !overlay.reportOpen.value;
    return;
  }
  if (e.code === 'KeyK' && !demo && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    // Or the letter would land on the list.
    e.preventDefault();
    openKitchen(undefined);
    return;
  }
  const boardName = BOARD_KEYS[e.code];
  if (boardName && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    toggleBoard(boardName);
    return;
  }
  if (e.code === 'KeyC' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    // Or the letter would land in the text box.
    e.preventDefault();
    toggleChef();
    return;
  }
  if (e.code === 'KeyL' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    rig.releaseKeys();
    rig.unlock();
    overlay.focusList();
    return;
  }
  if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    rig.releaseKeys();
    rig.unlock();
    overlay.alertsOpen.value = !overlay.alertsOpen.value;
    return;
  }
  if (rig.mode !== 'walk') return;
  if (e.code === 'KeyE' && !e.repeat) {
    const id = focusedCook();
    if (id) cooks.wave(id, rig.feet);
    return;
  }
  if (e.code === 'KeyF' && !e.repeat) {
    if (overlay.openId.value) {
      closePanel();
      rig.lock();
      return;
    }
    const id = focusedCook();
    const board = overlay.boardOpen.value ?? readingBoard();
    if (id) openPanel(id);
    else if (board) toggleBoard(board);
    return;
  }
  if (MOVE_KEYS.has(e.code) && !overlay.openId.value) {
    e.preventDefault();
    rig.keyDown(e.code);
  }
});
window.addEventListener('keyup', (e) => rig.keyUp(e.code));
window.addEventListener('blur', () => rig.releaseKeys());

// Click a cook in the overview to open its panel (a drag is an orbit, not a click).
const down = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', (e) => down.set(e.clientX, e.clientY));
renderer.domElement.addEventListener('pointerup', (e) => {
  const touch = e.pointerType === 'touch';
  // A finger is less steady than a mouse.
  const slack = touch ? 12 : 5;
  if (rig.mode !== 'orbit' || down.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) > slack) {
    return;
  }
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1,
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const at = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  const id =
    cooks.pick(ray) ?? cooks.labelAt(at) ?? (touch ? cooks.pickNear(at, view(), 28) : null);
  const board = boardNames.find((name) => boards[name].isHit(ray));
  if (id) openPanel(id);
  else if (board) toggleBoard(board);
  else {
    closePanel();
    overlay.boardOpen.value = null;
  }
});

// The cook under the mouse, or under their label, says all they have to say.
let mouse: { x: number; y: number } | null = null;
renderer.domElement.addEventListener('pointermove', (e) => {
  mouse = e.pointerType === 'mouse' && !e.buttons ? { x: e.offsetX, y: e.offsetY } : null;
  wake();
});
renderer.domElement.addEventListener('pointerleave', () => (mouse = null));

function hover(): void {
  const id =
    mouse && rig.mode === 'orbit'
      ? (cooks.pickNear(mouse, view(), HOVER_PIXELS) ?? cooks.labelAt(mouse))
      : null;
  if (cooks.setHover(id)) renderer.domElement.style.cursor = id ? 'pointer' : '';
}

// --- Loop --------------------------------------------------------------------------------------

function view() {
  return { camera, width: container.clientWidth, height: container.clientHeight };
}

/** Pixels at the edges of the window that the page covers: labels keep out of them. */
let covered = { top: 0, right: 0, bottom: 0 };

function resize(): void {
  const { clientWidth: w, clientHeight: h } = container;
  stage.setSize(w, h);
  labels.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  makeRoom(false);
  wake();
}
window.addEventListener('resize', resize);
resize();

effect(() => makeRoom(!reducedMotion));

/** Frames the tray in what the list or the panel leaves of the window. */
function makeRoom(glide: boolean): void {
  const panel = overlay.openId.value !== null || overlay.chefOpen.value;
  const open = { list: overlay.listOpen.value, panel, asking: overlay.waiting.value.length };
  const { clientWidth: width, clientHeight: height } = container;
  const room = freeRoom(width, height, open);
  covered = { top: room.top * height, right: room.right * width, bottom: 0 };
  rig.keepFree(room, glide);
}

const timer = new THREE.Timer();
// Skips the time spent in a background tab instead of fast-forwarding through it.
timer.connect(document);
let elapsed = 0;
let panelTick = 0;
let lastFocus: string | null = null;
let walkerSees: string | null = null;

// `?fps`: frame rate and time spent per frame on the CPU (animation, render calls, labels).
const perf = new URLSearchParams(location.search).has('fps');
if (perf) overlay.perf.value = '';
let perfFrames = 0;
let perfCpu = 0;
let perfAnim = 0;
let perfSince = performance.now();

let lastDrawn = -Infinity;

renderer.setAnimationLoop((now) => {
  const frameStart = performance.now();
  if (stage.offer(now)) wake();
  const pace = {
    moving: dirty || frameStart < awakeUntil || cooks.moving || table.moving,
    cooks: cooks.count,
    reducedMotion,
  };
  const interval = frameInterval(pace);
  if (!frameDue(frameStart, lastDrawn, interval)) return;
  lastDrawn = frameStart;
  timer.update(now);
  const dt = Math.min(timer.getDelta(), 0.25);
  elapsed += dt;
  if (dirty) refresh();

  panelTick += dt;
  if (panelTick > 0.5) {
    panelTick = 0;
    updateOverlay();
  }

  rig.update(dt);
  table.update(elapsed, camera, reducedMotion);
  const animStart = performance.now();
  cooks.update(dt);
  perfAnim += performance.now() - animStart;
  let ringing = false;
  for (const s of shown.values()) {
    if (s.state === 'waiting' && !s.failure) ringing = true;
  }
  // Reduced motion: the stove flames and the pass bell hold still too.
  kitchen.update(reducedMotion ? 0 : elapsed, ringing && !reducedMotion);
  kitchen.fadeWalls(camera.position, rig.mode === 'orbit');
  for (const name of boardNames) boards[name].object.visible = camera.position.x > ROOM.minX;

  const focus = overlay.openId.value ? null : focusedCook();
  if (focus !== lastFocus) {
    lastFocus = focus;
    cooks.setFocus(focus);
    const s = focus ? shown.get(focus) : undefined;
    walkerSees = s ? `E wave at ${displayName(s)} · F open panel` : null;
  }
  hover();
  const reading = walkerSees || overlay.boardOpen.value ? null : readingBoard();
  overlay.prompt.value = reading ? `F read the ${BOARD_NAMES[reading]}` : walkerSees;

  stage.render(dt, pace);
  labels.render(scene, camera);
  cooks.arrangeLabels(view(), covered);

  if (perf) {
    perfFrames++;
    perfCpu += performance.now() - frameStart;
    const span = performance.now() - perfSince;
    if (span >= 1000) {
      const fps = (perfFrames * 1000) / span;
      const ms = (n: number) => (n / perfFrames).toFixed(2);
      overlay.perf.value =
        `${fps.toFixed(0)} fps · frame ${ms(perfCpu)} ms cpu · cooks ${ms(perfAnim)} ms · ` +
        `${stage.draws} draws · ${cooks.figures} figures`;
      perfFrames = 0;
      perfCpu = 0;
      perfAnim = 0;
      perfSince = performance.now();
    }
  }
});
