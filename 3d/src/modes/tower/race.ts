// The rules, without a single pixel: runners, hearts, lava, power-ups, places. The headless tests run exactly this.
import * as THREE from 'three';
import type { Ctx, MoveIntent, SkillLevel } from '../../core/types';
import { emptyIntent } from '../../core/types';
import { clamp, lerp, type Rng } from '../../core/math';
import type { Combat, Fighter } from '../../game/combat';
import { separate, type CharacterMotor } from '../../game/motor';
import type { Mover } from '../../core/physics';
import { RAPIER } from '../../core/physics';
import type { Cannon, Node, PowerKind } from './build';
import type { Tower } from './tower';
import type { Brain } from './bot';

export type RunnerState = 'run' | 'fly' | 'barrel' | 'home' | 'out';
export type FlyCause = 'lava' | 'fall';
export class Runner {
  state: RunnerState = 'run'; hearts = 3; t = 0;
  node: Node; safe: Node; best = Infinity;
  coins = 0; crystals = 0; finishedAt = 0; place = 1; highest = 0; falls = 0; burns = 0; outAt = 0;
  vy = 0; wedge = 0; boots = 0; magnet = 0; shield = 0; jet = 0;
  brain: Brain | null = null;
  readonly from = new THREE.Vector3(); readonly to = new THREE.Vector3(); cannon: Cannon | null = null; flyFor = 1.2;
  readonly intent: MoveIntent = emptyIntent();
  constructor(readonly i: number, readonly name: string, readonly human: boolean, readonly motor: CharacterMotor, readonly fighter: Fighter, start: Node, readonly rank: SkillLevel) { this.node = this.safe = start; }
  get active(): boolean { return this.state !== 'out' && this.state !== 'home'; }
}
export interface LavaRule { /** units per second when things are even */ speed: number; /** seconds before it moves */ wait: number; start: number; /** growth per 100 units climbed, for endless */ grow: number }
export interface RaceEvents {
  burn?(r: Runner): void; caught?(r: Runner): void; landed?(r: Runner): void; out?(r: Runner): void; home?(r: Runner): void; crystal?(r: Runner, i: number, at: THREE.Vector3): void;
  power?(r: Runner, kind: PowerKind, at: THREE.Vector3): void; fire?(r: Runner, c: Cannon): void; enter?(section: number, r: Runner): void; freeze?(on: boolean): void;
}
const _v = new THREE.Vector3(), _d = new THREE.Vector3();
export const RESPAWN = 1.15, GAP_SAFE = 4.5;

/** Launch speed that arrives `dy` higher after `T` seconds (rises with gravity 31, falls with 41). */
export function launchSpeed(dy: number, T: number): number {
  let a = -20, b = 80; for (let i = 0; i < 40; i++) { const v = (a + b) / 2, tu = Math.max(0, v / 31), h = T <= tu ? v * T - 15.5 * T * T : (v > 0 ? (v * v) / 62 : 0) - 20.5 * (T - tu) ** 2 + (v < 0 ? v * T : 0); if (h < dy) a = v; else b = v; } return (a + b) / 2;
}

export class Race {
  time = 0; running = false; lava: number; frozen = 0; surge = 0; home = 0;
  readonly runners: Runner[] = []; readonly on: RaceEvents = {};
  readonly crystals: { p: THREE.Vector3; got: boolean; section: number }[] = []; readonly powers: { kind: PowerKind; p: THREE.Vector3; gone: number }[] = [];
  private readonly motors: CharacterMotor[] = []; private readonly entered = new Set<number>();
  private crust: Mover | null = null; private readonly crustAt = new THREE.Vector3();
  constructor(readonly ctx: Ctx, readonly tower: Tower, readonly combat: Combat, readonly rule: LavaRule, readonly rng: Rng) { this.lava = rule.start; }

  addRunner(r: Runner): void {
    this.runners.push(r); this.motors.push(r.motor); r.fighter.maxHp = r.fighter.hp = 600; r.motor.tuning.airJumps = 1;
  }
  /** Tell a section's machines about the runners. Call for every section after the runners exist. */
  register(from = 0): void {
    for (let k = from; k < this.tower.sections.length; k++) {
      const s = this.tower.sections[k];
      for (const r of this.runners) s.b.kit.bodies.push({ motor: r.motor, hazard: () => this.hurtBy(r), coin: r.human ? (v) => { r.coins += v; } : undefined });
      if (s.crystal) this.crystals.push({ p: s.crystal, got: false, section: s.b.index }); if (s.bonus) this.powers.push({ kind: s.bonus.kind, p: s.bonus.p, gone: 0 });
    }
  }
  private hurtBy(r: Runner): boolean {
    if (r.state !== 'run' || r.fighter.invuln > 0) return false;
    r.fighter.invuln = 0.7; if (r.shield > 0) { r.shield = Math.min(r.shield, 0.3); return false; } r.fighter.cancel(); return true;
  }

