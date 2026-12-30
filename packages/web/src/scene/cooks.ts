/**
 * Keeps one cook per session in the scene: stations, walking routes, poses, commis, speech
 * bubbles, steam and tickets. `sync` takes the latest sessions, `update` runs every frame.
 * What each cook plays comes from `logic/anim.ts`; this file only applies it.
 */
import type { SessionView, SubagentView } from 'orderup-shared';
import * as THREE from 'three';
import { contextGauge } from '../logic/context';
import {
  commisMotion,
  commisPhase,
  commisScale,
  planFor,
  stepTrack,
  STUMBLE_SECONDS,
  stumbleTilt,
  type Track,
} from '../logic/anim';
import {
  actFor,
  chatting,
  GREET_SECONDS,
  greeting,
  HAND_OVER_SECONDS,
  handOver,
  pairUp,
  TICKET_CAUGHT,
  TICKET_READ,
  TICKET_SECONDS,
  workLoop,
  type Playing,
} from '../logic/acts';
import {
  assignSlots,
  besideChef,
  commisOffset,
  displayName,
  hashString,
  nearest,
  stepToward,
  targetSpot,
  turnToward,
} from '../logic/cook';
import {
  COFFEE_TABLE,
  DOOR,
  OFFSTAGE,
  STATIONS,
  headingTo,
  passSpot,
  potSpot,
  route,
  type Point,
  type Spot,
} from '../logic/layout';
import { sidestep } from '../logic/sidestep';
import { benchOf, stationKind, steamAt } from '../logic/bench';
import { lightBody } from '../logic/detail';
import { crewHue, lookFor } from '../logic/look';
import type { QualityLevel } from '../logic/quality';
import { STILL, type Act } from '../logic/motions';
import { COOK_SCALE } from '../logic/pose';
import { handsFree, IDLE_HANDS, isJob, stepWork, stillWork, type Work } from '../logic/work';
import { palette } from '../palette';
import { CookLabel, LabelLayout, project, type View } from './cookLabel';
import { Coasters } from './coasters';
import { HeldProps } from './cook/heldProps';
import type { CookModel } from './cook/model';
import { CookFigure } from './figure';
import type { Handling } from './kitchen';
import { SMOKE, Steam } from './steam';
import { StockPots } from './stockPots';
import { Ticket } from './ticket';

const WALK_SPEED = 2.3;
const COMMIS_SPEED = 3.2;
const TURN_SPEED = 9;
/** Turning on the spot, and from which angle that takes steps. */
const PIVOT_SPEED = 6;
const PIVOT_FROM = 0.35;
const COMMIS_SCALE = 0.75;
/** A new act starts: draw every frame while the pose blends. */
const BLEND_SECONDS = 0.5;
/** From how far a cook notices the walker. One at work looks up for a moment, now and then. */
const NOTICE = 3;
const GLANCE_SECONDS = 2.2;
const GLANCE_EVERY = 8;
/** Steam and smoke rise next to the cook: its face tells how it goes. Radians from ahead. */
const BESIDE = 0.85;
/** Eyes and mug of a cook, from the floor. */
const EYE_HEIGHT = 1.5;
const TOAST_HEIGHT = 1.16;
const TOAST_AHEAD = 0.32;
/** From the palm to the clip of a ticket it catches: the paper stands above the fingers. */
const PAPER_OVER_HAND = 0.31;

interface Commis {
  sub: SubagentView;
  figure: CookFigure;
  label: CookLabel;
  pos: Point;
  heading: number;
  /** Seconds since it popped in, and since it was told to leave (null while it stays). */
  age: number;
  leftFor: number | null;
  phase: number;
  /** Scene time when it finished: it hands the result to its chef. */
  finishedAt: number;
  walking: boolean;
}

