// Free building: every block, no danger, flying, day and night, and a world that is always saved. "Release the flood"
// lets the lava rise around the house and counts what is left; afterwards everything can be put back as it was.
import * as THREE from 'three';
import type { EnvPreset } from '../../../fx/sky';
import type { ModeSetup } from '../../../core/types';
import type { PlayerInput } from '../../../core/input';
import { B, SOLID } from '../../../voxel/blocks';
import { clamp, smooth } from '../../../core/math';
import { BOOM, slot, type Slot } from '../items';
import { LOOKS, Land, type Look } from '../shape';
import type { Miner } from '../miner';
import { HEADLESS } from '../body';
import type { Key } from '../strings';
import { Level, facing, mid, type Finish, type Spec } from './level';
import { lastWorld, listWorlds, loadWorld, newId, saveWorld, setLast, writeJournal, type WorldBody, type WorldMeta } from '../worlds';
import { openFlooded, openPalette, openWorlds } from '../screens';

export interface Style { id: string; name: Key; block: number; look: Look; env: EnvPreset }
export const STYLES: readonly Style[] = [
  { id: 'meadow', name: 'sMeadow', block: B.grass, look: LOOKS.meadow, env: 'islandDay' }, { id: 'winter', name: 'sWinter', block: B.snowy_dirt, look: LOOKS.winter, env: 'snow' }, { id: 'cherry', name: 'sCherry', block: B.leaves_cherry, look: LOOKS.cherry, env: 'sunset' },
  { id: 'desert', name: 'sDesert', block: B.sand, look: LOOKS.desert, env: 'islandDay' }, { id: 'flat', name: 'sFlat', block: B.planks, look: LOOKS.meadow, env: 'islandDay' }, { id: 'sky', name: 'sSky', block: B.crystal, look: LOOKS.meadow, env: 'islandDay' },
];
export const styleOf = (id: string): Style => STYLES.find((q) => q.id === id) ?? STYLES[0];
/** What to open when the mode starts next: a world, or a new one of this style. Without it the last world opens. */
let wish: { id?: string; style?: string } | null = null;
const N = 128, H = 96, SEA = 6;
const KIT = [B.planks, B.stone_bricks, B.glass, B.log, B.wool_red, B.lantern, B.ladder_px, B.tnt, BOOM];

function landscape(l: Land, style: string, spec: Spec): void {
  const r = l.rng, cx = 64, cz = 64;
  if (style === 'sky') {
    l.terrain(() => 1); l.fill(0, 0, 0, N - 1, 0, N - 1, B.bedrock); const isle = (x: number, y: number, z: number, R: number): void => { for (let k = 0; k < R * 1.1; k++) for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const d = Math.hypot(a, b) + l.noise.n3((x + a) * 0.18, k * 0.3, (z + b) * 0.18) * 1.6; if (d < R - k * k / (R * 1.1)) l.set(x + a, y - k, z + b, k === 0 ? B.grass : k < 4 ? B.dirt : B.stone); } };
    isle(cx, 40, cz, 17); for (let k = 0; k < 7; k++) { const a = k * 0.9 + r.next() * 0.4, d = 33 + (k % 3) * 6; isle(Math.round(cx + Math.cos(a) * d), 32 + (k * 7) % 22, Math.round(cz + Math.sin(a) * d), 6 + (k * 5) % 6); }
  } else l.terrain((x, z) => {
    const e = Math.hypot((x - cx) / 61, (z - cz) / 61) + l.noise.n2(x * 0.045, z * 0.045) * 0.05, d = Math.hypot(x - cx, z - cz), n = l.noise.fbm(x * 0.03, z * 0.03, 4); if (style === 'flat') return e < 0.97 ? 14 : 2;
    let y = 14 + n * 7 * smooth((d - 12) / 26); const a = Math.atan2(z - cz, x - cx); y += smooth((d - 30) / 24) * Math.max(0, Math.sin(a + l.seed % 6)) * (style === 'desert' ? 9 : 22); return y * clamp((1.04 - e) * 8, 0, 1);
  });
  const y = l.top(cx, cz + 6); spec.spawn = [cx, cz + 6, y + 1]; spec.yaw = facing(cx, cz + 6, cx, cz);
  if (style !== 'flat' && style !== 'sky') { // a pond with real water, and a road that ends where the house will be
    const px = cx + 24, pz = cz + 10, w = l.top(px, pz) - 1; for (let b = -7; b <= 7; b++) for (let a = -8; a <= 8; a++) { const q = Math.hypot(a / 8, b / 7) + l.noise.n2(a * 0.3, b * 0.3) * 0.12; if (q > 1) continue; const deep = q < 0.55 ? 3 : q < 0.8 ? 2 : 1; for (let k = w - deep; k < H; k++) l.set(px + a, k, pz + b, k < w ? (style === 'winter' && k === w - 1 ? B.ice : B.water) : 0); l.set(px + a, w - deep - 1, pz + b, B.sand); } l.mark(px, pz, 9);
  }
  l.mark(cx, cz, 9); l.stamp('well', cx + 9, l.top(cx + 9, cz - 9), cz - 9); l.mark(cx + 10, cz - 8, 3); if (style === 'winter') l.newYearTree(cx - 9, l.top(cx - 9, cz - 6), cz - 6);
  if (style !== 'flat') { l.dress(style === 'desert' ? 9 : 44, style === 'desert' ? 0.03 : 0.25, SEA + 2); l.ore(B.gold_ore, 40, 5, 4, 30); l.ore(B.crystal_ore, 20, 4, 4, 30); } else l.dress(6, 0.05, SEA + 2);
}

