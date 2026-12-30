/**
 * Everything drawn over the kitchen (ADR-019). `main.ts` writes to these signals; the components
 * that read them redraw what changed, so focus and selected text survive a live update.
 */
import { batch, computed, effect, signal } from '@preact/signals';
import type { CookState, PlanLimits, ReportCard, SessionView } from 'orderup-shared';
import { render } from 'preact';
import type { CameraMode } from '../controls/cameraRig';
import type { Board, BoardName } from '../logic/boards';
import type { KitchenEntry, KitchenId } from '../logic/kitchens';
import type { CookDesk } from '../net/cookDesk';
import { nextWaiting, type WaitingCook } from '../logic/needsYou';
import { trackOrders, type Order } from '../logic/orders';
import type { AlertSettings } from '../logic/settings';
import { hintSeen, rememberHint } from '../logic/shortcuts';
import { loadSidebarOpen, saveSidebarOpen } from '../logic/sidebar';
import type { ConnectionStatus, SpendMessage } from '../net/store';
import { AlertSettingsPanel, type AlertHooks } from './alertSettings';
import { BoardPanel } from './boardPanel';
import { CommandMenu } from './commandMenu';
import { kitchenCommands } from './commands';
import { CookList } from './cookList';
import { CookPanel } from './cookPanel';
import { capName, HelpCard, Hint } from './helpCard';
import { HostedCard } from './hostedCard';
import type { HintPart } from './hud';
import { Icon } from './icons';
import { KitchenButton, KitchenPicker } from './kitchenPicker';
import { NeedsYouList } from './needsYouList';
import { Rail, RailButton } from './rail';
import { ReportCardView } from './reportCard';
import { Screens, type ScreenHooks, type ScreenState } from './screens';
import { ServiceReport, type LoadRecap } from './serviceReport';
import { ChefCard } from './talkForm';
import { toaster } from './toaster';
import { Toasts, type ToastHooks } from './toasts';
import './hud.css';

export interface OverlayOptions {
  settings: AlertSettings;
  alerts: AlertHooks;
  /** The public demo page. */
  hosted: boolean;
  loadRecap: LoadRecap;
  desk: CookDesk;
  screens: ScreenHooks;
  toasts: ToastHooks;
  /** The button that leads to the head chef. */
  onChef: () => void;
  onPick: (id: string) => void;
  onPickKitchen: (id: KitchenId) => void;
  /** Back to the list of kitchens. */
  onLeaveKitchen: () => void;
  /** Opens a board, or closes it when it is the open one. */
  onBoard: (name: BoardName) => void;
  /** From the overview to walking, and back. */
  onWalk: () => void;
}

export class Overlay {
  readonly sessions = signal<ReadonlyMap<string, SessionView>>(new Map());
  readonly waiting = signal<readonly WaitingCook[]>([]);
  readonly now = signal(0);
  readonly link = signal<ConnectionStatus>('connecting');
  /** The connection and the number of cooks, in words. */
  readonly status = signal('');
  /** What is wrong, or missing, and what to do about it. */
  readonly screen = signal<ScreenState | null>(null);
  readonly hint = signal<readonly HintPart[]>([]);
  readonly mode = signal<CameraMode>('orbit');
  /** What the walker can do with who, or what, is in front. */
  readonly prompt = signal<string | null>(null);
  /** `?fps`. */
  readonly perf = signal<string | null>(null);
  /** The session in the cook panel. */
  readonly openId = signal<string | null>(null);
  /** The arrival screen: undefined when a kitchen is open, null while its list loads. */
  readonly picker = signal<readonly KitchenEntry[] | null | undefined>(undefined);
  /** The open kitchen, and how many cooks wait in the others. Null in the demo. */
  readonly kitchen = signal<{ name: string; elsewhere: number } | null>(null);
  readonly boards = signal<Record<BoardName, Board> | null>(null);
  readonly boardOpen = signal<BoardName | null>(null);
  readonly cards = signal<ReadonlyMap<string, ReportCard> | null>(null);
  /** The report opened from its board. */
  readonly cardOpen = signal<string | null>(null);
  /** The crew cooks here: there is a head chef to talk to. */
  readonly chef = signal(false);
  /** The chef's card, while they are not in the kitchen. */
  readonly chefOpen = signal(false);
  readonly spend = signal<SpendMessage | null>(null);
  readonly limits = signal<PlanLimits | null>(null);
  /** The list of cooks, on the right. */
  readonly listOpen = signal(loadSidebarOpen(window.innerWidth));
  readonly alertsOpen = signal(false);
  readonly reportOpen = signal(false);
  /** Ctrl+K. */
  readonly commandsOpen = signal(false);
  /** `?`. */
  readonly helpOpen = signal(false);
  readonly settings;
  /** The hint of a first visit is on screen. */
  private readonly hintOpen = signal(!hintSeen());
  private orders: ReadonlyMap<string, Order> = new Map();
  /** Somebody other than the cook in the panel waits. */
  readonly asking = computed(() => this.waiting.value.some((c) => c.id !== this.openId.value));
  private readonly panelFocus = signal(0);
  private readonly listFocus = signal(0);

