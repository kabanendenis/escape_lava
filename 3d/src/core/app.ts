// The app: boots the engine, builds one mode at a time in a fresh world, pays for results and handles pause.
// Which screens appear and when is the job of `shell.ts`; this file knows nothing about them beyond the Shell interface.
import * as THREE from 'three';
import { Engine } from './engine';
import { initPhysics, Physics } from './physics';
import { Input } from './input';
import { Assets } from './assets';
import { AudioBus } from './audio';
import { Save } from './save';
import { setLang } from './i18n';
import { Ui } from '../ui/ui';
import { Fx } from '../fx/fx';
import { patchMaterial } from '../fx/materials';
import { loadMode } from '../modes/registry';
import { splitShadows } from './shadows';
import type { Ctx, GameMode, MenuKind, ModeId, ModeResult, ModeSetup, QualityTier, View } from './types';

export interface Outcome extends ModeResult { newRecord: boolean; newStars: number }
export interface Shell {
  loading(mode: ModeId, setup: ModeSetup): { progress(p: number): void; done(): Promise<void> };
  /** The player pressed pause, or the browser took the pointer away. */
  pause(mode: ModeId, setup: ModeSetup): void;
  result(o: Outcome): void;
  failed(mode: ModeId, error: unknown): void;
  /** A screen over the running world: level choice, shop, records, the present. Resolves when it is closed. */
  menu(kind: MenuKind, mode?: ModeId): Promise<void>;
  /** Runs every frame in real time, for screens that need it (menus with a gamepad). */
  update?(dt: number): void;
}
interface Session { mode: GameMode; ctx: Ctx; setup: ModeSetup; started: boolean; finished: boolean }

/** A tier that suits the machine; the automatic resolution does the fine tuning from there. */
export function guessTier(renderer: THREE.WebGLRenderer): QualityTier {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const phone = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return 'low';
  if (phone) return /apple|adreno \(tm\) [78]|mali-g7[1-9]|immortalis/i.test(gpu) ? 'medium' : 'low';
  if (/hd graphics|uhd graphics|gma|mali-[4t]|adreno \(tm\) [3-5]|geforce (gt|gts|9|8)\d{0,3}m?\b/i.test(gpu)) return 'low';
  if (/rtx|gtx 1\d{3}|radeon rx [4-9]\d{2,3}|apple m[1-9]/i.test(gpu)) return 'high';
  return (navigator.hardwareConcurrency ?? 4) >= 6 ? 'high' : 'medium';
}

