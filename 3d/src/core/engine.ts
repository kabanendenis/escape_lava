// Renderer, frame loop with a fixed 60 Hz simulation, graphics tiers and automatic resolution.
import * as THREE from 'three';
import type { QualitySettings, QualityTier, View } from './types';
import { Post } from '../fx/post';
import { clamp, damp } from './math';

export const FIXED_DT = 1 / 60;

const TIERS: Record<QualityTier, Omit<QualitySettings, 'tier'>> = {
  low: { maxPixelRatio: 1, shadows: true, shadowMapSize: 1024, msaa: 0, bloom: false, particles: 0.4, detail: 0.5 },
  medium: { maxPixelRatio: 1, shadows: true, shadowMapSize: 1024, msaa: 2, bloom: true, particles: 0.65, detail: 0.75 },
  high: { maxPixelRatio: 1.25, shadows: true, shadowMapSize: 2048, msaa: 4, bloom: true, particles: 1, detail: 1 },
  ultra: { maxPixelRatio: 2, shadows: true, shadowMapSize: 4096, msaa: 4, bloom: true, particles: 1, detail: 1 },
};
export const qualityFor = (tier: QualityTier): QualitySettings => ({ tier, ...TIERS[tier] });

export interface EngineHooks {
  /** First thing in a frame, in real time, also while paused: read the controls here. */
  poll?(realDt: number): void;
  fixed(dt: number): void;
  frame(dt: number, alpha: number): void;
}

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly post: Post;
  quality: QualitySettings;
  views: View[] = [];
  scene: THREE.Scene | null = null;
  /** Game seconds since the mode started; stands still while paused. */
  time = 0;
  paused = false;
  private hooks: EngineHooks | null = null;
  private acc = 0;
  private last = 0;
  private slow = 1; private slowLeft = 0; private stop = 0;
  private shakePower = 0; private shakeDecay = 4;
  /** Current camera shake 0..1; cameras read it. */
  get shakeAmount(): number { return this.shakePower; }
  shakeEnabled = true;

  // Automatic resolution: only ever changes the pixel ratio, in steps. It goes by the time the graphics chip really
  // needs, so a hitch while loading does not blur the picture; browsers without that clock go by the frame rate.
  private scale = 1; private frameAvg = 16.7; private slowFor = 0; private goodFor = 0; private upWait = 6; private settle = 3; private raised = 0; private cap = 1; private capAge = 99; private cpuAvg = 4;
  private gpu: GpuClock | null = null;
  autoResolution = true;

  // What the last frames cost, for tools/shot.mjs perf.
  private cpu: number[] = []; private calls = 0; private tris = 0;

  constructor(readonly canvas: HTMLCanvasElement, tier: QualityTier) {
    this.quality = qualityFor(tier);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: tier === 'low', powerPreference: 'high-performance', stencil: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.post = new Post(this.renderer, this.quality);
    this.gpu = GpuClock.create(this.renderer.getContext() as WebGL2RenderingContext);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(tier: QualityTier): void {
    this.quality = qualityFor(tier);
    this.scale = 1; this.cap = 1; this.upWait = 6; this.settle = 2;
    this.post.setQuality(this.quality);
    this.resize();
  }

  get width(): number { return this.canvas.clientWidth || innerWidth; }
  get height(): number { return this.canvas.clientHeight || innerHeight; }
  resize(): void {
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio, this.quality.maxPixelRatio) * this.scale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, true);
    this.post.setSize(w, h, pr);
    this.fitViews();
  }
  fitViews(): void {
    for (const v of this.views) { v.camera.aspect = (this.width * v.w) / Math.max(1, this.height * v.h); v.camera.updateProjectionMatrix(); }
  }
  setViews(cameras: THREE.PerspectiveCamera[]): void {
    this.views = cameras.length === 2
      ? [{ camera: cameras[0], x: 0, y: 0, w: 0.5, h: 1 }, { camera: cameras[1], x: 0.5, y: 0, w: 0.5, h: 1 }]
      : [{ camera: cameras[0], x: 0, y: 0, w: 1, h: 1 }];
    this.fitViews();
  }

  /** Time runs at `scale` for `seconds` of real time. */
  slowmo(scale: number, seconds: number): void { this.slow = scale; this.slowLeft = seconds; }
  /** Freeze for a blink so a hit feels heavy. 0.04–0.12 s. */
  hitStop(seconds: number): void { this.stop = Math.max(this.stop, seconds); }
  shake(power: number, seconds = 0.35): void {
    if (!this.shakeEnabled) return;
    this.shakePower = Math.max(this.shakePower, clamp(power)); this.shakeDecay = 3 / Math.max(0.05, seconds);
  }

  run(hooks: EngineHooks): void {
    this.hooks = hooks;
    this.last = performance.now();
    this.renderer.setAnimationLoop((now) => this.tick(now));
  }
  resetClock(): void { this.acc = 0; this.last = performance.now(); this.time = 0; this.slowLeft = 0; this.stop = 0; this.shakePower = 0; this.settle = 3; this.frameAvg = 16.7; this.slowFor = 0; this.gpu?.clear(); }

  private tick(now: number): void {
    const real = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const t0 = performance.now();
    this.hooks!.poll?.(real);
    let dt = real;
    if (this.stop > 0) { this.stop -= real; dt = 0; }
    else if (this.slowLeft > 0) { this.slowLeft -= real; dt = real * this.slow; }
    if (this.paused) dt = 0;
    this.shakePower = damp(this.shakePower, 0, this.shakeDecay, real);

    this.acc += dt;
    let steps = 0;
    while (this.acc >= FIXED_DT && steps < 4) { this.hooks!.fixed(FIXED_DT); this.time += FIXED_DT; this.acc -= FIXED_DT; steps++; }
    if (steps === 4 && this.acc > FIXED_DT) this.acc = 0; // too slow to keep up: drop time rather than spiral
    this.hooks!.frame(dt, this.acc / FIXED_DT);
    if (this.scene && this.views.length) {
      this.renderer.info.reset();
      this.gpu?.begin(); this.post.render(this.scene, this.views, dt); this.gpu?.end();
      this.calls = this.renderer.info.render.calls; this.tris = this.renderer.info.render.triangles;
    }
    const ms = performance.now() - t0;
    if (this.cpu.length < 1200) this.cpu.push(ms);
    this.cpuAvg += (ms - this.cpuAvg) * 0.05;
    this.adapt(real);
  }

  private adapt(real: number): void {
    if (!this.autoResolution || this.paused || document.hidden || real <= 0) return;
    if (this.settle > 0) { this.settle -= real; this.gpu?.clear(); return; } // a new world compiles its last shaders now
    this.frameAvg = damp(this.frameAvg, real * 1000, 3, real); this.raised += real;
    const gpu = this.gpu;
    if (gpu) {
      if (gpu.samples < 40) return;
      const ms = gpu.ms, want = this.scale * Math.sqrt(11.5 / ms);
      // Frames come late although this page is not busy: something else shares the chip. Give up a little sharpness, not all of it.
      if (this.frameAvg > 21 && this.cpuAvg < 10) { this.slowFor += real; this.goodFor = 0; } else if (this.frameAvg < 17.6) { this.goodFor += real; this.slowFor = 0; }
      if (this.slowFor > 2 && this.cap > 0.7) { if (this.capAge < 15) this.upWait = Math.min(120, this.upWait * 2); this.cap = Math.max(0.7, this.cap - 0.1); this.slowFor = 0; this.capAge = 99; }
      else if (this.goodFor > this.upWait && this.cap < 1) { this.cap = Math.min(1, this.cap + 0.1); this.goodFor = 0; this.capAge = 0; }
      this.capAge += real;
      if (ms > 13.8 && this.scale > MIN_SCALE) this.rescale(Math.max(MIN_SCALE, Math.min(this.cap, want)));
      else if (this.scale > this.cap) this.rescale(this.cap);
      else if (ms < 9.2 && this.scale < this.cap && this.raised > 2.5) this.rescale(Math.min(this.cap, this.scale + 0.2, want));
      return;
    }
    if (this.frameAvg > 19.5) { this.slowFor += real; this.goodFor = 0; } else if (this.frameAvg < 17.6) { this.goodFor += real; this.slowFor = 0; }
    if (this.slowFor > 0.8 && this.scale > MIN_SCALE) { if (this.raised < 12) this.upWait = Math.min(120, this.upWait * 2); this.rescale(Math.max(MIN_SCALE, this.scale - 0.12)); this.slowFor = 0; this.raised = 99; }
    else if (this.goodFor > this.upWait && this.scale < 1) { this.goodFor = 0; this.rescale(Math.min(1, this.scale + 0.08)); }
  }
  private rescale(to: number): void {
    if (Math.abs(to - this.scale) < 0.03 && to !== 1) return;
    this.scale = to; this.raised = 0; this.gpu?.clear(); this.resize();
  }

  /** Simulate `seconds` at once without drawing. Used by automated checks. */
  fastForward(seconds: number): void {
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) { this.hooks!.fixed(FIXED_DT); this.time += FIXED_DT; this.hooks!.frame(FIXED_DT, 1); }
    this.last = performance.now(); this.acc = 0;
  }
  perfReset(): void { this.cpu.length = 0; }
  perf(): Record<string, number | string> {
    const c = [...this.cpu].sort((a, b) => a - b);
    return {
      cpuAvgMs: +(c.reduce((a, b) => a + b, 0) / Math.max(1, c.length)).toFixed(2), cpuP95Ms: +(c[Math.floor(c.length * 0.95)] ?? 0).toFixed(2),
      calls: this.calls, triangles: this.tris, scale: +this.scale.toFixed(2), gpuMs: this.gpu && this.gpu.samples ? +this.gpu.ms.toFixed(1) : 'n/a', tier: this.quality.tier,
      geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures, programs: this.renderer.info.programs?.length ?? 0,
    };
  }
}