interface Cook {
  id: string;
  session: SessionView;
  slot: number;
  figure: CookFigure;
  label: CookLabel;
  ticket: Ticket | null;
  pos: Point;
  heading: number;
  path: Point[];
  targetKey: string;
  leaving: boolean;
  /** How far it is off its line, to its left: around the walker. */
  aside: number;
  greetedAt: number;
  greetFrom: Point | null;
  greetings: number;
  /** At the rail until then, taking a new order. 0 when it got its order somewhere else. */
  holdUntil: number;
  /** A new order to read once at the station. */
  order: boolean;
  /** Of its ticket on the rail: 0 while the cook has it. */
  ticketSize: number;
  /** Scene time when the walker came near. */
  nearSince: number | null;
  act: Act | null;
  /** What its hands are at, and the last job they did: tools go back before it leaves. */
  work: Work;
  job: Act | null;
  /** How much steam rises from what it cooks, 0 to 1. */
  steam: number;
  steamFrom: (Point & { y: number }) | null;
  actSince: number;
  /** Scene time of its last failed tool call. */
  stumbledAt: number;
  commis: Map<string, Commis>;
  phase: number;
  seed: number;
  track: Track | null;
}

/** Someone to talk to on a break. */
interface Mate {
  other: Point;
  playing: Playing;
  /** Where to hold the mug out. */
  toast: THREE.Vector3 | null;
}

const eyes = new THREE.Vector3();

export interface CookInfo extends Point {
  id: string;
  session: SessionView;
}

export class Cooks {
  private readonly cooks = new Map<string, Cook>();
  private slots = new Map<string, number>();
  private time = 0;
  /** Cooks already in the kitchen when the page opens start at their spot instead of walking in. */
  private settled = false;
  /** prefers-reduced-motion: cooks jump to their spot and hold still poses, no pops or steam. */
  private reduced = false;
  private readonly steam = new Steam();
  private readonly smoke = new Steam(SMOKE);
  private readonly pots = new StockPots();
  private model: CookModel | null = null;
  private held: HeldProps | null = null;
  /** What the user does: the cook under the mouse, and where the walker stands. */
  private hovered: { id: string; at: THREE.Vector3 } | null = null;
  private walker: Point | null = null;
  private quality: QualityLevel = 'high';
  private readonly coasters: Coasters;
  private readonly layout = new LabelLayout();
  /** The cook the walker faces. */
  private focus: string | null = null;

  constructor(
    private readonly parent: THREE.Object3D,
    private readonly rail: THREE.Object3D,
    private readonly hands: Handling,
  ) {
    parent.add(this.steam.mesh, this.smoke.mesh, this.pots.object);
    this.coasters = new Coasters(parent);
    void document.fonts?.ready.then(() => {
      for (const { label } of this.labels()) label.forget();
    });
  }

  /** The model arrives after the page: cooks who are already there get dressed now. */
  addModel(model: CookModel): void {
    this.model = model;
    this.held = new HeldProps(model);
    this.parent.add(this.held.object);
    for (const cook of this.cooks.values()) {
      this.dress(cook);
      for (const c of cook.commis.values()) this.dress(c);
    }
  }

  private dress({ figure, label }: { figure: CookFigure; label: CookLabel }): void {
    if (this.model) figure.dress(this.model);
    label.object.position.y = figure.top + 0.12;
  }

  /** The cook under the mouse looks at it, and says everything. True when it is another one. */
  hover(id: string | null, at?: THREE.Vector3): boolean {
    const before = this.hovered?.id ?? null;
    this.hovered = id && at ? { id, at: at.clone() } : null;
    if (id === before) return false;
    this.showFocus();
    return true;
  }

  /** Where the walker stands, or null in the overview. */
  setWalker(at: Point | null): void {
    this.walker = at;
  }

  /** How much the page spends on its pictures: at `low` every cook gets the light body. */
  setQuality(quality: QualityLevel): void {
    this.quality = quality;
  }

  private pickBody(figure: CookFigure, pos: Point, commis: boolean): void {
    const { walker, quality } = this;
    const distance = walker && Math.hypot(pos.x - walker.x, pos.z - walker.z);
    const light = figure.isLight;
    figure.setLight(lightBody({ commis, cooks: this.cooks.size, quality, distance, light }));
  }

  setReducedMotion(reduced: boolean): void {
    this.reduced = reduced;
    document.documentElement.classList.toggle('reduced-motion', reduced);
  }

