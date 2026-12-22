// «Потоп» / «Flood»: dig, build, dam and freeze real flowing lava. Variants: levels 1–8, endless, free building.
// This file only connects things: the block world, the rules (game.ts), the level script and the picture.
import * as THREE from 'three';
import type { Ctx, GameMode, ModeSetup } from '../../core/types';
import { readIntent } from '../../core/input';
import { damp, smooth } from '../../core/math';

import type { LoopHandle } from '../../core/audio';
import { weaponFor } from '../../game/loadout';
import { VoxelWorld } from '../../voxel';
import { Game } from './game';
import { Miner } from './miner';
import type { Folk } from './folk';
import { ShoulderView } from './view';
import { FloodHud } from './hud';
import { Hands } from './hands';
import { HEADLESS, makeBody, nothing } from './body';
import { Land } from './shape';

import { levelSpec } from './levels';
import { Free, freeSpec } from './levels/free';
import { endlessSpec } from './levels/endless';
import type { Level, Spec } from './levels/level';
import type { EnvPreset } from '../../fx/sky';
import { s } from './strings';

/** Light of the sky and from the ground for the block shader, matched by eye to the presets of fx/sky.ts. */
const AMBIENT: Record<string, { sky: string; bounce: string; k: number }> = {
  islandDay: { sky: '#7fa9d8', bounce: '#a08562', k: 0.62 }, sunset: { sky: '#8a8fc0', bounce: '#a06a52', k: 0.95 }, volcano: { sky: '#9a94b8', bounce: '#b0603c', k: 0.92 },
  night: { sky: '#6f8cc8', bounce: '#54688c', k: 1.05 }, snow: { sky: '#8fb4e6', bounce: '#9fb2cc', k: 0.62 }, crater: { sky: '#8a94b8', bounce: '#b06040', k: 0.8 },
};
const _v = new THREE.Vector3(), _e = new THREE.Vector3();

class Flood implements GameMode {
  readonly id = 'flood' as const;
  private ctx!: Ctx; private setup: ModeSetup = {}; private world!: VoxelWorld; g!: Game; private spec!: Spec; private level!: Level; private hud!: FloodHud; private hands!: Hands;
  private views: ShoulderView[] = []; private cams: THREE.PerspectiveCamera[] = []; private ready = false; private cave = 1; private lavaLoop: LoopHandle | null = null; private rumble: LoopHandle | null = null; private tense = 0;
  private endT = 0; private from = new THREE.Vector3(); private fromLook = new THREE.Vector3(); private finished = false; private wantSkip = false; private horizon: THREE.Mesh | null = null;
  private readonly key = (e: KeyboardEvent): void => this.onKey(e);

