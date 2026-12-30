/**
 * Everything drawn over the kitchen (ADR-019). `main.ts` writes to these signals; the components
 * that read them redraw what changed, so focus and selected text survive a live update.
 */
import { batch, signal } from '@preact/signals';
import type { PlanLimits, ReportCard, SessionView } from 'orderup-shared';
import { render } from 'preact';
import type { CameraMode } from '../controls/cameraRig';
import type { Board, BoardName } from '../logic/boards';
import type { KitchenEntry, KitchenId } from '../logic/kitchens';
import type { CookDesk } from '../net/cookDesk';
import type { WaitingCook } from '../logic/needsYou';
import type { AlertSettings } from '../logic/settings';
import { loadSidebarOpen, saveSidebarOpen } from '../logic/sidebar';
import type { SpendMessage } from '../net/store';
import { AlertSettingsPanel, type AlertHooks } from './alertSettings';
import { BoardPanel } from './boardPanel';
import { CookList } from './cookList';
import { CookPanel } from './cookPanel';
import { HostedCard } from './hostedCard';
import { KitchenButton, KitchenPicker } from './kitchenPicker';
import { NeedsYouList } from './needsYouList';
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
}

export class Overlay {
  readonly sessions = signal<ReadonlyMap<string, SessionView>>(new Map());
  readonly waiting = signal<readonly WaitingCook[]>([]);
  readonly now = signal(0);
  readonly status = signal('');
  /** What is wrong, or missing, and what to do about it. */
  readonly screen = signal<ScreenState | null>(null);
  readonly help = signal('');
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
  readonly settings;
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
  }

  /** The latest sessions. Closes the panel of a cook who left. */
  update(sessions: ReadonlyMap<string, SessionView>, waiting: readonly WaitingCook[], now: number) {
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

  /** Show the list of cooks and move the keyboard into it. */
  focusList(): void {
    this.listFocus.value++;
  }

  private view() {
    const { onPick, onPickKitchen, onLeaveKitchen, alerts, hosted } = this.options;
    const kitchen = this.kitchen.value;
    const board = this.boardOpen.value && this.boards.value?.[this.boardOpen.value];
    const card =
      this.boardOpen.value === 'reports' && this.cardOpen.value
        ? this.cards.value?.get(this.cardOpen.value)
        : undefined;
    const openId = this.openId.value;
    const session = (openId && this.sessions.value.get(openId)) || null;
    if (this.picker.value !== undefined) {
      return (
        <KitchenPicker kitchens={this.picker.value} now={this.now.value} onPick={onPickKitchen} />
      );
    }
    return (
      <>
        {hosted && <HostedCard />}
        <div class="hud-status">{this.status}</div>
        <div class="hud-help">{this.help}</div>
        {this.prompt.value && <div class="hud-prompt">{this.prompt}</div>}
        {this.mode.value === 'walk' && <div class="hud-crosshair" />}
        <CookList
          sessions={this.sessions.value}
          spend={this.spend.value}
          limits={this.limits.value}
          now={this.now.value}
          open={this.listOpen.value}
          covered={Boolean(session || board || this.chefOpen.value)}
          onToggle={() => {
            this.listOpen.value = !this.listOpen.value;
            saveSidebarOpen(this.listOpen.value);
          }}
          focusRequest={this.listFocus.value}
          onPick={onPick}
        />
        <CookPanel
          session={session}
          now={this.now.value}
          desk={this.options.desk}
          focusRequest={this.panelFocus.value}
          onClose={() => (this.openId.value = null)}
        />
        <AlertSettingsPanel open={this.alertsOpen} settings={this.settings} hooks={alerts} />
        <ServiceReport open={this.reportOpen} load={this.options.loadRecap} />
        {board && !card && (
          <BoardPanel
            board={board}
            desk={this.options.desk}
            onPick={(id) => {
              this.boardOpen.value = 'reports';
              this.cardOpen.value = id;
            }}
            onClose={() => (this.boardOpen.value = null)}
          />
        )}
        {card && (
          <ReportCardView
            key={card.id}
            card={card}
            desk={this.options.desk}
            onBack={() => (this.cardOpen.value = null)}
            onClose={() => (this.boardOpen.value = null)}
          />
        )}
        <NeedsYouList cooks={this.waiting.value} now={this.now.value} onPick={onPick} />
        {this.chef.value && this.chefOpen.value && !session && (
          <ChefCard desk={this.options.desk} onClose={() => (this.chefOpen.value = false)} />
        )}
        {kitchen && (
          <div class="kitchen-bar">
            <KitchenButton {...kitchen} onClick={onLeaveKitchen} />
            {this.chef.value && (
              <button
                type="button"
                class="chef-button"
                title="Talk to the head chef (C)"
                onClick={this.options.onChef}
              >
                Chef
              </button>
            )}
          </div>
        )}
        {this.perf.value !== null && <div class="hud-perf">{this.perf}</div>}
      </>
    );
  }
}