export class App {
  readonly engine: Engine; readonly input: Input; readonly assets = new Assets(); readonly audio = new AudioBus(); readonly save = new Save(); readonly ui: Ui;
  shell!: Shell & { begin(): Promise<void> };
  private session: Session | null = null;
  private busy: Promise<void> | null = null;
  private queued: { mode: ModeId; setup: ModeSetup } | null = null;
  /** Another scene shown instead of the world in a part of the window: the shop's stage. The world stands still behind it. */
  overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; rect: { x: number; y: number; w: number; h: number }; update(dt: number): void } | null = null;
  private worldViews: View[] | null = null;
  private readonly ear = new THREE.Vector3(); private readonly look = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    Assets.patch = patchMaterial;
    setLang(this.save.data.settings.lang);
    this.engine = new Engine(canvas, 'medium');
    this.input = new Input(canvas);
    this.ui = new Ui();
    this.applySettings();
    this.save.on(() => this.applySettings());
    this.input.onAny = () => this.audio.unlock();
    // Esc frees the mouse, and that is a pause. A screen of the game itself (the block bag, the cup board) frees it too, and is none.
    this.input.onUnlock = () => { if (!this.ui.screens.open) this.pause(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); });
    window.addEventListener('blur', () => { if (this.session?.started && this.session.mode.id !== 'hub') this.pause(); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.shell.failed(this.session?.mode.id ?? 'hub', new Error('WebGL context lost')); });
  }
  get mode(): GameMode | null { return this.session?.mode ?? null; }
  get setup(): ModeSetup { return this.session?.setup ?? {}; }

  private applied = '';
  private applySettings(): void {
    const s = this.save.data.settings, key = JSON.stringify(s);
    if (key === this.applied) return;
    this.applied = key;
    setLang(s.lang);
    this.input.sensitivity = s.sensitivity; this.input.invertY = s.invertY;
    this.engine.shakeEnabled = s.shake > 0 && !s.calm;
    this.ui.apply(s);
    this.audio.setVolumes({ music: s.music, sfx: s.sfx });
    const tier = s.quality === 'auto' ? guessTier(this.engine.renderer) : s.quality;
    if (tier !== this.engine.quality.tier) this.engine.setQuality(tier);
  }

  async boot(): Promise<void> {
    void this.audio.preload();
    await initPhysics();
    this.engine.run({
      poll: (dt) => { this.input.poll(dt); if (this.input.player(0).pressed('pause') || this.input.player(1).pressed('pause')) this.pause(); this.shell.update?.(dt); },
      fixed: (dt) => {
        const s = this.session; if (!s?.started || this.overlay) return;
        s.ctx.physics.beginStep(); s.mode.fixedUpdate(dt); s.ctx.physics.step();
      },
      frame: (dt, alpha) => {
        const s = this.session; if (!s) return;
        const o = this.overlay;
        if (o) { if (!this.worldViews) this.worldViews = this.engine.views; this.engine.scene = o.scene; this.engine.views = [{ camera: o.camera, ...o.rect }]; this.engine.fitViews(); o.update(dt); return; }
        if (this.worldViews) { this.engine.scene = s.ctx.scene; this.engine.views = this.worldViews; this.worldViews = null; this.engine.fitViews(); }
        s.ctx.physics.interpolate(alpha); s.mode.update(dt, alpha); this.input.clearLook();
        const cam = this.engine.views[0]?.camera; if (!cam) return;
        s.ctx.fx.update(dt, cam);
        cam.getWorldPosition(this.ear); cam.getWorldDirection(this.look); this.audio.listener(this.ear, this.look);
      },
    });
  }

  /** Leave whatever is running and build `mode`. Calls while one is loading are remembered: the last one wins. */
  start(mode: ModeId, setup: ModeSetup = {}): Promise<void> {
    if (this.busy) { this.queued = { mode, setup }; return this.busy; }
    this.busy = this.build(mode, setup).finally(() => {
      this.busy = null;
      const q = this.queued; this.queued = null; if (q) void this.start(q.mode, q.setup);
    });
    return this.busy;
  }
  private lastPlace = '';
  /** Is this the place that was on the screen a moment ago? Then its introduction is already known. */
  private same(id: ModeId, o: ModeSetup): boolean { const key = [id, o.variant, o.level ?? o.track, o.arena, o.players ?? 1].join('|'), was = this.lastPlace; this.lastPlace = key; return key === was; }
  private async build(id: ModeId, setup: ModeSetup): Promise<void> {
    window.__ready = false;
    const load = this.shell.loading(id, setup);
    this.input.releasePointer(); this.input.enabled = false;
    await new Promise((r) => setTimeout(r, 30)); // let the loading screen paint before the heavy work
    this.drop();
    const engine = this.engine, scene = new THREE.Scene(), fx = new Fx(scene, engine.quality), physics = new Physics();
    const ctx: Ctx = {
      engine, scene, physics, fx, input: this.input, assets: this.assets, audio: this.audio, save: this.save, ui: this.ui, quality: engine.quality,
      menu: (k, m) => this.menu(k, m),
      again: this.same(id, setup), goTo: (m, s) => void this.start(m, s), finish: (r) => this.finish(r),
    };
    this.input.count = setup.players === 2 ? 2 : 1; this.input.wantLock = true;
    let mode: GameMode | null = null;
    try {
      // Any hero may wear any skin and hold any weapon, so these three are always there.
      const [m] = await Promise.all([loadMode(id), this.assets.load(['heroes', 'skeletons', 'weapons'], (p) => load.progress(p * 0.3))]); mode = m;
      await mode.init(ctx, setup, (p) => load.progress(0.3 + p * 0.62));
      splitShadows(scene); this.session = { mode, ctx, setup, started: false, finished: false };
      engine.scene = scene; engine.resetClock(); engine.fitViews();
      physics.beginStep(); physics.step(); physics.interpolate(1); mode.update(0, 1); fx.update(0, engine.views[0].camera);
      await engine.renderer.compileAsync(scene, engine.views[0].camera).catch(() => {});
      load.progress(1);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // two real frames: textures and shadows are on the GPU now
    } catch (e) {
      console.error(e);
      try { mode?.dispose(); } catch { /* it was only half built */ }
      this.session = null; engine.scene = null; engine.views = []; this.wipe(scene, physics, fx);
      window.__failed = String((e as Error)?.message ?? e); await load.done(); this.shell.failed(id, e); return;
    }
    this.input.enabled = true; this.input.flush(); engine.paused = false; this.audio.setPaused(false);
    engine.resetClock(); engine.perfReset();
    this.session.started = true;
    window.__ready = true;
    await load.done();
    if (this.session?.mode === mode) mode.start();
  }
  /** Throw the current world away. */
  private drop(): void {
    const s = this.session; if (!s) return;
    // Whatever was picked up stays with the player, also when the round is left or started again halfway.
    if (s.started && !s.finished) { const n = Math.round(s.mode.earned?.() ?? 0); if (n > 0) { this.save.addCoins(n); this.save.commit(); } }
    this.session = null; this.engine.scene = null; this.engine.views = []; this.overlay = null; this.worldViews = null;
    try { s.mode.dispose(); } catch (e) { console.error(e); }
    this.ui.clear();
    this.wipe(s.ctx.scene, s.ctx.physics, s.ctx.fx);
  }
  private wipe(scene: THREE.Scene, physics: Physics, fx: Fx): void {
    fx.dispose();
    const seen = new Set<unknown>();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.BatchedMesh).isBatchedMesh) (o as THREE.InstancedMesh).dispose();
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.dispose();
      // Geometry and materials that came from the asset packs are shared and stay; everything a mode made itself goes.
      const g = m.geometry; if (g && !g.userData.shared && !seen.has(g)) { seen.add(g); g.dispose(); }
      for (const mat of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) if (!mat.userData.shared && !seen.has(mat)) { seen.add(mat); mat.dispose(); }
    });
    scene.clear(); physics.dispose(); this.engine.renderer.renderLists.dispose();
  }

  pause(): void {
    const s = this.session;
    if (!s?.started || s.finished || this.engine.paused || this.busy || this.menuOpen) return;
    this.engine.paused = true; this.input.releasePointer(); this.input.enabled = false; this.audio.setPaused(true);
    this.shell.pause(s.mode.id, s.setup);
  }
  private menuOpen = false;
  async menu(kind: MenuKind, mode?: ModeId): Promise<void> {
    if (this.menuOpen) return;
    this.menuOpen = true; this.input.releasePointer(); this.input.enabled = false; this.input.flush();
    try { await this.shell.menu(kind, mode); } finally { this.menuOpen = false; if (!this.busy && !this.engine.paused) { this.input.enabled = true; this.input.flush(); } }
  }
  resume(): void { this.engine.paused = false; this.audio.setPaused(false); this.input.enabled = true; this.input.flush(); }

  private finish(r: ModeResult): void {
    const s = this.session; if (!s || s.finished) return;
    s.finished = true;
    const level = Number(r.setup.level ?? 0), before = this.save.stars(r.mode, level);
    this.save.addCoins(Math.max(0, Math.round(r.coins)));
    const newRecord = r.record ? this.save.record(r.record.board, r.record.value, r.record.better) : false;
    if (r.stars) this.save.setStars(r.mode, level, r.stars);
    this.save.commit();
    this.input.releasePointer(); this.input.enabled = false;
    this.shell.result({ ...r, newRecord, newStars: Math.max(0, (r.stars ?? 0) - before) });
  }
}
