// The fight on the summit: three phases, a ride on her back, a rescue, a friend.
import * as THREE from 'three';
import type { Ctx, ModeSetup } from '../../core/types';
import { Combat } from '../../game/combat';
import { separate, type CharacterMotor } from '../../game/motor';
import { patchMaterial } from '../../fx/materials';
import { loadDragon } from '../../creatures/dragon';
import { clock, onLang } from '../../core/i18n';
import { clamp, damp, Rng } from '../../core/math';
import type { ArrowWidget, BossWidget } from '../../ui/hud';
import type { Emitter } from '../../fx/fx';
import type { LoopHandle } from '../../core/audio';
import { Arena } from './arena';
import { BackRide, Spikes } from './backride';
import { Bot } from './bot';
import { Cine } from './cine';
import { Climber } from './climber';
import { Iskra, TUNE, type Tuning } from './iskra';
import { Marks } from './marks';
import { key, readPad } from './pad';
import { Chain, Rescue } from './rescue';
import { Shots } from './shots';
import { s } from './strings';
import { reward, type Variant } from './variant';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const LIMIT = [100, 66.7, 33.4, 0];
const LESSON: Record<string, 'behind' | 'overTail' | 'dodge' | undefined> = { claw: 'dodge', fire: 'behind', sweep: 'behind', tail: 'overTail', charge: 'dodge', leap: 'dodge', strafe: 'dodge' };
type State = 'intro' | 'fight' | 'shift' | 'lost' | 'rescue' | 'over';

export class Hunt implements Variant {
  private ctx!: Ctx; private setup!: ModeSetup; private arena!: Arena; private marks!: Marks; private shots!: Shots; boss!: Iskra; private combat!: Combat; private cine!: Cine; private spikes!: Spikes; private chain!: Chain; private rescue: Rescue | null = null; ride: BackRide | null = null; private tune!: Tuning; private rng!: Rng;
  private readonly players: Climber[] = []; private readonly motors: CharacterMotor[] = []; private bots: Bot[] = []; private n: 1 | 2 = 1; private diff = 3;
  state: State = 'intro'; phase = 1; private time = 0; private wait = 0; private retries = 0; private rides = 0; private readonly log: Record<string, number> = {}; private phaseAt = 0;
  private hud: BossWidget | null = null; private arrows: ArrowWidget[] = []; private wind: Emitter[] = []; private windOn = 0; private quake = 0; private sinkIn = 5; private rainIn = 4; private loops: LoopHandle[] = []; private tipT = [0, 0]; private hits = 0; private unLang: (() => void) | null = null; private shadow!: THREE.Mesh; private readonly mid = new THREE.Vector3(); private eruption: Emitter[] = []; private finished = false; private tips = new Set<string>();