const MIN_SCALE = 0.55;
/** How long the graphics chip works on a frame. Answers arrive a few frames late and never make anything wait. */
class GpuClock {
  ms = 0; samples = 0;
  private readonly free: WebGLQuery[] = []; private readonly busy: WebGLQuery[] = []; private open = false; private skip = 0;
  private constructor(private readonly gl: WebGL2RenderingContext, private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }) {
    for (let i = 0; i < 6; i++) this.free.push(gl.createQuery()!);
  }
  static create(gl: WebGL2RenderingContext): GpuClock | null {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    return ext ? new GpuClock(gl, ext) : null;
  }
  begin(): void {
    const { gl, ext } = this, q = this.busy[0];
    if (q && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
      const bad = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean, ms = (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6;
      this.free.push(this.busy.shift()!);
      if (this.skip > 0) this.skip--; else if (!bad && ms > 0.2 && ms < 200) { this.samples++; this.ms += (ms - this.ms) * Math.max(0.04, 1 / this.samples); }
    }
    if (this.free.length) { const n = this.free.pop()!; gl.beginQuery(ext.TIME_ELAPSED_EXT, n); this.busy.push(n); this.open = true; }
  }
  end(): void { if (this.open) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.open = false; } }
  /** Forget what was measured; answers still under way belong to the old picture. */
  clear(): void { this.samples = 0; this.ms = 0; this.skip = this.busy.length; }
}