  step(dt: number, steer: (r: Runner, out: MoveIntent) => void): void {
    this.time += dt; const { tower, runners, combat } = this;
    tower.step(this.time, dt, runners); combat.step(dt);
    if (this.running) this.rise(dt);
    for (const r of runners) {
      const w = r.intent, m = r.motor, f = r.fighter; f.hp = Math.min(f.maxHp, f.hp + 90 * dt);
      r.boots = Math.max(0, r.boots - dt); r.magnet = Math.max(0, r.magnet - dt); r.shield = Math.max(0, r.shield - dt);
      if (this.running && r.state === 'run') steer(r, w); else { w.x = w.z = 0; w.jump = w.jumpHeld = w.dash = w.attack = w.attackHeld = w.block = false; }
      if (r.state === 'run' || r.state === 'home') {
        combat.control(f, w, dt); m.jumpMult = r.boots > 0 ? 1.24 : 1; if (r.magnet > 0 && r.human) this.pull(r, dt);
        this.air(r, w, dt); m.step(dt, w); m.push.set(0, 0, 0); if (r.state === 'run') this.where(r);
      } else if (r.state === 'fly') this.fly(r, dt); else if (r.state === 'barrel') this.barrel(r, dt); else { m.prev.copy(m.pos); }
    }
    separate(this.motors); tower.touch(dt); this.dangers();
    for (const r of runners) if (r.state === 'run') this.check(r);
    this.places();
  }

  // ---- Lava ----
  private rise(dt: number): void {
    if (this.frozen > 0) { this.frozen -= dt; if (this.frozen <= 0) { this.crust?.setEnabled(false); this.on.freeze?.(false); } return; }
    if (this.time < this.rule.wait) return;
    let low = Infinity, any = false; for (const r of this.runners) if (r.human && r.active) { any = true; low = Math.min(low, r.state === 'run' ? Math.max(r.motor.pos.y, r.safe.p.y - 3) : r.safe.p.y); }
    if (!any) { low = -Infinity; for (const r of this.runners) if (r.active) low = Math.max(low, r.safe.p.y); if (low === -Infinity) low = this.lava + 12; }
    this.lava += this.pace(low - this.lava) * dt; this.surge = Math.max(0, this.surge - dt);
  }
  /** Waits a little for the slow, hurries after the fast, and never jumps. */
  pace(gap: number): number {
    const k = gap < 5 ? 0.35 : gap < 11 ? lerp(0.35, 1, (gap - 5) / 6) : gap < 20 ? 1 : gap < 38 ? lerp(1, 2.4, (gap - 20) / 18) : 3.4;
    return this.rule.speed * (1 + (Math.max(0, this.lava) / 100) * this.rule.grow) * k * (this.surge > 0 && gap > 7 ? 2 : 1);
  }
  freeze(seconds: number): void {
    this.frozen = seconds; if (!this.crust) this.crust = this.ctx.physics.mover(null, { x: 0, y: this.lava - 1, z: 0 }, [RAPIER.ColliderDesc.cuboid(120, 1, 120)], { tag: { surface: 'stone', noGrab: true } });
    this.crust.teleport(this.crustAt.set(0, this.lava - 1.05, 0)); this.crust.setEnabled(true); this.on.freeze?.(true);
  }

