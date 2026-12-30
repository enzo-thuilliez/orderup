/** The bistro table the kitchen is served on: checked cloth, enamel tray, the room far behind. */
import type { SessionView } from 'orderup-shared';
import * as THREE from 'three';
import { PLAIN_CLOTH, rippling, stepCloth, type Cloth } from '../logic/cloth';
import type { Point } from '../logic/layout';
import { buildBackdrop } from './backdrop';
import { ClothMesh, TRAY_CONTACTS } from './cloth';
import type { Props } from './props';
import { buildGlass, buildSetting, SETTING_CONTACTS } from './setting';
import { buildTray } from './tray';

export class Table {
  readonly group = new THREE.Group();
  private readonly cloth: ClothMesh;
  private readonly backdrop = buildBackdrop();
  private news: Cloth = PLAIN_CLOTH;
  private time = 0;

  constructor() {
    this.group.name = 'table';
    this.cloth = new ClothMesh([...TRAY_CONTACTS, ...SETTING_CONTACTS]);
    this.group.add(this.cloth.mesh, buildTray(), buildGlass(), this.backdrop);
  }

  /** Put the cutlery and the rest around the tray, once the models are loaded. */
  addProps(props: Props): void {
    this.group.add(buildSetting(props));
  }

  /** The cooks changed: light up the side of the table where something happened. */
  sync(
    cooks: ReadonlyMap<string, SessionView>,
    where: (id: string) => Point | null,
    reducedMotion: boolean,
  ): void {
    this.news = stepCloth(this.news, cooks, where, this.time, reducedMotion);
  }

  /** Another kitchen: start from a plain cloth. */
  clear(): void {
    this.news = PLAIN_CLOTH;
  }

  update(t: number, camera: THREE.PerspectiveCamera, reducedMotion: boolean): void {
    this.time = t;
    this.cloth.update(this.news, t, reducedMotion);
    // Seen only when the top of the picture looks over the table.
    const tilt = Math.asin(-camera.getWorldDirection(this.backdrop.position).y);
    this.backdrop.visible = tilt < THREE.MathUtils.degToRad(camera.fov / 2 + 3);
    this.backdrop.position.copy(camera.position);
  }

  /** A wave is crossing the cloth: draw every frame. */
  get moving(): boolean {
    return rippling(this.news, this.time);
  }
}
