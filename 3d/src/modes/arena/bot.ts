// How a rival thinks. Everybody runs on the same motor and the same weapons as the player; ranks differ in how early they
// notice things, how often they are silly, and in what they understand: ranks 1–2 run up and swing, rank 3 waits for a
// miss and minds the edge, rank 4 baits, blocks at the last moment and shoves outward, rank 5 also waits for you at the
// edge and works with its friends.
import type { MoveIntent } from '../../core/types';
import { clamp, lerp, wrapAngle, type Rng } from '../../core/math';
import { MOVES, type Combat, type Fighter } from '../../game/combat';
import { SKILL, type Skill } from '../../game/bots';
import type { Arena } from './arenas/base';
import type { Item, Items } from './items';
import type { Spec } from './roster';
import type { Key } from './strings';

export interface Mind { arena: Arena; combat: Combat; items: Items; rng: Rng; bots: Bot[]; say(b: Bot, key: Key, chance: number): void }
type Plan = 'attack' | 'space' | 'item' | 'ledge' | 'rest' | 'silly' | 'throw';
interface Notice { id: number; at: number; done: boolean }
const _e = { x: 0, z: 0 }, _d = { x: 0, z: 0 }, _n = { x: 0, y: 0, z: 0 };

export class Bot {
  sk: Skill; plan: Plan = 'space'; target: Fighter | null = null; item: Item | null = null;
  /** For the checks: what it is doing and why it stands. */ note = '';
  private until = 0; private next = 0; private time = 0; private readonly seen: Notice[] = [];
  private gx = 0; private gz = 0; private field: Float32Array; private fieldAt = -9;
  private react: 'none' | 'block' | 'parry' | 'dash' | 'back' = 'none'; private reactAt = 0; private reactEnd = 0; private rx = 0; private rz = 0;
  private side = 1; private chain = 0; private rest = 0; private dashIn = false; private smash = false; private chargeT = 0; private bait = false; private careless = false; private silly = 0;
  private leapUntil = -9; private lx = 0; private lz = 0; private ly = 0; private usedAir = false; private airAt = 0; private aimErr = 0; private landAt = -9; private hold = 0;
  private stillX = 0; private stillZ = 0; private stillAt = 0; private pressed = 0;
  heavy = false;
  constructor(readonly f: Fighter, readonly spec: Spec, readonly w: Mind) { this.sk = SKILL[spec.level]; this.field = new Float32Array(w.arena.nav.y.length); this.reset(); }
  get level(): number { return this.spec.level; }
  reset(): void { this.sk = SKILL[this.spec.level]; this.plan = 'space'; this.target = null; this.item = null; this.until = this.next = 0; this.time = 0; this.react = 'none'; this.leapUntil = -9; this.usedAir = false; this.chain = 0; this.rest = this.w.rng.range(0, 0.5); this.chargeT = 0; this.seen.length = 0; this.stillAt = 0; this.side = this.w.rng.sign(); this.silly = 0; this.landAt = -9; this.hold = 0; this.fieldAt = -9; }

  think(dt: number, o: MoveIntent): void {
    const f = this.f, m = f.motor, nav = this.w.arena.nav; this.time += dt; this.hold = Math.max(0, this.hold - dt); this.rest = Math.max(0, this.rest - dt); this.pressed = Math.max(0, this.pressed - dt);
    o.x = o.z = 0; o.jump = o.dash = o.attack = o.attackHeld = o.block = o.use = false; o.jumpHeld = this.hold > 0;
    if (!f.alive) return;
    if (!f.swing && !f.blocking) m.faceYaw = null;
    if (m.grounded || m.state === 'climb') { this.usedAir = false; this.airAt = this.time; if (this.time > this.leapUntil) this.leapUntil = -9; } else if (m.vel.y > 15) this.usedAir = false;
    const y = nav.floor(m.pos.x, m.pos.z);
    if (!m.grounded && m.state !== 'climb' && (y < -900 || m.pos.y < y - 0.5)) { this.recover(o); return; }
    if (f.helpless || m.state === 'climb') { this.react = 'none'; this.chargeT = 0; return; }
    if (this.leapUntil > this.time && !m.grounded) { this.toward(this.lx, this.lz, o, 1); return; }
    this.watch();
    if (this.react !== 'none' && this.answer(o)) { this.brake(o); return; }
    if (this.flee(o)) { this.note = 'flee'; this.brake(o); return; }
    if ((this.next -= dt) <= 0) { this.next = lerp(0.36, 0.1, (this.level - 1) / 4) * this.w.rng.range(0.8, 1.25); this.decide(); }
    this.act(o, dt); this.brake(o); this.unstick(o);
  }

