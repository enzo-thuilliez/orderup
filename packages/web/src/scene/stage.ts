/** The renderer and everything about how a picture is made: light, quality level, last touch. */
import * as THREE from 'three';
import {
  getQuality,
  measure,
  onQuality,
  PROFILES,
  startMeter,
  type QualityLevel,
} from '../logic/quality';
import { shadowDue, type Scene as Pace } from '../logic/pace';
import { Finish } from './finish';
import { buildEnvironment, buildLights, type Lights } from './lights';

export class Stage {
  readonly renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  /** Draw calls of the last picture, shadows and last touch included. */
  draws = 0;
  private readonly lights: Lights = buildLights();
  private finish: Finish | null = null;
  private meter = startMeter();
  private level: QualityLevel | null = null;
  private lastOffer: number | null = null;
  private drew = false;
  private shadowAge = Infinity;
  private size = { width: 1, height: 1 };

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
  ) {
    const { renderer } = this;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    // Neutral keeps a palette colour as it is: white enamel stays white, blue stays our blue.
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.info.autoReset = false;
    scene.add(this.lights.group);
    scene.environment = buildEnvironment(renderer);
    scene.environmentIntensity = 0.66;
    // Drawn once on the graphics card: gone with it.
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      scene.environment = buildEnvironment(renderer);
      this.refreshShadows();
    });
    this.applyQuality();
    onQuality(() => {
      this.meter = startMeter();
      this.applyQuality();
    });
  }

  /** The level in use, whether chosen or measured. */
  get quality(): QualityLevel {
    return this.level!;
  }

  setSize(width: number, height: number): void {
    this.size = { width, height };
    const ratio = Math.min(window.devicePixelRatio, PROFILES[this.quality].pixelRatio);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height);
    this.finish?.setSize(Math.floor(width * ratio), Math.floor(height * ratio));
  }

  /** Call on every frame the browser offers, drawn or not. True when the level changed. */
  offer(now: number): boolean {
    const gap = this.lastOffer === null ? 0 : now - this.lastOffer;
    this.lastOffer = now;
    const { drew } = this;
    this.drew = false;
    if (getQuality() !== 'auto') return false;
    this.meter = measure(this.meter, gap, drew);
    return this.applyQuality();
  }

  render(dt: number, pace: Pace): void {
    const { renderer, scene, camera } = this;
    this.shadowAge += dt * 1000;
    if (shadowDue(pace, this.shadowAge)) {
      renderer.shadowMap.needsUpdate = true;
      this.shadowAge = 0;
    }
    renderer.info.reset();
    if (this.finish) this.finish.render(renderer, scene, camera);
    else renderer.render(scene, camera);
    this.draws = renderer.info.render.calls;
    this.drew = true;
  }

  /** Something appeared or changed: the next picture gets fresh shadows. */
  refreshShadows(): void {
    this.shadowAge = Infinity;
  }

  private applyQuality(): boolean {
    const setting = getQuality();
    const level = setting === 'auto' ? this.meter.level : setting;
    if (level === this.level) return false;
    this.level = level;
    const { shadowSize, finish } = PROFILES[level];
    this.lights.setShadowSize(shadowSize);
    this.refreshShadows();
    if (finish) this.finish ??= new Finish();
    else {
      this.finish?.dispose();
      this.finish = null;
    }
    this.setSize(this.size.width, this.size.height);
    return true;
  }
}
