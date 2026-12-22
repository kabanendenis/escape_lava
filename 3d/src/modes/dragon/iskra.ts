// Искра as a rival: what she does, how long she warns, where she can be hurt. Rules run at 60 Hz; the pose follows in draw().
// Every move is a small script (generator) that yields once per step, so a fight reads like a story.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { createDragon, DRAGON_TIMING, type Dragon, type DragonBase, type DragonEvent, type DragonPlayOptions, type DragonAction } from '../../creatures/dragon';
import { clamp, damp, dampAngle, lerp, Rng, smooth, wrapAngle } from '../../core/math';
import type { Fighter, Hit, Target } from '../../game/combat';
import type { Emitter } from '../../fx/fx';
import type { SfxName, LoopHandle } from '../../core/audio';
import type { Arena } from './arena';
import type { Mark, Marks } from './marks';
import type { Shots } from './shots';

const DT = 1 / 60, TAU = Math.PI * 2;
export const SIZE = 1.4;
/** What difficulty changes. Index = difficulty. */
export const TUNE = [
  { tempo: 0.62, rest: 2.2, stun: 5.6, hearts: 7, soft: 1.0, turn: 0.22, combo: 1, balls: 2, iced: 11, spikes: 2, hold: 0.3 },
  { tempo: 0.62, rest: 2.2, stun: 5.6, hearts: 7, soft: 1.0, turn: 0.22, combo: 1, balls: 2, iced: 11, spikes: 2, hold: 0.3 },
  { tempo: 0.74, rest: 1.6, stun: 4.9, hearts: 6, soft: 0.8, turn: 0.38, combo: 1, balls: 3, iced: 10, spikes: 2, hold: 0.46 },
  { tempo: 0.85, rest: 1.15, stun: 4.3, hearts: 5, soft: 0.68, turn: 0.46, combo: 2, balls: 4, iced: 9, spikes: 3, hold: 0.72 },
  { tempo: 0.94, rest: 0.8, stun: 3.7, hearts: 5, soft: 0.62, turn: 0.54, combo: 2, balls: 5, iced: 8, spikes: 3, hold: 1 },
  { tempo: 1, rest: 0.45, stun: 3.4, hearts: 5, soft: 0.56, turn: 0.62, combo: 3, balls: 6, iced: 7, spikes: 4, hold: 1.2 },
] as const;
export type Tuning = (typeof TUNE)[number];

export interface Prey { readonly id: number; readonly pos: THREE.Vector3; readonly vel: THREE.Vector3; readonly up: boolean; /** Feet above the slab. */ height(): number; hurt(from: THREE.Vector3, power: number, kind: 'claw' | 'fire' | 'body'): boolean }
type Script = Generator<void, void, void>;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

/** Sounds and dust for everything she does; the tame dragon of the other two games uses it as well. */
export function voice(ctx: Ctx, d: () => Dragon | null, near = 1): (e: DragonEvent, at: THREE.Vector3) => void {
  const { audio, fx, engine } = ctx, play = (n: SfxName, at: THREE.Vector3, volume: number, pitch = 1): void => audio.sfx(n, { at, volume: volume * near, pitch, jitter: 0.06 });
  return (e, at) => {
    if (e === 'wing') { play('dragon_wing', at, 0.8); const q = d(); if (q && q.root.position.y < 3.5 && q.base !== 'fly') { _d.copy(q.root.position); _d.y = Math.max(0.1, _d.y - 1); fx.burst('land', _d, { count: 12, scale: 2.2 }); } }
    else if (e === 'roar') { play('dragon_roar', at, 1); engine.shake(0.55 * near, 1.1); for (let i = 0; i < 3; i++) fx.ring(at, { from: 1 + i, to: 16 + i * 7, life: 0.7 + i * 0.2, color: '#ffd9a8', glow: 0.8, alpha: 0.35, normal: _d.set(0, 0.2, 1).applyQuaternion(d()?.root.quaternion ?? new THREE.Quaternion()) }); }
    else if (e === 'step') { play('giant_slam', at, 0.16, 1.7); fx.burst('dust', at, { count: 5, scale: 1.4 }); engine.shake(0.16 * near, 0.2); }
    else if (e === 'slam') { play('giant_slam', at, 0.9, 1.15); fx.burst('land', at, { count: 30, scale: 3.4 }); fx.burst('debris', at, { count: 14, scale: 1.4 }); engine.shake(0.75 * near, 0.5); }
    else if (e === 'inhale') play('whoosh', at, 1, 0.45);
    else if (e === 'fireStart') play('dragon_fire', at, 1);
    else if (e === 'claw') play('swing_heavy', at, 1, 0.65);
    else if (e === 'tail') play('whoosh', at, 1, 0.55);
    else if (e === 'hurt') play('dragon_roar', at, 0.45, 1.5);
    else if (e === 'chirp') play('dragon_roar', at, 0.3, 2.3);
    else if (e === 'takeoff') { play('dragon_wing', at, 1, 0.8); fx.burst('land', at, { count: 26, scale: 3 }); engine.shake(0.35 * near, 0.3); }
  };
}

