// One round in the block world: the rules every variant shares. A level adds its own script on top (levels/*.ts).
// Nothing here draws; pictures, sounds and words go through ctx, which is a stand-in in the tests.
import * as THREE from 'three';
import type { Ctx, ModeSetup, SkillLevel } from '../../core/types';
import type { IconName } from '../../ui/icons';
import type { SfxName } from '../../core/audio';
import type { EnvPreset } from '../../fx/sky';
import type { BurstOptions } from '../../fx/fx';
import { Rng, clamp } from '../../core/math';
import { separate, type CharacterMotor } from '../../game/motor';
import { Combat } from '../../game/combat';
import { B, SOLID, FALLS, type VoxelWorld } from '../../voxel';
import { Tide } from './tide';
import { Miner } from './miner';
import { Folk, type FolkOptions } from './folk';
import { Raider } from './raiders';
import { makeBody } from './body';
import { BOOM, ICE, LAVA, METEOR, SNOWBALL, isBlock, type Slot } from './items';
import { s, type Key } from './strings';
import { Pilot, type Script } from './pilot';
import type { Level, Result } from './levels/level';

export interface Rules { digSpeed: number; pickAny: boolean; /** Hearts can be lost. */ danger: boolean; /** Blocks dug go into the hand: [] = all are endless anyway. */ ores: boolean }
interface Shot { kind: number; p: THREE.Vector3; q: THREE.Vector3; v: THREE.Vector3; t: number; on: boolean; by: Miner | null }
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), OPT: BurstOptions = {}, _toss = new THREE.Vector3(), SFX = { at: undefined as THREE.Vector3 | undefined, volume: 1, pitch: 1 };

export class Game {
  readonly miners: Miner[] = []; readonly folk: Folk[] = []; readonly raiders: Raider[] = []; readonly combat: Combat; readonly tide: Tide; readonly rng: Rng;
  readonly rules: Rules = { digSpeed: 1, pickAny: false, danger: true, ores: true };
  time = 0; coins = 0; gems = 0; /** Hearts were emptied: costs the tidy crystal. */ respawns = 0; hudDirty = true; raidDig = 1; over: Result | null = null; level!: Level; difficulty: SkillLevel = 3;
  /** Another sky while the game runs. */
  setEnv: ((e: EnvPreset) => void) | null = null;
  /** The one line that says what to do, and where. */
  goalKey: Key | null = null; goalVars: Record<string, string | number> | undefined; readonly goalAt = new THREE.Vector3(); goalOn = false; goalId = 0;
  /** A clock that is not the tide's. */
  clock: { key: Key; left: number } | null = null;
  /** Something that must survive, as a bar. */
  bar: { key: Key; value: number; max: number; icon: IconName; tone?: 'lava' | 'gold' | 'good' } | null = null;
  /** Things to pick up by touching. */
  readonly gemsAt: { p: THREE.Vector3; on: boolean; kind: 'crystal' | 'heart' | 'crate' }[] = []; onPick: ((m: Miner, i: number) => void) | null = null;
  /** Computer players with the hands of a person. */
  readonly rivals: { m: Miner; pilot: Pilot; out: boolean; away: number }[] = [];
  /** Dug blocks go into the hand instead of being endless. */
  collect = 0; onMeteor: ((p: THREE.Vector3) => boolean) | null = null;
  /** Protected cells: [x0,y0,z0,x1,y1,z1]. */
  readonly keep: number[][] = [];
  readonly shots: Shot[] = [];
  onBurn: ((m: Miner) => void) | null = null; onHome: ((f: Folk) => void) | null = null; onLost: ((f: Folk) => void) | null = null; onRaid: ((r: Raider) => boolean) | null = null; onEscape: ((r: Raider) => void) | null = null;
  onBroken: ((m: Miner | null, x: number, y: number, z: number, id: number) => void) | null = null; onPlaced: ((m: Miner, x: number, y: number, z: number, id: number) => void) | null = null; onGift: ((m: Miner, x: number, y: number, z: number) => void) | null = null; onItem: ((m: Miner, id: number) => boolean) | null = null;
  private readonly motors: CharacterMotor[] = []; private budget = 1; private steam = 0; private burnSfx = 0;