  async init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void> {
    this.ctx = ctx; this.setup = setup; const variant = String(setup.variant ?? 'levels'), duo = setup.players === 2, q = ctx.quality;
    const spec = (this.spec = variant === 'free' ? await freeSpec(setup) : variant === 'endless' ? endlessSpec(Number(setup.seed ?? Math.floor(Math.random() * 1e9))) : levelSpec(Number(setup.level ?? 1)));
    ctx.fx.environment(spec.env, {});
    const land = new Land(spec.dims, Number(setup.seed ?? spec.seed), spec.look); spec.build(land); progress(0.1);
    const sun = HEADLESS ? new THREE.Vector3(0.5, 0.7, 0.4) : _v.copy(ctx.fx.sun.position).sub(ctx.fx.sun.target.position).normalize().clone();
    const world = (this.world = await VoxelWorld.create({ renderer: ctx.engine.renderer, dims: spec.dims, blocks: land.grid.blocks, lava: land.lava, placed: land.placed, sea: 'lava', seaLevel: spec.sea, tile: q.tier === 'low' ? 64 : 128, fancyLeaves: q.tier !== 'low', sun }, (p) => progress(0.1 + p * 0.75)));
    ctx.scene.add(world.group); this.ambient(spec.env);
    const g = (this.g = new Game(ctx, world, setup, Number(setup.seed ?? spec.seed)));
    const e = ctx.save.data.equipped, deco = [e.hat, e.garland, e.trail, e.aura].filter((x): x is string => !!x), looks = [e.skin, e.skin === 'hero_rogue' ? 'hero_mage' : 'hero_rogue'];
    for (let i = 0; i < (duo ? 2 : 1); i++) {
      const x = spec.spawn[0] + (duo ? i * 2 - 1 : 0), z = spec.spawn[1], at = { x: x + 0.5, y: world.heightAt(x, z, spec.spawn[2]) + 0.02, z: z + 0.5 };
      const m = new Miner(g, makeBody(ctx, { skin: looks[i], decorations: i ? [] : deco }), at, i); m.motor.yaw = m.motor.prevYaw = spec.yaw; m.slots = spec.kit(); m.name = i ? '2' : ctx.save.data.name;
      const w = weaponFor(i ? 'none' : e.weapon); m.fighter = g.combat.add({ name: m.name, team: 1, motor: m.motor.asMotor, character: m.body, weapon: { ...w, model: null }, human: true }); m.motor.onEvent = (ev, p) => this.step(m, ev, p);
      g.addMiner(m); const v = new ShoulderView(ctx.engine, world); v.snap(m.motor, spec.yaw); if (duo) v.auto = true; if (setup.variant === 'free') v.pitch = 0.34; /* a block can be put down at once */ this.views.push(v); this.cams.push(v.camera);
    }
    this.level = g.level = spec.make(g); g.setEnv = (e) => this.sky(e); if (this.level instanceof Free) this.level.camera = this.cams[0]; await this.level.load(); this.level.begin(); world.cursor.prepare(spec.kit().map((k) => k.id).filter((k) => k < 256));
    ctx.engine.setViews(this.views.map((v) => v.camera)); this.hands = HEADLESS ? nothing<Hands>() : new Hands(ctx, g, this.views); this.hud = HEADLESS ? nothing<FloodHud>() : new FloodHud(ctx, g);
    if (!HEADLESS) { this.horizon = glowRing(spec.dims.w / 2, spec.dims.d / 2); ctx.scene.add(this.horizon); window.addEventListener('keydown', this.key); }
    this.ready = true; progress(1);
  }
  start(): void {
    const { ctx, spec, g } = this; ctx.audio.music('flood'); ctx.audio.intensity(0); this.lavaLoop = ctx.audio.loop('lava_loop', { volume: 0 }); this.rumble = ctx.audio.loop('rumble_loop', { volume: 0 });
    ctx.ui.banner(s(spec.name).toUpperCase(), { sub: s(spec.line), tone: 'gold', seconds: 3.4 }); if (spec.id <= 2 || g.miners.length > 1) this.hud.help(this.level instanceof Free); if (!HEADLESS) ctx.ui.touch.setIcon('attack', 'pickaxe'); if (!HEADLESS) ctx.ui.touch.setIcon('use', 'block');
  }