  sync(sessions: ReadonlyMap<string, SessionView>): void {
    this.slots = assignSlots(this.slots, [...sessions.keys()]);

    this.pots.begin();
    for (const [id, session] of sessions) {
      const gauge = contextGauge(session.context);
      const pot = potSpot(this.slots.get(id)!);
      if (pot && gauge?.share != null) this.pots.add(pot, gauge.share, gauge.nearlyFull);
      let cook = this.cooks.get(id);
      if (!cook) {
        cook = this.spawn(session, this.slots.get(id)!, !this.settled);
        this.cooks.set(id, cook);
      } else if (cook.leaving) {
        this.comeBack(cook);
      }
      if (session.activity?.failed && !cook.session.activity?.failed) cook.stumbledAt = this.time;
      this.takeOrder(cook, session.state);
      cook.session = session;
      cook.slot = this.slots.get(id)!;
      cook.ticket?.draw(session);
      this.syncCommis(cook);
      this.retarget(cook);
    }
    this.pots.end();
    for (const cook of this.cooks.values()) {
      if (!sessions.has(cook.id) && !cook.leaving) this.leave(cook);
    }
    if (sessions.size) this.settled = true;
  }

  /** Another kitchen: nobody walks out, and the next cooks are already at their stations. */
  clear(): void {
    for (const cook of [...this.cooks.values()]) {
      cook.ticket?.dispose();
      cook.ticket = null;
      this.remove(cook);
    }
    this.slots = new Map();
    this.settled = false;
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    const reduced = this.reduced;
    this.steam.begin();
    this.smoke.begin();
    this.held?.begin();
    const pairs = this.pairs();
    this.coasters.begin(this.cooks.size);
    for (const cook of [...this.cooks.values()]) {
      const atRail = t < cook.holdUntil && !reduced;
      // Whoever leaves puts the knife down first.
      const busy = !reduced && !handsFree(cook.work);
      const moving = atRail || (!busy && this.move(cook, dt));
      if (!moving && !busy && cook.leaving) {
        this.remove(cook);
        continue;
      }
      const s = cook.session;
      if (busy && t - cook.greetedAt < GREET_SECONDS) cook.greetedAt += dt;
      const greeted = t - cook.greetedAt;
      const greet = greeted < GREET_SECONDS && !cook.leaving;
      const mate = reduced || greet ? undefined : pairs.get(cook.id);
      let face = this.spot(cook).facing;
      if (greet && cook.greetFrom) face = headingTo(cook.pos, cook.greetFrom);
      else if (mate) {
        // Half way between the table and the other: face to face, their noses would touch.
        face += angleTo(face, headingTo(cook.pos, mate.other)) * 0.5;
      }
      let turning = false;
      if (!moving && !busy) {
        turning = !reduced && Math.abs(angleTo(cook.heading, face)) > PIVOT_FROM;
        cook.heading = reduced ? face : turnToward(cook.heading, face, PIVOT_SPEED * dt);
      }
      // It has arrived once it faces its work. A turn for a hello doesn't make it arrive again.
      const walking = moving || cook.path.length > 0 || (turning && cook.track?.arrivedAt == null);

      const { track, cues } = stepTrack(cook.track, s.state, walking, t);
      cook.track = track;
      const arrivedFor = track.arrivedAt === null ? null : t - track.arrivedAt;
      const failed = s.failure !== undefined;
      const plan = planFor({
        state: s.state,
        activity: s.activity,
        failed,
        walking,
        arrivedFor,
        seed: cook.seed,
        t: t + cook.phase,
        reduced,
      });
      if (arrivedFor !== null && arrivedFor > TICKET_READ) cook.order = false;
      const playing: Playing = atRail
        ? { act: 'ticket', since: TICKET_SECONDS - (cook.holdUntil - t) }
        : turning
          ? { act: 'walk' }
          : actFor({
              motion: plan.motion,
              state: s.state,
              failed,
              walking,
              arrivedFor,
              station: benchOf(cook.slot) ? stationKind(cook.slot) : null,
              seed: cook.seed,
              t: t + cook.phase,
              reduced,
              order: cook.order,
              greet: greet ? { count: cook.greetings, age: greeted } : null,
              taking: this.handing(cook, t),
              pair: mate?.playing ?? null,
            });
      const { bench, act } = this.toWork(cook, playing.act, walking || greet, dt);
      const since = act === playing.act ? playing.since : undefined;
      const atWork = bench && isJob(act) ? cook.work : null;
      if (act !== cook.act) {
        cook.act = act;
        cook.actSince = t;
      }
      const { figure } = cook;
      this.pickBody(figure, cook.pos, false);
      const stumble = reduced ? 0 : stumbleTilt(t - cook.stumbledAt);
      // The hops of a call and of "Order up!" are part of their acts (`plan.hop` is for others).
      const around = moving && !reduced ? sidestep(cook.pos, cook.heading, this.walker) : 0;
      cook.aside += (around - cook.aside) * (1 - Math.exp(-8 * dt));
      figure.root.position.set(
        cook.pos.x + Math.cos(cook.heading) * cook.aside,
        0,
        cook.pos.z - Math.sin(cook.heading) * cook.aside,
      );
      figure.root.rotation.y = cook.heading;
      figure.root.rotation.z = stumble;
      figure.lookAt(this.attention(cook, mate, greet, t));
      figure.reach('right', mate?.toast ?? null);
      figure.animate(act, {
        t: t + cook.phase,
        dt: reduced ? 0 : dt,
        ...(since === undefined ? {} : { since }),
        speed: moving ? WALK_SPEED : PIVOT_SPEED * 0.12,
        carry: cook.leaving ? null : moving && cook.order ? 'ticket' : plan.carry,
        mood: t - cook.stumbledAt < STUMBLE_SECONDS ? 'dizzy' : null,
        duck: underDoor(cook.pos),
        bench,
        work: atWork,
        still: reduced,
      });
      figure.handle(this.hands, cook.slot % STATIONS.length, atWork);
      cook.label.object.position.x = figure.aside;
      if (this.held) figure.drawProps(this.held);
      this.steamFor(cook, act, atWork, t, dt);
      // With reduced motion the smoke stays, still: it is information, not decoration.
      if (plan.smoke && !cook.leaving) {
        this.smoke.beside(cook.pos, cook.heading + BESIDE, reduced ? 0 : t, cook.seed);
      }

      if (!cook.leaving) {
        this.coasters.add(cook.id, cook.pos, s.state, t, reduced);
        cook.label.say({
          state: s.failure ? 'waiting' : s.state,
          activity: s.activity,
          failure: s.failure,
          name: displayName(s),
          crew: s.kind === 'crew',
          quiet: !plan.bubble,
        });
        for (const cue of cues) cook.label.cue(cue, reduced);
      }
      cook.ticket?.update(t);
      this.moveTicket(cook, t, dt);
      this.updateCommis(cook, dt, t);
    }
    this.steam.end();
    this.smoke.end();
    this.held?.end();
    this.coasters.end();
  }