  async init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void> {
    this.ctx = ctx; this.setup = setup; this.n = setup.players === 2 ? 2 : 1; this.diff = clamp(Math.round(setup.difficulty ?? 2), 1, 5); this.tune = TUNE[this.diff]; this.rng = new Rng(setup.seed ?? (Date.now() & 0xffff));
    await Promise.all([ctx.assets.load(['dungeon', 'platformer', 'weapons'], (p) => progress(p * 0.5)), loadDragon()]); progress(0.55);
    // All three skies are baked now, so that a change in the fight costs nothing.
    for (const p of [3, 2, 1]) { this.mood(p); progress(0.55 + (4 - p) * 0.08); }
    this.arena = new Arena(ctx, setup.seed ?? 1); this.mood(1); this.marks = new Marks(ctx.scene); this.shots = new Shots(ctx, this.marks, { geo: this.arena.boltGeo, mat: this.arena.iceMat }); this.combat = new Combat(ctx); progress(0.85);
    for (let i = 0 as 0 | 1; i < this.n; i++) { const p = new Climber(ctx, this.combat, i as 0 | 1, this.tune.hearts, { x: this.n > 1 ? (i ? 1.6 : -1.6) : 0, y: 0.2, z: -12 }, 0); p.groundAt = (x, z) => this.arena.floorAt(x, z); p.onHurt = () => { if (this.bots.length) { const k = `by_${p.wet ? 'lava' : this.boss.move}`; this.log[k] = (this.log[k] ?? 0) + 1; } }; this.players.push(p); this.motors.push(p.motor); }
    this.boss = new Iskra(ctx, this.arena, this.marks, this.shots, this.players, this.tune, this.rng.fork(3), (m) => { patchMaterial(m, { snow: false }); });
    this.combat.targets.push(...this.boss.targets()); this.spikes = new Spikes(this.boss); this.chain = new Chain(ctx); this.cine = new Cine(ctx, this.n);
    this.boss.onHurt = (d, at, by, weak) => { this.hits++; for (const p of this.players) if (p.fighter === by) { _a.copy(at).project(p.cam.camera); if (_a.z < 1) ctx.ui.hud.damage(_a.x, _a.y, Math.max(1, Math.round(d * 10)), weak ? 'shield' : d > 2 ? 'crit' : 'hit', p.id); } ctx.audio.sfx(weak ? 'block' : 'hit_heavy', { at, jitter: 0.1 }); ctx.fx.burst(weak ? 'spark' : 'hit_heavy', at, { scale: weak ? 0.8 : 1 }); if (!weak) ctx.engine.shake(0.25); };
    this.boss.onStun = (on) => { if (on) { this.tip('hitNow', 1, true); ctx.audio.intensity(1); } else ctx.audio.intensity(this.phase === 1 ? 0.5 : 0.75); };
    this.boss.onIced = (on) => { this.windOn = on ? 1 : 0; if (on) { ctx.ui.banner(s('iced'), { sub: s('wind'), tone: 'ice', seconds: 2.6 }); ctx.audio.sfx('freeze'); this.shots.clear(); } };
    this.shots.onLand = (p, r, kind) => { ctx.fx.burst('explosion', p, { scale: r * 0.24 }); ctx.audio.sfx('explosion', { at: p, volume: 0.7, jitter: 0.1 }); if (p.y > -1) ctx.fx.decal(_a.copy(p).setY(p.y + 0.06), UP, { size: r * 1.6, life: 8 }); else this.arena.lava.splash(p, 1.4); ctx.engine.shake(0.3); for (const q of this.players) if (q.up && q.height() < 3 && Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < r + 0.2) q.hurt(p, 14, 'fire'); void kind; };
    this.shots.onHit = (p, by) => this.iceHit(p, by);
    this.arena.onSplash = (t) => { _a.set(t.x, this.arena.lava.level, t.z); this.arena.lava.splash(_a, 3); ctx.audio.sfx('splash_lava', { at: _a, pitch: 0.7 }); ctx.engine.shake(0.4); }; this.arena.onSink = (t) => ctx.audio.sfx('crumble', { at: _a.set(t.x, 0, t.z), pitch: 0.6 });
    for (let i = 0; i < 3; i++) { const e = ctx.fx.emitter(i === 0 ? 'embers' : i === 1 ? 'steam' : 'magic_swirl', { position: new THREE.Vector3(0, 0.3, 0), scale: i === 0 ? 1.6 : 1.5, rate: i === 0 ? 5 : 2, area: 1.6, color: i === 2 ? '#ffd08a' : undefined }); e.active = false; this.wind.push(e); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + 0.8, e = ctx.fx.emitter('smoke_column', { position: new THREE.Vector3(Math.sin(a) * 46, 4, Math.cos(a) * 46), scale: 1.7, color: '#4a3f44' }); e.active = false; this.eruption.push(e); }
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a0508', transparent: true, opacity: 0, depthWrite: false, map: softDot(), polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })); this.shadow.renderOrder = 3; this.shadow.visible = false; ctx.scene.add(this.shadow);
    if (Number(setup.bot) >= 0) this.bots = this.players.map((p) => new Bot(p, this, clamp(Number(setup.bot), 0, 5), this.rng.fork(7 + p.id)));
    this.arena.setPhase(1, true); this.boss.pos.set(0, 40, 60); this.boss.air = true; this.boss.base('glide'); this.boss.step(1 / 60); this.boss.draw(1 / 60, 1); this.cine.camera.position.set(-6, 3, -20); this.cine.camera.lookAt(0, 4, 0); ctx.engine.setViews([this.cine.camera]); this.unLang = onLang(() => this.widgets()); progress(1);
  }
  get world() { return { arena: this.arena, marks: this.marks, players: this.players, rescue: this.rescue }; }