/** Opens the last world, the one that was asked for, or makes a new one. Never fails: without storage it is just not kept. */
export async function freeSpec(setup: ModeSetup): Promise<Spec> {
  const ask = wish; wish = null; let found: { meta: WorldMeta; body: WorldBody; late: boolean } | null = null, list: WorldMeta[] = [], stored = !HEADLESS;
  if (stored) try { list = await listWorlds(); if (!ask?.style) { for (const id of [ask?.id ?? lastWorld(), ...list.map((q) => q.id)]) if (id && (found = await loadWorld(id))) break; } } catch (e) { console.warn('flood: worlds cannot be opened', e); stored = false; }
  const seed = Number(setup.seed ?? Math.floor(Math.random() * 1e9)), id = found?.meta.look ?? ask?.style ?? 'meadow', style = styleOf(id), taken = list.map((q) => q.n); let n = 1; while (taken.includes(n)) n++;
  const meta: WorldMeta = found?.meta ?? { id: newId(), n, look: id, made: 0, saved: Date.now(), rev: 0, thumb: '', night: false }; const body = found?.body;
  const spec: Spec = {
    id: 0, name: 'f', line: 'fLine', seed, dims: body?.dims ?? { w: N, h: H, d: N }, look: style.look, env: meta.night ? 'night' : style.env, sea: body?.sea ?? SEA, par: 0, spawn: [64, 70], yaw: Math.PI,
    kit: () => (body?.slots.length ? body.slots : KIT).slice(0, 9).map((q): Slot => slot(q)),
    build(l: Land): void { if (body) { l.grid.blocks.set(body.blocks); l.placed = body.placed; l.lava = body.lava; for (let i = 0; i < l.lava.length; i++) if (l.lava[i] === 255) l.lava[i] = 0; spec.spawn = [Math.floor(body.pos[0]), Math.floor(body.pos[2])]; spec.yaw = body.yaw; } else landscape(l, id, spec); },
    make: (g) => new Free(g, spec, meta, body ?? null, stored, found?.late ?? false),
  }; return spec;
}

