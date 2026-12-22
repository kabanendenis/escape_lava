// Melee for everyone: the player, bots, skeletons, bosses with a Fighter-like target. Three-hit combos, a charged spin,
// a falling smash, shields, knockback that grows as health drops. No blood: sparks, stars and big sounds.
import * as THREE from 'three';
import type { Ctx, MoveIntent } from '../core/types';
import { clamp, wrapAngle } from '../core/math';
import { weaponModel } from './armoury';
import type { Character } from './character';
import type { CharacterMotor } from './motor';

export interface WeaponStats {
  id: string; model: string | null;
  damage: number;
  /** 1 = normal swing time; higher is faster. */
  speed: number;
  reach: number; knock: number; twoHanded?: boolean;
  element?: 'fire' | 'ice';
}
export const FISTS: WeaponStats = { id: 'fists', model: null, damage: 7, speed: 1.35, reach: 1.9, knock: 7 };

interface Swing { clip: string; wind: number; active: number; rest: number; dmg: number; knock: number; arc: number; lunge: number; up: number }
const ONE: Swing[] = [
  { clip: 'Melee_1H_Attack_Slice_Diagonal', wind: 0.13, active: 0.1, rest: 0.17, dmg: 1, knock: 0.7, arc: 2.2, lunge: 5, up: 0.35 },
  { clip: 'Melee_1H_Attack_Slice_Horizontal', wind: 0.12, active: 0.1, rest: 0.18, dmg: 1, knock: 0.8, arc: 2.6, lunge: 5, up: 0.35 },
  { clip: 'Melee_1H_Attack_Chop', wind: 0.2, active: 0.1, rest: 0.3, dmg: 1.7, knock: 1.6, arc: 1.9, lunge: 7, up: 0.6 },
];
const TWO: Swing[] = [
  { clip: 'Melee_2H_Attack_Slice', wind: 0.18, active: 0.12, rest: 0.2, dmg: 1, knock: 0.9, arc: 2.8, lunge: 5, up: 0.4 },
  { clip: 'Melee_2H_Attack_Chop', wind: 0.2, active: 0.11, rest: 0.22, dmg: 1.2, knock: 1, arc: 2, lunge: 6, up: 0.4 },
  { clip: 'Melee_2H_Attack_Spin', wind: 0.2, active: 0.2, rest: 0.34, dmg: 1.6, knock: 1.6, arc: 6.3, lunge: 6, up: 0.6 },
];
const BARE: Swing[] = [
  { clip: 'Melee_Unarmed_Attack_Punch_A', wind: 0.1, active: 0.09, rest: 0.14, dmg: 1, knock: 0.7, arc: 1.9, lunge: 5, up: 0.3 },
  { clip: 'Melee_Unarmed_Attack_Punch_A', wind: 0.1, active: 0.09, rest: 0.14, dmg: 1, knock: 0.7, arc: 1.9, lunge: 5, up: 0.3 },
  { clip: 'Melee_Unarmed_Attack_Kick', wind: 0.16, active: 0.1, rest: 0.26, dmg: 1.8, knock: 1.7, arc: 1.9, lunge: 6, up: 0.6 },
];
const SPIN: Swing = { clip: 'Melee_2H_Attack_Spinning', wind: 0.06, active: 0.36, rest: 0.3, dmg: 2.1, knock: 2, arc: 6.3, lunge: 9, up: 0.7 };
const SMASH: Swing = { clip: 'Melee_1H_Attack_Jump_Chop', wind: 0.05, active: 0.9, rest: 0.28, dmg: 1.9, knock: 1.5, arc: 6.3, lunge: 0, up: 0.9 };
export const CHARGE_TIME = 0.55;

/** Anything that can be hit. Fighter implements it; bosses, crates and dummies may too. */
export interface Target {
  team: number; alive: boolean;
  /** Centre and size used for reach. */
  center(out: THREE.Vector3): THREE.Vector3; radius: number;
  hurt(hit: Hit): boolean;
}
export interface Hit { by: Fighter | null; damage: number; knock: THREE.Vector3; at: THREE.Vector3; heavy: boolean; element?: 'fire' | 'ice' }

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _hit: Hit = { by: null, damage: 0, knock: new THREE.Vector3(), at: new THREE.Vector3(), heavy: false };

export interface FighterOptions { name: string; team: number; motor: CharacterMotor; character: Character; weapon?: WeaponStats; shield?: string | null; maxHp?: number; /** Armour points on top of health, from loadout.shieldFor(save). Hits eat them first. */ armour?: number; human?: boolean }