  // ---- The sky changes with the fight ----
  private mood(p: number): void {
    const { fx } = this.ctx; if (p === 1) fx.environment('sunset', { noVolcano: true, sunAzimuth: 1.75, weather: 'dust', weatherAmount: 0.6 }); else if (p === 2) fx.environment('volcano', { noVolcano: true, sunAzimuth: 2.4, weather: 'ash', weatherAmount: 0.7, fog: 0.5 }); else fx.environment('night', { noVolcano: true, weather: 'embers', weatherAmount: 1, fog: 0.6 });
    if (this.arena) { if (p === 1) this.arena.cloudColors('#ffd9b0', '#7a5a78'); else if (p === 2) this.arena.cloudColors('#b98a78', '#3a2c36'); else this.arena.cloudColors('#5a6aa0', '#141a34'); }
    for (const e of this.eruption) e.active = p === 3;
  }
  private widgets(): void {
    const { hud } = this.ctx.ui; this.hud?.remove(); for (const a of this.arrows) a.remove(); this.arrows = [];
    this.hud = hud.boss({ name: s('iskra'), portrait: 'dragon_wild', phases: 3, view: this.n > 1 ? 'both' : 0 }); this.hud.set(this.boss.hp / 100, this.phase - 1);
    for (const p of this.players) { p.hud(); this.arrows.push(hud.arrow({ view: p.id, portrait: 'dragon_wild', tone: 'lava' })); }
  }
  private views(): void { this.ctx.engine.setViews(this.players.map((p) => p.cam.camera)); this.ctx.ui.hud.layout(this.n > 1 ? this.ctx.engine.views : null); }
  /** A word at the right moment, not more often than needed. */
  private tip(k: Parameters<typeof s>[0], seconds = 1.6, always = false): void { if (!always && this.tips.has(k)) return; this.tips.add(k); this.ctx.ui.banner(s(k), { tone: 'gold', seconds }); }

  /** The first time she does something, one line says what to do about it. */
  private teach(): void { const k = LESSON[this.boss.move]; if (!k || this.tips.has(k) || this.diff > 3) return; this.tips.add(k); this.ctx.ui.toast(s(k), { tone: 'info' }); }

  // ---- Entrance: a shadow over the clouds, a landing, a roar ----
  start(): void {
    const { ctx, boss } = this; ctx.audio.music('boss'); ctx.audio.intensity(0.35); this.loops.push(ctx.audio.loop('wind_loop', { volume: 0.5 }), ctx.audio.loop('lava_loop', { volume: 0.5 })); this.widgets();
    boss.run(this.arrive(), 'arrive'); const p = this.players[0].pos;
    this.cine.play([
      { t: 2.7, from: new THREE.Vector3(-3.2, 1.4, -17.5), to: new THREE.Vector3(-2.2, 1.8, -16.6), look: () => _a.copy(p).setY(2.2).lerp(boss.chest, 0.32), fov: 58 },
      { t: 2.1, from: new THREE.Vector3(9, 2.4, -9), to: new THREE.Vector3(8.4, 2.1, -7.6), look: () => _a.copy(boss.chest), fov: 56, fovTo: 50 },
      { t: 2.7, from: () => _b.set(-1.6, 2.0, -5.6), to: () => _b.set(-1.2, 1.7, -4.2), look: () => _a.copy(boss.head), fov: 52, fovTo: 46, enter: () => { ctx.ui.hud.show(false); ctx.ui.banner(s('iskra'), { sub: s('bossSub'), tone: 'lava', seconds: 2.4 }); } }],
    () => { boss.pos.set(0, 0, 6); boss.yaw = Math.PI; boss.air = false; boss.roll = 0; this.begin(this.bots.length ? clamp(Number(this.setup.from ?? 1), 1, 3) : 1); });
  }
  private *arrive(): Generator<void, void, void> {
    const b = this.boss; b.air = true; b.base('glide'); b.pos.set(-26, 25, 70); b.dir.set(0.3, -0.12, -1).normalize(); b.speed = 34; this.shadow.visible = true; let w = false;
    for (let u = 0; u < 2.7; u += 1 / 60) { const k = u / 2.7; b.fly(16, 13.5, -60, 40, 3); if (!w && k > 0.42) { w = true; b.emit('wing', b.pos); this.ctx.engine.shake(0.5, 0.8); this.ctx.audio.sfx('whoosh', { at: b.pos, volume: 1, pitch: 0.5 }); for (const p of this.players) this.ctx.fx.burst('land', p.pos, { scale: 2 }); } yield; }
    b.pos.set(20, 24, 30); b.dir.set(-0.5, -0.5, -0.7).normalize(); for (let u = 0; u < 0.85; u += 1 / 60) { b.fly(0, 4, 6, 28, 4); yield; }
    b.dragon.play('land'); const f = b.pos.clone(); yield* b.wait(0.75, (k) => { b.pos.set(f.x * (1 - k), f.y * (1 - k) * (1 - k * 0.3), f.z + (6 - f.z) * k); b.dir.set(-f.x, 0, 6 - f.z).normalize(); b.speed = 10 * (1 - k); }); b.pos.set(0, 0, 6); b.air = false; b.speed = 0; b.yaw = Math.PI; this.shadow.visible = false; b.dir.set(0, 0, -1);
    yield* b.wait(0.75); yield* b.roar(false);
  }