export class Iskra {
  readonly dragon: Dragon; readonly pos = new THREE.Vector3(0, 0, 8); readonly prev = new THREE.Vector3(0, 0, 8); readonly dir = new THREE.Vector3(0, 0, -1); yaw = Math.PI; speed = 0; roll = 0; private rollS = 0;
  hp = 100; floor = 0; /** How much a sword counts right now. */ soft = 0.3; phase = 1; rate = 1; stunned = false; air = false; /** ice on her wings, 0..3 */ chill = 0; rideable = false; ridden = false; move = 'idle';
  /** Damage, already scaled; `weak` = the blow landed on armour. */
  onHurt: ((dmg: number, at: THREE.Vector3, by: Fighter | null, weak: boolean) => void) | null = null;
  onStun: ((on: boolean) => void) | null = null; onMounted: (() => void) | null = null; onIced: ((on: boolean) => void) | null = null;
  readonly head = new THREE.Vector3(); readonly chest = new THREE.Vector3();
  private script: Script | null = null; private readonly marks_: (Mark | null)[] = []; private readonly fire: Emitter; private readonly frost: Emitter; private flaming = false; private readonly flameTo = new THREE.Vector3(); private roarLoop: LoopHandle | null = null;
  private clock = 0; private lastSwing: number[] = [-1, -1, -1, -1]; private readonly lookP = new THREE.Vector3(); private looking = true; private last = ''; private lift = 0; private frostK = 0;
  readonly emit: (e: DragonEvent, at: THREE.Vector3) => void;

  constructor(private readonly ctx: Ctx, readonly arena: Arena, private readonly marks: Marks, private readonly shots: Shots, private readonly prey: readonly Prey[], readonly tune: Tuning, private readonly rng: Rng, patch: (m: THREE.Material) => void) {
    this.emit = voice(ctx, () => this.dragon);
    this.dragon = createDragon({ patch, onEvent: (e, at) => { if (e === 'fireStop') { this.roarLoop?.stop(0.2); this.roarLoop = null; } this.emit(e, at); } }); this.dragon.root.scale.setScalar(SIZE); ctx.scene.add(this.dragon.root);
    this.fire = ctx.fx.emitter('dragon_fire', { scale: 1.7 }); this.fire.active = false; this.frost = ctx.fx.emitter('ice_trail', { scale: 1.6, area: 5 }); this.frost.active = false;
  }
  // ---- Being hit ----
  /** One target whose centre is the part that is nearest; low enough for a small hero to reach. */
  targets(): Target[] {
    return [0, 2, 3, 4].map((i, n) => ({
      team: 9, radius: this.dragon.hitSpheres[i].radius * SIZE, alive: true,
      center: (out: THREE.Vector3): THREE.Vector3 => { const s = this.dragon.hitSpheres[i]; out.copy(s.position); if (!this.air) out.y = Math.min(out.y, this.pos.y + 2.1); return out; },
      hurt: (h: Hit): boolean => {
        const f = h.by, k = n === 0 ? 1.5 : n === 3 ? 0.7 : 1; if (!f || this.ridden) return false; const id = this.ctxIndex(f); if (this.lastSwing[id] === f.swingId) return false; this.lastSwing[id] = f.swingId;
        const weak = this.soft < 0.5, d = 1.15 * Math.sqrt(h.damage / 10) * k * this.soft * this.tune.soft * (h.element === 'ice' ? 1.15 : 1);
        this.damage(d, h.at, f, weak); return true;
      },
    }));
  }
  private readonly swingers: Fighter[] = [];
  private ctxIndex(f: Fighter): number { let i = this.swingers.indexOf(f); if (i < 0) { this.swingers.push(f); i = this.swingers.length - 1; } return i; }
  damage(d: number, at: THREE.Vector3, by: Fighter | null, weak = false): void {
    if (this.hp <= this.floor) return; this.hp = Math.max(this.floor, this.hp - d); this.dragon.flash(weak ? 0.35 : 1);
    if (!weak && !this.dragon.action && this.stunned) this.dragon.play('hurt'); this.onHurt?.(d, at, by, weak);
  }

