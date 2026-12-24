/**
 * Everything drawn over the kitchen (ADR-019). `main.ts` writes to these signals; the components
 * that read them redraw what changed, so focus and selected text survive a live update.
 */
import { batch, signal } from '@preact/signals';
import type { SessionView } from 'orderup-shared';
import { render } from 'preact';
import type { CameraMode } from '../controls/cameraRig';
import type { WaitingCook } from '../logic/needsYou';
import type { AlertSettings } from '../logic/settings';
import { AlertSettingsPanel, type AlertHooks } from './alertSettings';
import { CookList } from './cookList';
import { CookPanel } from './cookPanel';
import { HostedCard } from './hostedCard';
import type { HudText } from './hud';
import { NeedsYouList } from './needsYouList';
import { ServiceReport, type LoadRecap } from './serviceReport';
import './hud.css';

export interface OverlayOptions {
  settings: AlertSettings;
  alerts: AlertHooks;
  /** The public demo page. */
  hosted: boolean;
  loadRecap: LoadRecap;
  onPick: (id: string) => void;
}

export class Overlay {
  readonly sessions = signal<ReadonlyMap<string, SessionView>>(new Map());
  readonly waiting = signal<readonly WaitingCook[]>([]);
  readonly now = signal(0);
  readonly hud = signal<HudText>({ status: '', notice: null });
  readonly help = signal('');
  readonly mode = signal<CameraMode>('orbit');
  /** The cook in front of the walker. */
  readonly prompt = signal<string | null>(null);
  /** `?fps`. */
  readonly perf = signal<string | null>(null);
  /** The session in the cook panel. */
  readonly openId = signal<string | null>(null);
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
    const App = () => this.view();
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
    const { onPick, alerts, hosted } = this.options;
    const openId = this.openId.value;
    const session = (openId && this.sessions.value.get(openId)) || null;
    return (
      <>
        {hosted && <HostedCard />}
        <div class="hud-status">{this.hud.value.status}</div>
        {this.hud.value.notice && <div class="hud-notice">{this.hud.value.notice}</div>}
        <div class="hud-help">{this.help}</div>
        {this.prompt.value && <div class="hud-prompt">E wave at {this.prompt} · F open panel</div>}
        {this.mode.value === 'walk' && <div class="hud-crosshair" />}
        <CookList
          sessions={this.sessions.value}
          focusRequest={this.listFocus.value}
          onPick={onPick}
        />
        <CookPanel
          session={session}
          now={this.now.value}
          focusRequest={this.panelFocus.value}
          onClose={() => (this.openId.value = null)}
        />
        <AlertSettingsPanel open={this.alertsOpen} settings={this.settings} hooks={alerts} />
        <ServiceReport open={this.reportOpen} load={this.options.loadRecap} />
        <NeedsYouList cooks={this.waiting.value} now={this.now.value} onPick={onPick} />
        {this.perf.value !== null && <div class="hud-perf">{this.perf}</div>}
      </>
    );
  }
}
