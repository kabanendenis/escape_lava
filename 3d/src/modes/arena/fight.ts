// The fight itself: who stands where, rounds, lava, the crazy rules, and who won. Knows nothing about screens and cameras,
// so the same code runs a hundred bot fights in a minute for tuning (index.ts, ?mode=arena&sim=1).
import * as THREE from 'three';
import type { Ctx, MoveIntent } from '../../core/types';
import { emptyIntent } from '../../core/types';
import type { PackId } from '../../core/assets';
import { damp, Rng } from '../../core/math';
import { Kit } from '../../game/kit';
import { Combat, type Fighter, type Hit, type KoCause, type WeaponStats } from '../../game/combat';
import { DEFAULT_TUNING, separate, type CharacterMotor } from '../../game/motor';
import { Hero } from '../../game/hero';
import { SKILL } from '../../game/bots';
import type { Arena, ArenaDeps, ArenaId } from './arenas/base';
import { Ring } from './arenas/ring';
import { Ship } from './arenas/ship';
import { Frost } from './arenas/frost';
import { Gears } from './arenas/gears';
import { Bot, type Mind } from './bot';
import { Items } from './items';
import { fxOf } from './glue';
import { HAMMER, type Spec } from './roster';
import type { RuleId } from './rules';
import { s, type Key } from './strings';
import { glow, prism, stone } from './stone';

const PLACES: Record<ArenaId, (new (d: ArenaDeps) => Arena) & { packs: PackId[] }> = { ring: Ring, ship: Ship, frost: Frost, gears: Gears };
export const packsOf = (id: ArenaId): PackId[] => [...new Set<PackId>([...PLACES[id].packs, 'platformer'])];
export interface FightSetup { arena: ArenaId; teams: [Spec[], Spec[]]; seed: number; crazy: boolean; /** A bot holds the player's buttons: for checks. */ auto?: boolean }
export interface Man { hero: Hero; f: Fighter; spec: Spec; team: number; bot: Bot | null; intent: MoveIntent; weapon: WeaponStats; /** Seconds since it was knocked out. */ gone: number; size: number; cause: KoCause | null; bites: number; bite: number; down: boolean }
export interface Death { cause: KoCause; by: boolean; t: number; team: number; level: number }
/** The lava takes this much at once. It is a second chance, not a bath. */
export const LAVA_BITE = 75, HEALTH = 150;
const _v = new THREE.Vector3(), _n = { x: 0, y: 0, z: 0 }, _hit: Hit = { by: null, damage: 13, knock: new THREE.Vector3(), at: new THREE.Vector3(), heavy: true, sweeping: true, element: 'fire', lag: 0.07 };
const WALLS = 26;

export class Fight {
  readonly kit: Kit; readonly combat: Combat; arena!: Arena; items!: Items; readonly men: Man[] = []; readonly bots: Bot[] = []; giant: Man | null = null; readonly rng: Rng;
  score: [number, number] = [0, 0]; round = 0; rule: RuleId = 'none'; running = false; readonly deaths: Death[] = []; lastKo: Man | null = null; lastBy: Fighter | null = null;
  onKo: ((m: Man, by: Fighter | null, cause: KoCause) => void) | null = null; onRound: ((winner: number) => void) | null = null; onLava: ((m: Man) => void) | null = null; onSay: ((b: Bot, key: Key) => void) | null = null;
  private readonly motors: CharacterMotor[] = []; private readonly grips: number[] = []; private mind!: Mind; private sayAt = -9; private time = 0; private over = false;
  private readonly rocks: { mesh: THREE.Mesh; t: number; x: number; z: number; y: number }[] = []; private rockAt = 0; private walls: THREE.InstancedMesh | null = null; private readonly wallHp = new Float32Array(WALLS); private readonly wallKick = new Float32Array(WALLS);
  constructor(readonly ctx: Ctx, readonly setup: FightSetup) { this.rng = new Rng(setup.seed); this.kit = new Kit(ctx); this.combat = new Combat(ctx); }