  /** Start a phase: from the beginning of the fight, after a phase was won, or again after a loss. */
  private begin(p: number, again = false): void {
    const { ctx, boss, arena } = this; this.phase = p; this.state = 'fight'; this.cine.on = false; this.views(); boss.phase = p; boss.floor = LIMIT[p]; boss.hp = again ? Math.min(LIMIT[p - 1], boss.hp + (LIMIT[p - 1] - boss.hp) * [0.25, 0.25, 0.4, 0.5, 0.5, 0.5][this.diff]) : LIMIT[p - 1]; boss.chill = 0; boss.ridden = false; boss.roll = 0; this.ride = null; this.windOn = 0; this.marks.clear(); this.shots.clear(); this.spikes.reset(); this.sinkIn = 6; this.rainIn = 3; this.phaseAt = this.time; this.mood(p);
    arena.setPhase(p, again); arena.setShards(p === 2); this.hud?.set(boss.hp / 100, p - 1); ctx.audio.intensity(p === 1 ? 0.5 : 0.75);
    if (again) this.players.forEach((q, i) => { arena.refuge(this.n > 1 ? (i ? 2 : -2) : 0, -11, _a); q.revive(_a, q.max, 0); q.hero.character.anim.release(0); if (boss.air !== (p === 2) || p !== 2) { boss.pos.set(0, 0, 5); boss.yaw = Math.PI; } });
    else if (p > 1) for (const q of this.players) { if (q.mode === 'down') { arena.refuge(q.pos.x, q.pos.z, _a); q.revive(_a); } q.heal(2); }
    this.players.forEach((q) => q.cam.snap(q.motor, boss.pos)); if (p !== 2) { boss.air = false; boss.pos.y = 0; boss.base('stand'); if (Math.hypot(boss.pos.x, boss.pos.z) > 10) boss.pos.set(0, 0, 5); }
    boss.patience = again ? 1.4 : 3.4; boss.run(p === 1 ? boss.ground() : p === 2 ? boss.sky() : boss.desperate(), 'phase'); ctx.ui.banner(s(`p${p}` as 'p1'), { sub: s(`p${p}s` as 'p1s'), tone: p === 2 ? 'ice' : 'lava', seconds: 2.8 }); ctx.audio.sfx('go');
  }
  /** Won a phase: the mountain answers. */
  private shift(): void {
    const { ctx, boss } = this; this.log[`p${this.phase}`] = +(this.time - this.phaseAt).toFixed(1); this.marks.clear(); this.shots.clear(); if (this.ride) this.dismount(false); this.windOn = 0;
    if (this.phase === 3) { this.state = 'rescue'; this.hud?.remove(); this.hud = null; for (const a of this.arrows) a.hide(); ctx.ui.prompt(null, 0); if (this.n > 1) ctx.ui.prompt(null, 1); this.players.forEach((p) => { if (p.mode !== 'play') { this.arena.refuge(4, 0, _a); p.revive(_a); } }); this.rescue = new Rescue(ctx, this.arena, boss, this.players, this.marks, this.cine, this.chain, [0.15, 0.15, 0.135, 0.12, 0.11, 0.1][this.diff]); this.rescue.onDone = () => this.finish(); this.rescue.begin(); return; }
    this.state = 'shift'; const next = this.phase + 1; boss.air = false; boss.pos.y = 0; boss.run(this.answer(next), 'shift'); ctx.engine.slowmo(0.35, 0.5);
    this.cine.from(this.players[0].cam.camera); this.cine.play([
      { t: 2.2, from: () => _b.set(boss.pos.x * 0.4 - 9, 3.6, boss.pos.z * 0.4 - 12), look: () => _a.copy(boss.head), fov: 52, blend: 0.7 },
      { t: next === 2 ? 2.4 : 2.8, from: new THREE.Vector3(20, 16, -30), to: new THREE.Vector3(24, 20, -34), look: new THREE.Vector3(0, 1, 0), fov: 54, enter: () => { this.mood(next); ctx.engine.post.pulse({ flash: 0.7, color: next === 3 ? '#ff7a30' : '#ffe0c0' }, 0.5); this.arena.setPhase(next); ctx.audio.sfx('explosion', { pitch: 0.5 }); ctx.engine.shake(1, 1.6); if (next === 3) for (let i = 0; i < 5; i++) { _a.set(Math.sin(i * 1.3) * 34, 2, Math.cos(i * 1.3) * 34); ctx.fx.burst('explosion', _a, { scale: 2.4 }); } } }],
    () => this.begin(next));
  }
  private *answer(next: number): Generator<void, void, void> { const b = this.boss; b.base('stand'); yield* b.wait(0.3); yield* b.roar(false); if (next === 2) { b.dragon.play('takeoff'); yield* b.wait(0.42); b.air = true; b.dir.set(Math.sin(b.yaw), 0.6, Math.cos(b.yaw)).normalize(); yield* b.wait(1.4, (k) => { b.pos.y = k * 10; }); } }