  // ---- Falling and coming back ----
  private recover(o: MoveIntent): void {
    const m = this.f.motor, w = this.w; this.note = 'recover'; this.chargeT = 0;
    if (this.time - this.landAt > 0.16) {
      this.landAt = this.time; const keep = this.leapUntil > this.time && m.pos.y > this.ly - 1.5;
      if (!keep && w.arena.nav.nearest(m.pos.x + m.vel.x * 0.12, m.pos.z + m.vel.z * 0.12, this.level >= 3 ? 0.9 : 0, _n, m.pos.y + 5.5)) { this.lx = _n.x; this.lz = _n.z; this.ly = _n.y; }
      this.aimErr = w.rng.range(-1, 1) * this.sk.jumpError * 0.35;
    }
    const dx = this.lx - m.pos.x, dz = this.lz - m.pos.z, d = Math.hypot(dx, dz) || 1, a = Math.atan2(dx, dz) + this.aimErr; o.x = Math.sin(a); o.z = Math.cos(a);
    if (m.state === 'knocked' || m.state === 'off') return;
    if (this.time - this.airAt < this.sk.reaction * 0.8) return;
    // Clever ones keep the second jump until it is needed, silly ones waste it at once.
    const low = m.pos.y < this.ly + (d > 4 ? 1.2 : 0.1), falling = m.vel.y < (this.level >= 3 ? -1 : 4);
    if (!this.usedAir && falling && (low || this.level <= 1)) { o.jump = o.jumpHeld = true; this.hold = 0.35; this.usedAir = true; this.airAt = this.time - 9; return; }
    if (this.usedAir && m.dashReady >= 1 && d > 2 && m.vel.y < 3 && m.pos.y > this.ly - 2.4 && w.rng.chance(0.12 + this.sk.risk * 0.5)) o.dash = true;
  }