  // ---- sixty times a second ----------------------------------------------------------------------------------------
  /** For looking at a level from outside: [x, y, z, tx, ty, tz]. */
  spy: number[] | null = null;
  /** A test may drive the hands instead of the controls. */
  pilot: ((g: Game, dt: number) => void) | null = null;
  fixedUpdate(dt: number): void {
    const { g, ctx } = this; if (!this.ready) return;
    for (const m of g.miners) {
      const p = ctx.input.player(m.index as 0 | 1), v = this.views[m.index], w = m.intent;
      if (this.pilot) continue;
      const keysOnly = g.miners.length > 1 && p.device === 'keys'; m.assist = keysOnly; v.auto = keysOnly; readIntent(p, v.yaw, w); if (p.device === 'touch') { w.block = p.held('use'); w.use = false; }
      if (p.pressed('next')) m.select(m.at + 1); if (p.pressed('prev')) m.select(m.at - 1);
      if (p.pressed('recenter')) { if (keysOnly) m.select(m.at + 1); else if (p.device === 'pad') v.first = !v.first; else m.pick(); }
      this.level.input(m, p, dt); if (p.pressed('item') && !g.over) this.level.item(m);
    }
    if (this.pilot) this.pilot(g, dt);
    g.step(dt);
    if (g.over && !this.finished) this.ending(dt);
  }
  private ambient(env: string): void { const a = AMBIENT[env]; this.world.setAmbient(new THREE.Color(a.sky), new THREE.Color(a.bounce), a.k); }
  private sky(env: EnvPreset): void { const { ctx } = this; ctx.fx.environment(env, {}); this.envI = undefined; this.ambient(env); if (!HEADLESS) this.world.setSun(_v.copy(ctx.fx.sun.position).sub(ctx.fx.sun.target.position)); }
  private onKey(e: KeyboardEvent): void {
    if (this.ctx.ui.modal || !this.ctx.input.enabled || e.repeat) return; const g = this.g, m = g.miners[0], n = /^Digit([1-9])$/.exec(e.code);
    if (g.over) { if (e.code === 'Space' || e.code === 'Enter') this.wantSkip = true; return; }
    if (n && !m.assist) { if (Number(n[1]) <= m.slots.length) m.select(Number(n[1]) - 1); } else if (e.code === 'KeyT') { this.views[0].first = !this.views[0].first; }
  }
  private step(m: Miner, e: string, p: number): void {
    const { ctx } = this, at = m.motor.pos; m.body.react(e as 'jump', p);
    if (e === 'step') ctx.audio.sfx(STEP[m.motor.surface] ?? 'step_stone', { at, volume: 0.45, jitter: 0.12 }); else if (e === 'jump') { ctx.audio.sfx('jump', { at, volume: 0.6, jitter: 0.06 }); ctx.fx.burst('jump', at, FEW); } else if (e === 'airjump') { ctx.audio.sfx('double_jump', { at, volume: 0.8, jitter: 0.06 }); ctx.fx.ring(at, RING); }
    else if (e === 'land' && p > 9) { ctx.audio.sfx('land', { at, volume: Math.min(1, p / 22), jitter: 0.08 }); ctx.fx.burst('land', at, FEW); if (p > 27) { m.body.react('knock', 20); ctx.engine.shake(0.3); } } else if (e === 'dash') { ctx.audio.sfx('dash', { at, volume: 0.8, jitter: 0.06 }); ctx.fx.burst('dash', at); }
  }

  // ---- the last picture --------------------------------------------------------------------------------------------
  private ending(dt: number): void {
    const g = this.g, r = g.over!, hold = r.won ? 7.5 : 3.2; if (this.endT === 0) { const c = this.views[0].camera; this.from.copy(c.position); this.fromLook.copy(this.views[0].camera.getWorldDirection(_v)).multiplyScalar(12).add(c.position); this.hud.finale(true); if (r.won) { this.ctx.ui.banner(s('winT'), { tone: 'gold', seconds: 3 }); for (const f of g.folk) if (f.saved) f.body.anim.once('Cheering', { seconds: 3 }); } else this.ctx.ui.banner(s('loseT'), { sub: r.note, tone: 'lava', seconds: 2.8 }); if (this.views.length > 1) { this.ctx.engine.setViews([this.views[0].camera]); this.ctx.ui.hud.layout(null); } }
    this.endT += dt; if (r.won && Math.floor(this.endT / 0.55) !== Math.floor((this.endT - dt) / 0.55) && this.endT < 6) { const a = this.endT * 2.4, f = this.level.focus; g.ctx.fx.burst(Math.floor(a) % 2 ? 'firework' : 'confetti', _v.set(f.x + Math.cos(a) * 9, f.y + 9 + Math.sin(a * 1.7) * 4, f.z + Math.sin(a) * 9)); }
    if (this.endT > hold || (this.wantSkip && this.endT > 0.8)) this.finish();
  }
  private finish(): void {
    if (this.finished) return; this.finished = true; const { ctx, g, spec, setup } = this, r = g.over!, stars = r.stars.filter(Boolean).length, had = ctx.save.data.stars.flood?.[String(spec.id)] ?? 0;
    const own = this.level.finish(); if (own) { ctx.finish({ mode: 'flood', setup, rows: r.rows, ...own }); return; }
    const base = r.won ? 60 + stars * 60 : 15, coins = Math.round(base * (r.won && had >= stars ? 0.4 : 1)) + g.coins + (r.bonus ?? 0);
    ctx.finish({ mode: 'flood', setup, won: r.won, title: r.won ? s(stars === 3 ? 'perfect' : 'well') : s('loseT'), subtitle: r.won ? s(spec.name) : (r.note ?? s('loseSub')), coins, stars: r.won ? (stars as 1 | 2 | 3) : 0, rows: r.rows, record: r.won ? { board: `flood.l${spec.id}`, value: Math.round(g.overAt * 1000), better: 'low', format: 'time' } : undefined, next: r.won && spec.id < 8 ? { label: s('nextL'), mode: 'flood', setup: { ...setup, level: spec.id + 1 } } : undefined });
  }