  private iceHit(at: THREE.Vector3, by: number): void {
    const { ctx, boss } = this; ctx.fx.burst('ice', at, { scale: 1.6 }); ctx.audio.sfx('freeze', { at, pitch: 1.1 + boss.chill * 0.12 }); ctx.engine.hitStop(0.05); boss.damage((boss.air ? 1.7 : 0.55) * this.tune.soft, at, null); if (this.phase === 2 && boss.air && !boss.ridden && boss.chill < 3) { boss.chill++; if (boss.move !== 'iced') boss.act('hurt'); } const p = this.players[by]; if (p) { _a.copy(at).project(p.cam.camera); if (_a.z < 1) ctx.ui.hud.damage(_a.x, _a.y, boss.air ? `${boss.chill}/3` : 5, 'ice', p.id); }
  }
  private readonly aimAt = (): THREE.Vector3 => this.boss.chest;

  // ---- One step ----
  fixedUpdate(dt: number): void {
    const { ctx, boss, arena, players } = this; players.forEach((p, i) => { if (this.bots[i]) this.bots[i].think(dt); else if (!this.cine.on) readPad(ctx, p.id, p.pad); });
    if (this.cine.on) { if (this.bots.length && this.setup.skip) this.cine.end(); this.cine.step(dt); }
    arena.step(dt); this.combat.step(dt); boss.step(dt); this.shots.step(dt);
    const fighting = this.state === 'fight'; if (fighting) this.time += dt; if (this.rescue) { this.rescue.step(dt); if (this.state === 'over') return; }
    boss.lookAt(this.look());
    for (const p of players) {
      if (this.cine.on || this.rescue) { p.pad.x = p.pad.y = 0; p.pad.jump = p.pad.dash = p.pad.attack = p.pad.attackHeld = false; } else if (fighting) this.interplay(p);
      if (fighting && p.up) this.push(p); p.step(dt, this.combat, !p.crystal);
      if (p.mode === 'play' && p.pos.y < arena.lava.heightAt(p.pos.x, p.pos.z) + 0.1) { arena.lava.splash(p.pos, 1); arena.refuge(p.pos.x, p.pos.z, _a); if (fighting) p.lava(_a); else p.fling(_a); }
      if (p.mode === 'down' && fighting) { p.back -= dt; if (this.n > 1 && players.some((q) => q !== p && q.up) && p.back <= 0) { arena.refuge(p.pos.x, p.pos.z, _a); p.revive(_a, Math.ceil(p.max / 2)); p.hero.character.anim.release(0.2); } }
    }
    if (players.length > 1) separate(this.motors);
    if (this.ride) { const r = this.ride; r.step(dt, () => this.rng.next()); if (r.done) this.dismount(r.done === 'won'); }
    if (!fighting) { if (this.state === 'lost' && (this.wait -= dt) <= 0) { this.retries++; this.begin(this.phase, true); } return; }
    this.draught(dt); this.wakes(dt); this.teach();
    this.hud?.set(boss.hp / 100, this.phase - 1);
    if (boss.hp <= boss.floor + 0.01 && !this.ride && boss.move !== 'crash') { if (players.some((p) => p.mode !== 'down')) { this.shift(); return; } }
    if (players.every((p) => p.mode === 'down')) { this.state = 'lost'; this.wait = 2.6; this.log.falls = (this.log.falls ?? 0) + 1; this.log[`lost${this.phase}`] = (this.log[`lost${this.phase}`] ?? 0) + 1; boss.run(this.gloat(), 'gloat'); this.marks.clear(); this.shots.clear(); ctx.ui.banner(s('again'), { sub: s('againS'), tone: 'ice', seconds: 2.4 }); ctx.engine.slowmo(0.4, 0.8); ctx.engine.post.pulse({ vignette: 0.9, color: '#200808' }, 2.6); }
  }
  private *gloat(): Generator<void, void, void> { const b = this.boss; if (b.air) { for (;;) { b.base('fly'); yield* b.circle(5); } } b.base('stand'); yield* b.roar(false); }
  private readonly lookV = new THREE.Vector3();
  private look(): THREE.Vector3 | null { if (this.rescue) { const p = this.players[0].pos; return this.lookV.copy(p).setY(p.y + 1.6); } const b = this.boss; if (b.ridden) return null; let best: Climber | null = null, d = 1e9; for (const p of this.players) { const q = p.pos.distanceToSquared(b.pos); if (q < d && p.mode !== 'down') { d = q; best = p; } } return best ? this.lookV.copy(best.pos).setY(best.pos.y + 1.4) : null; }
  /** Nobody stands inside a dragon. */
  private push(p: Climber): void { if (this.boss.air) return; for (const i of [2, 3]) { const q = this.boss.dragon.hitSpheres[i].position, dx = p.pos.x - q.x, dz = p.pos.z - q.z, d = Math.hypot(dx, dz) || 1, r = 2.5; if (d < r && p.pos.y < q.y + 1.5) { const f = (r - d) * 9; p.motor.push.x += (dx / d) * f; p.motor.push.z += (dz / d) * f; } } }

