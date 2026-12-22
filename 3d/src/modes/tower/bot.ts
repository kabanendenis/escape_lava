// How a bot climbs: it reads the map of places and ways, looks into the future of the machines (they depend only on time),
// runs, jumps, waits, hops and shoves through the same MoveIntent a player's keys fill in. Skill changes judgement, never physics.
import * as THREE from 'three';
import type { MoveIntent } from '../../core/types';
import { clamp, type Rng } from '../../core/math';
import { SKILL, type Skill } from '../../game/bots';
import type { Node } from './build';
import { present, topOf, type NavHazard, type NavLink } from './nav';
import type { Race, Runner } from './race';

const LANES = [0, -1.9, 1.9, -3.8, 3.8, -0.95, 0.95];
const V = 9.2, UP = 31, DOWN = 41, J1 = 13.4, J2 = 11.8;
const _a = new THREE.Vector3(), _t = new THREE.Vector3(), _f = new THREE.Vector3(), _p = new THREE.Vector3(), _f0 = new THREE.Vector3(), _q = new THREE.Vector3();

/** Seconds until something at height 0 with speed vy is `dy` higher and on its way down; -1 = never gets there. */
export function timeTo(dy: number, vy: number): number {
  if (vy > 0) { const h = (vy * vy) / (2 * UP); return dy > h ? -1 : vy / UP + Math.sqrt((2 * (h - dy)) / DOWN); }
  return dy > 0 ? -1 : (vy + Math.sqrt(vy * vy - 2 * DOWN * dy)) / DOWN;
}
const H1 = (J1 * J1) / (2 * UP), H2 = (J2 * J2) / (2 * UP);
/** Flight time of a jump that ends `dy` higher. Above the double jump the ledge grab still helps. */
const flight = (dy: number): number => { const y = Math.min(dy, H1 + H2 - 0.1); return y < H1 - 0.25 ? timeTo(y, J1) : J1 / UP + timeTo(y - H1, J2); };
/** How far one jump, or two, carry at full speed. */
const reach1 = (dy: number): number => (dy < H1 - 0.2 ? timeTo(dy, J1) * V - 0.9 : 0);
const reach2 = (dy: number): number => (dy > H1 + H2 + 1.6 ? 0 : (J1 / UP + timeTo(Math.min(dy - H1, H2 - 0.02), J2)) * V - 1.2);

/** The milder ranks look before they leap. */
const SLOW = [0, 2.1, 1.75, 1.35, 1, 0.8];
export type Mood = 'run' | 'wait' | 'cheer' | 'shove';
export class Brain {
  mood: Mood = 'run'; link: NavLink | null = null;
  /** For the tests: seconds on the same place. */
  idle = 0;
  /** Set by the mode when a rival is far behind: the milder ranks stop and tease. */
  lead = 0;
  private readonly k: Skill;
  private at: Node | null = null; private pause = 0; private repick = 0; private readonly noise = new Map<NavLink, number>();
  private jumps = 1; private dashes = 1; private hold = false; private forget = false; private left = false; private wasUp = 0;
  private aim: Node | null = null; private airFor = 0; private seen: NavHazard | null = null; /** already on the way through this one */ private sure: NavHazard | null = null; private sees = true; private armSeen = false; private armRoll = true;
  private shoveCd = 3; private pauseDash = 0; private readonly err = new THREE.Vector2(); private late = 0; private lost = 0; private cheerT = 0;
  constructor(private readonly race: Race, readonly r: Runner, private readonly rng: Rng) { this.k = SKILL[r.rank]; }

  reset(): void { this.link = null; this.at = null; this.aim = null; this.pause = 0.12 + this.k.reaction; this.airFor = 0; this.lost = 0; }