type Flood = { t: number; before: number; phase: 'warn' | 'rise' | 'look' | 'done'; tick: number };
export class Free extends Level {
  private readonly touched = new Set<number>(); private quiet = 0; private first = 0; private saving = false; private thumbAt = -99; private warned = false; private tap: number[] = [9, 9]; private rt: THREE.WebGLRenderTarget | null = null; private bye = false;
  flood: Flood | null = null; style: Style;
  constructor(g: ConstructorParameters<typeof Level>[0], spec: Spec, readonly meta: WorldMeta, private readonly body: WorldBody | null, private stored: boolean, private late: boolean) { super(g, spec); this.style = styleOf(meta.look); }
  private readonly leaving = (): void => { if (document.visibilityState === 'hidden' || this.bye) this.journal(); };
  private readonly closing = (): void => { this.bye = true; this.leaving(); this.bye = false; };
  override begin(): void {
    const g = this.g; g.rules.danger = false; g.rules.pickAny = true; g.rules.ores = false; g.rules.digSpeed = 2.4; g.world.touched = this.touched; if (this.stored) setLast(this.meta.id);
    if (this.body) for (const m of g.miners) { m.motor.teleport({ x: this.body.pos[0] + m.index * 1.2, y: this.body.pos[1] + 0.05, z: this.body.pos[2] }); m.motor.flying = this.body.fly && !m.motor.grounded; }
    if (!HEADLESS) { window.addEventListener('pagehide', this.closing); document.addEventListener('visibilitychange', this.leaving); if (this.stored) void navigator.storage?.persist?.().catch(() => false); }
    if (!this.body || this.late) void this.save(); // a new world exists from its first second
    this.focus.set(64, 20, 64);
  }
  // ---- hands -------------------------------------------------------------------------------------------------------
  override input(m: Miner, p: PlayerInput, dt: number): void {
    const f = m.motor, k = m.index; this.tap[k] += dt;
    if (m.intent.jump) { if (this.tap[k] < 0.34) { this.fly(m, !f.flying); this.tap[k] = 9; } else this.tap[k] = 0; }
    f.sink = f.flying && p.held('dash'); if (f.flying && f.grounded && f.sink) this.fly(m, false);
  }
  fly(m: Miner, on: boolean): void { m.motor.flying = on; m.motor.vel.y = on ? 3 : 0; this.g.sfx(on ? 'double_jump' : 'jump', m.motor.pos, 0.7); if (on) m.motor.grounded = false; }
  override item(m: Miner): boolean { if (!this.flood) openPalette(this.g, this, m); return true; }
  night(on: boolean): void { this.meta.night = on; this.g.setEnv?.(on ? 'night' : this.style.env); this.lamp = on ? 0.75 : 0; this.quiet = this.first = 0.01; }
  /** Leave for another world, or a new one. */
  async travel(to: { id?: string; style?: string }): Promise<void> { if (!this.flood) await this.save(true); wish = to; this.g.ctx.goTo('flood', { ...this.g.setup, variant: 'free' }); }
  worlds(): void { void this.save(true).then(() => openWorlds(this.g, this)); }

  // ---- the flood ---------------------------------------------------------------------------------------------------
  /** Blocks that somebody has built and that still stand; the layers between which most of them lie. */
  private readonly layers = new Int32Array(H);
  private count(): { n: number; lo: number; hi: number } {
    const { made, grid } = this.g.world, b = grid.blocks, sy = grid.sy, L = this.layers.fill(0); let n = 0; for (let i = 0; i < made.length; i++) if (made[i] && SOLID[b[i]]) { L[(i / sy) | 0]++; n++; }
    let lo = 0, hi = 0; for (let y = 0, s = 0; y < H; y++) { s += L[y]; if (s <= n * 0.05) lo = y + 1; if (s <= n * 0.95) hi = y + 1; } return { n, lo, hi: Math.max(lo, hi) };
  }
  async release(): Promise<void> {
    const g = this.g; if (this.flood) return; const c = this.count(); if (c.n < 12) { g.ctx.ui.toast(g.text('fFew'), { icon: 'block', tone: 'info' }); return; }
    this.flood = { t: 0, before: c.n, phase: 'warn', tick: 0 }; await this.save(true); const lo = c.lo, sea = g.world.seaLevel, top = Math.min(H - 6, Math.max(lo + 2.6, lo + (c.hi - c.lo) * 0.5), lo + 14); for (const m of g.miners) if (!m.motor.flying) { this.fly(m, true); m.motor.vel.y = 16; }
    g.tide.warn = 6; g.tide.plan({ wait: 7, to: Math.max(sea + 1, lo + 0.6), speed: Math.max(0.6, (lo - sea) / 9) }, { wait: 7, to: Math.max(sea + 2, top), speed: 0.45 }); g.bar = { key: 'fHouse', value: 100, max: 100, icon: 'shield' }; g.goal('fFlood', null);
  }
  private flooding(dt: number): void {
    const f = this.flood!, g = this.g; f.t += dt; if ((f.tick -= dt) <= 0) { f.tick = 0.5; const p = Math.round((this.count().n / f.before) * 100); if (g.bar) g.bar.value = Math.min(100, p); }
    if (f.phase === 'warn' && g.tide.count >= 2) { f.phase = 'look'; f.t = 0; }
    if (f.phase === 'look' && f.t > 9) { f.phase = 'done'; const left = Math.min(100, Math.round((this.count().n / f.before) * 100)); g.sfx(left >= 50 ? 'win' : 'lose', null, 0.8); if (!HEADLESS) openFlooded(this.g, this, left); }
  }
  get left(): number { return this.g.bar?.value ?? 100; }
  /** After the flood: the saved world comes back, or the ruins stay. */
  back(): void { void this.travel({ id: this.meta.id }); }
  keep(): void { const g = this.g; this.flood = null; g.tide.clear(); g.tide.count = 0; g.world.rise(this.spec.sea, 3); g.world.removeLava(); g.bar = null; g.goal(null); this.quiet = this.first = 3; this.touched.add(0); }