  constructor(
    parent: HTMLElement,
    private readonly options: OverlayOptions,
  ) {
    this.settings = signal(options.settings);
    const App = () => (
      <>
        {this.view()}
        <Toasts toaster={toaster} hooks={options.toasts} />
        <Screens screen={this.screen} hooks={options.screens} />
      </>
    );
    render(<App />, parent);
    // Whoever opened something knows how: the hint has done its work.
    effect(() => {
      const used = this.openId.value ?? this.boardOpen.value;
      if (!used && !this.commandsOpen.value && !this.helpOpen.value) return;
      if (!this.hintOpen.peek()) return;
      this.hintOpen.value = false;
      rememberHint();
    });
  }

  /** The latest sessions. Closes the panel of a cook who left. */
  update(sessions: ReadonlyMap<string, SessionView>, waiting: readonly WaitingCook[], now: number) {
    this.orders = trackOrders(this.orders, sessions.values());
    batch(() => {
      this.sessions.value = sessions;
      this.waiting.value = waiting;
      this.now.value = now;
      if (this.openId.value && !sessions.has(this.openId.value)) this.openId.value = null;
    });
  }

  /** Move the keyboard into the cook panel. */
  focusPanel(): void {
    this.panelFocus.value++;
  }

  /** Move the keyboard into the list of cooks. */
  focusList(): void {
    this.listFocus.value++;
  }

  /** A dialog has the keyboard: the kitchen's own keys wait. */
  get busy(): boolean {
    return this.commandsOpen.value || this.helpOpen.value;
  }

  /** Esc: closes what is on top. False when nothing was open. */
  dismiss(): boolean {
    const top = [this.commandsOpen, this.helpOpen, this.alertsOpen, this.reportOpen].find(
      (open) => open.value,
    );
    if (top) top.value = false;
    else if (this.boardOpen.value === 'reports' && this.cardOpen.value) this.cardOpen.value = null;
    else if (this.boardOpen.value) this.boardOpen.value = null;
    else if (this.chefOpen.value) this.chefOpen.value = false;
    else if (this.openId.value) this.openId.value = null;
    else return false;
    return true;
  }

  private toggleList(): void {
    this.listOpen.value = !this.listOpen.value;
    saveSidebarOpen(this.listOpen.value);
  }

  /** The next cook in that state, after the one in the panel. */
  private cycle(state: CookState): void {
    const list =
      state === 'waiting'
        ? this.waiting.value
        : [...this.sessions.value.values()]
            .filter((s) => s.state === state)
            .map((s) => ({ id: s.sessionId, name: '', since: 0 }));
    const next = nextWaiting(list, this.openId.value);
    if (next) this.options.onPick(next);
  }

  private view() {
    if (this.picker.value !== undefined) {
      return (
        <KitchenPicker
          kitchens={this.picker.value}
          now={this.now.value}
          onPick={this.options.onPickKitchen}
        />
      );
    }
    return (
      <div class="overlay" data-sheet={this.sheet || undefined}>
        {this.rail()}
        {this.floating()}
        {this.hanging()}
        {this.dialogs()}
      </div>
    );
  }

  /** On a phone the lower half of the window is taken. */
  private get sheet(): boolean {
    return this.openId.value !== null || this.chefOpen.value || this.listOpen.value;
  }

  private rail() {
    const { onLeaveKitchen, onChef } = this.options;
    const kitchen = this.kitchen.value;
    const counts = { working: 0, waiting: 0, done: 0, idle: 0 };
    for (const s of this.sessions.value.values()) counts[s.state]++;
    return (
      <Rail
        link={this.link.value}
        status={this.status.value}
        counts={counts}
        onCycle={(state) => this.cycle(state)}
        tools={
          <>
            <button
              type="button"
              class="rail-find"
              title="Go to anything (Ctrl+K)"
              aria-label="Go to anything"
              aria-haspopup="dialog"
              onClick={() => (this.commandsOpen.value = true)}
            >
              <Icon name="search" />
              <span aria-hidden="true">Go to…</span>
              <span class="cap" aria-hidden="true">
                {capName('Ctrl')} K
              </span>
            </button>
            <RailButton
              wide
              icon="receipt"
              label="Today's service report"
              hotkey="R"
              expanded={this.reportOpen.value}
              onClick={() => (this.reportOpen.value = !this.reportOpen.value)}
            />
            <RailButton
              wide
              icon={
                this.settings.value.sound && this.settings.value.volume > 0 ? 'bell' : 'soundOff'
              }
              label="Sound, alerts and graphics"
              hotkey="M"
              controls="alerts-box"
              expanded={this.alertsOpen.value}
              onClick={() => (this.alertsOpen.value = !this.alertsOpen.value)}
            />
            <RailButton
              wide
              icon="help"
              label="Keyboard shortcuts"
              hotkey="?"
              onClick={() => (this.helpOpen.value = true)}
            />
          </>
        }
      >
        {kitchen && <KitchenButton {...kitchen} onClick={onLeaveKitchen} />}
        {this.chef.value && (
          <button
            type="button"
            class="btn btn-primary chef-button"
            title="Talk to the head chef (C)"
            aria-label="Talk to the head chef"
            onClick={onChef}
          >
            <Icon name="hat" />
            <span>Chef</span>
          </button>
        )}
      </Rail>
    );
  }