  build(): void {
    const { ctx, setup, combat } = this, crowd = setup.teams[0].length + setup.teams[1].length, level = Math.max(...setup.teams.flat().map((x) => x.level)) as Spec['level'];
    const Place = PLACES[setup.arena]; this.arena = new Place({ ctx, kit: this.kit, combat, rng: this.rng.fork(1), crowd, level }); ctx.fx.environment(this.arena.env as never, this.arena.sky as never); this.arena.build();
    this.items = new Items(ctx, combat, this.arena, this.rng.fork(2));
    setup.teams.forEach((team, t) => team.forEach((spec) => this.men.push(this.make(spec, t))));
    if (setup.crazy) { this.giant = this.golem(); this.men.push(this.giant); this.extras(); }
    this.mind = { arena: this.arena, combat, items: this.items, rng: this.rng.fork(3), bots: this.bots, say: (b, key, chance) => { if (this.running && this.time - this.sayAt > 6 && this.mind.rng.chance(chance)) { this.sayAt = this.time; this.onSay?.(b, key); } } };
    for (const m of this.men) if (m.spec.human === undefined || setup.auto) { m.bot = new Bot(m.f, m.spec, this.mind); m.bot.heavy = m === this.giant; this.bots.push(m.bot); }
    for (const f of this.arena.floors) this.grips.push(f.grip ?? 1);
    combat.onKo = (f, by, cause) => this.knockedOut(f, by, cause);
    combat.onQuake = (_by, at, r) => this.arena.quake(at, r);
    this.items.onTake = (f, kind) => { if (kind === 'potion') { const m = this.men.find((x) => x.f === f); if (m) m.size = 1.55; } };
  }
  private make(spec: Spec, team: number): Man {
    const hero = new Hero(this.ctx, { at: { x: team * 4 - 2, y: 0.2, z: 0 }, skin: spec.skin, decorations: spec.decorations, armour: spec.plates, view: spec.human });
    const f = this.combat.add({ name: spec.name, team, motor: hero.motor, character: hero.character, weapon: spec.weapon, shield: spec.shield, maxHp: HEALTH, armour: spec.armour, human: spec.human !== undefined }); hero.fighter = f; this.motors.push(hero.motor);
    return { hero, f, spec, team, bot: null, intent: hero.intent, weapon: spec.weapon, gone: 0, size: 1, cause: null, bites: 0, bite: 0, down: false };
  }
  /** «Глыба»: a golem who sleeps under the arena and hates noise. */
  private golem(): Man {
    const clips = this.ctx.assets.clips('large'), like = (to: string, from: string, end = 1): void => { const c = clips.get(from); if (c && !clips.has(to)) clips.set(to, end < 1 ? THREE.AnimationUtils.subclip(c, to, 0, Math.round(c.duration * end * 30), 30) : c); };
    like('Melee_2H_Attack_Slice', 'Melee_2H_Attack'); like('Melee_2H_Attack_Chop', 'Melee_2H_Slam', 0.75); like('Melee_2H_Attack_Spinning', 'Melee_2H_Attack'); like('Melee_2H_Attack_Stab', 'Melee_2H_Attack'); like('Melee_1H_Attack_Jump_Chop', 'Melee_2H_Slam', 0.75); like('Hit_B', 'Hit_A'); like('Jump_Start', 'Idle_A'); like('Jump_Idle', 'Idle_A'); like('Jump_Land', 'Idle_A'); like('PickUp', 'Hit_A'); like('Cheering', 'Flexing'); like('Throw', 'Melee_Unarmed_Punch');
    const spec: Spec = { name: s('giantName'), skin: '', level: 3, style: 'rusher', armour: 0, weapon: { id: 'giant', model: 'Skeleton_Golem_Axe_Large', damage: 17, speed: 0.72, reach: 2.6, knock: 11, twoHanded: true, cls: 'hammer' } };
    const hero = new Hero(this.ctx, { at: { x: 0, y: -40, z: 0 }, hero: 'golem', scale: 1.05, tuning: { radius: 0.9, height: 3.6, speed: 5.4, grab: false, turn: 7 } });
    const f = this.combat.add({ name: spec.name, team: 2, motor: hero.motor, character: hero.character, weapon: spec.weapon, maxHp: 340 }); f.mass = 2.6; f.reachPlus = 1.2; f.radius = 1.3; f.might = 1; hero.fighter = f; this.motors.push(hero.motor);
    const m: Man = { hero, f, spec, team: 2, bot: null, intent: hero.intent, weapon: spec.weapon, gone: 99, size: 1.05, cause: null, bites: 0, bite: 0, down: false }; this.stow(m); return m;
  }
  /** Meteors and the spring fence are made in advance: nothing is built during a fight. */
  private extras(): void {
    const g = new THREE.IcosahedronGeometry(0.75, 0), mat = glow('#ff4a10', 1.3); for (let i = 0; i < 7; i++) { const mesh = new THREE.Mesh(g, mat); mesh.visible = false; this.ctx.scene.add(mesh); this.rocks.push({ mesh, t: -1, x: 0, z: 0, y: 0 }); }
    if (this.setup.arena === 'ring' || this.setup.arena === 'frost') { const w = (this.arena.radius * Math.PI * 2) / WALLS; this.walls = new THREE.InstancedMesh(prism([[-w / 2 + 0.08, -0.22], [w / 2 - 0.08, -0.22], [w / 2 - 0.08, 0.22], [-w / 2 + 0.08, 0.22]], { top: 1.5, height: 1.5, bevel: 0.16, uv: 0.5 }), stone('plank', { tint: '#7fd05a' }), WALLS); this.walls.castShadow = true; this.walls.frustumCulled = false; this.walls.visible = false; this.ctx.scene.add(this.walls); }
  }