  // ---- saving ------------------------------------------------------------------------------------------------------
  override update(dt: number): void {
    const g = this.g; if (g.over) return; if (this.flood) { this.flooding(dt); return; }
    if (this.touched.size || this.first) { this.first += dt; this.quiet = this.touched.size === this.seen ? this.quiet + dt : 0; this.seen = this.touched.size; if (this.quiet > 1.6 || this.first > 12) void this.save(); }
  }
  private seen = 0;
  private state(): [number, number, number] { const p = this.g.miners[0].motor.pos; return [p.x, p.y, p.z]; }
  private journal(): void { if (this.stored && !this.flood && this.touched.size) writeJournal(this.meta.id, this.meta.rev, this.touched, this.g.world.grid.blocks, this.g.world.made, this.state()); }
  async save(must = false): Promise<void> {
    this.first = this.quiet = 0; this.seen = 0; if (!this.stored || (this.flood && !must)) return; if (this.saving && !must) { this.first = 0.01; return; }
    const { g, meta } = this, w = g.world, m = g.miners[0]; this.saving = true; const undo = [...this.touched]; this.touched.clear(); meta.rev++; meta.saved = Date.now(); meta.made = this.count().n; if (g.time - this.thumbAt > 20 || must) { this.thumbAt = g.time; this.picture(); }
    const body: WorldBody = { rev: meta.rev, dims: this.spec.dims, sea: this.spec.sea, blocks: w.grid.blocks.slice(), placed: w.made.slice(), lava: w.lava.slice(), pos: this.state(), yaw: m.motor.yaw, slots: m.slots.map((q) => q.id), fly: m.motor.flying };
    try { await saveWorld({ ...meta }, body); } catch (e) { for (const i of undo) this.touched.add(i); console.warn('flood: world not saved', e); if (!this.warned) { this.warned = true; g.ctx.ui.toast(g.text('fNoSave'), { icon: 'warning', tone: 'bad' }); } } finally { this.saving = false; }
  }
  /** A small photograph for the list of worlds. */
  private picture(): void {
    if (HEADLESS) return; const { g } = this, r = g.ctx.engine.renderer, cam = this.camera; if (!cam) return; const W = 256, HH = 144; this.rt ??= new THREE.WebGLRenderTarget(W, HH); const was = r.getRenderTarget(), sh = r.shadowMap.autoUpdate, a = cam.aspect; r.shadowMap.autoUpdate = false; cam.aspect = W / HH; cam.updateProjectionMatrix();
    try { r.setRenderTarget(this.rt); r.clear(); r.render(g.ctx.scene, cam); const px = new Uint8Array(W * HH * 4); r.readRenderTargetPixels(this.rt, 0, 0, W, HH, px); const c = document.createElement('canvas'); c.width = W; c.height = HH; const x = c.getContext('2d')!, im = x.createImageData(W, HH); for (let y = 0; y < HH; y++) for (let k = 0; k < W; k++) { const i = (y * W + k) * 4, o = ((HH - 1 - y) * W + k) * 4; for (let q = 0; q < 3; q++) im.data[o + q] = TONE[px[i + q]]; im.data[o + 3] = 255; } x.putImageData(im, 0, 0); this.meta.thumb = c.toDataURL('image/jpeg', 0.78); }
    finally { r.setRenderTarget(was); r.shadowMap.autoUpdate = sh; cam.aspect = a; cam.updateProjectionMatrix(); }
  }
  camera: THREE.PerspectiveCamera | null = null;
  stars(): [boolean, boolean, boolean] { return [false, false, false]; }
  override haven(): THREE.Vector3 { const [x, z] = this.spec.spawn; return mid(x, this.g.world.heightAt(x, z), z); }
  override finish(): Finish | null { return null; }
  override dispose(): void { if (!HEADLESS) { window.removeEventListener('pagehide', this.closing); document.removeEventListener('visibilitychange', this.leaving); } if (!this.flood && this.touched.size + this.first > 0) void this.save(true); this.rt?.dispose(); }
}
/** Linear light to the screen, with a soft shoulder. */
const TONE = Uint8Array.from({ length: 256 }, (_, i) => { const v = i / 255; return Math.round(255 * Math.min(1, Math.pow(v * 1.25 / (1 + v * 0.25), 1 / 2.2))); });