  /** Cooks you can walk up to (not the ones heading out). */
  *list(): Iterable<CookInfo> {
    for (const c of this.cooks.values()) {
      if (!c.leaving) yield { id: c.id, x: c.pos.x, z: c.pos.z, session: c.session };
    }
  }

  get count(): number {
    let n = 0;
    for (const c of this.cooks.values()) if (!c.leaving) n++;
    return n;
  }

  /** Where a cook stands, or is walking to. */
  destination(id: string): Spot | null {
    const cook = this.cooks.get(id);
    return cook && !cook.leaving ? this.spot(cook) : null;
  }

  /** Someone is walking, waving, or on the way in or out: draw every frame. */
  get moving(): boolean {
    for (const c of this.cooks.values()) {
      if (c.path.length || c.leaving) return true;
      if (this.time - c.greetedAt < GREET_SECONDS + BLEND_SECONDS) return true;
      if (this.time - c.actSince < BLEND_SECONDS) return true;
      if (this.time - c.stumbledAt < STUMBLE_SECONDS) return true;
      for (const s of c.commis.values()) if (s.age < 1 || s.leftFor !== null) return true;
    }
    return false;
  }

  /** Say hello to a cook: it turns to `from` and answers, another way every time. */
  greet(id: string, from: Point): void {
    const cook = this.cooks.get(id);
    if (!cook) return;
    if (!this.reduced) cook.figure.squish();
    // Once is enough: clicking faster doesn't start it over.
    if (this.time - cook.greetedAt < GREET_SECONDS) return;
    cook.greetings++;
    cook.greetedAt = this.time;
    cook.greetFrom = { ...from };
  }

  /** Cooks in the scene, including the ones on their way out (for the frame budget readout). */
  get figures(): number {
    let n = 0;
    for (const c of this.cooks.values()) n += 1 + c.commis.size;
    return n;
  }