  startRound(rule: RuleId, warm = false): void {
    if (!warm) this.round++; this.rule = rule; this.over = false; this.running = false; this.lastKo = null; this.lastBy = null; this.arena.reset(); this.items.reset(); this.items.big.clear();
    const fast = rule === 'fast', moon = rule === 'lowgrav';
    for (const m of this.men) {
      const f = m.f; m.gone = 0; m.cause = null; m.bites = 0; m.bite = 0; m.bot?.reset();
      if (m === this.giant) { if (rule !== 'giant') { this.stow(m); continue; } _v.set(0, 9, 0); f.revive(_v, this.rng.range(0, 6)); m.hero.character.visible = true; f.invuln = 0; continue; }
      const n = this.setup.teams[m.team].length, i = this.men.filter((x) => x.team === m.team).indexOf(m), yaw = this.arena.spawn(m.team, i, n, _v); f.revive(_v, yaw); f.invuln = 0; m.size = 1; f.mass = f.might = 1; f.reachPlus = 0; f.radius = rule === 'heads' ? 1 : 0.7;
      const D = DEFAULT_TUNING, k = (m.spec.human === undefined ? SKILL[m.spec.level].speed : 1) * (fast ? 1.45 : 1);
      Object.assign(m.hero.motor.tuning, { speed: D.speed * k, accel: D.accel * (fast ? 1.4 : 1), dashCooldown: D.dashCooldown * (fast ? 0.6 : 1), gravity: D.gravity * (moon ? 0.5 : 1), fallGravity: D.fallGravity * (moon ? 0.36 : 1), cutGravity: D.cutGravity * (moon ? 0.5 : 1), maxFall: moon ? 15 : D.maxFall });
      const w = rule === 'hammers' ? HAMMER() : fast ? { ...m.weapon, speed: m.weapon.speed * 1.4 } : m.weapon; if (f.weapon.id !== w.id || f.weapon.speed !== w.speed) f.equip(w); const left = m.hero.character.heldItem('l'); if (left) left.visible = rule !== 'hammers';
    }
    this.arena.floors.forEach((t, i) => { t.grip = rule === 'ice' ? 0.4 : this.grips[i]; });
    if (this.walls) { this.walls.visible = rule === 'walls'; this.wallHp.fill(3); this.wallKick.fill(0); } for (const r of this.rocks) { r.t = -1; r.mesh.visible = false; } this.rockAt = 3;
  }
  private stow(m: Man): void { m.f.alive = false; m.f.cancel(); m.gone = 99; m.hero.motor.teleport({ x: 0, y: -60, z: 0 }); m.hero.motor.state = 'off'; m.hero.character.visible = false; }