  // ---- Tools for the scripts ----
  run(s: Script | null, name = ''): void { this.stopAll(); this.script = s; this.move = name; }
  private stopAll(): void { for (const m of this.marks_) this.marks.drop(m); this.marks_.length = 0; this.flame(false); this.rideable = false; if (this.stunned) { this.stunned = false; this.onStun?.(false); } this.soft = 0.3; this.speed = 0; this.dragon.anger = 0; this.rate = this.tune.tempo; this.roll = 0; this.dragon.effort = 0; this.dragon.stopAction(); }
  private mark(...a: Parameters<Marks['take']>): Mark { const m = this.marks.take(...a); this.marks_.push(m); return m; }
  private unmark(m: Mark): void { this.marks.drop(m); const i = this.marks_.indexOf(m); if (i >= 0) this.marks_.splice(i, 1); }
  base(b: DragonBase): void { this.dragon.play(b); }
  act(a: DragonAction, o?: DragonPlayOptions): void { this.dragon.play(a, o); }
  *wait(t: number, each?: (k: number) => void): Script { for (let u = 0; u < t; u += DT) { each?.(u / t); yield; } }
  target(): Prey { let best = this.prey[0], d = Infinity; for (const p of this.prey) { if (!p.up) continue; const q = p.pos.distanceToSquared(this.pos) * this.rng.range(0.7, 1.3); if (q < d) { d = q; best = p; } } return best; }
  private face(x: number, z: number, rate: number): number { const w = Math.atan2(x - this.pos.x, z - this.pos.z), d = wrapAngle(w - this.yaw); this.yaw = wrapAngle(this.yaw + clamp(d, -rate * DT, rate * DT)); return Math.abs(d); }
  private forward(d: number): void { this.pos.x += Math.sin(this.yaw) * d; this.pos.z += Math.cos(this.yaw) * d; const r = Math.hypot(this.pos.x, this.pos.z), max = this.phase === 3 ? 12 : 18; if (r > max && this.move !== 'charge') { this.pos.x *= max / r; this.pos.z *= max / r; } }
  private dist(p: Prey): number { return Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z); }
  *turnTo(p: Prey, rate: number, max = 1.6): Script { this.base('walk'); for (let u = 0; u < max; u += DT) { this.speed = 1.6; if (this.face(p.pos.x, p.pos.z, rate) < 0.12) break; yield; } this.speed = 0; this.base('stand'); }
  *approach(p: Prey, near: number, max = 2.6): Script {
    this.base('walk'); const v = lerp(6.5, 9.5, this.tune.tempo); let s = 0;
    for (let u = 0; u < max; u += DT) { const d = this.dist(p); this.face(p.pos.x, p.pos.z, 2.6); if (d < near) break; s = damp(s, v, 5, DT); this.speed = s; this.forward(s * DT); yield; }
    this.speed = 0; this.base('stand');
  }
  private flame(on: boolean): void { this.flaming = on; this.fire.active = on; if (on && !this.roarLoop) this.roarLoop = this.ctx.audio.loop('fire_loop', { volume: 1, at: this.head }); if (!on) { this.roarLoop?.stop(0.25); this.roarLoop = null; } }
  /** Is this hero inside a cone in front of her, with no pillar in between? */
  private seen(p: Prey, yaw: number, half: number, range: number): boolean {
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, d = Math.hypot(dx, dz); if (d > range || d < 1.5) return false;
    return Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw)) < half + 0.35 / d && !this.arena.blockedBy(this.pos.x, this.pos.z, p.pos.x, p.pos.z);
  }

  // ---- On the ground ----
  *claw(n = 1): Script {
    this.move = 'claw'; const p = this.target(); yield* this.approach(p, 8.6);
    for (let i = 0; i < n; i++) {
      const T = DRAGON_TIMING.claw, hit = T.hit / this.rate, R = 9.4, half = 0.8; this.act('claw', { side: i % 2 ? -1 : 1 });
      const m = this.mark('cone', this.pos.x, this.pos.y, this.pos.z, R, half, this.yaw);
      yield* this.wait(hit, (k) => { if (k < 0.45) this.face(p.pos.x, p.pos.z, 2.2); m.k = k; m.yaw = this.yaw; }); this.unmark(m);
      for (const q of this.prey) if (q.up && q.height() < 3 && this.dist(q) < R && Math.abs(wrapAngle(Math.atan2(q.pos.x - this.pos.x, q.pos.z - this.pos.z) - this.yaw)) < half + 0.1) q.hurt(this.pos, 15, 'claw');
      _a.set(this.pos.x + Math.sin(this.yaw) * 6, this.pos.y + 0.1, this.pos.z + Math.cos(this.yaw) * 6); this.ctx.fx.burst('land', _a, { count: 18, scale: 2 }); this.ctx.fx.burst('debris', _a, { count: 8 }); this.ctx.fx.decal(_a, UP, { size: 4, life: 7 }); this.ctx.audio.sfx('giant_slam', { at: _a, volume: 0.6, pitch: 1.4 }); this.ctx.engine.shake(0.4);
      this.soft = 0.65; yield* this.wait((T.total - T.hit) * (i + 1 < n ? 0.45 : 1) / this.rate); this.soft = 0.3;
    }
    yield* this.wait(0.35 / this.rate);
  }
  /** She spins on the spot, the tail sweeps the floor all the way round: jump. */
  *tail(): Script {
    this.move = 'tail'; const p = this.target(); yield* this.approach(p, 10.5, 1.6);
    const hit = DRAGON_TIMING.tail.hit / this.rate, s = this.rng.sign(), R = 14.5; this.act('tail', { side: s });
    const m = this.mark('ring', this.pos.x, this.pos.y, this.pos.z, R, 3.2); yield* this.wait(hit, (k) => { m.k = k; });
    this.unmark(m); const spin = 0.52 / this.rate, y0 = this.yaw, was = [false, false];
    for (let u = 0; u < spin; u += DT) {
      const k = smooth(u / spin); this.yaw = wrapAngle(y0 + s * k * TAU); const back = this.yaw + Math.PI; _a.set(this.pos.x + Math.sin(back) * 9, this.pos.y + 0.2, this.pos.z + Math.cos(back) * 9); if (Math.round(u / DT) % 3 === 0) this.ctx.fx.burst('dust', _a, { count: 5, scale: 1.8 });
      this.prey.forEach((q, i) => { if (was[i] || !q.up || q.height() > 1.05) return; const d = this.dist(q); if (d < 3 || d > R) return; if (Math.abs(wrapAngle(Math.atan2(q.pos.x - this.pos.x, q.pos.z - this.pos.z) - back)) < 0.42) { was[i] = true; q.hurt(this.pos, 17, 'body'); } });
      yield;
    }
    this.yaw = y0; this.soft = 0.65; yield* this.wait(0.6 / this.rate); this.soft = 0.3;
  }
  /** A long breath, then fire that turns after you. Pillars stop it, for a while. */
  *breath(): Script {
    this.move = 'fire'; const p = this.target(); if (this.dist(p) < 9) { yield* this.turnTo(p, 3, 0.8); } yield* this.turnTo(p, 3.4, 1.2);
    const hit = DRAGON_TIMING.fire.hit / this.rate, sec = lerp(1.5, 2.6, this.tune.tempo), half = 0.27, R = 26; this.act('fire', { seconds: sec * this.rate }); this.dragon.anger = 0.6;
    const m = this.mark('cone', this.pos.x, this.pos.y, this.pos.z, R, half, this.yaw);
    yield* this.wait(hit, (k) => { if (k < 0.72) this.face(p.pos.x, p.pos.z, 2.4); m.k = k; m.yaw = this.yaw; }); this.flame(true); m.k = 1;
    for (let u = 0; u < sec; u += DT) {
      this.face(p.pos.x, p.pos.z, this.tune.turn); m.yaw = this.yaw; const sx = Math.sin(this.yaw), sz = Math.cos(this.yaw), wall = this.arena.blockedBy(this.pos.x, this.pos.z, this.pos.x + sx * R, this.pos.z + sz * R, 2.2);
      const reach = wall ? Math.hypot(wall.x - this.pos.x, wall.z - this.pos.z) : clamp(this.dist(p), 12, 19); this.flameTo.set(this.pos.x + sx * reach, this.pos.y + 1, this.pos.z + sz * reach);
      if (wall) this.arena.heatPillar(wall, DT); if (u > 0.12) for (const q of this.prey) if (q.up && q.height() < 4.5 && this.seen(q, this.yaw, half * 0.86, Math.min(R, 5 + u * 60))) q.hurt(this.pos, 11, 'fire');
      if (this.rng.chance(0.12)) { _a.copy(this.flameTo).setY(this.pos.y + 0.05); _a.x += this.rng.range(-2, 2); _a.z += this.rng.range(-2, 2); this.ctx.fx.decal(_a, UP, { size: 2.6, life: 6 }); }
      yield;
    }
    this.flame(false); this.unmark(m); this.dragon.anger = 0; this.soft = 0.65; yield* this.wait(0.75 / this.rate); this.soft = 0.3;
  }
  /** Head down, a scrape of the claws, and then across the whole place. Whatever stands in the way stops her. */
  *charge(): Script {
    this.move = 'charge'; const p = this.target(); yield* this.turnTo(p, 4, 1); this.dragon.anger = 1; this.base('walk');
    const wind = 1.0 / this.rate, len = (): number => { const r2 = 22.4 ** 2, dx = Math.sin(this.yaw), dz = Math.cos(this.yaw), b = this.pos.x * dx + this.pos.z * dz, c = this.pos.x ** 2 + this.pos.z ** 2 - r2; return -b + Math.sqrt(Math.max(0, b * b - c)); };
    const m = this.mark('strip', this.pos.x, this.pos.y, this.pos.z, 3.1, len(), this.yaw); this.ctx.audio.sfx('dragon_roar', { at: this.pos, volume: 0.5, pitch: 0.7 }); let puff = 0;
    yield* this.wait(wind, (k) => { if (k < 0.7) this.face(p.pos.x, p.pos.z, 1.9); this.forward(-1.7 * DT * (k < 0.8 ? 1 : 0)); this.speed = 2.4; m.yaw = this.yaw; m.x = this.pos.x; m.z = this.pos.z; m.b = len(); m.k = k; if ((puff -= DT) < 0) { puff = 0.16; _a.set(this.pos.x - Math.sin(this.yaw) * 2.5, this.pos.y + 0.1, this.pos.z - Math.cos(this.yaw) * 2.5); this.ctx.fx.burst('dust', _a, { count: 6, scale: 2 }); } });
    let v = 8, wall = null as ReturnType<Arena['blockedBy']>; const was = [false, false]; this.ctx.engine.shake(0.4);
    for (let u = 0; u < 3; u += DT) {
      v = Math.min(30, v + 60 * DT); this.speed = v; this.forward(v * DT); m.k = 1; if ((puff -= DT) < 0) { puff = 0.06; _a.copy(this.pos).setY(this.pos.y + 0.1); this.ctx.fx.burst('land', _a, { count: 8, scale: 1.8 }); this.ctx.engine.shake(0.3, 0.2); }
      this.prey.forEach((q, i) => { if (!was[i] && q.up && q.height() < 3.4 && this.dist(q) < 3.7) { was[i] = true; q.hurt(this.pos, 21, 'body'); } });
      wall = this.arena.blockedBy(this.pos.x, this.pos.z, this.pos.x + Math.sin(this.yaw) * 4.6, this.pos.z + Math.cos(this.yaw) * 4.6, 2.5); if (wall || Math.hypot(this.pos.x, this.pos.z) > 19.6) break; yield;
    }
    this.unmark(m); _a.set(this.pos.x + Math.sin(this.yaw) * 5, this.pos.y + 2, this.pos.z + Math.cos(this.yaw) * 5);
    if (wall) this.arena.breakPillar(wall, Math.sin(this.yaw), Math.cos(this.yaw)); else { this.ctx.fx.burst('debris', _a, { scale: 2.6 }); this.ctx.fx.burst('explosion', _a, { scale: 0.6 }); }
    this.ctx.audio.sfx('giant_slam', { at: _a, volume: 1 }); this.ctx.engine.shake(0.9, 0.6); this.ctx.engine.hitStop(0.09); yield* this.stun(this.tune.stun * (wall ? 1.25 : 1));
  }
  /** Stars round her head: everything you have, now. */
  *stun(t: number): Script {
    this.dragon.anger = 0; this.speed = 0; this.stunned = true; this.soft = 1; this.base('stunned'); this.onStun?.(true); let star = 0;
    yield* this.wait(t, () => { if ((star -= DT) < 0) { star = 0.55; _a.copy(this.head).y += 2; this.ctx.fx.burst('ko_stars', _a, { count: 4, scale: 0.7 }); } });
    this.stunned = false; this.soft = 0.3; this.onStun?.(false); this.base('stand'); yield* this.wait(0.35);
  }
  /** Up, over, and down on the mark with a wave of dust you jump over. */
  *leap(p = this.target()): Script {
    this.move = 'leap'; this.dragon.play('takeoff'); const up = DRAGON_TIMING.takeoff.hit / this.rate, fly = 1.25 / this.rate, down = DRAGON_TIMING.land.hit / this.rate; const from = this.pos.clone(), to = new THREE.Vector3(p.pos.x + p.vel.x * 0.25, 0, p.pos.z + p.vel.z * 0.25), r = Math.hypot(to.x, to.z), max = this.phase === 3 ? 12 : 17; if (r > max) to.multiplyScalar(max / r);
    to.y = Math.max(-0.2, this.arena.floorAt(to.x, to.z)); const m = this.mark('disc', to.x, to.y, to.z, 6.4); yield* this.wait(up, () => { this.face(to.x, to.z, 5); }); this.air = true; let landing = false; const h = 7 + from.distanceTo(to) * 0.12;
    for (let u = 0; u < fly; u += DT) { const k = u / fly, q = smooth(Math.min(1, k * 1.08)); if (!landing && fly - u <= down) { landing = true; this.dragon.play('land'); } this.pos.set(lerp(from.x, to.x, q), lerp(from.y, to.y, k) + Math.sin(Math.min(1, k) * Math.PI) ** 0.8 * h, lerp(from.z, to.z, q)); if (k < 0.8) this.face(p.pos.x, p.pos.z, 2.5); m.k = 0.25 + 0.75 * k; yield; }
    this.pos.copy(to); this.air = false; this.unmark(m); for (const q of this.prey) if (q.up && q.height() < 4 && this.dist(q) < 6.2) q.hurt(this.pos, 18, 'body');
    yield* this.wave(to, 17);
  }
  /** A ring of force that runs over the floor. */
  *wave(at: THREE.Vector3, R: number): Script { const c = at.clone(), was = [false, false], v = lerp(13, 19, this.tune.tempo), m = this.mark('ring', c.x, c.y, c.z, 4, 3); this.ctx.fx.ring(c, { from: 2, to: R, life: R / v, color: '#ffcf9a', glow: 1.2 }); this.soft = 0.65; for (let r = 5; r < R; r += v * DT) { m.a = r; m.b = Math.max(0, r - 1.5); m.k = 1; this.prey.forEach((q, i) => { if (was[i] || !q.up || q.height() > 0.55) return; const d = Math.hypot(q.pos.x - c.x, q.pos.z - c.z); if (d < r && d > r - 1.7) { was[i] = true; q.hurt(c, 13, 'body'); } }); yield; } this.unmark(m); this.soft = 0.3; }
  *roar(push = true): Script { this.move = 'roar'; this.act('roar'); yield* this.wait(DRAGON_TIMING.roar.hit / this.rate); this.ctx.engine.post.pulse({ chroma: 0.6 }, 0.8); yield* this.wait(1.5 / this.rate, () => { if (push) for (const q of this.prey) { const dx = q.pos.x - this.pos.x, dz = q.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1; if (d < 16) { q.vel.x += (dx / d) * 0.55; q.vel.z += (dz / d) * 0.55; } } }); }

  /** Phase 1: she keeps to the ground. Never the same trick twice in a row; the charge comes round often, it is your chance. */
  /** Seconds before her first blow: long enough to read the title and find the keys, short after a loss. */
  patience = 3.4;
  *ground(): Script {
    let n = 0; yield* this.wait(this.patience);
    for (;;) {
      const p = this.target(), far = this.dist(p) > 12, list = n < 1 ? ['claw'] : n === 1 ? ['fire'] : n % 4 === 2 ? ['charge'] : far ? ['fire', 'leap', 'claw'] : ['claw', 'tail', 'tail', 'fire']; let pick = this.rng.pick(list); if (pick === this.last && list.length > 1) pick = this.rng.pick(list.filter((x) => x !== this.last)); this.last = pick; n++;
      yield* pick === 'claw' ? this.claw(1 + (n > 3 ? this.rng.int(0, this.tune.combo - 1) + (this.tune.combo > 2 ? 1 : 0) : 0)) : pick === 'tail' ? this.tail() : pick === 'fire' ? this.breath() : pick === 'charge' ? this.charge() : this.leap();
      this.move = 'idle'; this.base('stand'); const q = this.target(); yield* this.wait(this.tune.rest * this.rng.range(0.7, 1.1), () => { this.face(q.pos.x, q.pos.z, 1.2); });
      if (Math.hypot(this.pos.x, this.pos.z) > 13) { this.base('walk'); for (let u = 0; u < 2 && Math.hypot(this.pos.x, this.pos.z) > 7; u += DT) { this.speed = 9; this.face(0, 0, 3.2); this.forward(this.speed * DT * 0.95); yield; } this.speed = 0; this.base('stand'); }
    }
  }

  // ---- In the air ----
  /** Fly towards a point like a bird does: the nose leads, the body follows. */
  private steer(x: number, y: number, z: number, speed: number, agile: number): number {
    _a.set(x - this.pos.x, y - this.pos.y, z - this.pos.z); const d = _a.length(); if (d > 0.01) { _a.divideScalar(d); this.dir.lerp(_a, 1 - Math.exp(-agile * DT)).normalize(); }
    this.speed = damp(this.speed, speed, 2.2, DT); this.pos.addScaledVector(this.dir, this.speed * DT); this.yaw = Math.atan2(this.dir.x, this.dir.z); return d;
  }
  fly(x: number, y: number, z: number, speed: number, agile: number): number { return this.steer(x, y, z, speed, agile); }
  *lift_(): Script { this.dragon.play('takeoff'); yield* this.wait(DRAGON_TIMING.takeoff.hit); this.air = true; const y = this.pos.y; yield* this.wait(1.1, (k) => { this.pos.y = y + smooth(k) * 9; }); this.dir.set(Math.sin(this.yaw), 0.4, Math.cos(this.yaw)).normalize(); this.speed = 6; }
  *circle(t: number, r = 33, h = 12): Script { this.move = 'circle'; this.base('fly'); for (let u = 0; u < t; u += DT) { const a = Math.atan2(this.pos.x, this.pos.z) + 0.62; this.steer(Math.sin(a) * r, h + Math.sin(this.clock * 0.7) * 1.6, Math.cos(a) * r, 21, 2.4); yield; } }
  /** Across the place with fire under her. */
  *strafe(): Script {
    this.move = 'strafe'; const p = this.target(), a = Math.atan2(this.pos.x, this.pos.z), sx = Math.sin(a) * 40, sz = Math.cos(a) * 40; this.base('glide');
    for (let u = 0; u < 3.2; u += DT) if (this.steer(sx, 13, sz, 24, 2.6) < 7) { break; } else yield;
    const tx = p.pos.x, tz = p.pos.z, ln = Math.hypot(tx - this.pos.x, tz - this.pos.z) || 1, dx = (tx - this.pos.x) / ln, dz = (tz - this.pos.z) / ln, start = Math.max(4, ln - 24), len = 48, ox = this.pos.x + dx * start, oz = this.pos.z + dz * start, W = 3.1;
    const m = this.mark('strip', ox, 0, oz, W, len, Math.atan2(dx, dz)), warn = 1.25 / this.rate; this.act('fire', { seconds: 4 }); yield* this.wait(warn, (k) => { m.k = k * 0.5; this.steer(tx, 9.5, tz, 13, 3); }); const was = [false, false]; this.flame(true);
    const v = lerp(17, 25, this.tune.tempo);
    for (let u = 0; u < len / v + 0.4; u += DT) {
      const s = u * v; this.steer(ox + dx * (len + 40), 9.5, oz + dz * (len + 40), v, 4); this.flameTo.set(ox + dx * s, 0.3, oz + dz * s); m.k = 0.5 + 0.5 * clamp(s / len);
      this.prey.forEach((q, i) => { if (was[i] || !q.up || q.height() > 3.2) return; const rx = q.pos.x - ox, rz = q.pos.z - oz, al = rx * dx + rz * dz, off = Math.abs(rx * dz - rz * dx); if (off < W && Math.abs(al - s) < 2.6 && !this.shade(q)) { was[i] = true; q.hurt(this.flameTo, 12, 'fire'); } });
      if (Math.round(u / DT) % 4 === 0) { _a.copy(this.flameTo).setY(this.arena.floorAt(this.flameTo.x, this.flameTo.z) + 0.1); if (_a.y > -1) { this.ctx.fx.decal(_a, UP, { size: 4.6, life: 6 }); this.ctx.fx.burst('lava_splash', _a, { count: 6, scale: 0.8 }); } } yield;
    }
    this.flame(false); this.dragon.stopAction(); this.unmark(m); this.base('fly');
  }
  /** Standing right behind a pillar saves you from fire that comes from the front. */
  private shade(q: Prey): boolean { return !!this.arena.blockedBy(this.pos.x, this.pos.z, q.pos.x, q.pos.z, 1) && Math.hypot(q.pos.x - this.pos.x, q.pos.z - this.pos.z) > 9; }
  *volley(): Script {
    this.move = 'volley'; this.base('hover'); const a = Math.atan2(this.pos.x, this.pos.z); for (let u = 0; u < 0.8; u += DT) { this.speed = damp(this.speed, 3, 4, DT); this.pos.x = damp(this.pos.x, Math.sin(a) * 25, 2, DT); this.pos.z = damp(this.pos.z, Math.cos(a) * 25, 2, DT); this.pos.y = damp(this.pos.y, 9, 2, DT); const p = this.target(); this.face(p.pos.x, p.pos.z, 4); this.dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); yield; }
    this.speed = 0; for (let i = 0; i < this.tune.balls; i++) { const p = this.prey[i % this.prey.length].up ? this.prey[i % this.prey.length] : this.target(); this.act('claw', { side: i % 2 ? 1 : -1 }); yield* this.wait(0.24 / this.rate, () => { this.face(p.pos.x, p.pos.z, 4); }); _b.set(p.pos.x + p.vel.x * (i % 2 ? 0.55 : 0.1) + this.rng.range(-1, 1), 0, p.pos.z + p.vel.z * (i % 2 ? 0.55 : 0.1) + this.rng.range(-1, 1)); _b.y = Math.max(-0.1, this.arena.floorAt(_b.x, _b.z)); this.shots.lob(this.head, _b, 1.15 / this.rate, 2.9, 0.85, 5); this.ctx.audio.sfx('dragon_fire', { at: this.head, volume: 0.7, pitch: 1.4 }); yield* this.wait(0.36 / this.rate); }
    yield* this.wait(0.5); this.base('fly'); this.speed = 5;
  }
  /** Claws first, low over the floor: out of the way, or over it. */
  *swoop(): Script {
    this.move = 'swoop'; const p = this.target(); this.base('dive'); const from = this.pos.clone(), dx0 = p.pos.x - from.x, dz0 = p.pos.z - from.z, l0 = Math.hypot(dx0, dz0) || 1, dx = dx0 / l0, dz = dz0 / l0, wind = 1.0 / this.rate, side = Math.max(6, l0 - 22);
    const m = this.mark('strip', from.x + dx * side, 0, from.z + dz * side, 3.2, 46, Math.atan2(dx, dz)); this.ctx.audio.sfx('dragon_roar', { at: this.pos, volume: 0.6, pitch: 1.2 }); yield* this.wait(wind, (k) => { m.k = k; this.steer(from.x + dx * 60, 12, from.z + dz * 60, 7, 5); });
    const was = [false, false], v = lerp(26, 36, this.tune.tempo), s0 = (this.pos.x - from.x) * dx + (this.pos.z - from.z) * dz, len = l0 + 26; let g = false;
    for (let s = s0; s < len; s += v * DT) { const k = clamp((s - s0) / Math.max(4, l0 - s0 - 5)), y = k < 1 ? lerp(12, 0.4, smooth(k)) : 0.4 + Math.max(0, s - l0 - 8) * 0.55; _c.copy(this.pos); this.pos.set(from.x + dx * s, y, from.z + dz * s); this.dir.subVectors(this.pos, _c).normalize(); this.speed = v; this.yaw = Math.atan2(dx, dz); if (!g && k > 0.8) { g = true; this.base('glide'); } m.k = 1; if (y < 3 && this.rng.chance(0.4)) { _a.copy(this.pos).setY(0.1); this.ctx.fx.burst('land', _a, { count: 8, scale: 2 }); } this.prey.forEach((q, i) => { if (!was[i] && q.up && Math.abs(q.pos.y - this.pos.y - 2) < 3.4 && this.dist(q) < 3.6) { was[i] = true; q.hurt(this.pos, 19, 'claw'); } }); yield; }
    this.unmark(m); this.base('fly'); this.speed = 24;
  }
  *sky(): Script {
    let n = 0; yield* this.lift_(); yield* this.circle(2.4);
    for (;;) { if (this.chill >= 3) { yield* this.iced(); continue; } const list = ['strafe', 'volley', 'swoop'], k = n % 3 === 0 ? 'volley' : this.rng.pick(list.filter((x) => x !== this.last)); this.last = k; n++; yield* k === 'strafe' ? this.strafe() : k === 'volley' ? this.volley() : this.swoop(); yield* this.circle(this.tune.rest * 1.2 + 1.3); }
  }
  /** Wings full of ice: she hangs low over the middle and cannot get up. The warm wind from the crater carries you to her back. */
  *iced(): Script {
    this.move = 'iced'; this.marks.clear(); this.onIced?.(true); this.base('fly'); for (let u = 0; u < 4; u += DT) { const d = this.steer(0, 6.4, 0, 15, 3.4); this.speed = Math.min(this.speed, 3 + d * 1.6); if (d < 2.2) break; yield; }
    this.base('hover'); this.speed = 0; this.rideable = true; const y0 = this.yaw; let shiver = 0;
    for (let u = 0; u < this.tune.iced; u += DT) { this.yaw = wrapAngle(y0 + u * 0.35); this.dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); this.pos.x = damp(this.pos.x, Math.sin(this.yaw + 1.57) * 4.6, 2, DT); this.pos.z = damp(this.pos.z, Math.cos(this.yaw + 1.57) * 4.6, 2, DT); this.pos.y = damp(this.pos.y, 5.6 + Math.sin(u * 1.9) * 0.5, 2, DT); if ((shiver -= DT) < 0) { shiver = 0.7; this.ctx.fx.burst('ice', this.chest, { count: 6 }); } yield; }
    this.rideable = false; this.chill = 1; this.onIced?.(false); this.base('fly'); this.speed = 4; this.dir.set(Math.sin(this.yaw), 0.6, Math.cos(this.yaw)).normalize(); yield* this.roarAir(); yield* this.circle(1.5);
  }
  *roarAir(): Script { this.act('roar'); for (let u = 0; u < 1.6; u += DT) { this.steer(this.pos.x + Math.sin(this.yaw) * 20, 14, this.pos.z + Math.cos(this.yaw) * 20, 12, 1.6); yield; } }
  /** With you on her back: up, round the summit, through the cloud tops, and rolls to get rid of you. The mini-game sets `roll`. */
  *carry(): Script {
    this.move = 'carry'; this.ridden = true; this.rideable = false; this.base('fly'); this.speed = 6; this.dir.set(Math.sin(this.yaw), 0.9, Math.cos(this.yaw)).normalize(); this.dragon.anger = 1; this.act('roar');
    for (let u = 0; ; u += DT) { const a = Math.atan2(this.pos.x, this.pos.z) + 0.75, r = 44 + Math.sin(u * 0.55) * 9, h = u < 2 ? 26 : 19 + Math.sin(u * 0.8) * 13; this.steer(Math.sin(a) * r, h, Math.cos(a) * r, 27 + Math.sin(u * 0.8 + 1.4) * -5, 1.9); this.base(this.dir.y < -0.25 ? 'glide' : 'fly'); yield; }
  }
  /** All three spikes are broken: she comes down hard in the middle of the place. */
  *crash(): Script {
    this.move = 'crash'; this.ridden = false; this.roll = 0; this.base('glide'); this.dragon.anger = 0; const from = this.pos.clone(), l = Math.hypot(from.x, from.z) || 1, ex = (from.x / l) * 4, ez = (from.z / l) * 4, T = 1.5, m = this.mark('disc', ex, 0, ez, 7);
    for (let u = 0; u < T; u += DT) { const k = u / T; _c.copy(this.pos); this.pos.set(lerp(from.x, ex, k), lerp(from.y, 0, k * k), lerp(from.z, ez, k)); this.dir.subVectors(this.pos, _c).normalize(); this.speed = 26; this.yaw = Math.atan2(-from.x, -from.z); this.roll = Math.sin(k * 9) * 0.5 * (1 - k); m.k = k; yield; }
    this.unmark(m); this.roll = 0; this.pos.set(ex, 0, ez); this.air = false; this.emit('slam', this.pos); this.ctx.engine.hitStop(0.12); this.ctx.engine.shake(1, 0.8); for (const q of this.prey) if (q.up && this.dist(q) < 7 && q.height() < 4) { const d = this.dist(q) || 1; q.vel.set(((q.pos.x - this.pos.x) / d) * 14, 9, ((q.pos.z - this.pos.z) / d) * 14); }
    yield* this.stun(this.tune.stun * 1.35); this.chill = 0; yield* this.roar(); yield* this.sky();
  }
  /** A full turn is no turn. */
  rollDone(): void { this.roll = 0; this.rollS = 0; }
  thrownOff(): void { this.ridden = false; this.chill = 1; this.roll = 0; this.run(this.afterThrow(), 'circle'); }
  private *afterThrow(): Script { this.base('fly'); yield* this.circle(2.5); yield* this.skyAgain(); }
  private *skyAgain(): Script { const g = this.sky(); for (;;) { if (this.chill >= 3) yield* this.iced(); yield* this.volley(); yield* this.circle(2); yield* this.strafe(); yield* this.circle(2); if (!g) return; } }

  // ---- The crater wakes ----
  *desperate(): Script {
    let n = 0; yield* this.wait(0.5);
    for (;;) {
      const jumps = Math.min(2, this.tune.combo); for (let i = 0; i < jumps; i++) { yield* this.leap(); yield* this.wait(0.5 / this.rate); }
      yield* n % 2 ? this.sweep() : this.breath(); if (n % 3 === 2) yield* this.claw(this.tune.combo);
      // Out of breath: the chance.
      this.move = 'tired'; this.dragon.play('hurt'); yield* this.stun(this.tune.stun * 0.95); if (n % 2 === 0) yield* this.roar(); n++; yield* this.wait(this.tune.rest * 0.6);
    }
  }
  /** From the middle, fire all the way round, slowly: run ahead of it, or stand behind a pillar. */
  *sweep(): Script {
    this.move = 'sweep'; this.base('walk'); for (let u = 0; u < 2.2 && Math.hypot(this.pos.x, this.pos.z) > 1.2; u += DT) { this.speed = 9; this.face(0, 0, 4); this.forward(9 * DT); yield; } this.speed = 0; this.base('stand'); const p = this.target(), s = this.rng.sign(), half = 0.24, R = 25, w = lerp(0.55, 0.98, this.tune.tempo), T = 5.6 / w; this.yaw = wrapAngle(Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z) - s * 1.0);
    const hit = DRAGON_TIMING.fire.hit / this.rate, m = this.mark('cone', this.pos.x, this.pos.y, this.pos.z, R, half, this.yaw); this.act('fire', { seconds: T * this.rate }); this.dragon.anger = 1; yield* this.wait(hit, (k) => { m.k = k; }); this.flame(true);
    for (let u = 0; u < T; u += DT) { this.yaw = wrapAngle(this.yaw + s * w * DT); m.yaw = this.yaw; m.k = 1; const sx = Math.sin(this.yaw), sz = Math.cos(this.yaw), wall = this.arena.blockedBy(this.pos.x, this.pos.z, this.pos.x + sx * R, this.pos.z + sz * R, 1.6), reach = wall ? Math.hypot(wall.x - this.pos.x, wall.z - this.pos.z) : 15; this.flameTo.set(this.pos.x + sx * reach, 0.8, this.pos.z + sz * reach); if (u > 0.15) for (const q of this.prey) if (q.up && q.height() < 2.6 && this.seen(q, this.yaw, half * 0.8, R)) q.hurt(this.pos, 12, 'fire'); yield; }
    this.flame(false); this.unmark(m); this.dragon.anger = 0; yield* this.wait(0.4);
  }

  // ---- Every step, every frame ----
  step(dt: number): void { this.prev.copy(this.pos); this.clock += dt; if (this.script?.next().done) this.script = null; }
  lookAt(p: THREE.Vector3 | null): void { this.looking = p !== null; if (p) this.lookP.copy(p); }
  draw(dt: number, alpha: number): void {
    const d = this.dragon; _a.lerpVectors(this.prev, this.pos, alpha); this.rollS = this.ridden ? this.roll : damp(this.rollS, this.roll, 9, dt);
    if (!this.air && !this.ridden) { const f = Math.max(-0.4, Math.min(0.2, this.arena.floorAt(this.pos.x, this.pos.z))); this.lift = damp(this.lift, f - this.pos.y, 10, dt); _a.y += this.lift; } else this.lift = 0;
    if (this.air) _b.copy(this.dir); else _b.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); if (this.air && this.dragon.base === 'hover') _b.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    d.moveTo(_a, _b, this.speed); d.lookAt(this.looking ? this.lookP : null);
    // A roll turns her round her own middle, not round her feet.
    if (Math.abs(this.rollS) > 0.001) { const h = 3.4 * SIZE; d.root.rotation.z = this.rollS; _c.set(Math.sin(-this.rollS) * -h, h - Math.cos(this.rollS) * h, 0).applyAxisAngle(UP, d.root.rotation.y); _c.x *= -1; _c.z *= -1; d.root.position.add(_c); } else d.root.rotation.z = 0;
    d.update(dt * (this.air && !this.dragon.action ? 1 : this.rate)); this.head.copy(d.hitSpheres[0].position); this.chest.copy(d.hitSpheres[2].position);
    if (this.flaming) { this.fire.position.setFromMatrixPosition(d.mouth.matrixWorld); this.fire.dir.subVectors(this.flameTo, this.fire.position).normalize(); this.roarLoop?.move(this.fire.position); }
    this.frostK = damp(this.frostK, this.chill / 3, 4, dt); this.frost.active = this.chill > 0; this.frost.rate = 0.4 + this.chill * 0.9; this.frost.position.copy(this.chest);
  }
  dispose(): void { this.roarLoop?.stop(0); this.dragon.dispose(); }
}
export { dampAngle };