  /** Cook under a ray (for clicking in the overview), or null. */
  pick(raycaster: THREE.Raycaster): string | null {
    const roots = [...this.cooks.values()].filter((c) => !c.leaving).map((c) => c.figure.root);
    const hit = raycaster.intersectObjects(roots, true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !o.userData.cookId) o = o.parent;
    return (o?.userData.cookId as string | undefined) ?? null;
  }

  /** Cook closest to a point of the window, for fingers: the figures are small on a phone. */
  pickNear(at: { x: number; y: number }, view: View, maxPixels: number): string | null {
    const spots = [...this.cooks.values()]
      .filter((c) => !c.leaving)
      .map((c) => {
        const p = project(c.figure.root, 0.9, view);
        return { id: c.id, x: p.x, z: p.visible ? p.y : Infinity };
      });
    return nearest({ x: at.x, z: at.y }, spots, maxPixels);
  }

  /** Give every label its place, so none covers another. Call after they are drawn. */
  arrangeLabels(view: View, edges: { top: number; right: number; bottom: number }): void {
    this.layout.arrange(this.labels(), view, edges);
  }

  private *labels() {
    for (const c of this.cooks.values()) {
      if (c.leaving) continue;
      yield { id: c.id, label: c.label, figure: c.figure.root };
      for (const [id, sub] of c.commis) {
        yield { id: `${c.id} ${id}`, label: sub.label, figure: sub.figure.root };
      }
    }
  }

  /** The cook whose label is at a point of the window. */
  labelAt(at: { x: number; y: number }): string | null {
    const id = this.layout.at(at.x, at.y)?.split(' ')[0];
    return id && this.cooks.has(id) ? id : null;
  }

  /** Highlight the cook the walker is facing, or the one in the panel. */
  setFocus(id: string | null): void {
    if (id === this.focus) return;
    this.focus = id;
    this.showFocus();
  }

  private showFocus(): void {
    for (const c of this.cooks.values()) {
      c.label.focused = c.id === this.focus || c.id === this.hovered?.id;
      c.label.object.element.classList.toggle('focus', c.label.focused);
    }
  }

  private spawn(session: SessionView, slot: number, inPlace: boolean): Cook {
    const start = inPlace
      ? targetSpot(session.state, slot, session.failure !== undefined)
      : { ...OFFSTAGE, facing: -Math.PI / 2 };
    const id = session.sessionId;
    const crew = session.agent !== null;
    const look = lookFor({ id, apron: apronColor(session), crew });
    const figure = new CookFigure(look, false, hashString(id));
    figure.root.userData.cookId = id;
    figure.root.scale.setScalar(COOK_SCALE);
    const label = new CookLabel(false);
    figure.root.add(label.object);
    this.dress({ figure, label });
    this.parent.add(figure.root);
    const ticket = new Ticket(session.sessionId);
    this.rail.add(ticket.object);
    const cook: Cook = {
      id: session.sessionId,
      session,
      slot,
      figure,
      label,
      ticket,
      pos: { x: start.x, z: start.z },
      heading: start.facing,
      path: [],
      targetKey: '',
      leaving: false,
      aside: 0,
      greetedAt: -Infinity,
      greetFrom: null,
      greetings: -1,
      holdUntil: 0,
      order: false,
      ticketSize: 1,
      nearSince: null,
      act: null,
      work: IDLE_HANDS,
      job: null,
      steam: 0,
      steamFrom: null,
      actSince: -Infinity,
      stumbledAt: -Infinity,
      commis: new Map(),
      phase: (hashString(session.sessionId) % 1000) / 100,
      seed: hashString(session.sessionId),
      track: null,
    };
    figure.root.position.set(cook.pos.x, 0, cook.pos.z);
    return cook;
  }

  /** A new order after a finished one: the cook takes it from the rail before it goes. */
  private takeOrder(cook: Cook, next: SessionView['state']): void {
    const { state } = cook.session;
    if (next !== 'working' || (state !== 'done' && state !== 'idle')) return;
    cook.order = true;
    cook.holdUntil = state === 'done' && !cook.path.length ? this.time + TICKET_SECONDS : 0;
  }