  // ---- One runner ----
  /** Which place of the map is under the feet. */
  private where(r: Runner): void {
    const m = r.motor, shot = m.vel.y > 12 && r.vy < 1 && m.state === 'move'; r.highest = Math.max(r.highest, m.pos.y); r.vy = m.vel.y;
    // A spring throws you off again in the same step you land on it: that counts as having stood there.
    if (!m.grounded && !shot) return;
    const n = this.stand(m.pos, r.node.chunk); if (!n) return;
    r.node = n; if (n.left < r.best) r.best = n.left; if (n.safe && n.p.y > this.lava + 1) r.safe = n;
    if (!this.entered.has(n.chunk)) { this.entered.add(n.chunk); const s = this.tower.section(n.chunk); if (s) { if (s.b.t0 < 0) { s.b.t0 = this.time; for (const f of s.b.onEnter) f(this.time); } if (s.item.surge) this.surge = 9; this.on.enter?.(n.chunk, r); } }
  }
  /** The node somebody at p stands on; looks round `chunk` first. */
  stand(p: THREE.Vector3, chunk: number): Node | null {
    for (const k of NEAR) { const s = this.tower.section(chunk + k); if (!s) continue; for (const n of s.b.nodes) if (this.isOn(n, p)) return n; } if (this.isOn(this.tower.goal, p)) return this.tower.goal; return null;
  }
  isOn(n: Node, p: THREE.Vector3, more = 0.42): boolean {
    const c = n.at ? n.at(this.time, _v) : n.p, dx = p.x - c.x, dz = p.z - c.z; if (Math.abs(p.y - c.y) > (n.slope ? (Math.max(n.hx, n.hz) + 0.6) * n.slope + 0.3 : 0.65)) return false;
    return Math.abs(dx) <= n.hx + more && Math.abs(dz) <= n.hz + more;
  }
  private air(r: Runner, w: MoveIntent, dt: number): void {
    const m = r.motor, p = m.pos;
    if (r.jet > 0 && w.jumpHeld) { r.jet = Math.max(0, r.jet - dt); m.vel.y = Math.min(10.5, m.vel.y + 95 * dt); w.jump = false; m.refresh(); }
    for (const s of this.tower.sections) {
      if (!s.awake) continue;
      for (const v of s.b.winds) { const dx = p.x - v.x, dz = p.z - v.z; if (dx * dx + dz * dz > v.r * v.r || p.y < v.y0 - 1 || p.y > v.y1 || (v.on && !v.on(this.time))) continue; const top = v.y1 - p.y; m.vel.y = Math.min(top < 1.5 ? 6 : v.up, m.vel.y + 88 * dt); m.refresh(); }
      for (const c of s.b.cannons) { const dx = p.x - c.p.x, dz = p.z - c.p.z; if (this.time - c.busy < 0.75 || dx * dx + dz * dz > c.r * c.r || p.y < c.p.y - 0.5 || p.y > c.p.y + 2.4 || !this.running) continue; c.busy = this.time; r.cannon = c; r.state = 'barrel'; r.t = 0; r.from.copy(p); m.state = 'off'; r.fighter.cancel(); return; }
    }
  }
  private place_(r: Runner, p: THREE.Vector3): void { const m = r.motor; m.prev.copy(m.pos); m.prevYaw = m.yaw; m.pos.copy(p); m.body.setNextKinematicTranslation({ x: p.x, y: p.y + 1.1, z: p.z }); }
  private barrel(r: Runner, dt: number): void {
    const c = r.cannon!, m = r.motor; r.t += dt; const k = Math.min(1, r.t / 0.35); _d.lerpVectors(r.from, c.from, k); _d.y += Math.sin(k * Math.PI) * 1.4 - 0.9 * k; this.place_(r, _d);
    if (r.t < 0.6) return;
    const T = c.time, dx = c.to.x - c.from.x, dz = c.to.z - c.from.z, d = Math.hypot(dx, dz), v = d / T + 2.5 * T; m.teleport(c.from, Math.atan2(dx, dz)); m.knock((dx / d) * v, launchSpeed(c.to.y - c.from.y, T), (dz / d) * v, T - 0.12);
    r.state = 'run'; r.fighter.invuln = 0.6; this.on.fire?.(r, c);
  }
  private check(r: Runner): void {
    const m = r.motor, p = m.pos, g = this.tower.goal;
    if (p.y < this.lava + 0.1 && this.frozen <= 0) { this.burn(r); return; }
    // Wedged somewhere between stones: falling fast without moving.
    r.wedge = !m.grounded && m.vel.y < -15 && Math.abs(p.y - m.prev.y) < 0.01 ? r.wedge + 1 : 0;
    if (r.wedge > 20 || (!m.grounded && p.y < r.safe.p.y - 17)) { r.falls++; r.wedge = 0; this.launch(r, 'fall'); return; }
    if (this.tower.sections[this.tower.sections.length - 1].def.id === 'roof' && p.y > g.p.y - 0.4 && p.y < g.p.y + 5 && (p.x - g.p.x) ** 2 + (p.z - g.p.z) ** 2 < 4.4) { this.home++; r.finishedAt = this.time; r.state = 'home'; r.node = g; r.best = 0; r.place = this.home; this.on.home?.(r); return; }
    if (r.human) for (let i = 0; i < this.crystals.length; i++) { const c = this.crystals[i]; if (!c.got && c.p.distanceToSquared(_v.copy(p).setY(p.y + 1.1)) < 3.4) { c.got = true; r.crystals++; this.on.crystal?.(r, i, c.p); } }
    for (const q of this.powers) { if (q.gone > this.time || q.p.distanceToSquared(_v.copy(p).setY(p.y + 1.1)) > 3) continue; q.gone = this.time + (r.human ? 25 : 6); this.give(r, q.kind); this.on.power?.(r, q.kind, q.p); }
  }
  give(r: Runner, k: PowerKind): void { if (k === 'ice') this.freeze(r.human ? 7 : 3); else if (k === 'boots') r.boots = 10; else if (k === 'magnet') r.magnet = 14; else if (k === 'shield') r.shield = 14; else r.jet = 3; }
  private pull(r: Runner, dt: number): void { for (const s of this.tower.sections) if (s.awake) (s.b.kit as unknown as { attract?(b: unknown, r: number): void }).attract?.(r, dt); }
  burn(r: Runner): void { r.hearts--; r.burns++; this.on.burn?.(r); if (r.hearts <= 0) { r.state = 'out'; r.outAt = this.time; r.motor.state = 'off'; this.on.out?.(r); return; } this.launch(r, 'lava'); }
  /** Up in an arc and back to the last good place above the lava. */
  launch(r: Runner, cause: FlyCause): void {
    if (r.safe.p.y < this.lava + GAP_SAFE) { let n: Node | null = null; for (const s of this.tower.sections) for (const q of s.b.nodes) if (q.safe && q.left < Infinity && q.p.y > this.lava + GAP_SAFE + 0.5 && (!n || q.p.y < n.p.y) && q.p.y < this.tower.height + 9) n = q; if (n) r.safe = n; }
    r.state = 'fly'; r.t = 0; r.from.copy(r.motor.pos); r.to.copy(r.safe.p); r.to.y += 0.1; if (r.safe.w > 3) { const k = (r.i - 2) * 0.55; r.to.x += k; r.to.z -= k * 0.4; } r.motor.state = 'off'; r.fighter.cancel(); r.brain?.reset(); if (cause === 'fall') this.on.caught?.(r);
  }
  private fly(r: Runner, dt: number): void {
    r.t += dt; const k = clamp(r.t / RESPAWN), top = Math.max(r.from.y, r.to.y) + 4.5, q = k * k * (3 - 2 * k);
    // A smooth hump: up from the lava, over the top, down on the ledge.
    const a = Math.sqrt(top - r.from.y), b = Math.sqrt(top - r.to.y), u = k * (a + b) - a; _d.set(lerp(r.from.x, r.to.x, q), top - u * u, lerp(r.from.z, r.to.z, q)); r.motor.yaw += dt * 9 * (1 - k); this.place_(r, _d);
    if (k >= 1) { const l = r.safe.links[0], y = l ? Math.atan2(l.to.p.x - r.to.x, l.to.p.z - r.to.z) : r.motor.yaw; r.motor.teleport(r.to, y); r.state = 'run'; r.fighter.invuln = 1.6; r.node = r.safe; r.fighter.alive = true; this.on.landed?.(r); }
  }
  private dangers(): void {
    for (const s of this.tower.sections) if (s.awake) for (const h of s.b.dangers) for (const r of this.runners) {
      if (r.state !== 'run' || r.fighter.invuln > 0 || Math.abs(r.motor.pos.y - s.y0 - 6) > 24 || !h.test(this.time, r.motor, _d)) continue;
      if (!this.hurtBy(r)) continue; r.motor.knock(_d.x * h.power, h.power * h.up, _d.z * h.power, 0.4); this.ctx.fx.burst(h.kind === 'fire' ? 'lava_splash' : 'hit', r.motor.pos); this.ctx.audio.sfx('hit_heavy', { at: r.motor.pos });
    }
  }
  /** Finished ones keep their place; the rest are ordered by the way still to go. */
  private readonly order: Runner[] = [];
  private places(): void {
    const o = this.order; if (o.length !== this.runners.length) { o.length = 0; for (const r of this.runners) o.push(r); }
    for (let i = 1; i < o.length; i++) { const r = o[i]; let j = i - 1; while (j >= 0 && this.ahead(r, o[j])) { o[j + 1] = o[j]; j--; } o[j + 1] = r; }
    for (let i = 0; i < o.length; i++) if (o[i].state !== 'home') o[i].place = i + 1;
  }
  private ahead(a: Runner, b: Runner): boolean {
    if (a.state === 'home' || b.state === 'home') return a.state === 'home' && (b.state !== 'home' || a.finishedAt < b.finishedAt);
    if ((a.state === 'out') !== (b.state === 'out')) return b.state === 'out'; if (a.state === 'out') return a.outAt > b.outAt; return a.node.left < b.node.left - 0.05;
  }
}
const NEAR = [0, 1, -1, 2, -2, -3, -4, -5];