  /** Over the kitchen itself. */
  private floating() {
    const walking = this.mode.value === 'walk';
    return (
      <>
        {this.prompt.value && <div class="hud-prompt slip">{this.prompt}</div>}
        {walking && <div class="hud-crosshair" />}
        <div class="hud-foot">
          {(walking || this.hintOpen.value) && (
            <Hint
              parts={this.hint.value}
              mode={this.mode.value}
              onDone={() => {
                this.hintOpen.value = false;
                rememberHint();
              }}
            />
          )}
          {this.options.hosted && <HostedCard />}
        </div>
        {this.perf.value !== null && <div class="hud-perf">{this.perf}</div>}
      </>
    );
  }

  /** What hangs from the rail. */
  private hanging() {
    const { onPick, desk, alerts } = this.options;
    const { value: openId } = this.openId;
    const session = (openId && this.sessions.value.get(openId)) || null;
    const chefCard = this.chef.value && this.chefOpen.value && !session;
    const covered = Boolean(session || chefCard);
    // Each cook asks once: in the red ticket, or in their own.
    const asking = this.waiting.value.filter((cook) => cook.id !== openId);
    const others = new Map(this.sessions.value);
    for (const cook of this.waiting.value) others.delete(cook.id);
    return (
      <>
        <div class="column" data-covered={covered || undefined}>
          <NeedsYouList cooks={asking} now={this.now.value} onPick={onPick} />
          <CookList
            sessions={others}
            total={this.sessions.value.size}
            spend={this.spend.value}
            limits={this.limits.value}
            now={this.now.value}
            open={this.listOpen.value}
            covered={covered}
            onToggle={() => this.toggleList()}
            focusRequest={this.listFocus.value}
            onPick={onPick}
          />
        </div>
        <CookPanel
          session={session}
          now={this.now.value}
          desk={desk}
          order={openId ? this.orders.get(openId) : undefined}
          focusRequest={this.panelFocus.value}
          onClose={() => (this.openId.value = null)}
        />
        {chefCard && <ChefCard desk={desk} onClose={() => (this.chefOpen.value = false)} />}
        <AlertSettingsPanel open={this.alertsOpen} settings={this.settings} hooks={alerts} />
      </>
    );
  }

  private dialogs() {
    const { desk, loadRecap } = this.options;
    const { value: boards } = this.boards;
    const { value: name } = this.boardOpen;
    const card =
      name === 'reports' && this.cardOpen.value
        ? this.cards.value?.get(this.cardOpen.value)
        : undefined;
    const close = () => (this.boardOpen.value = null);
    return (
      <>
        <ServiceReport open={this.reportOpen} load={loadRecap} />
        {boards && name && !card && (
          <BoardPanel
            name={name}
            boards={boards}
            desk={desk}
            onSwitch={(next) => (this.boardOpen.value = next)}
            onPick={(id) => {
              this.boardOpen.value = 'reports';
              this.cardOpen.value = id;
            }}
            onClose={close}
          />
        )}
        {card && (
          <ReportCardView
            key={card.id}
            card={card}
            desk={desk}
            onBack={() => (this.cardOpen.value = null)}
            onClose={close}
          />
        )}
        {this.helpOpen.value && (
          <HelpCard
            kitchens={this.kitchen.value !== null}
            onClose={() => (this.helpOpen.value = false)}
          />
        )}
        {this.commandsOpen.value && (
          <CommandMenu
            commands={kitchenCommands({
              sessions: this.sessions.value,
              waiting: this.waiting.value,
              boards: this.boards.value,
              walking: this.mode.value === 'walk',
              kitchen: this.kitchen.value !== null,
              chef: this.chef.value,
              actions: {
                ...this.options,
                onList: () => {
                  if (!this.listOpen.value) this.toggleList();
                  this.focusList();
                },
                onReport: () => (this.reportOpen.value = true),
                onSettings: () => (this.alertsOpen.value = true),
                onHelp: () => (this.helpOpen.value = true),
              },
            })}
            onClose={() => (this.commandsOpen.value = false)}
          />
        )}
      </>
    );
  }
}