  think(dt: number, t: number, out: MoveIntent): void {
    out.x = out.z = 0; out.jump = out.jumpHeld = out.dash = out.attack = out.attackHeld = out.block = out.use = false;
    const { r } = this, m = r.motor; this.shoveCd -= dt; this.pauseDash -= dt; this.mood = 'run';
    if (r.node !== this.at) this.arrive(r.node); else this.idle += dt;
    if (m.vel.y > 12 && this.wasUp < 1) { this.jumps = 1; this.dashes = 1; } this.wasUp = m.vel.y;
    if (m.state === 'knocked' || m.state === 'climb' || m.state === 'frozen') { this.hold = false; this.aim = null; this.seen = this.sure = null; this.airFor = 0.3; return; }
    if (m.grounded) { this.jumps = this.dashes = 1; this.hold = false; this.left = false; this.airFor = 0; this.aim = null; this.lost = 0; this.ground(dt, t, out); }
    else { this.airFor += dt; this.air(dt, t, out); }
    out.x *= this.k.speed; out.z *= this.k.speed; const l = Math.hypot(out.x, out.z); if (l > 1) { out.x /= l; out.z /= l; }
    if (out.jump || (m.vel.y > 0 && this.hold)) out.jumpHeld = true;
  }
  private arrive(n: Node): void {
    const { rng, k } = this; this.at = n; this.link = null; this.idle = 0; this.repick = 0; this.noise.clear(); this.seen = this.sure = null; this.aim = null; this.left = false;
    this.pause = n.safe ? k.reaction * rng.range(0.2, 1.7) * SLOW[this.r.rank] + (rng.next() < k.mistake * 1.6 ? rng.range(0.3, 1.1) : 0) : k.reaction * rng.range(0, 0.35);
    this.late = rng.range(-1, 1) * k.reaction * 0.55; this.err.set(rng.range(-1, 1) * k.jumpError, rng.range(-1, 1) * k.jumpError);
    if (n.safe && this.lead > 7 && this.r.rank <= 3 && rng.next() < 0.3) this.cheerT = rng.range(1.2, 2.4);
  }
  private readonly toGo = (n: Node | NavLink['to']): number => n.by?.[this.r.rank] ?? n.left;

  // ---- Which way ----
  private pick(t: number): void {
    const n = this.at!; let best = Infinity, pick: NavLink | null = null;
    for (const l of n.links) {
      if (l.brave > this.k.risk) continue; let z = this.noise.get(l); if (z === undefined) { z = this.rng.range(0, 0.5) + (l.brave > 0 && this.rng.next() < 0.25 ? 3 : 0); this.noise.set(l, z); }
      const w = this.waitFor(l, t), c = l.cost + this.toGo(l.to as Node) + z + w * 0.8 + (l === this.link ? -0.3 : 0) + (this.idle > 7 ? this.rng.range(0, 6) : 0); if (c < best) { best = c; pick = l; }
    }
    this.link = pick; this.repick = t + 0.45;
  }
  /** Seconds until the way opens, 0..5. */
  private waitFor(l: NavLink, t: number): number {
    if (l.kind !== 'jump' || (!l.to.at && !l.from.at && !l.wait && !l.to.there && !l.to.crumble)) return 0;
    for (let s = 0; s < 6; s += 0.3) if (this.open(l, t + s)) return s; return 6;
  }
  /** Could a jump that starts at time t land? */
  private open(l: NavLink, t: number): boolean {
    if (l.wait && !l.wait(t)) return false; const a = l.from, b = l.to; if (b.crumble && b.crumble.state !== 'solid' && (b.crumble.state === 'gone' || b.crumble.t > 0.2)) return false;
    topOf(a, t, _f); let T = 0.75; for (let i = 0; i < 3; i++) { topOf(b, t + T, _t); T = flight(_t.y - _f.y); } topOf(b, t + T, _t);
    if (T > 2.4 || Math.abs(flight(_t.y - _f.y) - T) > 0.3) return false;
    if (b.there && (!b.there(t + T) || !b.there(t + T + 0.3))) return false;
    const dy = _t.y - _f.y, gx = Math.max(0, Math.abs(_t.x - _f.x) - a.hx - b.hx), gz = Math.max(0, Math.abs(_t.z - _f.z) - a.hz - b.hz), g = Math.hypot(gx, gz), far = Math.max(reach1(dy) * 0.9, reach2(dy) * 0.86);
    return g <= Math.min(l.gap * (0.95 + this.k.risk * 0.2), far) && dy < 4.9;
  }