  /** Crystals, crossbows, the jump onto her back. */
  private swings = [0, 0];
  private interplay(p: Climber): void {
    const { ctx, boss, arena } = this; let hint: string | null = null; this.tipT[p.id] = Math.max(0, this.tipT[p.id] - 1 / 60);
    if (p.mode === 'play') {
      if (!p.crystal && this.phase !== 1) for (const c of arena.shards) if (c.on && Math.hypot(c.x - p.pos.x, c.z - p.pos.z) < 1.9 && Math.abs(p.pos.y - c.y) < 2) { c.on = false; c.wait = 5; p.crystal = true; ctx.audio.sfx('crystal', { at: p.pos }); ctx.fx.burst('crystal', _a.set(c.x, c.y + 1, c.z), { color: '#8fe4ff' }); this.held(p, true); break; }
      let bal = null as (typeof arena.ballistas)[number] | null; for (const b of arena.ballistas) if (b.tile.state === 'up' && Math.hypot(b.x - p.pos.x, b.z - p.pos.z) < 3.3 && p.pos.y > -1) bal = b;
      const target = !boss.ridden;
      if (p.crystal) { hint = target ? s('throwIt', { k: key(ctx, p.id, 'attack') }) : null; if (p.pad.attack && target) { p.crystal = false; this.held(p, false); p.pad.attack = false; _a.copy(p.pos).setY(p.pos.y + 2); p.hero.character.anim.once('Throw', { arms: true, seconds: 0.45, from: 0.25 }); p.motor.yaw = Math.atan2(boss.pos.x - p.pos.x, boss.pos.z - p.pos.z); this.shots.throwAt(_a, this.aimAt, p.id, 55, 0.9); ctx.audio.sfx('whoosh', { at: p.pos, pitch: 1.3 }); } }
      else if (bal && target) { bal.aim = this.aimYaw(bal); hint = bal.ready >= 1 ? s('shoot', { k: key(ctx, p.id, 'use') }) : null; if (bal.ready >= 1 && (p.pad.use || p.pad.attack)) { p.pad.attack = false; bal.ready = 0; bal.head.getWorldPosition(_a); this.shots.throwAt(_a, this.aimAt, p.id, 85, 1.35); ctx.audio.sfx('swing_heavy', { at: p.pos, pitch: 0.8 }); ctx.audio.sfx('item_use', { at: p.pos }); ctx.engine.shake(0.4); ctx.fx.burst('ice', _a, { count: 8 }); } }
      if (boss.rideable) { hint = s('wind'); this.spikes.at[1].getWorldPosition(_b); if (_b.distanceTo(p.pos) < 4.6 && p.pos.y > _b.y - 3.6 && !p.motor.grounded) { this.mount(p); return; } }
      if (p.pad.attack) this.swings[p.id]++; if (!hint && this.swings[p.id] < 4 && !boss.air && Math.hypot(boss.pos.x - p.pos.x, boss.pos.z - p.pos.z) < 11) hint = s('hitKey', { k: key(ctx, p.id, 'attack') }); // until the hand knows the button
    } else if (p.mode === 'ride' && this.ride) { const r = this.ride; hint = r.roll === 'warn' || r.roll === 'roll' ? s('holdOn', { k: key(ctx, p.id, 'jump') }) : Math.abs(r.lean) > 0.55 ? s('balance') : s('spike', { k: key(ctx, p.id, 'attack') }); }
    else if (p.mode === 'down' && this.n > 1) hint = s('mate', { n: Math.max(0, Math.ceil(p.back)) });
    ctx.ui.prompt(hint, p.id);
  }
  private aimYaw(b: { x: number; z: number; aim: number; yaw: number; tilt: number }): number { const c = this.boss.chest, dx = c.x - b.x, dz = c.z - b.z; b.tilt = -clamp(Math.atan2(c.y - 2, Math.hypot(dx, dz)), -0.1, 1); let a = Math.atan2(dx, dz); while (a - b.yaw > Math.PI) a -= Math.PI * 2; while (a - b.yaw < -Math.PI) a += Math.PI * 2; return a; }
  private iceHeld: THREE.Object3D[] = [];
  private held(p: Climber, on: boolean): void { let o = this.iceHeld[p.id]; if (!o) { o = this.iceHeld[p.id] = new THREE.Mesh(this.arena.boltGeo, this.arena.iceMat); o.scale.set(0.45, 0.45, 0.8); o.rotation.x = -Math.PI / 2; o.position.y = 3.1; p.hero.character.root.add(o); } o.visible = on; }