  /** A follower who stands right before the lens, in a cellar or a tunnel, is not drawn: a hat must never fill the picture. */
  private blocks(cam: THREE.PerspectiveCamera, f: Folk): boolean {
    if (this.views.length > 1 || this.endT > 0 || this.spy) return false; const p = f.motor.pos, c = cam.position, y = c.y - p.y, d = Math.hypot(p.x - c.x, p.z - c.z), more = f.body.root.visible ? 0 : 0.3;
    if (y > -0.8 - more && y < 2.9 + more && d < 1.35 + more) return true;
    const m = this.g.miners[0].motor.pos, hx = m.x - c.x, hz = m.z - c.z, l = Math.hypot(hx, hz); if (l > 4.4 || l < 0.4 || y > 3 || y < -1) return false; // the camera has come close: nobody between it and the hero
    const t = ((p.x - c.x) * hx + (p.z - c.z) * hz) / l; return t > 0 && t < l - 0.3 && Math.abs((p.x - c.x) * hz - (p.z - c.z) * hx) / l < 0.75 + more;
  }

  // ---- every picture -----------------------------------------------------------------------------------------------
  update(dt: number, alpha: number): void {
    const { g, ctx, world } = this; if (!this.ready) return;
    if (this.endT > 0) this.flight(); else for (const v of this.views) { const m = g.miners[this.views.indexOf(v)]; if (this.pilot && dt) v.follow(m.look, dt); v.update(dt, alpha, m, ctx.input.player(m.index as 0 | 1)); }
    const cam = this.views[0].camera; if (this.spy) { const q = this.spy; cam.position.set(q[0], q[1], q[2]); cam.lookAt(q[3], q[4], q[5]); this.hud.finale(true); }
    for (let i = 0; i < g.miners.length; i++) { const m = g.miners[i]; m.body.update(dt, alpha, m.motor.asMotor, cam.position); const inside = this.endT <= 0 && this.views[i].inside >= 0.6; m.body.root.visible = !this.level.gone(m) && (!inside || this.views.length > 1); if (this.views.length > 1 && inside !== this.within[i]) this.hideFromSelf(i, inside); m.body.ghost = m.invuln > 0 && m.invuln < 50 && Math.floor(g.time * 12) % 2 === 0; }
    for (const f of g.folk) { f.body.update(dt, alpha, f.motor.asMotor, cam.position); if (f.away <= 9) f.body.visible = !this.blocks(cam, f); }
    for (const r of g.rivals) if (r.away < 9) r.m.body.update(dt, alpha, r.m.motor.asMotor, cam.position); else r.m.body.visible = false;
    for (const r of g.raiders) if (r.active) r.body.update(dt, alpha, r.motor.asMotor, cam.position);
    this.level.draw(dt, alpha); this.hands.update(dt, alpha, !!this.spy);
    const a = g.tide.alarm, u = world.uniforms.uTide.value; u.set(g.tide.next + 0.02, damp(u.y, a > 0.05 && !g.over ? Math.min(1, a * 1.25) : 0, 3, dt));
    g.miners[0].motor.at(alpha, _v); world.update(dt, alpha, cam, _v);
    // Two close together share the sharp shadows; far apart they stay with the first, the baked ones do for the other.
    if (g.miners.length > 1) { g.miners[1].motor.at(alpha, _e); if (_e.distanceToSquared(_v) < 1600) _v.lerp(_e, 0.5); } ctx.fx.followShadow(_v, 34); this.mood(dt, cam); this.hud.draw(this.cams, dt);
  }
  private within = [false, false];
  /** Looking through the own eyes: the friend still sees the body, the owner does not. */
  private hideFromSelf(i: number, on: boolean): void { this.within[i] = on; const l = on ? i + 1 : 0; this.g.miners[i].body.root.traverse((o) => o.layers.set(l)); this.views[1 - i].camera.layers.enable(i + 1); }
  private flight(): void {
    const f = this.level.focus, t = this.endT, k = smooth(Math.min(1, t / 2.2)), a = Math.atan2(this.from.x - f.x, this.from.z - f.z) + t * 0.14 * (this.g.over?.won ? 1 : 0.5), r = this.level.view, c = this.views[0].camera; let y = f.y + r * 0.42; const x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r; y = Math.max(y, this.world.heightAt(x, z) + 3);
    c.position.lerpVectors(this.from, _v.set(x, y, z), k); _e.lerpVectors(this.fromLook, f, k); c.lookAt(_e);
  }
  /** Light, sound and glow that follow the danger. */
  private mood(dt: number, cam: THREE.PerspectiveCamera): void {
    if (HEADLESS) return; const { g, ctx, world } = this, l = world.lightAt(_e.copy(g.miners[0].motor.pos).setY(g.miners[0].motor.pos.y + 1.2)), p = cam.position; this.cave = damp(this.cave, Math.min(1, 0.16 + l.sky * 1.1 + l.torch * 0.5 + l.warm * 0.4), 3, dt);
    const lamp = Math.max(this.level.lamp, 1 - this.cave * 1.15); if (lamp > 0.08) { LAMP[0] = 1.9 * lamp; LAMP[1] = 1.15 * lamp; LAMP[2] = 0.55 * lamp; _e.y += 0.6; world.carryLight(_e, 15, LAMP); } else world.carryLight(null);
    this.hemi ??= ctx.scene.getObjectByProperty('isHemisphereLight', true) as THREE.HemisphereLight;
    if (this.envI === undefined) { this.envI = ctx.scene.environmentIntensity; this.hemiI = this.hemi.intensity; } const k = this.cave * (0.45 + 0.55 * Math.min(1, l.sky * 1.6)); ctx.scene.environmentIntensity = this.envI * k; this.hemi.intensity = this.hemiI * k;
    let near = 0; const m = g.miners[0].motor.pos; for (let k = 0; k < 12; k++) { const x = Math.floor(m.x + RX[k]), z = Math.floor(m.z + RZ[k]); for (let y = 1; y > -5; y -= 2) if (world.lavaAt(x, Math.floor(m.y) + y, z)) { near = Math.max(near, 1 - Math.hypot(RX[k], RZ[k], y) / 13); break; } }
    this.tense = damp(this.tense, Math.min(1, Math.max(near * 0.7, g.tide.alarm, g.raiders.some((r) => r.active && r.fighter.alive) ? 0.8 : 0)), 1.2, dt); ctx.audio.intensity(this.tense); this.lavaLoop?.volume(near * 0.9); this.rumble?.volume(g.tide.alarm * 0.8); if (g.tide.rising && ctx.engine.shakeAmount < 0.12) ctx.engine.shake(0.12);
    if (this.horizon) { const mat = this.horizon.material as THREE.ShaderMaterial; mat.uniforms.k.value = damp(mat.uniforms.k.value, g.tide.alarm, 1.5, dt); this.horizon.visible = mat.uniforms.k.value > 0.01; this.horizon.position.set(p.x, g.tide.level, p.z); }
  }
  /** Light of the sky on people and things: it fades in caves. */
  private envI: number | undefined; private hemi: THREE.HemisphereLight | null = null; private hemiI = 1;
  /** Free building pays nothing: gold blocks come out of the bag there. */
  earned(): number { return this.level instanceof Free ? 0 : (this.g?.coins ?? 0); }
  debugState(): Record<string, unknown> {
    const { g, world } = this, m = g.miners[0]; return { level: this.spec.id, t: +g.time.toFixed(1), pos: m.motor.pos.toArray().map((v) => +v.toFixed(2)), yaw: +this.views[0].yaw.toFixed(2), hearts: m.hearts, slot: m.slot?.id, aim: m.aiming ? [m.hit.x, m.hit.y, m.hit.z, m.hit.id] : null, spot: m.spot.on ? [m.spot.x, m.spot.y, m.spot.z, m.spot.ok] : null, dug: m.dug, built: m.built, goal: g.goalKey, tide: { sea: +world.seaLevel.toFixed(2), left: Math.round(g.tide.left), next: g.tide.next }, folk: g.folk.map((f) => f.state), at: g.folk.map((f) => f.motor.pos.toArray().map(Math.round).join()), raiders: g.raiders.filter((r) => r.active).length, over: g.over ? { won: g.over.won, stars: g.over.stars } : null, coins: g.coins, bar: g.bar?.value, clock: g.clock && Math.round(g.clock.left), stats: { main: +world.stats.mainMs.toFixed(2), worst: +world.stats.mainWorst.toFixed(2), quads: world.stats.quads } };
  }
  dispose(): void {
    this.lavaLoop?.stop(); this.rumble?.stop(); this.ctx.audio.intensity(0); this.level?.dispose(); this.hud?.dispose(); this.hands?.dispose(); if (!HEADLESS) { window.removeEventListener('keydown', this.key); this.ctx.ui.touch.setIcon('attack', 'sword'); this.ctx.ui.touch.setIcon('use', 'hand'); }
    for (const m of this.g?.miners ?? []) m.body.dispose(); for (const f of this.g?.folk ?? []) f.body.dispose(); for (const r of this.g?.rivals ?? []) r.m.body.dispose(); for (const r of this.g?.raiders ?? []) r.body.dispose(); this.world?.group.removeFromParent(); this.world?.dispose();
  }
}
const LAMP: [number, number, number] = [0, 0, 0];
const FEW = { count: 6 }, RING = { to: 1.3 }, RX = [2, -2, 0, 0, 5, -5, 0, 0, 7, -7, 6, -6], RZ = [0, 0, 2, -2, 0, 0, 5, -5, 7, -7, -8, 8];
const STEP = { stone: 'step_stone', metal: 'step_stone', ice: 'step_snow', snow: 'step_snow', grass: 'step_grass', sand: 'step_grass', wood: 'step_wood' } as const;
/** A belt of fire on the horizon, before every tide. */
function glowRing(_x: number, _z: number): THREE.Mesh {
  const g = new THREE.CylinderGeometry(700, 700, 150, 48, 1, true).translate(0, 70, 0);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { k: { value: 0.02 } }, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float k; varying vec2 u; void main() { float h = 1.0 - u.y, w = 0.75 + 0.25 * sin(u.x * 31.0) * sin(u.x * 83.0 + 1.0); gl_FragColor = vec4(vec3(2.4, 0.5, 0.06) * k * w * pow(h, 5.0), 1.0); }' })); m.frustumCulled = false; m.renderOrder = -10; return m;
}
export const create = (): GameMode => new Flood();

