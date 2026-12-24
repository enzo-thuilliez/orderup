/** The kitchen's two sounds, synthesised with Web Audio: no asset to load. */
import type { Sound } from '../logic/alerts';

interface Partial {
  /** Hz. */
  freq: number;
  /** Seconds after the start. */
  at: number;
  level: number;
  /** Seconds to die away. */
  decay: number;
}

/** A struck bell: inharmonic partials, the high ones fading first. */
function strike(freq: number, at: number, level: number): Partial[] {
  return [
    { freq, at, level, decay: 1.4 },
    { freq: freq * 2.76, at, level: level * 0.45, decay: 0.7 },
    { freq: freq * 5.4, at, level: level * 0.2, decay: 0.25 },
  ];
}

const SOUNDS: Record<Sound, readonly Partial[]> = {
  // Two quick dings on the bell at the pass.
  bell: [...strike(1250, 0, 0.5), ...strike(1250, 0.18, 0.5)],
  // Softer, two warm notes going up.
  'order-up': [
    { freq: 523.25, at: 0, level: 0.22, decay: 0.45 },
    { freq: 783.99, at: 0.13, level: 0.22, decay: 0.7 },
  ],
};

export class Chimes {
  private context: AudioContext | null = null;

  /** Browsers only allow sound after a click or a key press: call this from one. */
  unlock(): void {
    try {
      this.context ??= new AudioContext();
      if (this.context.state === 'suspended') this.context.resume().catch(() => {});
    } catch {
      // No audio device or no Web Audio: the kitchen stays silent.
    }
  }

  /** Play now, or not at all: a bell that rings late is worse than one that doesn't. */
  play(sound: Sound, volume: number): void {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running' || volume <= 0) return;
    const out = ctx.createGain();
    out.gain.value = volume;
    out.connect(ctx.destination);
    let last: OscillatorNode | null = null;
    let end = 0;
    for (const p of SOUNDS[sound]) {
      const t = ctx.currentTime + p.at;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = p.freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(p.level, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + p.decay);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + p.decay);
      if (t + p.decay > end) {
        end = t + p.decay;
        last = osc;
      }
    }
    if (last) last.onended = () => out.disconnect();
  }
}