export class Fighter implements Target {
  name: string; team: number; motor: CharacterMotor; character: Character;
  weapon: WeaponStats; maxHp: number; hp: number;
  /** The armour layer over health: drawn as a second bar. While it holds, hits push less. */
  armour: number; maxArmour: number;
  human: boolean;
  alive = true; radius = 0.7;
  /** Shield strength 0..1. Blocking drains it, rest refills it. */
  guard = 1; blocking = false; hasShield: boolean;
  invuln = 0; frozen = 0; burning = 0;
  charge = 0; combo = 0; swing: Swing | null = null; t = 0;
  lastBy: Fighter | null = null; lastByAt = -99;
  kos = 0; dealt = 0;
  onHurt: ((h: Hit, blocked: boolean) => void) | null = null;
  onHitSomeone: ((t: Target, h: Hit) => void) | null = null;
  readonly struck = new Set<Target>();
  queued = false; swingId = 0;

  constructor(readonly combat: Combat, o: FighterOptions) {
    this.name = o.name; this.team = o.team; this.motor = o.motor; this.character = o.character; this.maxHp = this.hp = o.maxHp ?? 100; this.armour = this.maxArmour = o.armour ?? 0; this.human = !!o.human;
    this.weapon = o.weapon ?? FISTS; this.hasShield = !!o.shield;
    this.equip(this.weapon); if (o.shield) o.character.hold('l', o.shield);
  }
  equip(w: WeaponStats): void {
    this.weapon = w; this.character.hold('r', w.model && weaponModel(this.combat.ctx.assets, w.id, w.model));
    this.character.idle = w.twoHanded ? 'Melee_2H_Idle' : w.model ? 'Idle_A' : 'Melee_Unarmed_Idle';
  }
  center(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.motor.pos).setY(this.motor.pos.y + 1.15); }
  get busy(): boolean { return this.swing !== null; }
  /** 0..1 while winding up, for bots that dodge and for warning marks. */
  get winding(): number { return this.swing && this.t < this.swing.wind / this.weapon.speed ? this.t / (this.swing.wind / this.weapon.speed) : 0; }

  hurt(h: Hit): boolean {
    if (!this.alive || this.invuln > 0) return false;
    _a.copy(h.at).sub(this.motor.pos);
    const front = Math.cos(wrapAngle(Math.atan2(_a.x, _a.z) - this.motor.yaw)) > 0.15;
    const blocked = this.blocking && front && this.guard > 0;
    let dmg = h.damage, k = this.armour > 0 ? 0.85 : 1 + (1 - this.hp / this.maxHp) * 0.9;
    if (blocked) { this.guard = Math.max(0, this.guard - h.damage / 55); dmg *= 0.12; k *= 0.4; if (this.guard === 0) { this.blocking = false; this.motor.state = 'frozen'; this.frozen = 0.7; } }
    const eaten = Math.min(this.armour, dmg);
    this.armour -= eaten; this.hp = Math.max(0, this.hp - (dmg - eaten));
    if (h.by) { this.lastBy = h.by; this.lastByAt = this.combat.time; h.by.dealt += dmg; }
    if (h.element === 'fire') this.burning = Math.max(this.burning, 2);
    if (h.element === 'ice' && !blocked) this.frozen = Math.max(this.frozen, 0.55);
    this.invuln = blocked ? 0.08 : 0.22;
    const n = h.knock.length();
    if (n > 0.1) {
      this.motor.knock(h.knock.x * k, h.knock.y * k, h.knock.z * k, blocked ? 0.1 : clamp(n * k * 0.022, 0.18, 0.75));
      if (!blocked) { this.cancel(); this.motor.yaw = Math.atan2(-h.knock.x, -h.knock.z); }
    }
    this.character.flash();
    this.combat.feedback(this, h, blocked);
    this.onHurt?.(h, blocked);
    if (this.hp <= 0) this.combat.ko(this, 'hit');
    return true;
  }
  heal(v: number): void { this.hp = Math.min(this.maxHp, this.hp + v); }
  cancel(): void { this.swing = null; this.queued = false; this.charge = 0; this.motor.speedMult = 1; }
  revive(at: THREE.Vector3Like, yaw = 0): void {
    this.alive = true; this.hp = this.maxHp; this.armour = this.maxArmour; this.guard = 1; this.invuln = 2; this.frozen = this.burning = 0; this.lastBy = null; this.cancel();
    this.motor.teleport(at, yaw); this.character.visible = true; this.character.anim.release(0);
  }
}