  /** The ticket comes down into the hand of its cook, and is back on the rail once it is read. */
  private moveTicket(cook: Cook, t: number, dt: number): void {
    const { ticket } = cook;
    if (!ticket) return;
    const { x } = passSpot(cook.slot);
    const taken = cook.order && cook.holdUntil > 0 && !this.reduced;
    const since = t - (cook.holdUntil - TICKET_SECONDS);
    if (taken && since < TICKET_CAUGHT) {
      const end = cook.figure.handAt('right');
      end.y += PAPER_OVER_HAND;
      ticket.fall(Math.max(0, since / TICKET_CAUGHT), x, this.rail.worldToLocal(end));
      return;
    }
    cook.ticketSize = taken ? 0 : this.reduced ? 1 : Math.min(1, cook.ticketSize + dt / 0.3);
    ticket.hang(x, cook.ticketSize);
  }

  /** One frame of its hands. Until they are free, it goes on with the job at hand. */
  private toWork(cook: Cook, act: Act, away: boolean, dt: number) {
    const bench = benchOf(cook.slot);
    const wanted = bench && !away && isJob(act) ? act : null;
    if (this.reduced) {
      cook.work = stillWork(wanted, STILL[act] ?? 0);
      return { bench, act };
    }
    cook.work = stepWork(cook.work, wanted, dt, cook.figure.inPlace, away);
    if (cook.work.act) cook.job = cook.work.act;
    return { bench, act: cook.job && !handsFree(cook.work) ? cook.job : act };
  }

  /** Over what is hot where it works, never over a salad. */
  private steamFor(cook: Cook, act: Act, work: Work | null, t: number, dt: number): void {
    if (this.reduced) return;
    let from = work && work.clock > 0 ? steamAt(cook.slot, act, work.clock) : null;
    if (!benchOf(cook.slot) && (act === 'stir' || act === 'taste')) {
      const { x, z } = cook.pos;
      const ahead = 0.42;
      from = {
        x: x + Math.sin(cook.heading) * ahead,
        y: 0.9,
        z: z + Math.cos(cook.heading) * ahead,
      };
    }
    if (from) cook.steamFrom = from;
    cook.steam += Math.max(-dt, Math.min(dt, (from ? 1 : 0) - cook.steam));
    if (cook.steam <= 0 || !cook.steamFrom) return;
    // Off to the side of the pot: neither the cook nor who looks at it wants steam on that face.
    const { x, z } = cook.steamFrom;
    const off = angleTo(cook.heading, headingTo(cook.figure.standsAt, { x, z }));
    const drift = cook.heading + (off < 0 ? -1.4 : 1.4);
    this.steam.add(cook.steamFrom, drift, t, cook.seed, cook.steam);
  }

  /** Seconds into taking something from its first commis, or null. */
  private handing(cook: Cook, t: number): number | null {
    const [first] = cook.commis.values();
    if (!first || first.leftFor !== null || first.age < 1) return null;
    const finished = t - first.finishedAt;
    if (finished < HAND_OVER_SECONDS) return finished;
    return first.sub.state === 'working' ? null : handOver(cook.seed, t);
  }

  /** Cooks on a break with someone next to them. */
  private pairs(): Map<string, Mate> {
    const resting = [...this.cooks.values()].filter(
      (c) => c.session.state === 'idle' && !c.leaving && !c.path.length && !c.session.failure,
    );
    const mates = new Map<string, Mate>();
    const spots = resting.map((c) => ({ id: c.id, seed: c.seed, ...c.pos }));
    for (const [a, b] of pairUp(spots)) {
      const { first, second, toast } = chatting(a.seed, this.time);
      if (!first || !second) continue;
      // Over the table, each mug on its own side of the middle.
      const middle = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      const ahead = headingTo(middle, COFFEE_TABLE);
      const mug = (own: Point) =>
        toast
          ? new THREE.Vector3(
              mixed(middle.x, own.x, 0.14) + Math.sin(ahead) * TOAST_AHEAD,
              TOAST_HEIGHT,
              mixed(middle.z, own.z, 0.14) + Math.cos(ahead) * TOAST_AHEAD,
            )
          : null;
      mates.set(a.id, { other: b, playing: first, toast: mug(a) });
      mates.set(b.id, { other: a, playing: second, toast: mug(b) });
    }
    return mates;
  }