  constructor(readonly ctx: Ctx, readonly world: VoxelWorld, readonly setup: ModeSetup, seed: number) {
    this.rng = new Rng(seed); this.combat = new Combat(ctx); this.tide = new Tide(world); this.difficulty = clamp(Number(setup.difficulty ?? 3), 1, 5) as SkillLevel;
    for (let i = 0; i < 24; i++) this.shots.push({ kind: 0, p: new THREE.Vector3(), q: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, on: false, by: null });
    this.tide.onWarn = () => { this.siren(3); ctx.ui.banner(s('tideSoon'), { sub: s('tideSoonSub'), tone: 'lava', seconds: 2.6 }); };
    this.tide.onRise = () => { this.sfx('giant_slam', null, 0.6, 0.7); ctx.engine.shake(0.45); };
    world.on.onExplode = (x, y, z, r) => { _v.set(x, y, z); OPT.scale = r / 4.2; ctx.fx.burst('explosion', _v, OPT); OPT.scale = undefined; this.sfx('explosion', _v, Math.min(1, 0.55 + r * 0.1)); this.blast(_v, r); };
    world.on.onLava = (what, x, y, z) => this.lavaEvent(what, x, y, z);
    world.on.onLand = (id, x, y, z) => { this.sfx('place_block', _v.set(x, y, z), 0.5, 0.8); };
  }

  text(k: Key, v?: Record<string, string | number>): string { return s(k, v); }
  // ---- words and noises --------------------------------------------------------------------------------------------
  sfx(name: SfxName, at: THREE.Vector3 | null, volume = 1, pitch = 1): void { if (at) { SFX.at = at; SFX.volume = volume; SFX.pitch = pitch; this.ctx.audio.sfx(name, SFX); } else { SFX.at = undefined; SFX.volume = volume; SFX.pitch = pitch; this.ctx.audio.sfx(name, SFX); } }
  say(name: string, text: string, portrait?: string): void { this.ctx.ui.say(name, text, portrait ? { portrait } : {}); }
  goal(key: Key | null, at?: THREE.Vector3Like | null, vars?: Record<string, string | number>): void { if (key !== this.goalKey) this.goalId++; this.goalKey = key; this.goalVars = vars; this.goalOn = !!at; if (at) this.goalAt.copy(at as THREE.Vector3); }
  private sirens = 0; private sirenT = 0;
  siren(n: number): void { this.sirens = n; this.sirenT = 0; }

  // ---- people ------------------------------------------------------------------------------------------------------
  addMiner(m: Miner): void { this.miners.push(m); this.motors.push(m.motor.asMotor); }
  addFolk(o: FolkOptions): Folk { const f = new Folk(this, makeBody(this.ctx, { hero: o.hero, scale: o.scale ?? 0.82, decorations: FOLK_HATS[this.folk.length % FOLK_HATS.length] }), o, this.folk.length); this.folk.push(f); this.motors.push(f.motor.asMotor); return f; }
  addRival(o: { skin: string; name: string; at: THREE.Vector3Like; slots: Slot[] }, script: Script): Miner {
    const m = new Miner(this, makeBody(this.ctx, { skin: o.skin }), o.at, 10 + this.rivals.length); m.name = o.name; m.slots = o.slots; const r = { m, pilot: new Pilot(this, script, m), out: false, away: 0 }; this.rivals.push(r); this.motors.push(m.motor.asMotor);
    m.onOut = () => { r.out = true; m.motor.state = 'off'; m.body.pose = 'Jump_Idle'; this.ctx.fx.burst('lava_splash', m.motor.pos); this.sfx('splash_lava', m.motor.pos, 0.8); this.sfx('double_jump', m.motor.pos); }; return m;
  }
  /** A pool of skeletons, hidden until they are called. */
  addRaiders(n: number): void {
    for (let i = 0; i < n; i++) { const b = makeBody(this.ctx, { hero: i % 3 === 2 ? 'skeleton_warrior' : 'skeleton_minion', scale: i % 3 === 2 ? 1 : 0.88 }), r = new Raider(this, b, i); r.fighter = this.combat.add({ name: 'x', team: 9, motor: r.motor.asMotor, character: b, maxHp: 26 }); b.idle = 'Skeletons_Idle'; r.fighter.alive = false; b.visible = false; this.raiders.push(r); this.motors.push(r.motor.asMotor); }
  }
  motor(m: CharacterMotor): void { this.motors.push(m); }
  nearestMiner(p: THREE.Vector3): Miner | null { let best: Miner | null = null, d = Infinity; for (const m of this.miners) { const q = m.motor.pos.distanceToSquared(p); if (q < d) { d = q; best = m; } } return best; }
  /** One path search a step for everybody together. */
  pathBudget(): boolean { return this.budget-- > 0; }
  /** Is somebody standing in this cell? */
  bodyIn(x: number, y: number, z: number): boolean { for (const m of this.miners) if (m.motor.overlaps(x, y, z, 0.06)) return true; for (const f of this.folk) if (f.state !== 'lost' && f.motor.overlaps(x, y, z, 0.12)) return true; for (const r of this.rivals) if (!r.out && r.m.motor.overlaps(x, y, z, 0.06)) return true; return false; }

