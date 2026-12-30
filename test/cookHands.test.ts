import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Motion } from '../packages/web/src/logic/anim';
import { loopBeat, workLoop } from '../packages/web/src/logic/acts';
import { benchOf, stationKind } from '../packages/web/src/logic/bench';
import { STATIONS } from '../packages/web/src/logic/layout';
import { lookFor } from '../packages/web/src/logic/look';
import { play, STILL, type Act } from '../packages/web/src/logic/motions';
import { COOK_SCALE } from '../packages/web/src/logic/pose';
import { IDLE_HANDS, isJob, ROUND, stepWork, TOOLS } from '../packages/web/src/logic/work';
import { loadCookModel } from '../packages/web/src/scene/cook/load';
import type { CookModel } from '../packages/web/src/scene/cook/model';
import { CookFigure } from '../packages/web/src/scene/figure';

const assets = path.join(import.meta.dirname, '../packages/web/public/assets');
let model: CookModel;
beforeAll(async () => {
  model = await loadCookModel(
    async (file) => new Uint8Array(await readFile(path.join(assets, file))).buffer,
  );
});

const MOTIONS: Motion[] = ['chop', 'stir', 'taste', 'read'];

/** Every job of every station. */
const jobs = STATIONS.flatMap((_, slot) => {
  const kind = stationKind(slot);
  const acts = new Set<Act>();
  for (const motion of MOTIONS) {
    for (let n = 0; n < 60; n++) acts.add(workLoop(motion, kind, 7, n * loopBeat(7)));
  }
  return [...acts].filter(isJob).map((act) => [slot, kind, act] as const);
});

/** How far a palm is from where the act wants it, in metres. */
function off(figure: CookFigure, slot: number, act: Act, t: number): number {
  const { pose } = play(act, { t, bench: benchOf(slot) });
  let worst = 0;
  for (const [side, s] of [
    ['right', -1],
    ['left', 1],
  ] as const) {
    const h = pose[side];
    if (h.hold < 1) continue;
    const want = new THREE.Vector3(pose.side + s * h.out, h.y, pose.step + h.z);
    worst = Math.max(worst, want.distanceTo(figure.root.worldToLocal(figure.handAt(side))));
  }
  return worst * COOK_SCALE;
}

function cookAt(slot: number): CookFigure {
  const figure = new CookFigure(lookFor({ id: 'a', apron: 0x2453e6 }));
  figure.dress(model);
  const { x, z, facing } = STATIONS[slot]!;
  figure.root.position.set(x, 0, z);
  figure.root.rotation.y = facing;
  figure.root.scale.setScalar(COOK_SCALE);
  return figure;
}

describe('hands at the stations', () => {
  it.each(jobs)('station %i (%s): %s keeps both hands on its things', (slot, _kind, act) => {
    const figure = cookAt(slot);
    const bench = benchOf(slot);
    const dt = 1 / 60;
    let work = IDLE_HANDS;
    let worst = { at: 0, by: 0 };
    let started = Infinity;
    for (let t = 0; t < 3 + 2 * (ROUND[act] ?? 1.3); t += dt) {
      work = stepWork(work, act, dt, figure.inPlace);
      figure.animate(act, { t, dt, bench, work });
      if (work.clock >= 0) started = Math.min(started, t);
      if (work.clock < (TOOLS[act] ? 0.3 : 0)) continue;
      const by = off(figure, slot, act, work.clock);
      if (by > worst.by) worst = { at: work.clock, by };
    }
    expect(started, 'seconds until it starts').toBeLessThan(1.6);
    expect(worst.by, `at ${worst.at.toFixed(2)} s`).toBeLessThan(0.01);
    figure.dispose();
  });

  it.each(jobs)('station %i (%s): %s holds still on its things', (slot, _kind, act) => {
    const figure = cookAt(slot);
    const t = STILL[act] ?? 0;
    const work = { ...IDLE_HANDS, act, clock: t };
    figure.animate(act, { t: 0, dt: 0, still: true, bench: benchOf(slot), work });
    expect(off(figure, slot, act, t)).toBeLessThan(0.01);
    figure.dispose();
  });
});