  /** What a cook looks at instead of its work: the user first, then a mate. */
  private attention(
    cook: Cook,
    mate: Mate | undefined,
    greet: boolean,
    t: number,
  ): THREE.Vector3 | null {
    const { walker } = this;
    const near =
      walker !== null && Math.hypot(walker.x - cook.pos.x, walker.z - cook.pos.z) < NOTICE;
    if (!near) cook.nearSince = null;
    else cook.nearSince ??= t;
    // The acts of a greeting move the head themselves.
    if (cook.leaving || greet) return null;
    if (!walker && this.hovered?.id === cook.id) return this.hovered.at;
    if (near && !this.reduced) {
      const busy = cook.session.state === 'working';
      if (!busy || (t - cook.nearSince!) % GLANCE_EVERY < GLANCE_SECONDS) {
        return eyes.set(walker.x, 1.6, walker.z);
      }
    }
    return mate ? eyes.set(mate.other.x, EYE_HEIGHT, mate.other.z) : null;
  }

  private leave(cook: Cook): void {
    cook.leaving = true;
    cook.ticket?.dispose();
    cook.ticket = null;
    // Not `style.display`: the label renderer sets it again on every frame.
    cook.label.object.visible = false;
    for (const c of cook.commis.values()) c.leftFor ??= 0;
    this.retarget(cook);
  }

  /** The session is back before its cook made it out: turn round instead of respawning. */
  private comeBack(cook: Cook): void {
    cook.leaving = false;
    cook.ticket = new Ticket(cook.id);
    this.rail.add(cook.ticket.object);
    cook.label.object.visible = true;
    cook.targetKey = '';
    cook.track = null;
  }

  private remove(cook: Cook): void {
    for (const c of cook.commis.values()) disposeCommis(c);
    cook.label.dispose();
    cook.figure.dispose();
    this.cooks.delete(cook.id);
  }

  private spot(cook: Cook): Spot {
    return cook.leaving
      ? { ...OFFSTAGE, facing: Math.PI / 2 }
      : targetSpot(cook.session.state, cook.slot, cook.session.failure !== undefined);
  }

  private retarget(cook: Cook): void {
    const spot = this.spot(cook);
    const key = `${spot.x},${spot.z}`;
    if (key === cook.targetKey) return;
    cook.targetKey = key;
    cook.path = route(cook.pos, spot);
  }

  /** Advance along the path. Returns true while the cook is still walking. */
  private move(cook: Cook, dt: number): boolean {
    if (this.reduced && cook.path.length) {
      // No walking across the screen: be there.
      cook.pos = { ...cook.path[cook.path.length - 1]! };
      cook.path = [];
      return false;
    }
    let budget = WALK_SPEED * dt;
    while (cook.path.length && budget > 0) {
      const next = cook.path[0]!;
      const d = Math.hypot(next.x - cook.pos.x, next.z - cook.pos.z);
      if (d > 1e-4) {
        const want = headingTo(cook.pos, next);
        cook.heading = turnToward(cook.heading, want, TURN_SPEED * dt);
      }
      cook.pos = stepToward(cook.pos, next, budget);
      budget -= d;
      if (budget >= 0) cook.path.shift();
    }
    return cook.path.length > 0;
  }

  private syncCommis(cook: Cook): void {
    const subs = new Map(cook.session.subagents.map((s) => [s.subagentId, s]));
    for (const [id, sub] of subs) {
      const existing = cook.commis.get(id);
      if (existing) {
        if (existing.sub.state === 'working' && sub.state !== 'working') {
          existing.finishedAt = this.time;
        }
        existing.sub = sub;
        if (!cook.leaving) existing.leftFor = null;
        continue;
      }
      const look = lookFor({ id, apron: apronColor(cook.session), commis: true });
      const figure = new CookFigure(look, true, hashString(id));
      figure.root.userData.cookId = cook.id;
      figure.root.scale.setScalar(0);
      const label = new CookLabel(true);
      figure.root.add(label.object);
      this.dress({ figure, label });
      this.parent.add(figure.root);
      // Pops in right where it will stand, beside the chef.
      const chef: Spot = { x: cook.pos.x, z: cook.pos.z, facing: cook.heading };
      const pos = besideChef(chef, commisOffset(cook.commis.size));
      cook.commis.set(id, {
        sub,
        figure,
        label,
        pos,
        heading: cook.heading,
        age: 0,
        leftFor: cook.leaving ? 0 : null,
        phase: hashString(id) % 7,
        finishedAt: -Infinity,
        walking: false,
      });
    }
    for (const c of cook.commis.values()) if (!subs.has(c.sub.subagentId)) c.leftFor ??= 0;
  }