  // ---- On her back ----
  private mount(p: Climber): void {
    const { ctx, boss } = this; this.rides++; boss.run(boss.carry(), 'carry'); this.ride = new BackRide(ctx, p, boss, this.spikes); this.ride.onPop = (n) => { boss.damage(3, boss.chest, null); void n; }; this.windOn = 0; if (p.crystal) { p.crystal = false; this.held(p, false); }
    ctx.ui.banner(s('onBack'), { sub: s('onBackS'), tone: 'gold', seconds: 2.6 }); ctx.audio.sfx('crowd_cheer', { volume: 0.7 }); ctx.audio.intensity(1); ctx.engine.slowmo(0.4, 0.6); ctx.engine.post.pulse({ flash: 0.35, chroma: 0.5 }, 0.5);
  }
  private dismount(won: boolean): void {
    const r = this.ride!, p = r.who, { ctx, boss, arena } = this; this.ride = null; r.leave(); if (won) { boss.run(boss.crash(), 'crash'); ctx.ui.banner(s('spikesDone'), { tone: 'gold', seconds: 1.8 }); } else if (boss.ridden) { boss.thrownOff(); ctx.ui.banner(s('thrown'), { tone: 'ice', seconds: 1.8 }); }
    const l = Math.hypot(boss.pos.x, boss.pos.z) || 1; arena.refuge((-boss.pos.x / l) * 11, (-boss.pos.z / l) * 11, _c); p.motor.pos.copy(p.motor.prev); p.fling(_c, 1.7, 4); p.cam.snap(p.motor, boss.pos); p.safe = 3; ctx.audio.intensity(0.75);
  }
  /** Warm air from the crater: a lift for a hero. */
  private draught(dt: number): void {
    const on = this.windOn > 0 && this.boss.rideable; for (const e of this.wind) e.active = on; if (!on) return; if ((this.quake -= dt) <= 0) { this.quake = 0.45; this.ctx.fx.ring(_a.set(0, 0.2, 0), { from: 3.4, to: 1.2, life: 0.9, color: '#ffdba0', glow: 0.9 }); }
    for (const p of this.players) { if (!p.up) continue; const r = Math.hypot(p.pos.x, p.pos.z); if (r > 3.8 || p.pos.y > 15) continue; const m = p.motor; if (m.grounded) m.bounce(14); m.vel.y = damp(m.vel.y, 15, 5, dt); this.spikes.at[1].getWorldPosition(_a); if (p.pos.y > 4) { m.vel.x = damp(m.vel.x, (_a.x - p.pos.x) * 2.4, 5, dt); m.vel.z = damp(m.vel.z, (_a.z - p.pos.z) * 2.4, 5, dt); } }
  }
  /** Phase three: slabs go under one after another, stones fall from the sky. */
  private wakes(dt: number): void {
    if (this.phase !== 3) return; const { arena, rng, tune } = this;
    if ((this.sinkIn -= dt) <= 0) { this.sinkIn = 9.5 - this.diff * 0.9; const inner = arena.tiles.filter((t) => t.ring === 1); if (inner.filter((t) => t.state !== 'up').length < (this.diff > 3 ? 2 : 1)) { const t = rng.pick(inner.filter((q) => q.state === 'up')); arena.sink(t, 2.4 - this.diff * 0.12, 6); this.ctx.audio.sfx('crumble', { at: _a.set(t.x, 0, t.z) }); } }
    if ((this.rainIn -= dt) <= 0) { this.rainIn = 3.6 - this.diff * 0.42; const p = rng.pick(this.players); _b.set(p.pos.x + rng.range(-5, 5), 0, p.pos.z + rng.range(-5, 5)); const r = Math.hypot(_b.x, _b.z); if (r > 14) _b.multiplyScalar(14 / r); _b.y = arena.floorAt(_b.x, _b.z); _a.set(_b.x * 2.4, 34, _b.z * 2.4 + 14); this.shots.lob(_a, _b, 1.7 / tune.tempo, 2.3, 0.7, 2); }
  }

