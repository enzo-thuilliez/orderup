/** Cooks on their way walk around the visitor, not through the camera. */
import { walkable, type Point } from './layout';

/** Room between a cook and the walker (m), and where a counter leaves less. */
const ROOMS = [1.35, 1];
/** How far ahead and behind it leaves its line (m), and where it is right beside the walker. */
const FAR = 2.2;
const NEAR = 0.6;

/** How far a cook walking along `heading` goes to its left (m, negative to its right). */
export function sidestep(at: Point, heading: number, walker: Point | null): number {
  if (!walker) return 0;
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  const [dx, dz] = [walker.x - at.x, walker.z - at.z];
  const ahead = Math.abs(dx * s + dz * c);
  const left = dx * c - dz * s;
  if (ahead >= FAR) return 0;
  const k = Math.min(1, (FAR - ahead) / (FAR - NEAR));
  const much = k * k * (3 - 2 * k);
  const away = left >= 0 ? -1 : 1;
  for (const room of ROOMS) {
    if (Math.abs(left) >= room) return 0;
    for (const by of [away * (room - Math.abs(left)), -away * (room + Math.abs(left))]) {
      if (walkable({ x: at.x + c * by, z: at.z - s * by })) return by * much;
    }
  }
  return 0;
}