  // ---- Seeing a blow come ----
  private watch(): void {
    const f = this.f, m = f.motor, all = this.w.combat.fighters, rng = this.w.rng;
    for (let i = 0; i < all.length; i++) {
      const e = all[i]; if (e === f || e.team === f.team || !e.alive) continue; const n = (this.seen[i] ??= { id: -1, at: 0, done: true }), s = e.swing;
      if (!s) continue; if (n.id !== e.swingId) { n.id = e.swingId; n.at = this.time + this.sk.reaction * rng.range(0.75, 1.2); n.done = false; }
      if (n.done || this.time < n.at) continue; n.done = true;
      const dx = m.pos.x - e.motor.pos.x, dz = m.pos.z - e.motor.pos.z, d = Math.hypot(dx, dz) - f.radius, left = e.strikesIn; if (s.kind !== 'smash' && left < 0) continue;
      const reach = e.reach * (s.reach ?? 1) + (s.quake ?? 0) + s.lunge * 0.16 + 0.6; if (d > reach || (s.arc < 6 && d > 1 && Math.abs(wrapAngle(Math.atan2(dx, dz) - e.motor.yaw)) > 1)) continue;
      if (f.swing && f.t > (f.swing.wind / f.weapon.speed) * 0.7 && f.t < (f.swing.wind + f.swing.active) / f.weapon.speed) continue;
      const guardy = this.spec.style === 'guard'; if (!rng.chance(this.sk.dodge * (s.kind === 'light' ? 0.5 : 0.85) + (guardy ? 0.12 : 0))) continue;
      const big = s.kind === 'charge' || (s.guard ?? 1) > 1.7 || s.quake, canBlock = f.hasShield && f.guard > 0.3 && !s.quake, canDash = m.dashReady >= 1 && this.level >= 2 && this.dashSpot(e);
      if (canBlock && (guardy ? !big || !canDash : !canDash || rng.chance(big ? 0.15 : 0.55))) { this.react = this.level >= 3 && left > 0.09 && rng.chance(this.sk.dodge * 0.55) ? 'parry' : 'block'; this.reactAt = this.time + (this.react === 'parry' ? Math.max(0, left - 0.1) : 0); this.reactEnd = this.time + Math.max(0.1, left) + s.active + 0.12; }
      else if (canDash) { this.react = 'dash'; this.reactAt = this.time + Math.max(0, left - 0.1); this.reactEnd = this.reactAt + 0.15; }
      else { this.react = 'back'; this.rx = dx / (d || 1); this.rz = dz / (d || 1); this.reactAt = this.time; this.reactEnd = this.time + 0.3; }
      this.chargeT = 0;
    }
  }
  /** Through the attacker or to the side, wherever there is floor. */
  private dashSpot(e: Fighter): boolean {
    const m = this.f.motor, nav = this.w.arena.nav, a = Math.atan2(e.motor.pos.x - m.pos.x, e.motor.pos.z - m.pos.z), first = this.side;
    for (const k of [0.75 * first, -0.75 * first, 1.6 * first, -1.6 * first, Math.PI]) { const x = Math.sin(a + k), z = Math.cos(a + k); if (nav.safe(m.pos.x + x * 4.6, m.pos.z + z * 4.6) && nav.safe(m.pos.x + x * 2.4, m.pos.z + z * 2.4)) { this.rx = x; this.rz = z; return true; } }
    return false;
  }
  private answer(o: MoveIntent): boolean {
    if (this.time > this.reactEnd) { this.react = 'none'; if (this.level >= 3 && this.f.riposte > 0) { this.plan = 'attack'; this.until = this.time + 1.2; this.rest = 0; this.chain = 2; } return false; }
    if (this.time < this.reactAt) return this.react === 'parry'; this.note = this.react;
    if (this.react === 'block' || this.react === 'parry') { o.block = true; return true; }
    o.x = this.rx; o.z = this.rz; if (this.react === 'dash') { o.dash = true; this.react = 'none'; } return true;
  }

