import { describe, expect, it } from 'vitest';
import { bend } from '../src/logic/ik';
import { blink, FACES } from '../src/logic/face';
import { crewHue, lookFor, lookKey } from '../src/logic/look';
import { play, STILL, strideTime, walkCycle, type Act } from '../src/logic/motions';
import { blendPose, standing } from '../src/logic/pose';
import { stepSpring } from '../src/logic/spring';
import { palette } from '../src/palette';

const ACTS: Act[] = [
  'walk', 'chop', 'scrape', 'stir', 'toss', 'knead', 'roll', 'mix', 'scrub', 'stack', 'taste',
  'read', 'fridge', 'direct', 'ticket', 'bell', 'plate', 'serve', 'cheer', 'proud', 'sip', 'gaze',
  'stretch', 'chat', 'clink', 'help', 'give', 'take', 'dizzy', 'sorry', 'wave', 'bow', 'thumbs',
]; // prettier-ignore

describe('play', () => {
  it.each(ACTS)('%s stays within a cook, at any time', (act) => {
    for (const commis of [false, true]) {
      for (let t = 0; t < 7; t += 0.05) {
        const { pose, mood } = play(act, { t, commis });
        expect(FACES[mood]).toBeDefined();
        for (const h of [pose.right, pose.left]) {
          expect(Math.hypot(h.out, h.y - 0.95, h.z)).toBeLessThan(0.75);
          expect(h.y).toBeGreaterThan(0.4);
          expect(Math.hypot(...h.fingers)).toBeGreaterThan(0.1);
        }
        for (const f of [pose.rightFoot, pose.leftFoot]) expect(f.y).toBeGreaterThan(-0.01);
      }
    }
  });

  it.each(ACTS)('%s has no jump from one frame to the next', (act) => {
    // The loops that start over are blended by the figure; here, their middle.
    let before = play(act, { t: 0 }).pose;
    let jumps = 0;
    for (let t = 1 / 120; t < 2; t += 1 / 120) {
      const { pose } = play(act, { t });
      if (Math.abs(pose.right.y - before.right.y) > 0.06) jumps++;
      if (Math.abs(pose.hips.y - before.hips.y) > 0.03) jumps++;
      before = pose;
    }
    expect(jumps).toBe(0);
  });

  it('holds a moment that exists', () => {
    for (const act of Object.keys(STILL)) expect(ACTS).toContain(act);
  });

  it('keeps what it brings along in its hands', () => {
    expect(play('walk', { t: 1, carry: 'plate' }).props.plate).toBeDefined();
    expect(play('walk', { t: 1, carry: 'ticket' }).props.ticket).toBeDefined();
    expect(play('walk', { t: 1 }).props).toEqual({});
  });
});

describe('walkCycle', () => {
  it('moves a foot on the floor back as fast as the ground', () => {
    const speed = 2.1;
    const dt = 0.002;
    const t = strideTime(speed) * 0.2;
    const a = walkCycle(t, speed).right;
    const b = walkCycle(t + dt, speed).right;
    expect((a.z - b.z) / dt).toBeCloseTo(speed, 1);
  });

  it('always has a foot down, or nearly', () => {
    for (let t = 0; t < 1; t += 0.01) {
      const { right, left } = walkCycle(t, 2.1);
      expect(Math.min(right.y, left.y)).toBeLessThan(0.075);
    }
  });
});

describe('look', () => {
  const look = (id: string, over = {}) => lookFor({ id, apron: 0x123456, ...over });

  it('belongs to the session', () => {
    expect(look('a')).toEqual(look('a'));
    const keys = new Set(Array.from({ length: 40 }, (_, i) => lookKey(look(`s${i}`))));
    expect(keys.size).toBeGreaterThan(30);
  });

  it('gives the crew and the commis their own hats', () => {
    expect(look('a', { crew: true }).hat).toBe('chef');
    expect(look('a', { commis: true }).hat).toBe('cap');
    for (let i = 0; i < 50; i++) expect(['chef', 'cap']).not.toContain(look(`s${i}`).hat);
  });

  it('takes its colours from the palette', () => {
    expect(palette.skins).toContain(look('a').colors.skin);
    expect(palette.hairs).toContain(look('a').colors.hair);
    expect(look('a').colors.apron).toBe(0x123456);
  });
});

describe('face', () => {
  it('blinks now and then, and opens again', () => {
    const lids = Array.from({ length: 2000 }, (_, i) => blink(3, i / 100));
    expect(Math.min(...lids)).toBeLessThan(0.2);
    expect(lids.filter((l) => l === 1).length).toBeGreaterThan(1700);
  });
});

describe('stepSpring', () => {
  it('goes past its target, then settles, whatever the frame rate', () => {
    const run = (dt: number) => {
      const s = { x: 0, v: 0 };
      let top = 0;
      for (let t = 0; t < 4; t += dt) top = Math.max(top, (stepSpring(s, 1, 2.5, 0.3, dt), s.x));
      return { end: s.x, top };
    };
    expect(run(1 / 60).top).toBeGreaterThan(1.1);
    expect(run(1 / 60).end).toBeCloseTo(1, 2);
    expect(run(1 / 5).end).toBeCloseTo(1, 1);
  });
});

describe('blendPose', () => {
  it('arrives with alpha 1', () => {
    const { pose } = play('cheer', { t: 0.5 });
    const now = standing();
    blendPose(now, pose, { body: 1, head: 1, hands: 1, feet: 1 });
    expect(now.right.y).toBeCloseTo(pose.right.y);
    expect(now.hips.y).toBeCloseTo(pose.hips.y);
  });
});

describe('bend', () => {
  it('makes a triangle with both bones', () => {
    const { along, off, reach } = bend(0.2, 0.19, 0.3);
    expect(reach).toBe(0.3);
    expect(Math.hypot(along, off)).toBeCloseTo(0.2);
    expect(Math.hypot(reach - along, off)).toBeCloseTo(0.19);
  });

  it('stops short of what is too far, without locking', () => {
    const far = bend(0.2, 0.19, 5);
    expect(far.reach).toBeLessThan(0.39);
    expect(far.off).toBeGreaterThan(0);
  });
});

describe('crewHue', () => {
  it('keeps every hue but the purples', () => {
    for (let h = -360; h < 720; h++) {
      const out = crewHue(h);
      expect(out > 235 && out < 335).toBe(false);
    }
    expect(crewHue(150)).toBe(150);
    expect(crewHue(360 + 20)).toBe(20);
  });
});