  step(dt: number, think: (m: Man, out: MoveIntent) => void): void {
    this.time += dt; this.kit.step(dt); this.arena.step(dt, this.running); this.rules(dt); this.items.step(dt, this.running); this.combat.step(dt);
    for (const m of this.men) {
      if (m.gone >= 99) continue; const mo = m.hero.motor, o = m.intent;
      if (!this.running && !this.over) { Object.assign(o, IDLE); } else if (m.bot) { m.bot.think(dt, o); if (this.over && !this.running) o.attack = o.attackHeld = false; } else think(m, o);
      if (m.f.alive && this.items.use(m.f, o.use, o.attack)) { o.attack = o.attackHeld = false; }
      this.combat.control(m.f, o, dt); mo.step(dt, o); mo.push.set(0, 0, 0); this.lava(m, dt);
      // Whoever has been knocked down gets a moment to stand up in peace.
      if (mo.state === 'knocked') m.down = true; else if (m.down && mo.state === 'move' && mo.grounded) { m.down = false; m.f.invuln = Math.max(m.f.invuln, 0.4); }
      if (!m.f.alive) { m.gone += dt; if (m.cause === 'hit' && m.gone > 1.7 && mo.grounded) { fxOf(this.ctx).burst('smoke_puff', mo.pos, { count: 12 }); this.stow(m); } }
      const big = this.items.big.get(m.f); if (big !== undefined) { const left = big - dt; const on = left > 0 && m.f.alive; if (on) this.items.big.set(m.f, left); else { this.items.big.delete(m.f); m.size = 1; } m.f.mass = on ? 1.8 : 1; m.f.might = on ? 1.3 : 1; m.f.reachPlus = on ? 0.8 : 0; }
    }
    separate(this.motors); this.arena.touch(); this.kit.touch(dt); if (this.rule === 'walls') this.fence(dt);
    if (this.running) this.check();
  }
  private lava(m: Man, dt: number): void {
    const mo = m.hero.motor, f = m.f; m.bite = Math.max(0, m.bite - dt); if (mo.pos.y > this.arena.lavaAt(mo.pos.x, mo.pos.z) - 0.15) return;
    if (!f.alive) { if (m.gone < 90) { this.arena.lava.splash(mo.pos, 1); this.ctx.audio.sfx('splash_lava', { at: mo.pos }); this.stow(m); } return; }
    if (m.bite > 0) return; f.release(); this.arena.lava.splash(mo.pos, 1.1); fxOf(this.ctx).burst('lava_splash', mo.pos, { count: 24 }); this.ctx.audio.sfx('splash_lava', { at: mo.pos }); if (f.human) this.ctx.engine.shake(0.7);
    // Once it burns and throws you out; whoever is too weak for that, stays.
    if (this.running && f.hp > LAVA_BITE * 0.62 && this.arena.t < 78 && m.bites < 2 && m !== this.giant) {
      f.hp = Math.max(1, f.hp - LAVA_BITE); m.bites++; m.bite = 0.5; f.cancel(); f.burning = 1.6; mo.state = 'move'; mo.pos.y = this.arena.level + 0.1; mo.bounce(this.rule === 'lowgrav' ? 15 : 20.5); mo.refresh(); this.ctx.audio.sfx('hurt', { at: mo.pos }); f.character.flash();
      if (this.arena.nav.nearest(mo.pos.x, mo.pos.z, 0, _n)) { const dx = _n.x - mo.pos.x, dz = _n.z - mo.pos.z, d = Math.hypot(dx, dz) || 1, v = Math.min(5, d); mo.vel.x = (dx / d) * v; mo.vel.z = (dz / d) * v; }
      this.onLava?.(m); return;
    }
    this.combat.ko(f, 'lava');
  }
  private knockedOut(f: Fighter, by: Fighter | null, cause: KoCause): void {
    const m = this.men.find((x) => x.f === f)!; m.gone = 0; m.cause = cause; const at = m.hero.motor.pos; this.lastKo = m; this.lastBy = by; this.deaths.push({ cause, by: !!by, t: this.arena.t, team: m.team, level: m.spec.level });
    fxOf(this.ctx).burst('ko_stars', _v.copy(at).setY(at.y + 1.4)); this.ctx.audio.sfx('ko', { at }); this.arena.cheer(1); this.onKo?.(m, by, cause); if (cause !== 'hit') this.stow(m);
  }
  private alive(team: number): number { let n = 0; for (const m of this.men) if (m.team === team && m.f.alive) n++; return n; }
  private check(): void {
    const a = this.alive(0), b = this.alive(1); if (a && b) return; this.running = false; this.over = true; const w = a ? 0 : b ? 1 : -1; if (w === 0 || w === 1) this.score[w]++; this.onRound?.(w);
  }