  // ---- blocks ------------------------------------------------------------------------------------------------------
  private kept(x: number, y: number, z: number): boolean { for (const k of this.keep) if (x >= k[0] && x <= k[3] && y >= k[1] && y <= k[4] && z >= k[2] && z <= k[5]) return true; return false; }
  canDig(x: number, y: number, z: number, id: number): boolean { return id !== B.bedrock && id !== B.water && !this.kept(x, y, z); }
  canPlace(x: number, y: number, z: number, _id: number): boolean { return y < this.world.grid.h - 1 && !this.kept(x, y, z); }
  breakBlock(m: Miner, x: number, y: number, z: number, id: number): void {
    const w = this.world; if (id === B.water) return; w.break(x, y, z, SOLID[id] ? 16 : 5); m.dug++; _v.set(x + 0.5, y + 0.5, z + 0.5); this.sfx('break_block', _v, SOLID[id] ? 0.8 : 0.35, SOLID[id] ? 1 : 1.5);
    if (this.collect && SOLID[id]) { const q = m.slots.find((e) => e.id === this.collect); if (q) { q.n++; this.hudDirty = true; } }
    if (this.rules.ores && m.index < 10) {
      if (id === B.gold_ore || id === B.gold_block) { this.coins += id === B.gold_block ? 6 : 3; this.gem(_v, false); } else if (id === B.crystal_ore || id === B.crystal) { this.coins += 4; this.gems++; this.gem(_v, true); }
      else if (id === B.gift) { this.gift(m, x, y, z); }
    }
    if (SOLID[id]) w.cubes.drop(id, x, y, z, 0, 3.4, 0); this.onBroken?.(m, x, y, z, id);
  }
  private gem(at: THREE.Vector3, big: boolean): void { this.ctx.fx.burst(big ? 'crystal' : 'coin', at); this.sfx(big ? 'crystal' : 'coin', at, 0.9); this.hudDirty = true; }
  gift(m: Miner, x: number, y: number, z: number): void { _v.set(x + 0.5, y + 0.5, z + 0.5); this.ctx.fx.burst('confetti', _v); this.sfx('chest', _v, 0.9); if (this.onGift) this.onGift(m, x, y, z); else { this.coins += 8; this.ctx.ui.toast(s('giftCoins', { n: 8 }), { icon: 'gift', tone: 'good' }); } this.hudDirty = true; }
  placed(m: Miner, x: number, y: number, z: number, id: number): void { _v.set(x + 0.5, y + 0.5, z + 0.5); this.sfx('place_block', _v, 0.8, FALLS[id] ? 0.85 : 1); if (Number.isFinite(m.slot?.n)) this.hudDirty = true; this.onPlaced?.(m, x, y, z, id); }

