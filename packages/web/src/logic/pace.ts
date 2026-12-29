/** How often to draw. The kitchen stays open all day: spend frames only where they show. */

export interface Scene {
  /** A cook walks or pops in, the camera moves, or something just changed. */
  moving: boolean;
  /** Cooks in the kitchen, all of them standing. */
  cooks: number;
  /** prefers-reduced-motion: standing cooks, flames and bell hold still. */
  reducedMotion: boolean;
}

/** Shortest time between two frames, in ms. 0: every frame the browser offers. */
export function frameInterval({ moving, cooks, reducedMotion }: Scene): number {
  if (moving) return 0;
  // Nothing animates, but labels and tickets may still settle.
  if (reducedMotion) return 500;
  // Chopping and sipping look the same at 30 fps; an empty kitchen only has its stove flames.
  return cooks ? 1000 / 30 : 100;
}

/** Whether a frame offered at `now` should be drawn. Allows for the browser's timing jitter. */
export function frameDue(now: number, lastDrawn: number, interval: number): boolean {
  return now - lastDrawn >= interval - 4;
}