export type KoCause = 'hit' | 'lava' | 'fall';

export class Combat {
  readonly fighters: Fighter[] = [];
  /** Extra things that can be hit: boss parts, crates. */
  readonly targets: Target[] = [];
  time = 0;
  friendlyFire = false;
  onKo: ((f: Fighter, by: Fighter | null, cause: KoCause) => void) | null = null;
  onHit: ((victim: Target, h: Hit, blocked: boolean) => void) | null = null;
  constructor(readonly ctx: Ctx) {}
  add(o: FighterOptions): Fighter { const f = new Fighter(this, o); this.fighters.push(f); return f; }

  ko(f: Fighter, cause: KoCause): void {
    if (!f.alive) return;
    f.alive = false; f.hp = 0; f.cancel();
    const by = f.lastBy && f.lastBy !== f && this.time - f.lastByAt < 6 ? f.lastBy : null;
    if (by) by.kos++;
    if (cause === 'hit') f.character.anim.once('Death_A', { hold: 99 });
    this.onKo?.(f, by, cause);
  }

  /** Before motor.step: turns buttons into swings and blocks, and slows the motor while busy. */
  control(f: Fighter, want: MoveIntent, dt: number): void {
    f.invuln = Math.max(0, f.invuln - dt);
    if (!f.alive) { want.x = want.z = 0; want.jump = want.dash = false; return; }
    if (f.burning > 0) { f.burning -= dt; f.hp = Math.max(1, f.hp - 3 * dt); }
    if (f.frozen > 0) { f.frozen -= dt; want.x = want.z = 0; want.jump = want.dash = want.attack = want.attackHeld = want.block = false; if (f.frozen <= 0 && f.motor.state === 'frozen') f.motor.state = 'move'; }
    const down = f.motor.state === 'knocked' || f.motor.state === 'climb';
    f.blocking = f.hasShield && want.block && !f.swing && !down && f.guard > 0.05;
    f.guard = clamp(f.guard + (f.blocking ? 0 : dt * 0.28));
    if (f.blocking) f.character.anim.once('Melee_Blocking', { arms: true, seconds: 0.2, hold: 0.05, fade: 0.05 });

    if (want.attack && !down) { if (f.swing) f.queued = f.swing !== SPIN; else this.begin(f, f.motor.grounded ? this.next(f) : SMASH); }
    // Hold to charge a spin.
    if (want.attackHeld && !f.swing && !down) f.charge = Math.min(CHARGE_TIME * 1.6, f.charge + dt);
    else if (f.charge >= CHARGE_TIME && !f.swing && !down) { f.charge = 0; this.begin(f, SPIN); } else if (!want.attackHeld) f.charge = 0;

    if (f.swing) this.advance(f, dt);
    f.motor.speedMult = f.swing ? (f.swing === SMASH ? 0.6 : 0.42) : f.blocking ? 0.45 : f.charge > 0.2 ? 0.6 : 1;
  }
  private next(f: Fighter): Swing { const l = f.weapon.model === null ? BARE : f.weapon.twoHanded ? TWO : ONE; return l[f.combo % l.length]; }
  private begin(f: Fighter, s: Swing): void {
    f.swing = s; f.t = 0; f.queued = false; f.struck.clear(); f.swingId++; f.charge = 0;
    const total = (s.wind + s.active + s.rest) / f.weapon.speed;
    f.character.anim.once(s.clip, { arms: s !== SPIN && s !== SMASH && f.motor.pace > 0.3, seconds: total, fade: 0.04 });
    // Turn toward the nearest rival in front and close the last metre: small hands need a little help.
    const t = this.aim(f, f.weapon.reach + 3.2, 1.25);
    if (t) { t.center(_a).sub(f.motor.pos); f.motor.yaw = Math.atan2(_a.x, _a.z); const gap = Math.hypot(_a.x, _a.z) - f.weapon.reach * 0.75; if (gap > 0) { const v = Math.min(14, s.lunge + gap * 4); f.motor.vel.x = Math.sin(f.motor.yaw) * v; f.motor.vel.z = Math.cos(f.motor.yaw) * v; } }
    if (s === SMASH) f.motor.vel.y = Math.min(f.motor.vel.y, 4);
    this.ctx.audio.sfx(f.weapon.twoHanded || s === SPIN || s === SMASH ? 'swing_heavy' : 'swing_light', { at: f.motor.pos, jitter: 0.08 });
  }
  /** Nearest enemy within `range` and `halfAngle` of where f looks. */
  aim(f: Fighter, range: number, halfAngle: number): Target | null {
    let best: Target | null = null, score = Infinity;
    const look = (t: Target): void => {
      if (!t.alive || t === f || (t.team === f.team && !this.friendlyFire)) return;
      t.center(_b).sub(f.motor.pos);
      if (Math.abs(_b.y - 1.1) > 3) return;
      const d = Math.hypot(_b.x, _b.z) - t.radius, a = Math.abs(wrapAngle(Math.atan2(_b.x, _b.z) - f.motor.yaw));
      if (d > range || (a > halfAngle && d > 1.2)) return;
      const s = d + a * 1.5; if (s < score) { score = s; best = t; }
    };
    for (const t of this.fighters) look(t);
    for (const t of this.targets) look(t);
    return best;
  }
  private advance(f: Fighter, dt: number): void {
    const s = f.swing!, sp = f.weapon.speed, wind = s.wind / sp, active = s.active / sp, end = wind + active + s.rest / sp;
    f.t += dt;
    if (s === SMASH) {
      // Falls with the blow and bursts on landing.
      if (!f.motor.grounded) { f.motor.vel.y -= 38 * dt; if (f.t > 1.2) f.cancel(); return; }
      if (f.t < 50) { f.t = 100; this.sweep(f, s, f.weapon.reach + 1.1); this.ctx.fx.ring(f.motor.pos, { to: f.weapon.reach + 1.6 }); this.ctx.fx.burst('dust', f.motor.pos); this.ctx.audio.sfx('hit_heavy', { at: f.motor.pos }); if (f.human) this.ctx.engine.shake(0.35); return; }
      if (f.t > 100 + s.rest / sp) f.cancel();
      return;
    }
    if (f.t >= wind && f.t < wind + active + dt) this.sweep(f, s, f.weapon.reach);
    if (f.t >= wind + active && f.queued) { f.combo = (f.combo + 1) % 3; this.begin(f, this.next(f)); return; }
    if (f.t >= end) { f.combo = 0; f.cancel(); }
  }
  private sweep(f: Fighter, s: Swing, reach: number): void {
    const test = (t: Target): void => {
      if (!t.alive || t === f || (t.team === f.team && !this.friendlyFire) || f.struck.has(t)) return;
      t.center(_b); _c.copy(_b).sub(f.motor.pos);
      if (_c.y - 1.15 > 2.4 + t.radius || _c.y - 1.15 < -2.6 - t.radius) return;
      const d = Math.hypot(_c.x, _c.z);
      if (d - t.radius > reach) return;
      if (d > 0.9 && Math.abs(wrapAngle(Math.atan2(_c.x, _c.z) - f.motor.yaw)) > s.arc / 2) return;
      f.struck.add(t);
      const inv = d > 0.05 ? 1 / d : 0, push = f.weapon.knock * s.knock;
      _hit.by = f; _hit.damage = f.weapon.damage * s.dmg; _hit.heavy = s.dmg >= 1.5; _hit.element = f.weapon.element;
      _hit.knock.set(inv ? _c.x * inv * push : Math.sin(f.motor.yaw) * push, push * s.up + 2, inv ? _c.z * inv * push : Math.cos(f.motor.yaw) * push);
      _hit.at.copy(f.motor.pos).lerp(_b, 0.75).setY(_b.y);
      if (t.hurt(_hit)) { f.motor.refresh(); f.onHitSomeone?.(t, _hit); if (f.human) this.ctx.engine.hitStop(_hit.heavy ? 0.085 : 0.04); }
    };
    for (const t of this.fighters) test(t);
    for (const t of this.targets) test(t);
  }
  feedback(victim: Fighter, h: Hit, blocked: boolean): void {
    const { fx, audio, engine } = this.ctx, near = victim.human || !!h.by?.human;
    fx.burst(blocked ? 'spark' : h.heavy ? 'hit_heavy' : 'hit', h.at, { dir: h.knock });
    if (h.element && !blocked) fx.burst(h.element === 'fire' ? 'lava_splash' : 'ice', h.at, { count: 8 });
    audio.sfx(blocked ? 'block' : h.heavy ? 'hit_heavy' : 'hit', { at: h.at, volume: near ? 1 : 0.6, jitter: 0.08 });
    if (victim.human) { engine.shake(h.heavy ? 0.6 : 0.35); audio.sfx('hurt', { at: h.at, volume: 0.6 }); }
    this.onHit?.(victim, h, blocked);
  }
  step(dt: number): void { this.time += dt; }
}