  // ---- things in the hand ------------------------------------------------------------------------------------------
  private ouch = -99;
  useItem(m: Miner, item: Slot): void {
    if (this.onItem?.(m, item.id)) { this.hudDirty = true; return; }
    if (item.id === BOOM) { if (this.detonate()) this.sfx('ui_click', null); else this.sfx('ui_denied', null, 0.6); m.swing(0.3); return; }
    if (item.n <= 0) return;
    if (item.id === LAVA) { const h = m.hit; if (!m.aiming) return; const x = h.x + h.nx, y = h.y + h.ny, z = h.z + h.nz; this.world.pour(x, y, z, 24, 14); item.n--; this.sfx('lava_bubble', m.motor.pos, 1); this.sfx('splash_lava', m.motor.pos, 0.4, 1.3); this.ctx.fx.burst('lava_pop', _v.set(x + 0.5, y + 0.5, z + 0.5)); }
    else if (item.id === ICE || item.id === SNOWBALL) { this.throwOne(m, item.id); item.n--; }
    m.swing(0.3); this.hudDirty = true;
  }
  /** A throw at a known place: for the computer. */
  toss(m: Miner, kind: number, at: THREE.Vector3): void { _toss.copy(at).setY(at.y + 1.2); this.throwOne(m, kind, _toss); m.swing(0.3); }
  private throwOne(m: Miner, kind: number, at?: THREE.Vector3): void {
    const b = this.shots.find((q) => !q.on); if (!b) return; const { motor } = m; b.on = true; b.kind = kind; b.t = 4; b.by = m; b.p.set(motor.pos.x + m.look.x * 0.7, motor.pos.y + 1.7, motor.pos.z + m.look.z * 0.7); b.q.copy(b.p);
    // Fly to where the crosshair points: a flat arc, a little lift.
    if (m.assist && !at) _v.set(Math.sin(motor.yaw), 0.25, Math.cos(motor.yaw)).multiplyScalar(17); else { if (at) _w.copy(at); else this.aimPoint(m, _w); _v.copy(_w).sub(b.p); const d = Math.max(2, Math.hypot(_v.x, _v.z)), sp = clamp(d * 1.35, 12, 30), t = d / sp; _v.set(_v.x / t, _v.y / t + 0.5 * 24 * t, _v.z / t); }
    b.v.copy(_v); this.sfx('whoosh', motor.pos, 0.7); m.body.anim.once('Throw', { arms: true, seconds: 0.4 });
  }
  /** A burning rock from the sky. `t`: seconds of flight. */
  meteor(from: THREE.Vector3Like, to: THREE.Vector3Like, t = 2.4): void {
    const b = this.shots.find((q) => !q.on); if (!b) return; b.on = true; b.kind = METEOR; b.t = t + 3; b.by = null; b.p.copy(from as THREE.Vector3); b.q.copy(b.p); b.v.set((to.x - from.x) / t, (to.y - from.y) / t + 12 * t, (to.z - from.z) / t);
    _v.set(to.x, to.y + 0.15, to.z); this.ctx.fx.ring(_v, WARN); if (this.distToMiner(_v) < 30) this.sfx('whoosh', _v, 0.6, 0.6);
  }
  /** The point under the crosshair: a block, the lava, or far ahead. */
  aimPoint(m: Miner, out: THREE.Vector3): THREE.Vector3 {
    const e = m.eye, l = m.look, h = m.hit; let t = h.hit ? h.t : 34; for (let k = 1; k < t; k += 0.5) if (this.world.lavaDepth(e.x + l.x * k, e.y + l.y * k, e.z + l.z * k) > 0) { t = k; break; }
    return out.copy(e).addScaledVector(l, Math.min(t, 34));
  }
  /** Fixed step for shots: gravity 24. */
  detonate(): boolean {
    const w = this.world, g = w.grid; let n = 0; for (let i = 0; i < g.blocks.length; i++) if (g.blocks[i] === B.tnt) { const x = i % g.w, z = ((i / g.w) | 0) % g.d, y = (i / g.sy) | 0; w.igniteTnt(x, y, z, 1.1 + n * 0.07, 4.4); n++; if (n > 60) break; }
    return n > 0;
  }
  /** Lava becomes stone, bodies get cold feet: a disc of obsidian with a rim of ice. */
  freeze(p: THREE.Vector3, r: number): number {
    const w = this.world, R = Math.ceil(r), cx = Math.floor(p.x), cy = Math.floor(p.y), cz = Math.floor(p.z); let n = 0;
    for (let z = cz - R; z <= cz + R; z++) for (let x = cx - R; x <= cx + R; x++) { const d = Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z); if (d > r) continue; for (let y = cy + 2; y >= cy - 3; y--) if (w.lavaAt(x, y, z) && !SOLID[w.get(x, y, z)] && !w.lavaAt(x, y + 1, z)) { if (w.set(x, y, z, B.obsidian, true)) n++; if (d < r * 0.6) w.set(x, y - 1, z, B.obsidian, true); break; } }
    this.ctx.fx.burst('ice', p); this.ctx.fx.burst('snow_puff', p); this.sfx('freeze', p); if (n) this.ctx.fx.burst('smoke_puff', p); w.flash(p.x, p.y + 1, p.z, 9, 0.6, 1.8, 2.4, 0.35);
    for (const q of this.raiders) if (q.active && q.motor.pos.distanceTo(p) < r + 0.8) { q.fighter.frozen = 3; q.motor.state = 'frozen'; }
    return n;
  }
  private blast(p: THREE.Vector3, r: number): void {
    this.ctx.engine.shake(clamp(1.1 - this.distToMiner(p) / 40));
    for (const m of this.miners) { const d = _w.copy(m.motor.pos).sub(p).length(); if (d < r + 2.2) { const k = 1 - d / (r + 3); _w.normalize(); if (d < r * 0.75 && this.rules.danger) m.hurt(_w.x * 16 * k, 14, _w.z * 16 * k); else m.motor.knock(_w.x * 14 * k, 9 + 8 * k, _w.z * 14 * k, 0.3); } }
    for (const q of this.raiders) if (q.active && q.fighter.alive) { const d = _w.copy(q.motor.pos).sub(p).length(); if (d < r + 1.5) { q.by = 'hit'; this.combat.ko(q.fighter, 'hit'); q.motor.knock(_w.x / d * 14, 12, _w.z / d * 14, 1); } }
    for (const f of this.folk) if (f.state !== 'lost') { const d = _w.copy(f.motor.pos).sub(p).length(); if (d < r + 1.5) f.motor.knock(_w.x / d * 10, 9, _w.z / d * 10, 0.5); }
  }
  distToMiner(p: THREE.Vector3): number { const m = this.nearestMiner(p); return m ? m.motor.pos.distanceTo(p) : 99; }
  private lavaEvent(what: string, x: number, y: number, z: number): void {
    _v.set(x + 0.5, y + 0.6, z + 0.5); const d = this.distToMiner(_v); if (d > 46 || this.steam > 3) return; this.steam++;
    if (what === 'steam' || what === 'freeze') { OPT.scale = 0.7; this.ctx.fx.burst('smoke_puff', _v, OPT); OPT.scale = undefined; if (d < 26 && this.burnSfx <= 0) { this.burnSfx = 0.25; this.sfx('splash_lava', _v, 0.35, 1.5); } }
    else if (what === 'ignite') { this.ctx.fx.burst('spark', _v); if (this.burnSfx <= 0) { this.burnSfx = 0.3; this.sfx('splash_lava', _v, 0.3, 1.7); } } else if (what === 'melt' || what === 'burnout') { OPT.count = 5; this.ctx.fx.burst('lava_pop', _v, OPT); OPT.count = undefined; }
  }

  // ---- hearts are empty --------------------------------------------------------------------------------------------
  respawn(m: Miner): void {
    if (this.level.fallen(m)) return;
    m.falls++; this.respawns++; const at = m.lastSafe() ?? this.level.haven?.(m) ?? (this.level.deep ? null : this.highest(m.motor.pos)); this.sfx('ko', m.motor.pos, 0.8);
    if (!at) { this.level.drowned?.(m); return; }
    this.ctx.fx.burst('smoke_puff', m.motor.pos); m.motor.teleport(at); m.hearts = m.maxHearts; m.invuln = 3; this.ctx.fx.burst('portal', at as THREE.Vector3); this.hudDirty = true; if (this.time - this.ouch > 9) { this.ouch = this.time; this.ctx.ui.toast(s('again'), { icon: 'heart', tone: 'bad' }); }
  }
  /** Highest dry ground around a point. */
  highest(p: THREE.Vector3, r = 26): THREE.Vector3 | null {
    const w = this.world, g = w.grid; let best: THREE.Vector3 | null = null, score = -Infinity;
    for (let z = Math.max(1, Math.floor(p.z) - r); z < Math.min(g.d - 1, p.z + r); z += 2) for (let x = Math.max(1, Math.floor(p.x) - r); x < Math.min(g.w - 1, p.x + r); x += 2) { const y = w.heightAt(x, z); if (y <= w.seaLevel + 1 || y > g.h - 4 || w.lavaAt(x, y, z)) continue; const q = Math.min(y, w.seaLevel + 8) * 2 - Math.hypot(x - p.x, z - p.z) * 0.6; if (q > score) { score = q; best = _w.set(x + 0.5, y + 0.02, z + 0.5); } }
    return best;
  }

  // ---- the end -----------------------------------------------------------------------------------------------------
  /** When the round was decided. */ overAt = 0;
  end(r: Result): void { if (this.over) return; this.over = r; this.overAt = this.time; for (const m of this.miners) { m.frozen = true; m.invuln = 99; m.aiming = false; m.spot.on = false; } this.tide.paused = true; if (r.won) { for (const m of this.miners) m.body.anim.once('Cheering', { seconds: 2.4 }); this.sfx('crowd_cheer', null, 0.8); } }

  private snowed(b: Shot, m: Miner): boolean { const p = m.motor.pos; if (m === b.by || Math.abs(b.p.y - p.y - 1) > 1.5 || Math.hypot(b.p.x - p.x, b.p.z - p.z) > 1.1) return false; const k = Math.hypot(b.v.x, b.v.z) || 1; m.motor.knock(b.v.x / k * 7, 5, b.v.z / k * 7, 0.35); this.sfx('hurt', p, 0.5, 1.3); return true; }

  step(dt: number): void {
    this.time += dt; this.budget = 1; this.steam = Math.max(0, this.steam - dt * 24); this.burnSfx -= dt;
    this.combat.step(dt); for (const m of this.miners) m.step(dt); for (const r of this.rivals) if (r.out) { r.away += dt; r.m.motor.prev.copy(r.m.motor.pos); r.m.motor.pos.y += Math.min(6, r.away * 5) * dt; } else { r.pilot.step(dt); r.m.step(dt); } for (const f of this.folk) f.step(dt); for (const r of this.raiders) r.step(dt);
    separate(this.motors, 0.4);
    if (this.sirens > 0 && (this.sirenT -= dt) <= 0) { this.sirenT = 0.85; this.sirens--; this.sfx('bell', null, 0.9, 0.62); }
    for (const b of this.shots) if (b.on) {
      b.q.copy(b.p); b.v.y -= 24 * dt; b.p.addScaledVector(b.v, dt); const w = this.world; let hit = (b.t -= dt) <= 0 || SOLID[w.get(b.p.x, b.p.y, b.p.z)] === 1 || w.lavaDepth(b.p.x, b.p.y, b.p.z) > 0;
      if (!hit) for (const r of this.raiders) if (r.active && r.fighter.alive && r.motor.pos.distanceTo(b.p) < 1.8) hit = true;
      if (!hit && b.kind === SNOWBALL) { for (const m of this.miners) hit = this.snowed(b, m) || hit; for (const r of this.rivals) if (!r.out) hit = this.snowed(b, r.m) || hit; }
      if (hit) { b.on = false; if (b.kind === ICE) this.freeze(b.p, 2.7); else if (b.kind === METEOR) { if (!this.onMeteor?.(b.p)) this.world.explode(b.p.x, b.p.y, b.p.z, 2.5, { crumbs: 40 }); } else this.ctx.fx.burst('snow_puff', b.p); }
    }
    for (let i = 0; i < this.gemsAt.length; i++) { const q = this.gemsAt[i]; if (q.on) for (const m of this.miners) if (Math.abs(m.motor.pos.y + 1 - q.p.y) < 2.2 && Math.hypot(m.motor.pos.x - q.p.x, m.motor.pos.z - q.p.z) < 1.5) { q.on = false; this.ctx.fx.burst(q.kind === 'heart' ? 'heal' : q.kind === 'crate' ? 'confetti' : 'crystal', q.p); this.sfx(q.kind === 'crystal' ? 'gem_big' : q.kind === 'heart' ? 'item_pickup' : 'chest', q.p); if (q.kind === 'heart') m.heal(); this.onPick?.(m, i); this.hudDirty = true; break; } }
    if (!this.over) this.tide.update(dt); this.level.update(dt);
    const near = this.miners[0]; if (near) this.world.cubes.magnet.copy(this.miners.length > 1 && Math.floor(this.time * 4) % 2 ? this.miners[1].motor.pos : near.motor.pos).setY(this.world.cubes.magnet.y); this.world.cubes.magnet.y = (this.miners.length > 1 && Math.floor(this.time * 4) % 2 ? this.miners[1] : near).motor.pos.y + 1;
    this.world.fixedUpdate(dt);
  }
}
const WARN = { to: 2.6, life: 1.8, color: '#ff4a14' };
const FOLK_HATS: string[][] = [['frost_hat'], [], ['ember_beanie'], []];
export { isBlock };