  // ---- On the ground ----
  private ground(dt: number, t: number, out: MoveIntent): void {
    const { r, race, k, rng } = this, m = r.motor, p = m.pos, n = this.at!;
    if (this.hop(n, t, p)) { out.jump = true; this.hold = true; if (this.link) this.toward(p, this.link, t, out); return; }
    if (this.shove(n, p, out)) return;
    if (this.cheerT > 0) { this.cheerT -= dt; this.mood = 'cheer'; if (m.grounded && rng.next() < 0.035) out.jump = true; return; }
    if (n === race.tower.goal || !n.links.length) { topOf(n, t, _t); this.go(p, _t.x, _t.z, 1, out); if (n.links.length === 0 && n !== race.tower.goal) this.link = null; if (n !== race.tower.goal || race.tower.sections[race.tower.sections.length - 1].def.id === 'roof') return; out.x = out.z = 0; return; }
    if (this.pause > 0) { this.pause -= dt; this.mood = 'wait'; if (n.safe || n.at) return; }
    if (!this.link || t > this.repick) this.pick(t); const l = this.link; if (!l) return;
    // A rule-maker's trick: whoever stays too long somewhere tries something else.
    if (this.idle > 9 && rng.next() < 0.01) { this.idle = 0; this.noise.clear(); this.link = null; return; }
    if (l.kind === 'walk') { this.near(l.to, topOf(l.to, t, _t), p, 0.7, _a); if (this.blocked(l, t, p, _a, out)) return; this.go(p, _a.x, _a.z, 1, out); this.weave(l, t, p, out); return; }
    if (l.kind === 'pad' || l.kind === 'cannon') { const v = l.via!; if (l.kind === 'pad' && l.to.there && !this.open(l, t)) return; this.go(p, v.x, v.z, 1, out); return; }
    if (l.kind === 'wind') { const v = l.via!, s = race.tower.section(n.chunk), w = s?.b.winds.find((q) => q.x === v.x && q.z === v.z); void w; this.edge(n, topOf(n, t, _f), v.x, v.z, 0, 0, 0, p, _p); this.go(p, v.x, v.z, 1, out); if (Math.hypot(_p.x - p.x, _p.z - p.z) < 0.5) { out.jump = true; this.hold = true; this.aim = l.to as Node; } return; }
    this.jump(l, t, p, out);
  }
  private jump(l: NavLink, t: number, p: THREE.Vector3, out: MoveIntent): void {
    const n = this.at!, m = this.r.motor, b = l.to; topOf(n, t, _f0);
    // Meet the target where it will be: first the way to the edge, then the flight.
    topOf(b, t, _t); let T = flight(_t.y - p.y), run = 0;
    for (let i = 0; i < 2; i++) { topOf(b, t + run + T, _t); topOf(n, t + run, _f); this.near(b, _t, p, 0.75, _a); this.edge(n, _f, _a.x, _a.z, _t.x, _t.z, _t.y - _f.y > 0.7 ? 0.95 : 0, p, _p, b); run = Math.hypot(_p.x - p.x - (_f.x - _f0.x), _p.z - p.z - (_f.z - _f0.z)) / V; T = flight(_t.y - _f.y); }
    // Back into the frame of the floor as it is now.
    _p.x -= _f.x - _f0.x; _p.z -= _f.z - _f0.z;
    const moving = !!(b.at || n.at || l.wait || b.there || b.crumble), hurry = n.crumble || (n.there && !n.there(t + 0.45)), ok = !moving || this.open(l, t + run + this.late * 0.5) || (hurry && this.idle > 0.35);
    if (!ok && n.there && !n.there(t + 0.9)) for (const q of n.links) if (q !== l && q.brave <= 1 && this.open(q, t + 0.1)) { this.link = q; this.repick = t + 1.2; return; }
    if (!ok) { this.mood = 'wait'; topOf(n, t, _f); const s = n.spin ? 0.3 : 0.8; _p.x = clamp(_p.x, _f.x - n.hx * s, _f.x + n.hx * s); _p.z = clamp(_p.z, _f.z - n.hz * s, _f.z + n.hz * s); this.go(p, _p.x, _p.z, 0.5, out, true); return; }
    if (this.blocked(l, t, p, _a, out)) return;
    const dx = _p.x - p.x, dz = _p.z - p.z, d = Math.hypot(dx, dz), ex = Math.max(0, Math.abs(_t.x - p.x) - b.hx), ez = Math.max(0, Math.abs(_t.z - p.z) - b.hz), gap = Math.hypot(ex, ez), dy = _t.y - p.y;
    const fast = Math.hypot(m.vel.x, m.vel.z) > 5, easy = fast && gap < reach1(dy) * 0.72 && gap > (dy > 0.6 ? 0.85 : 0) && !n.slope;
    if (d < 0.5 || easy) { this.leap(l, out); const q = Math.hypot(_a.x - p.x, _a.z - p.z) || 1; out.x = (_a.x - p.x) / q; out.z = (_a.z - p.z) / q; }
    else { this.go(p, _p.x + dx * 0.6, _p.z + dz * 0.6, 1, out); if (!moving && !n.spin && !n.slope && (!l.hazards.length || l.hazards.every((h) => h === this.sure || (h.hop && !h.arm)))) this.sprint(d, out); }
  }
  private leap(l: NavLink, out: MoveIntent): void {
    out.jump = true; this.hold = true; this.aim = l.to as Node; this.forget = this.rng.next() < this.k.mistake;
    this.err.set(this.rng.range(-1, 1) * this.k.jumpError, this.rng.range(-1, 1) * this.k.jumpError);
  }
  private toward(p: THREE.Vector3, l: NavLink, t: number, out: MoveIntent): void { topOf(l.to, t, _t); this.near(l.to, _t, p, 0.75, _a); this.edge(this.at!, topOf(this.at!, t, _f), _a.x, _a.z, _t.x, _t.z, 0, p, _p); this.go(p, _p.x, _p.z, 1, out); }
  /** Nearest comfortable spot on top of b (its middle is at c). */
  private near(b: NavLink['to'], c: THREE.Vector3, p: THREE.Vector3, margin: number, o: THREE.Vector3): void {
    const mx = Math.min(margin, b.hx * 0.6), mz = Math.min(margin, b.hz * 0.6), w = b.round || b.spin ? 0.7 : 0.2;
    o.set(clamp(p.x, c.x - b.hx + mx, c.x + b.hx - mx), c.y, clamp(p.z, c.z - b.hz + mz, c.z + b.hz - mz)); o.x += (c.x - o.x) * w; o.z += (c.z - o.z) * w;
  }
  /** Where to leave floor n (middle f) on the way to (ax, az). `clearance` keeps heads from under the target's edge. */
  private edge(n: Node, f: THREE.Vector3, ax: number, az: number, cx: number, cz: number, clearance: number, p: THREE.Vector3, o: THREE.Vector3, b?: NavLink['to']): void {
    const m = 0.28, x0 = f.x - n.hx + m, x1 = f.x + n.hx - m, z0 = f.z - n.hz + m, z1 = f.z + n.hz - m; o.set(clamp(ax, x0, x1), f.y, clamp(az, z0, z1)); if (!b || !clearance) return;
    const rx = b.hx + clearance, rz = b.hz + clearance; if (Math.abs(o.x - cx) >= rx || Math.abs(o.z - cz) >= rz) return;
    // Under the target: step out to the nearest side that still belongs to this floor.
    let best = Infinity, bx = o.x, bz = o.z; for (let i = 0; i < 4; i++) { const sx = i === 0 ? cx - rx : i === 1 ? cx + rx : o.x, sz = i === 2 ? cz - rz : i === 3 ? cz + rz : o.z; if (sx < x0 || sx > x1 || sz < z0 || sz > z1) continue; const d = (sx - p.x) ** 2 + (sz - p.z) ** 2 + ((sx - ax) ** 2 + (sz - az) ** 2) * 0.4; if (d < best) { best = d; bx = sx; bz = sz; } } o.x = bx; o.z = bz;
  }
  private go(p: THREE.Vector3, x: number, z: number, speed: number, out: MoveIntent, stop = false): void { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d < (stop ? 0.18 : 0.05)) return; const s = Math.min(speed, stop ? d * 1.4 : d * 4); out.x = (dx / d) * s; out.z = (dz / d) * s; }

  // ---- Hazards ----
  /** Something rolls at me: run on beside its track. */
  private weave(l: NavLink, t: number, p: THREE.Vector3, out: MoveIntent): void {
    if (this.k.dodge < 0.2 || !l.hazards.some((h) => h.arm)) return; const L = Math.hypot(out.x, out.z) || 1, fx = out.x / L, fz = out.z / L, n = this.at!; let best = -1, side = 0;
    for (const o of LANES) { const x = p.x + fz * o, z = p.z - fx * o; if (Math.abs(x - n.p.x) > n.hx - 0.4 || Math.abs(z - n.p.z) > n.hz + 1) continue; let a = 9; for (const h of l.hazards) if (h.arm) a = Math.min(a, h.arm(t, x, z)); a = Math.min(a, 1.1) - Math.abs(o) * 0.04; if (a > best) { best = a; side = o; } }
    if (side) { out.x = fx * 0.75 + fz * Math.sign(side) * 0.66; out.z = fz * 0.75 - fx * Math.sign(side) * 0.66; }
  }
  /** Good runners dash along whatever is long and clear. */
  private sprint(d: number, out: MoveIntent): void { const m = this.r.motor; if (this.r.rank >= 4 && d > 4.6 && m.dashReady >= 1 && this.pauseDash <= 0 && Math.hypot(m.vel.x, m.vel.z) > 7) { if (this.rng.next() < (this.r.rank === 5 ? 0.85 : 0.4)) out.dash = true; else this.pauseDash = 0.8; } }
  /** Something ahead would hit: stop in front of it. */
  private blocked(l: NavLink, t: number, p: THREE.Vector3, a: THREE.Vector3, out: MoveIntent): boolean {
    if (!l.hazards.length) return false; const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, v = V * 0.93; let first: NavHazard | null = null, near = Infinity;
    const along = (h: NavHazard): number => (h.p.x - p.x) * ux + (h.p.z - p.z) * uz;
    for (const h of l.hazards) { if (h.hop || h === this.sure) continue; const s = along(h); if (s > -h.r * 0.4 && s < near) { near = s; first = h; } }
    if (!first || near > 6.5) return false;
    if (first !== this.seen) { this.seen = first; this.sees = this.rng.next() < 0.45 + 0.55 * this.k.dodge; this.late = this.rng.range(-1, 1) * this.k.reaction * 0.5; }
    if (!this.sees || near < first.r * 0.35 || this.idle > 8.5) return false; // whoever waits too long for the perfect moment just goes
    let ok = true, end = near + first.r; const test = (h: NavHazard, s: number): void => { const e0 = Math.max(0, s - h.r) / v, e1 = (s + h.r) / v; for (let e = e0; ok && e <= e1 + 0.09; e += 0.08) if (!h.clear(t + e + this.late)) ok = false; };
    test(first, near); let grown = this.idle < 4.5; while (ok && grown) { grown = false; for (const h of l.hazards) { if (h === first || h.hop) continue; const s = along(h); if (s - h.r < end + 1.4 && s + h.r > end + 0.01) { end = s + h.r; grown = true; test(h, s); break; } } }
    if (ok) { if (near < first.r + 1.1) this.sure = first; return false; } this.mood = 'wait'; const want = near - first.r - 0.75; if (want > 0.12) { const s = Math.min(1, want * 1.1); out.x = ux * s; out.z = uz * s; } else if (want < -0.25) { out.x = -ux * 0.5; out.z = -uz * 0.5; } return true;
  }
  /** Beams and boulders: jump when they are about to arrive. */
  private hop(n: Node, t: number, p: THREE.Vector3): boolean {
    let soon = 99; for (const l of n.links) for (const h of l.hazards) if (h.arm) soon = Math.min(soon, h.arm(t, p.x, p.z)); const q = this.link; if (q) for (const h of q.hazards) if (h.arm) soon = Math.min(soon, h.arm(t, p.x, p.z));
    if (soon > 0.6) { this.armSeen = false; return false; } if (!this.armSeen) { this.armSeen = true; this.armRoll = this.rng.next() < 0.5 + 0.5 * this.k.dodge; this.late = this.rng.range(-0.5, 0.5) * this.k.reaction; }
    return this.armRoll && soon < 0.27 + this.late * 0.6;
  }
  /** A friendly kick for whoever stands near an edge, or just near. */
  private shove(n: Node, p: THREE.Vector3, out: MoveIntent): boolean {
    if (this.shoveCd > 0 || !n.safe || n.hx < 1.9 || n.hz < 1.9) return false;
    for (const o of this.race.runners) { if (o === this.r || o.state !== 'run' || o.fighter.invuln > 0) continue; const dx = o.motor.pos.x - p.x, dz = o.motor.pos.z - p.z, d = Math.hypot(dx, dz); if (d > 2.1 || Math.abs(o.motor.pos.y - p.y) > 1) continue;
      if (this.rng.next() > this.k.aggression * 0.5) { this.shoveCd = 0.8; return false; } topOf(n, 0, _t); if (!n.at && (Math.abs(p.x + (dx / d) * 1.1 - _t.x) > n.hx || Math.abs(p.z + (dz / d) * 1.1 - _t.z) > n.hz)) { this.shoveCd = 0.5; return false; }
      this.shoveCd = this.rng.range(3, 9) - this.k.aggression * 2; out.attack = true; out.x = (dx / d) * 0.3; out.z = (dz / d) * 0.3; this.mood = 'shove'; return true; }
    return false;
  }

  // ---- In the air ----
  private air(_dt: number, t: number, out: MoveIntent): void {
    const m = this.r.motor, p = m.pos, n = this.at!; let vy = m.vel.y;
    if (!this.link && n.links.length && !this.aim) { this.pick(t); }
    const l = this.link; if (!this.aim && l && (l.kind !== 'walk' || vy > 6)) this.aim = l.to as Node; if (l?.kind === 'walk' && vy > -4 && this.airFor < 0.7) { this.near(l.to, topOf(l.to, t, _t), p, 0.7, _a); this.go(p, _a.x, _a.z, 1, out); return; }
    if (l?.kind === 'wind' && !this.left) { const v = l.via!, d = Math.hypot(v.x - p.x, v.z - p.z); if (p.y > l.to.p.y + 1.1) this.left = true; else { this.go(p, v.x, v.z, 1, out); if (d > 2.6 && vy < 0 && this.jumps > 0) this.up(out); return; } }
    let b = this.aim; if (!b) { b = this.rescue(t, p, vy); if (!b) return; }
    // Where will it be when I come down?
    let T = 0.3; for (let i = 0; i < 2; i++) { topOf(b, t + T, _t); const q = timeTo(_t.y - p.y, vy); T = q < 0 ? (this.jumps > 0 ? Math.max(0.35, vy / UP + 0.75) : 0.3) : Math.max(0.05, q); }
    topOf(b, t + T, _t); this.near(b, _t, p, 0.65, _a); _a.x += this.err.x * Math.min(1, b.hx / 2); _a.z += this.err.y * Math.min(1, b.hz / 2);
    const lands = timeTo(_t.y + 0.05 - p.y, vy), ex = Math.max(0, Math.abs(_t.x - p.x) - b.hx - 0.1), ez = Math.max(0, Math.abs(_t.z - p.z) - b.hz - 0.1), gap = Math.hypot(ex, ez), apex = p.y + (vy > 0 ? (vy * vy) / (2 * UP) : 0);
    const low = lands < 0 && !(gap < 1.1 && apex > _t.y - 2.2 && apex > p.y - 0.01), short = lands >= 0 && gap > lands * V * 0.95 + 0.1;
    if ((low || short) && this.jumps > 0 && (vy < 1.6 || (short && vy < 5)) && this.airFor > 0.12) { if (!this.forget || vy < -13) this.up(out); }
    else if ((low || short) && this.jumps <= 0 && this.dashes > 0 && m.dashReady >= 1 && vy < 2 && gap > 0.8 && p.y > _t.y - 1.6) { this.dashes = 0; out.dash = true; }
    else if (this.k.risk > 0.6 && this.dashes > 0 && m.dashReady >= 1 && this.airFor > 0.25 && gap > 2.6 && lands > 0.2 && p.y > _t.y + 0.6 && !b.at && this.pauseDash <= 0) { if (this.rng.next() < (this.r.rank === 5 ? 0.8 : 0.35)) { this.dashes = 0; out.dash = true; } else this.pauseDash = 0.7; }
    else if ((low || short) && this.jumps <= 0 && vy < -6 && ++this.lost > 6) { this.lost = 0; const s = this.rescue(t, p, vy); if (s) { this.aim = s; this.link = null; } }
    let dx = _a.x - p.x, dz = _a.z - p.z; const under = p.y + 2.2 < _t.y - 0.9 && vy > -2, R = 0.62;
    // Below the floor: rise beside it, not under it.
    if (under || (p.y < _t.y - 0.4 && lands < 0 && Math.abs(p.x - _t.x) < b.hx + 0.2 && Math.abs(p.z - _t.z) < b.hz + 0.2)) {
      const ox = Math.abs(p.x - _t.x) - b.hx, oz = Math.abs(p.z - _t.z) - b.hz;
      if (Math.max(ox, oz) < R) { if (ox > oz) dx = Math.sign(p.x - _t.x) * (b.hx + R) + _t.x - p.x; else dz = Math.sign(p.z - _t.z) * (b.hz + R) + _t.z - p.z; }
    }
    const d = Math.hypot(dx, dz); if (d < 0.04) return; const s = out.dash ? 1 : Math.min(1, d / (Math.max(0.06, T) * V) + (gap > 0 ? 0.12 : 0)); out.x = (dx / d) * s; out.z = (dz / d) * s;
  }
  private up(out: MoveIntent): void { this.jumps = 0; this.hold = true; out.jump = true; out.jumpHeld = true; this.forget = false; }
  /** Falling or flying after a blow: the best floor that can still be reached. */
  private rescue(t: number, p: THREE.Vector3, vy: number): Node | null {
    let best = Infinity, pick: Node | null = null; const v = this.jumps > 0 ? J2 : vy;
    for (let c = 1; c >= -2; c--) { const s = this.race.tower.section(this.r.node.chunk + c); if (!s) continue; for (const n of s.b.nodes) { if (!present(n, t)) continue; topOf(n, t, _q); if (_q.y < this.race.lava + 0.6) continue; const T = timeTo(_q.y - p.y, v); if (T < 0 || T > 2.2) continue; const g = Math.hypot(Math.max(0, Math.abs(_q.x - p.x) - n.hx), Math.max(0, Math.abs(_q.z - p.z) - n.hz)); if (g > T * V * 0.9 - 0.3) continue; const k = this.toGo(n) + g * 0.12; if (k < best) { best = k; pick = n; } } }
    return pick;
  }
}