  private updateCommis(cook: Cook, dt: number, t: number): void {
    const reduced = this.reduced;
    const greeted = t - cook.greetedAt;
    const taking = cook.act === 'take' ? this.handing(cook, t) : null;
    let i = 0;
    for (const [id, c] of cook.commis) {
      c.age += dt;
      if (c.leftFor !== null) c.leftFor += dt;
      const phase = commisPhase(c.age, c.leftFor, reduced);
      if (phase === 'gone') {
        disposeCommis(c);
        cook.commis.delete(id);
        continue;
      }
      const chef: Spot = { x: cook.pos.x, z: cook.pos.z, facing: cook.heading };
      const giving = i === 0 ? taking : null;
      const target = besideChef(chef, commisOffset(i++));
      const d = Math.hypot(target.x - c.pos.x, target.z - c.pos.z);
      // A leaving commis stops to wave goodbye at its chef, then shrinks away.
      const face =
        c.leftFor !== null || giving !== null
          ? headingTo(c.pos, cook.pos)
          : d > 0.05
            ? headingTo(c.pos, target)
            : cook.heading;
      // Starts late, but walks all the way: the last steps don't slide.
      c.walking = c.leftFor === null && !reduced && d > (c.walking ? 0.02 : 0.3);
      const { walking } = c;
      if (c.leftFor === null) {
        if (reduced) c.pos = target;
        else if (walking) c.pos = stepToward(c.pos, target, COMMIS_SPEED * dt);
      }
      c.heading = reduced ? face : turnToward(c.heading, face, TURN_SPEED * dt);

      const motion = commisMotion({
        subState: c.sub.state,
        subActivity: c.sub.activity,
        chefState: cook.session.state,
        walking,
        leaving: c.leftFor !== null,
      });
      this.pickBody(c.figure, c.pos, true);
      c.figure.root.position.set(c.pos.x, 0, c.pos.z);
      c.figure.root.rotation.y = c.heading;
      c.figure.root.scale.setScalar(COMMIS_SCALE * commisScale(c.age, c.leftFor, reduced));
      let playing: Playing = { act: motion };
      if (c.leftFor !== null) playing = greeting(0, c.leftFor);
      else if (walking) playing = { act: 'walk' };
      else if (giving !== null) playing = { act: 'give', since: giving };
      else if (greeted < GREET_SECONDS && !reduced) playing = greeting(0, greeted);
      else if (motion === 'taste') playing = { act: workLoop(motion, null, cook.seed, 0) };
      // It looks up at its chef when it helps.
      const up = playing.act === 'help' || playing.act === 'give' || c.leftFor !== null;
      c.figure.lookAt(up ? eyes.set(cook.pos.x, EYE_HEIGHT, cook.pos.z) : null);
      c.figure.animate(playing.act, {
        t: t + c.phase,
        dt: reduced ? 0 : dt,
        ...(playing.since === undefined ? {} : { since: playing.since }),
        speed: COMMIS_SPEED * Math.min(1, dt > 0 ? d / (COMMIS_SPEED * dt) : 1),
        still: reduced,
      });
      if (this.held) c.figure.drawProps(this.held);
      c.label.say({
        state: c.sub.state,
        activity: c.sub.activity,
        name: null,
        crew: false,
        // With twenty chefs their helpers would fill the picture: only next to the one you look at.
        quiet: c.leftFor !== null || c.sub.state !== 'working' || !cook.label.focused,
      });
    }
  }
}

function disposeCommis(c: Commis): void {
  c.label.dispose();
  c.figure.dispose();
}

function mixed(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

/** The short way round from one heading to another. */
function angleTo(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/** A toque is taller than the door: how much to bend, 0 to 1. */
function underDoor({ x, z }: Point): number {
  if (Math.abs(z - DOOR.z) > DOOR.width) return 0;
  return Math.max(0, Math.min(1, 1.6 - Math.abs(x - DOOR.x) * 1.6));
}

function apronColor(session: SessionView): number {
  if (session.agent) {
    const { s, l } = palette.crewApron;
    return new THREE.Color().setHSL(crewHue(session.agent.persona.hue) / 360, s, l).getHex();
  }
  const aprons = palette.aprons;
  return aprons[hashString(session.sessionId) % aprons.length]!;
}
