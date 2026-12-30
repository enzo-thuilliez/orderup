import { describe, expect, it } from 'vitest';
import {
  ACTION_OF,
  ACTION_SECONDS,
  movePose,
  openShut,
  restPose,
  type Pose,
} from '../src/logic/moves';

const roles = Object.keys(ACTION_OF);
const furthest = (role: string, axis: keyof Pose, i = 0) => {
  const seconds = ACTION_SECONDS[ACTION_OF[role]!];
  const values = Array.from(
    { length: 60 },
    (_, k) => movePose(role, (seconds * k) / 60, i)[axis] - restPose(role)[axis],
  );
  return values.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
};

describe('movePose', () => {
  it('starts and ends at rest', () => {
    for (const role of roles) {
      const seconds = ACTION_SECONDS[ACTION_OF[role]!];
      for (const t of [-Infinity, -1, 0, seconds, seconds + 5]) {
        expect(movePose(role, t)).toEqual(restPose(role));
      }
    }
  });

  it('never jumps by more than a turn of the whisk allows', () => {
    for (const role of roles.filter((r) => r !== 'mixer-whisk')) {
      const seconds = ACTION_SECONDS[ACTION_OF[role]!];
      let last = movePose(role, 0);
      for (let t = 1 / 60; t < seconds + 0.1; t += 1 / 60) {
        const next = movePose(role, t);
        expect(Math.abs(next.y - last.y)).toBeLessThan(0.05);
        // A whole turn of the food is where it started, and half a turn of a patty.
        const whole = role === 'patty' ? Math.PI : Math.PI * 2;
        const turn = Math.abs(next.rx - last.rx) % whole;
        expect(Math.min(turn, whole - turn)).toBeLessThan(0.6);
        last = next;
      }
    }
  });

  it('opens doors towards the cook, throws food above the pan and lets water fall', () => {
    expect(furthest('oven-door', 'rx')).toBeGreaterThan(0.7);
    expect(furthest('fridge-door', 'ry')).toBeLessThan(-0.9);
    expect(furthest('drawer', 'z')).toBeGreaterThan(0.2);
    expect(furthest('food', 'y', 2)).toBeGreaterThan(0.2);
    expect(furthest('tap-water', 'sy')).toBeGreaterThan(0.2);
    expect(furthest('bell-button', 'y')).toBeLessThan(0);
  });

  it('leaves what does not move alone', () => {
    expect(movePose('plate', 0.5)).toEqual(restPose('plate'));
  });
});

describe('openShut', () => {
  it('stays open in the middle', () => {
    expect([openShut(0), openShut(0.5), openShut(1)]).toEqual([0, 1, 0]);
  });
});