  // ---- Hot floor, machines, bombs ----
  private flee(o: MoveIntent): boolean {
    const a = this.w.arena, m = this.f.motor, nav = a.nav, x = m.pos.x, z = m.pos.z, lead = 0.3 + this.sk.dodge * 1.1;
    for (const t of a.threats) {
      if (t.soon > lead) continue; const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz); if (d > t.r + 0.5) continue;
      if (this.level <= 2 && (Math.floor(this.time * 1.4) + this.spec.name.length) % (this.level + 1) === 0) continue;
      if (t.low && t.soon < 0.34 && m.grounded && !this.heavy) { o.jump = o.jumpHeld = true; this.hold = 0.3; }
      nav.toEdge(x, z, _e); const inward = clamp((3.5 - nav.room(x, z)) / 2); let vx = dx / (d || 1) - _e.x * inward * 1.3, vz = dz / (d || 1) - _e.z * inward * 1.3; const l = Math.hypot(vx, vz); if (l < 0.2) { vx = this.side; vz = 0; }
      o.x = vx / (l || 1); o.z = vz / (l || 1); if (t.soon < 0.35 && !t.low && m.dashReady >= 1 && this.level >= 3 && nav.safe(x + o.x * 4.4, z + o.z * 4.4)) o.dash = true; return true;
    }
    if (m.grounded && !nav.safe(x, z) && (this.level > 1 || this.time % 3 > 0.7) && nav.nearest(x, z, 1.1, _n, m.pos.y + 4)) { this.go(_n.x, _n.z, o, true); return true; }
    return false;
  }

  // ---- What now ----
  private decide(): void {
    const { f, sk, w } = this, m = f.motor, rng = w.rng; this.careless = this.level <= 2 && rng.chance(sk.mistake * 1.1);
    if (this.silly > this.time) return;
    if (rng.chance(sk.mistake * 0.55)) { this.plan = 'silly'; this.silly = this.time + rng.range(0.35, 0.9); this.chargeT = 0; return; }
    const t = (this.target = this.pick()); if (!t) { this.plan = 'rest'; return; }
    if (w.items.carried(f)) { this.plan = 'throw'; return; }
    const d = Math.hypot(t.motor.pos.x - m.pos.x, t.motor.pos.z - m.pos.z), hurt = 1 - f.hp / f.maxHp, off = !t.motor.grounded && !w.arena.nav.solid(t.motor.pos.x, t.motor.pos.z);
    // Something good on the floor?
    let best: Item | null = null, value = 0.35;
    for (const it of w.items.list) { if (!it.on || !it.landed || it.radius > 0 && it.kind !== 'bomb' || it.fuse >= 0 || !w.arena.nav.safe(it.pos.x, it.pos.z)) continue; const far = Math.hypot(it.pos.x - m.pos.x, it.pos.z - m.pos.z), v = (it.kind === 'heart' ? hurt * 1.7 : it.kind === 'potion' ? 1.2 : it.kind === 'shield' ? 0.85 : 0.7) * sk.items - far * 0.045 - (d < 3 ? 0.3 : 0); if (v > value) { value = v; best = it; } }
    if (best && (this.plan !== 'attack' || rng.chance(sk.items))) { this.plan = 'item'; this.item = best; this.until = this.time + 1.5; return; }
    if (this.plan === 'attack' && this.until > this.time && (f.swing || this.chain > 0)) return;
    if (off && this.level >= 4 && d < 11 && (this.spec.style === 'thief' || rng.chance(sk.risk * 0.4))) { this.plan = 'ledge'; this.until = this.time + 0.6; return; }
    const open = t.helpless || (this.level >= 3 && (t.whiffed < 0.35 || (!!t.swing && t.t > (t.swing.wind + t.swing.active) / t.weapon.speed)));
    const busy = this.crowdOn(t), room = t.human ? (this.level >= 5 ? 3 : this.level >= 3 ? 2 : 1) : 3, style = this.spec.style;
    let go = 0.85 * sk.aggression * (style === 'rusher' ? 0.62 : style === 'guard' ? 0.36 : style === 'trickster' ? 0.46 : 0.42) + (d < f.reach + 1.2 ? 0.14 : 0); if (open) go += 0.6; if (t.hp < t.maxHp * 0.3) go += 0.15; if (f.hp < f.maxHp * 0.25 && this.level >= 3) go -= 0.2; if (w.arena.t > 45) go += 0.15; if (this.rest > 0 && !open) go = 0;
    if (busy >= room && this.plan !== 'attack') go = 0;
    if (rng.chance(go)) { this.plan = 'attack'; this.until = this.time + rng.range(1.2, 2.4); this.chain = 1 + rng.int(0, Math.min(3, Math.round(sk.aggression * 3))); this.dashIn = rng.chance(open ? 0.85 : sk.aggression * (style === 'trickster' || style === 'thief' ? 0.6 : 0.4)); this.smash = this.level >= 2 && rng.chance(style === 'trickster' ? 0.24 : 0.12); this.bait = false; }
    else if (this.plan !== 'space' || this.until < this.time) { this.plan = f.hp < f.maxHp * 0.28 && this.level >= 3 && d < 5 && rng.chance(0.4) ? 'rest' : 'space'; this.until = this.time + rng.range(0.5, 1.2); if (rng.chance(0.4)) this.side = -this.side; this.bait = this.level >= 4 && rng.chance(0.5); }
  }
  private crowdOn(t: Fighter): number { let n = 0; for (const b of this.w.bots) if (b !== this && b.f.alive && b.f.team === this.f.team && b.target === t && b.plan === 'attack') n++; return n; }
  private pick(): Fighter | null {
    let best: Fighter | null = null, score = -1e9; const m = this.f.motor, sk = this.sk, nav = this.w.arena.nav;
    for (const e of this.w.combat.fighters) {
      if (!e.alive || e.team === this.f.team) continue; const d = Math.hypot(e.motor.pos.x - m.pos.x, e.motor.pos.z - m.pos.z); let v = -d + (e === this.target ? 2.2 : 0);
      if (e.team === 2) v -= 3;
      v += (1 - e.hp / e.maxHp) * 5 * sk.teamwork + (e.helpless ? 3 * sk.risk : 0) + clamp(3 - nav.room(e.motor.pos.x, e.motor.pos.z), 0, 3) * sk.risk; if (e === this.f.lastBy) v += 1.5;
      // A friend in trouble comes first.
      if (sk.teamwork > 0.3) for (const a of this.w.combat.fighters) if (a !== this.f && a.alive && a.team === this.f.team && (a.hp < a.maxHp * 0.45 || a.helpless) && Math.hypot(a.motor.pos.x - e.motor.pos.x, a.motor.pos.z - e.motor.pos.z) < 3.5) { v += 4 * sk.teamwork; if (e !== this.target && v > score) this.w.say(this, 'say_ally', 0.02); }
      v -= this.crowdOn(e) * 2.5 * (1 - sk.teamwork * 0.6); if (v > score) { score = v; best = e; }
    }
    return best;
  }

  // ---- Doing it ----
  private act(o: MoveIntent, dt: number): void {
    const { f, w, sk } = this, m = f.motor, t = this.target, nav = w.arena.nav; this.note = this.plan;
    if (this.plan === 'silly') { if (this.level <= 2 && this.time % 0.7 < 0.02) o.attack = true; else if (this.time % 1.1 < 0.02) { o.jump = o.jumpHeld = true; this.hold = 0.2; } return; }
    if (!t?.alive) return;
    const tm = t.motor, px = tm.pos.x + tm.vel.x * 0.14 * sk.predict, pz = tm.pos.z + tm.vel.z * 0.14 * sk.predict, dx = px - m.pos.x, dz = pz - m.pos.z, dist = Math.hypot(dx, dz) || 1, d = dist - t.radius, dy = tm.pos.y - m.pos.y;
    if (f.swing) { // Keep the chain going, and keep pressing toward the rival.
      const s = f.swing, over = f.t > (s.wind + s.active * 0.5) / f.weapon.speed; if (over && s.kind === 'light' && this.chain > 0 && !f.queued && d < f.reach + 1.4) { o.attack = true; this.chain--; }
      if (s.ticks) this.toward(px, pz, o, 1); if (this.chain <= 0 || s.kind !== 'light') this.rest = Math.max(this.rest, lerp(1.1, 0.34, sk.aggression) * (this.spec.style === 'rusher' ? 0.7 : 1)); return;
    }
    if (this.plan === 'item') { const it = this.item; if (!it?.on || !it.landed || this.until < this.time || it.fuse >= 0) { this.plan = 'space'; return; } this.go(it.pos.x, it.pos.z, o); if (it.kind === 'bomb' && Math.hypot(it.pos.x - m.pos.x, it.pos.z - m.pos.z) < 1.8) { o.use = true; this.plan = 'throw'; } return; }
    if (this.plan === 'throw') { if (!w.items.carried(f)) { this.plan = 'space'; return; } if (dist > 3.5 && dist < 13 && this.pressed <= 0) { this.toward(px, pz, o, 0.4); if (Math.abs(wrapAngle(Math.atan2(dx, dz) - m.yaw)) < 0.5) { o.use = true; this.pressed = 0.5; } } else if (dist <= 3.5) this.toward(m.pos.x - dx, m.pos.z - dz, o, 1); else this.go(px, pz, o); return; }
    if (this.plan === 'ledge') { if (nav.nearest(tm.pos.x, tm.pos.z, 1, _n)) this.go(_n.x, _n.z, o); m.faceYaw = Math.atan2(dx, dz); if (d < f.reach && Math.abs(dy) < 2 && this.rest <= 0) { o.attack = true; this.rest = 0.4; } if (this.until < this.time) this.plan = 'space'; return; }
    if (this.plan === 'rest') { nav.toEdge(m.pos.x, m.pos.z, _e); const k = clamp((4 - nav.room(m.pos.x, m.pos.z)) / 3); this.toward(m.pos.x - dx / dist - _e.x * k * 1.6, m.pos.z - dz / dist - _e.z * k * 1.6, o, dist < 6 ? 1 : 0); return; }
    const face = Math.atan2(dx, dz);
    if (this.plan === 'space') {
      const keep = Math.max(t.reach, f.reach) + (this.bait && this.time % 1.3 < 0.4 ? 0.2 : 1.7) + (this.crowdOn(t) > 0 ? 1.6 : 0), err = dist - keep;
      if (dist > keep + 5) { this.go(px, pz, o); return; }
      // Round the rival, better on the inner side.
      nav.toEdge(m.pos.x, m.pos.z, _e); const k = clamp((3.2 - nav.room(m.pos.x, m.pos.z)) / 2.2), rx = dx / dist, rz = dz / dist, in1 = clamp(err * 0.7, -1, 1);
      let vx = rx * in1 + rz * this.side * 0.65 - _e.x * k * 1.2, vz = rz * in1 - rx * this.side * 0.65 - _e.z * k * 1.2; const l = Math.hypot(vx, vz); if (l > 1) { vx /= l; vz /= l; } o.x = vx * lerp(0.6, 0.95, sk.predict); o.z = vz * lerp(0.6, 0.95, sk.predict); m.faceYaw = face;
      if (this.spec.style === 'guard' && this.level >= 2 && f.hasShield && d < t.reach + 1 && t.winding > 0) o.block = true;
      if (d < f.reach * 0.8 && this.rest <= 0 && this.w.rng.chance(sk.aggression * 0.07)) { o.attack = true; this.chain = 1; this.rest = 0.6; }
      return;
    }
    // attack
    if (this.until < this.time) { this.plan = 'space'; this.chargeT = 0; return; }
    const stun = Math.max(t.dizzy, t.frozen);
    if (this.chargeT > 0 || (stun > 0.75 && d < 4 && this.level >= 2 && this.level <= 5) || (this.level >= 3 && dist > 6 && dist < 9 && this.chargeT === 0 && MOVES[f.cls].charge.lunge > 15 && this.w.rng.chance(0.012))) {
      this.chargeT += dt; if (d > f.reach * 0.7) this.toward(px, pz, o, 1); const ready = this.chargeT > 0.62; if (!ready || (d > f.reach + MOVES[f.cls].charge.lunge * 0.16 && this.chargeT < 1.3)) o.attackHeld = true; else { this.chargeT = 0; this.rest = 0.5; } m.faceYaw = face; return;
    }
    if (m.state === 'dash') { if (d < f.reach + 2.6) o.attack = true; this.toward(px, pz, o, 1); return; }
    if (!m.grounded) { this.toward(px, pz, o, 1); if (nav.solid(m.pos.x, m.pos.z) && this.pressed <= 0 && ((this.smash && m.vel.y < 3 && d < 2.6) || (dy > 0.8 && d < f.reach))) { o.attack = true; this.pressed = 0.5; this.smash = false; } return; }
    if (this.level >= 3 && !tm.grounded && dy > 1.2 && dy < 4.5 && d < f.reach + 1 && f.juggled === 0 && nav.solid(tm.pos.x, tm.pos.z) && this.pressed <= 0 && !this.heavy) { o.jump = o.jumpHeld = true; this.hold = 0.25; this.pressed = 0.3; return; }
    if (d < f.reach * 0.93 && Math.abs(dy) < 2 && this.pressed <= 0 && (t.invuln < 0.25 || this.level <= 2)) { o.x = dx / dist; o.z = dz / dist; o.attack = true; this.pressed = 0.12; if (this.chain > 0) this.chain--; return; }
    if (this.smash && d < 4.4 && d > 1.6 && nav.solid(px, pz) && !this.heavy) { o.jump = o.jumpHeld = true; this.hold = 0.3; this.toward(px, pz, o, 1); return; }
    if (this.dashIn && d > f.reach + 1 && d < f.reach + 5.5 && m.dashReady >= 1 && Math.abs(dy) < 1 && nav.clear(m.pos.x, m.pos.z, px, pz)) { o.x = dx / dist; o.z = dz / dist; o.dash = true; this.dashIn = false; return; }
    // Come from the inner side, so that the blow pushes outward.
    let gx = px, gz = pz; if (sk.risk > 0.4 && dist > 2.2 && nav.toEdge(px, pz, _e) < 5) { gx -= _e.x * 1.7 * sk.risk; gz -= _e.z * 1.7 * sk.risk; }
    this.go(gx, gz, o); if (d < f.reach + 2) m.faceYaw = face;
  }

  // ---- Walking ----
  private toward(x: number, z: number, o: MoveIntent, amount: number): void { const dx = x - this.f.motor.pos.x, dz = z - this.f.motor.pos.z, d = Math.hypot(dx, dz); if (d < 0.15) return; o.x = (dx / d) * amount; o.z = (dz / d) * amount; }
  private go(x: number, z: number, o: MoveIntent, panic = false): void {
    const m = this.f.motor, nav = this.w.arena.nav; this.gx = x; this.gz = z;
    if (nav.clear(m.pos.x, m.pos.z, x, z)) { this.toward(x, z, o, 1); return; }
    if (this.time - this.fieldAt > (panic ? 0.25 : 0.45)) { this.fieldAt = this.time; nav.field(this.gx, this.gz, this.field); }
    if (!nav.follow(this.field, m.pos.x, m.pos.z, _d)) { this.toward(x, z, o, 1); return; }
    o.x = _d.x; o.z = _d.z;
    if (!m.grounded || this.heavy) return;
    // A hole in the way: jump it if it can be jumped.
    const ax = m.pos.x + _d.x * 1.15, az = m.pos.z + _d.z * 1.15;
    if (!nav.solid(ax, az)) { const g = nav.gap(m.pos.x, m.pos.z, _d.x, _d.z), can = this.level >= 3 ? 8.5 : 5.5; if (g > 0 && g < can && m.pace > (g > 4 ? 0.6 : 0.2)) { o.jump = o.jumpHeld = true; this.hold = 0.4; this.leap(_d.x, _d.z, g); } }
    else if (nav.floor(ax, az) - m.pos.y > 0.62) { o.jump = o.jumpHeld = true; this.hold = 0.4; }
  }
  private leap(x: number, z: number, g: number): void { const m = this.f.motor, k = g + 2.4; this.lx = m.pos.x + x * k; this.lz = m.pos.z + z * k; this.ly = Math.max(-3, this.w.arena.nav.floor(this.lx, this.lz)); this.leapUntil = this.time + 1.6; this.landAt = this.time; }
  /** Look where the feet will be, and do not go there if there is nothing. */
  private brake(o: MoveIntent): void {
    const m = this.f.motor, nav = this.w.arena.nav; if (!m.grounded || this.leapUntil > this.time || this.careless) return;
    const slide = (m.groundTag?.grip ?? 1) < 0.75 ? 0.5 : 0.17, ok = (x: number, z: number): boolean => nav.safe(m.pos.x + x, m.pos.z + z), vx = m.vel.x * slide, vz = m.vel.z * slide, l = Math.hypot(o.x, o.z);
    if (o.dash && !ok(o.x * 4.4, o.z * 4.4)) o.dash = false;
    if (!ok(vx, vz)) { nav.toEdge(m.pos.x, m.pos.z, _e); o.x = -_e.x; o.z = -_e.z; o.dash = false; return; }
    if (l < 0.05 || ok(vx * 0.6 + (o.x / l) * 1.15, vz * 0.6 + (o.z / l) * 1.15)) return;
    const a = Math.atan2(o.x, o.z); for (const k of [0.6, -0.6, 1.2, -1.2]) { const s = k * this.side, x = Math.sin(a + s), z = Math.cos(a + s); if (ok(x * 1.3, z * 1.3)) { o.x = x * l; o.z = z * l; return; } }
    nav.toEdge(m.pos.x, m.pos.z, _e); const inw = nav.room(m.pos.x, m.pos.z) < 1.3 ? 0.8 : 0; o.x = -_e.x * inw; o.z = -_e.z * inw; this.side = -this.side;
  }
  private unstick(o: MoveIntent): void {
    const m = this.f.motor; if (this.time - this.stillAt < 0.9) return; const moved = Math.hypot(m.pos.x - this.stillX, m.pos.z - this.stillZ); this.stillX = m.pos.x; this.stillZ = m.pos.z; this.stillAt = this.time;
    if (moved < 0.35 && Math.hypot(o.x, o.z) > 0.5 && m.grounded && !this.heavy) { o.jump = o.jumpHeld = true; this.hold = 0.35; this.side = -this.side; }
  }
}