  // ---- Crazy rules that need work every step ----
  private rules(dt: number): void {
    if (this.rule !== 'rain') return; const fx = fxOf(this.ctx), nav = this.arena.nav;
    if (this.running && this.arena.t > this.rockAt) {
      this.rockAt = this.arena.t + this.rng.range(0.55, 1.05); const r = this.rocks.find((x) => x.t < 0), live = this.men.filter((m) => m.f.alive), m = this.rng.pick(live);
      if (r && m) { const near = this.rng.chance(0.6), a = this.rng.range(0, 6.28), k = near ? this.rng.range(0, 3) : this.rng.range(0, this.arena.radius), x = (near ? m.hero.motor.pos.x : 0) + Math.sin(a) * k, z = (near ? m.hero.motor.pos.z : 0) + Math.cos(a) * k; if (nav.solid(x, z)) { r.t = 1.25; r.x = x; r.z = z; r.y = nav.floor(x, z); r.mesh.visible = true; fx.ring(_v.set(x, r.y + 0.08, z), { from: 2.6, to: 2.2, life: 1.25, color: 0xff4a10, kind: 'aim' }); this.ctx.audio.sfx('whoosh', { at: _v, pitch: 0.6, volume: 0.5 }); } }
    }
    for (const r of this.rocks) if (r.t >= 0) {
      r.t -= dt; this.arena.threats.push({ x: r.x, z: r.z, r: 2.5, soon: Math.max(0, r.t) }); r.mesh.position.set(r.x + r.t * 6, r.y + r.t * 26, r.z + r.t * 3); r.mesh.rotation.x += dt * 5; r.mesh.rotation.z += dt * 3; if (Math.floor(r.t * 30) % 2) fx.burst('smoke_puff', r.mesh.position, { count: 1, scale: 0.6 });
      if (r.t <= 0) { r.t = -1; r.mesh.visible = false; _v.set(r.x, r.y, r.z); fx.burst('explosion', _v, { scale: 0.8 }); fx.burst('lava_splash', _v, { count: 12 }); this.ctx.audio.sfx('explosion', { at: _v, pitch: 1.25, volume: 0.7 }); this.arena.quake(_v, 1.6); for (const m of this.men) { const p = m.hero.motor.pos, dx = p.x - r.x, dz = p.z - r.z, d = Math.hypot(dx, dz); if (!m.f.alive || d > 2.5 || Math.abs(p.y - r.y) > 2.5) continue; _hit.knock.set((dx / (d || 1)) * 9, 9, (dz / (d || 1)) * 9); _hit.at.copy(p); m.f.hurt(_hit); } }
    }
  }
  /** Springy fence: throws you back in, three times per piece. */
  private fence(dt: number): void {
    const R = this.arena.radius; for (let i = 0; i < WALLS; i++) this.wallKick[i] = Math.max(0, this.wallKick[i] - dt * 3);
    for (const m of this.men) {
      const mo = m.hero.motor, p = mo.pos, r = Math.hypot(p.x, p.z); if (m.gone >= 90 || r < R - 0.7 || r > R + 1.2 || p.y > 2.6 || p.y < -1) continue; const nx = p.x / r, nz = p.z / r, i = Math.round((Math.atan2(nx, nz) / (Math.PI * 2)) * WALLS + WALLS) % WALLS, out = mo.vel.x * nx + mo.vel.z * nz; if (this.wallHp[i] <= 0 || out < 0) continue;
      if (out > 11) { m.f.release(); mo.knock(mo.vel.x - nx * out * 1.9, Math.max(7, mo.vel.y), mo.vel.z - nz * out * 1.9, 0.35); this.wallHp[i]--; this.wallKick[i] = 1; this.ctx.audio.sfx('pad', { at: p }); fxOf(this.ctx).burst('spark', _v.copy(p).setY(p.y + 1)); if (this.wallHp[i] <= 0) { fxOf(this.ctx).burst('debris', _v); this.ctx.audio.sfx('break_block', { at: p }); } }
      else { mo.vel.x -= nx * out; mo.vel.z -= nz * out; mo.push.x -= nx * 4; mo.push.z -= nz * 4; }
    }
  }

  draw(dt: number, alpha: number, eye: THREE.Vector3): void {
    for (const m of this.men) {
      if (m.gone >= 99) continue; const c = m.hero.character, k = damp(c.root.scale.x, m.size, 7, dt); c.root.scale.setScalar(k); m.hero.draw(dt, alpha, eye);
      if (this.rule === 'heads' && m !== this.giant) head(m).scale.setScalar(1.85); else if (m !== this.giant) head(m).scale.setScalar(1);
    }
    this.arena.draw(dt); this.kit.update(dt);
    if (this.walls?.visible) { const R = this.arena.radius; for (let i = 0; i < WALLS; i++) { const a = (i / WALLS) * Math.PI * 2, k = this.wallKick[i], on = this.wallHp[i] > 0; _m.compose(_v.set(Math.sin(a) * (R + k * 0.6), on ? -0.02 : -9, Math.cos(a) * (R + k * 0.6)), _q.setFromAxisAngle(UP, a), _s.set(1, on ? 0.55 + this.wallHp[i] * 0.15 + Math.sin(k * 14) * 0.2 * k : 0.01, 1)); this.walls.setMatrixAt(i, _m); } this.walls.instanceMatrix.needsUpdate = true; }
  }
  dispose(): void { for (const m of this.men) m.hero.dispose(); this.arena?.dispose(); }
}
const IDLE = emptyIntent(), UP = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const heads = new WeakMap<Man, THREE.Object3D>(); const head = (m: Man): THREE.Object3D => { let h = heads.get(m); if (!h) heads.set(m, (h = m.hero.character.bone('head'))); return h; };