  // ---- One picture ----
  update(dt: number, alpha: number): void {
    const { ctx, boss, players, arena } = this; boss.draw(dt, alpha); this.spikes.update(dt); if (this.rescue && (this.rescue.state === 'tame' || this.rescue.state === 'fly' || this.rescue.state === 'done' || this.rescue.state === 'up')) this.spikes.k.fill(0);
    if (this.shadow.visible) { this.shadow.position.set(boss.pos.x + 3, 0.12, boss.pos.z - 2); this.shadow.scale.set(22, 1, 14); (this.shadow.material as THREE.MeshBasicMaterial).opacity = Math.hypot(boss.pos.x, boss.pos.z) < 40 ? 0.55 : 0; }
    for (const p of players) {
      if (this.ride?.who === p) { this.ride.draw(dt); continue; } if (this.rescue?.riding) continue; p.draw(dt, alpha); if (this.cine.on || this.rescue) continue;
      p.cam.weight = p.mode === 'down' ? 0.4 : boss.ridden ? 0.55 : 1; p.cam.update(dt, alpha, p.motor, this.bots.length ? null : ctx.input.player(p.id), boss.chest, 6);
    }
    this.rescue?.draw(dt); this.cine.draw(dt); this.shots.draw(dt, alpha); this.marks.draw(dt); arena.draw(dt, this.cine.on || this.rescue ? null : players);
    if (!this.cine.on && !this.rescue) for (const p of players) { const c = this.ride?.who === p ? null : p.cam.camera, a = this.arrows[p.id]; if (!a) continue; if (!c) { a.hide(); continue; } _a.copy(boss.chest).project(c); a.at(_a.x, _a.y, _a.z > 1); }
    const near = players[0].hero.character.root.position; this.mid.copy(near); if (boss.pos.y < 14 && !boss.ridden) this.mid.lerp(boss.pos, 0.5); if (this.ride) this.mid.copy(boss.pos); ctx.fx.followShadow(this.mid, this.ride ? 22 : 26);
  }
  private finish(): void {
    if (this.finished) return; this.finished = true; this.state = 'over'; const { ctx } = this, data = ctx.save.data, first = !data.flags.dragon, lost = this.players.reduce((n, p) => n + p.lost, 0), ms = Math.round(this.time * 1000), good = clamp(1 - this.retries * 0.3 - lost * 0.03); data.flags.dragon = true; data.flags.dragonWins = Number(data.flags.dragonWins ?? 0) + 1; ctx.save.commit();
    ctx.finish({ mode: 'dragon', setup: this.setup, won: true, title: s('winTitle'), subtitle: s('winSub'), coins: reward(this.diff, good, !first), stars: this.retries === 0 ? (lost <= 4 ? 3 : 2) : this.retries < 3 ? 2 : 1,
      rows: [{ label: s('rTime'), value: clock(ms) }, { label: s('rHearts'), value: String(lost) }, { label: s('rRides'), value: String(this.rides) }, ...(this.retries ? [{ label: s('rFalls'), value: String(this.retries) }] : [])], record: { board: 'dragon.hunt', value: ms, better: 'low', format: 'time' }, next: { label: s('toFly'), mode: 'dragon', setup: { variant: 'fly', players: this.n } } });
  }
  debugState(): Record<string, unknown> { const b = this.boss; return { state: this.state, phase: this.phase, hp: +b.hp.toFixed(1), t: +this.time.toFixed(1), move: b.move, chill: b.chill, ride: this.ride ? { i: this.ride.i, lean: +this.ride.lean.toFixed(2), roll: this.ride.roll } : null, boss: b.pos.toArray().map((v) => +v.toFixed(1)), players: this.players.map((p) => ({ p: p.pos.toArray().map((v) => +v.toFixed(1)), h: p.hearts, m: p.mode })), log: this.log, retries: this.retries, rides: this.rides, hits: this.hits, rescue: this.rescue ? { s: this.rescue.state, pull: +this.rescue.pull.toFixed(2) } : null, cine: this.cine.on }; }
  /** For screenshots: jump to a moment. */
  debugJump(what: string): void { if (/^p\d$/.test(what)) { this.cine.end(); this.begin(Number(what[1])); } else if (what === 'end') { this.cine.end(); this.begin(3); this.boss.hp = 0.001; this.boss.damage(1, this.boss.chest, null); } else { const g = (this.boss as unknown as Record<string, () => Generator<void, void, void>>)[what]; if (g) this.boss.run(g.call(this.boss), what); } }
  dispose(): void { this.arena.dispose(); this.unLang?.(); for (const l of this.loops) l.stop(0); this.boss.dispose(); for (const p of this.players) p.dispose(); }
}
const UP = new THREE.Vector3(0, 1, 0);
let dot: THREE.Texture | null = null;
function softDot(): THREE.Texture { if (dot) return dot; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return (dot = new THREE.CanvasTexture(c)); }
