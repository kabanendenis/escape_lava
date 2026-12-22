// The race itself: six riders, their boards, items, the avalanche. 60 steps a second, seeded, no drawing.
// The same step runs for people and bots; a bot only fills in `ctl`, as a thumb on a gamepad would.
import { approach, clamp, Rng, smooth } from '../../core/math';
import type { SkillLevel } from '../../core/types';
import { SKILL, type Skill } from '../../game/bots';
import { boardById, type BoardDef } from '../../core/catalog';
import { AROUND, BRIDGE, G, HOLE, STICKY, SURF, Spot, cross, danger, lipL, lipR, plane, uncross, type Cross, type Danger, type Track, type V3 } from './track';
import { drive, newBrain, type Brain } from './bot';
import { ITEM_LIST, pickItem, type ItemId } from './items';

/** What a thumb can say. */
export interface Ctl { steer: number; tuck: boolean; brake: boolean; jump: boolean; drift: boolean; use: boolean; back: boolean; press: boolean }
export const newCtl = (): Ctl => ({ steer: 0, tuck: false, brake: false, jump: false, drift: false, use: false, back: false, press: false });

export type Trick = 'flip' | 'backflip' | 'spinL' | 'spinR' | 'grab';
export type Stun = '' | 'spin' | 'tumble' | 'flat' | 'fly';
export type Mode = 'ride' | 'lost' | 'drop' | 'lava' | 'spat' | 'ball' | 'out';

export type EventName = 'hop' | 'air' | 'land' | 'clean' | 'crash' | 'trick' | 'boost' | 'pad' | 'ramp' | 'drift' | 'spark' | 'wall' | 'bump' | 'box' | 'coin' | 'use' | 'hit' | 'shieldpop' | 'lost' | 'back'
  | 'swallow' | 'spit' | 'crate' | 'plank' | 'slap' | 'geyser' | 'finish' | 'start' | 'overtake' | 'flock' | 'dodge' | 'go' | 'step' | 'slip' | 'out';
export interface Ev { name: EventName; r: number; x: number; y: number; z: number; k: number }

export interface RiderInit { name: string; skin: string; board: string; human: boolean; level: SkillLevel; view?: 0 | 1 }

export class Rider {
  readonly q = new Spot(); readonly c: Cross = { X: 0, Y: 0, a: 0 }; readonly ctl = newCtl(); readonly brain: Brain; readonly skill: Skill; readonly board: BoardDef;
  path = 0; s = 0; x = 0;
  /** In the air: place and speed in the plane of the cross-section. */
  X = 0; Y = 0; vX = 0; vY = 0; air = false; airT = 0;
  v = 0; yaw = 0; slide = 0; lift = 0;
  charge = 0; wasJump = false; trick: Trick | null = null; trickT = 0; tricks = 0; trickLen = 0.5;
  drift = 0; driftT = 0; driftLv = 0; boostT = 0; boostK = 0; slip = 0; slipOn = false;
  stun: Stun = ''; stunT = 0; inv = 0; mode: Mode = 'ride'; modeT = 0; ball: Shot | null = null;
  item: ItemId | null = null; count = 0; rolling = 0; next: ItemId = 'pepper';
  shield = 0; blind = 0; giant = 0; magnet = 0; magnetTo = -1; pulled = 0; fire = 0;
  coins = 0; place = 1; prog = 0; time = 0; done = false; overs = 0; hits = 0; bestTrick = 0; safe = 0; startHold = 0; topV = 0; wallT = 0; tallySwallow = 0;
  splits: number[] = []; /** A person's seat ridden by a bot, for checks. */ auto = false;
  /** For drawing: place, forward and up in the world at the last two steps, and height above the ground. */
  readonly p0: V3 = { x: 0, y: 0, z: 0 }; readonly p1: V3 = { x: 0, y: 0, z: 0 }; readonly f0: V3 = { x: 0, y: 0, z: 1 }; readonly f1: V3 = { x: 0, y: 0, z: 1 }; readonly u0: V3 = { x: 0, y: 1, z: 0 }; readonly u1: V3 = { x: 0, y: 1, z: 0 };
  high = 0; tilt = 0;
  constructor(readonly id: number, readonly init: RiderInit) { this.skill = SKILL[init.level]; this.board = boardById(init.board); this.brain = newBrain(); }
  get human(): boolean { return this.init.human; }
  /** Somebody or something else moves this rider now. */
  get helpless(): boolean { return this.stunT > 0 || this.mode !== 'ride'; }
}

export type ShotKind = 'slipper' | 'snowball' | 'geyser';
export interface Shot { on: boolean; kind: ShotKind; path: number; s: number; x: number; y: number; v: number; vx: number; r: number; t: number; owner: number; target: number; spin: number; id: number; back: boolean; riders: number; p: V3; u: V3 }

export interface SimOptions { track: Track; riders: RiderInit[]; seed: number; endless?: boolean; /** Where the numbers come from in tests. */ countdown?: number }

const DRAG = 0.0135, THRUST = 9.5, STEER = 1.55, ALIGN = 3.1, FOLLOW = 0.45, HALF = 0.75;
const _d: Danger = { ds: 0, x: 0, y: 0, on: 0, spin: 0 }, _c: Cross = { X: 0, Y: 0, a: 0 }, _q = new Spot(), _v: V3 = { x: 0, y: 0, z: 0 };

export class Sim {
  readonly track: Track; readonly riders: Rider[] = []; readonly rng: Rng; readonly endless: boolean;
  t = 0; /** Seconds until GO. */ wait: number; running = false;
  /** Where the front of the lava avalanche is, in metres of progress. */
  ava = -46; avaV = 0; /** A meal makes it lazy for a while, so nobody is eaten twice in a row. */ private full = 0;
  readonly shots: Shot[] = []; readonly order: Rider[] = [];
  /** Seconds until a box is back; crates that are gone; coins taken by whom. */
  readonly boxOff: Float32Array; readonly broken: Uint8Array; readonly coinOff: Uint8Array; readonly bridgeT: Float32Array;
  readonly ev: Ev[] = Array.from({ length: 96 }, () => ({ name: 'hop' as EventName, r: 0, x: 0, y: 0, z: 0, k: 0 })); evN = 0;
  private readonly obOf: number[][] = []; private readonly obAt: Int32Array[] = [];
  finished = 0;

  constructor(o: SimOptions) {
    this.track = o.track; this.rng = new Rng(o.seed * 7919 + 13); this.endless = !!o.endless; this.wait = o.countdown ?? 2.3;
    this.boxOff = new Float32Array(o.track.boxes.length); this.broken = new Uint8Array(o.track.obstacles.length); this.coinOff = new Uint8Array(o.track.coins.length); this.bridgeT = new Float32Array(o.track.bridges.length).fill(-1);
    const n = o.riders.length;
    o.riders.forEach((init, i) => {
      const r = new Rider(i, init), row = i < 3 ? 1 : 0; r.s = 20 + row * 7; r.x = ((i % 3) - 1) * 3.4 + (row ? 0 : 0.8); r.place = i + 1; r.brain.seed = this.rng.next() * 100;
      if (n === 1) { r.x = 0; }
      this.riders.push(r); this.order.push(r); this.pose(r); this.pose(r);
    });
    for (let i = 0; i < 20; i++) this.shots.push({ on: false, kind: 'slipper', path: 0, s: 0, x: 0, y: 0, v: 0, vx: 0, r: 1, t: 0, owner: 0, target: -1, spin: 0, id: i, back: false, riders: 0, p: { x: 0, y: 0, z: 0 }, u: { x: 0, y: 1, z: 0 } });
    // Things on the road by 32-metre cells, so nobody has to look at all of them.
    for (const p of o.track.paths) { const cells = Math.ceil(p.n / 32) + 2, idx = new Int32Array(cells + 1); this.obAt.push(idx); this.obOf.push([]); }
    o.track.obstacles.forEach((ob) => this.obOf[ob.path].push(ob.id));
    this.obOf.forEach((l, pi) => { const idx = this.obAt[pi]; let k = 0; for (let c = 0; c < idx.length; c++) { while (k < l.length && this.track.obstacles[l[k]].s < c * 32) k++; idx[c] = k; } });
  }

  emit(name: EventName, r: Rider, k = 0): void { this.at(name, r.id, r.p1.x, r.p1.y, r.p1.z, k); }
  at(name: EventName, r: number, x: number, y: number, z: number, k = 0): void {
    if (this.evN >= this.ev.length) return; const e = this.ev[this.evN++]; e.name = name; e.r = r; e.x = x; e.y = y; e.z = z; e.k = k;
  }

  /** One sixtieth of a second. Human `ctl` must be filled in before. */
  step(dt: number): void {
    this.evN = 0;
    if (!this.running) { this.countdown(dt); return; }
    this.t += dt;
    for (let i = 0; i < this.boxOff.length; i++) if (this.boxOff[i] > 0) this.boxOff[i] -= dt;
    for (const r of this.riders) {
      if (!r.human || r.done || r.auto) drive(this, r, dt);
      this.ride(r, dt);
    }
    this.contact();
    this.fly(dt);
    this.lava(dt);
    for (const r of this.riders) { r.prog = this.track.progress(r.path, r.s); this.rules(r); this.pose(r); }
    this.rank();
  }

  private countdown(dt: number): void {
    this.wait -= dt;
    for (const r of this.riders) {
      const c = r.ctl;
      if (!r.human || r.auto) c.jump = this.wait < r.brain.start;
      if (c.jump && !r.wasJump) r.startHold = this.wait; // pressed this long before GO
      r.wasJump = c.jump; r.charge = approach(r.charge, c.jump ? 1 : 0, dt * 3); this.pose(r);
    }
    if (this.wait > 0) return;
    this.running = true; this.at('go', 0, 0, 0, 0);
    for (const r of this.riders) {
      // Crouch in the last half second and you shoot out of the gate; too early and the board coughs.
      const h = r.wasJump ? r.startHold : 9; r.v = 13; r.charge = 0; r.wasJump = false; r.ctl.jump = false;
      if (h < 0.75) { r.v = 24; this.boost(r, 1.5, 15); this.emit('start', r, 2); } else if (h < 1.5) { r.v = 19; this.boost(r, 0.7, 12); this.emit('start', r, 1); }
    }
  }

  boost(r: Rider, seconds: number, power: number): void { r.boostT = Math.max(r.boostT, seconds * r.board.boost); r.boostK = Math.max(r.boostT > 0 ? r.boostK : 0, power); r.v += 2.6; }

  /** Is there something to stand on? Old bridges lose their planks behind the first riders. */
  solid(path: number, s: number, x: number, q: Spot): boolean {
    if (q.flag & HOLE) return false;
    if (q.flag & BRIDGE) for (const b of this.track.bridges) if (b.path === path && s >= b.a && s < b.b) return !b.old || !this.plankGone(b.id, s, x);
    return true;
  }
  /** Seconds since this plank began to shake; negative = still firm. Planks are 2 m long and in three lanes; the lane that stays is told by its colour. */
  plankAge(bridge: number, s: number, x: number): number {
    const t0 = this.bridgeT[bridge]; if (t0 < 0) return -1;
    const b = this.track.bridges[bridge], row = Math.floor((s - b.a) / 2), lane = x < -2 ? 0 : x > 2 ? 2 : 1; if (lane === this.keepLane(bridge, row)) return -1;
    return this.t - t0 - 1.1 - row * 0.085 - ((row * 7 + lane * 5) % 5) * 0.09;
  }
  keepLane(bridge: number, row: number): number { const k = Math.floor(row / 12) + bridge; return k % 4 === 0 ? 1 : k % 4 === 1 ? 0 : k % 4 === 2 ? 1 : 2; }
  plankGone(bridge: number, s: number, x: number): boolean { return this.plankAge(bridge, s, x) > 0.75; }

  private ride(r: Rider, dt: number): void {
    const q = r.q, ctl = r.ctl;
    r.inv = Math.max(0, r.inv - dt); r.shield = Math.max(0, r.shield - dt); r.blind = Math.max(0, r.blind - dt); r.giant = Math.max(0, r.giant - dt); r.fire = Math.max(0, r.fire - dt); r.wallT = Math.max(0, r.wallT - dt); r.pulled = Math.max(0, r.pulled - dt);
    if (r.rolling > 0 && (r.rolling -= dt) <= 0) { r.rolling = 0; r.item = r.next; r.count = r.item === 'pepper' ? 3 : 1; }
    if (r.mode !== 'ride') { this.carried(r, dt); r.wasJump = ctl.jump; return; }
    if (r.stunT > 0) { r.stunT -= dt; if (r.stunT <= 0) { r.stun = ''; r.inv = Math.max(r.inv, 1); } }
    const able = r.stunT <= 0, st = able ? clamp(ctl.steer, -1, 1) : 0, P = this.track.paths[r.path], cap = r.human ? 1 : r.brain.pace;
    P.at(r.s, q);
    const sticky = (q.flag & STICKY) !== 0;

    // --- speed along the road
    let push = THRUST, drag = DRAG / (r.board.speed * r.board.speed);
    if (r.air) push *= 0.6;
    if (ctl.tuck && able) drag *= 0.9;
    if (ctl.brake && able) push = -14;
    drag *= 1 - 0.14 * r.slip; if (r.giant > 0) drag *= 0.86;
    if (q.surf === SURF.ice) drag *= 0.95; else if (q.surf === SURF.sand) drag *= 1.06;
    if (r.boostT > 0) { r.boostT -= dt; push += r.boostK; if (r.boostT <= 0) r.boostK = 0; }
    if (r.magnet > 0) { r.magnet -= dt; const t = this.riders[r.magnetTo]; if (t && t.prog > r.prog + 2 && !t.done) push += 11; else r.magnet = 0; }
    if (r.pulled > 0) push -= 8;
    if (r.slip > 0.98 && !r.slipOn) { r.slipOn = true; this.emit('slip', r); }
    push *= cap;
    let a = push - G * q.ty * (sticky ? 0.2 : 1) - drag * r.v * r.v;
    if (!able) a = r.stun === 'fly' ? -4 : (11 - r.v) * 2.4;
    if (sticky && r.v < 26) a = Math.max(a, 14);
    r.v = clamp(r.v + a * dt, 3, 58); if (r.v > r.topV) r.topV = r.v;

    if (r.air) this.airborne(r, st, able, dt); else this.grounded(r, st, able, sticky, dt);
    r.wasJump = ctl.jump;
    this.seams(r);
  }

  private grounded(r: Rider, st: number, able: boolean, sticky: boolean, dt: number): void {
    const q = r.q, ctl = r.ctl, c = r.c; cross(q, r.x, c);
    const along = (r.v * Math.cos(r.yaw)) / clamp(1 - q.kh * c.X - q.kv * c.Y, 0.5, 1.9), grip = q.surf === SURF.ice ? 0.72 : 1, turn = r.board.turn;
    // --- drift
    if (ctl.drift && able && r.drift === 0 && Math.abs(st) > 0.35 && r.v > 15) { r.drift = Math.sign(st); r.driftT = 0; r.driftLv = 0; this.emit('drift', r, r.drift); }
    let rate = STEER * st * turn * (ctl.tuck ? 0.72 : 1), align = ALIGN;
    if (r.drift) {
      const into = st * r.drift; rate = STEER * r.drift * turn * (0.62 + 0.62 * into); align = 2.1;
      r.driftT += dt * (0.75 + 0.45 * Math.max(0, into) + Math.min(0.5, Math.abs(q.kh) * 26));
      const lv = r.driftT > 1.9 ? 2 : r.driftT > 0.8 ? 1 : 0; if (lv > r.driftLv) { r.driftLv = lv; this.emit('spark', r, lv); }
      if (!ctl.drift || !able) {
        if (able && r.driftLv) { this.boost(r, r.driftLv === 2 ? 1.45 : 0.75, r.driftLv === 2 ? 15 : 12); this.emit('boost', r, r.driftLv); }
        r.drift = 0; r.driftLv = 0; r.driftT = 0;
      }
    }
    r.yaw += (rate * grip - align * grip * r.yaw - q.kh * along * (1 - FOLLOW)) * dt; r.yaw = clamp(r.yaw, -1.1, 1.1);
    // --- sideways: gravity on the banked or curved surface, and whatever pushed us
    const ca = Math.cos(c.a), sa = Math.sin(c.a), steep = Math.abs(c.a);
    if (!sticky) r.slide -= G * (q.ry * ca + q.uy * sa) * 0.85 * dt;
    r.slide *= Math.exp(-(steep > 0.4 ? 0.7 : 2.8) * dt);
    const vx = r.v * Math.sin(r.yaw) + r.slide;
    r.s += along * dt; r.x += vx * dt;
    this.track.paths[r.path].at(r.s, q);

    // --- edges: a half-pipe throws you up, everything else lets you slide along
    const hi = lipR(q) - HALF, lo = -lipL(q) + HALF, right = r.x > hi;
    if (right || r.x < lo) {
      const out = right ? vx : -vx, angle = right ? q.ar : q.al;
      if (angle > 1.25 && angle < 1.7 && out > 6.5 && able && this.open(r, right)) { r.x = right ? hi : lo; cross(q, r.x, c); this.takeOff(r, 0); r.vX = (right ? -1 : 1) * 1.1; r.vY = Math.min(17, out * 1.05 + 1); this.emit('air', r, r.vY); return; }
      r.x = right ? hi : lo;
      if (out > 0) { r.slide = (right ? -1 : 1) * out * 0.22; r.yaw *= 0.35; r.v -= Math.min(5, out * 0.12) + r.v * 0.25 * dt; if (out > 4 && r.wallT <= 0) { r.wallT = 0.25; this.emit('wall', r, (right ? 1 : -1) * out); } }
      if (r.drift && r.drift === (right ? 1 : -1) && out > 7) r.driftT = 0;
    }
    cross(q, r.x, c);

    // --- things painted on the road
    r.lift = 0;
    for (const p of this.track.ramps) {
      if (p.path !== r.path) continue; const d = p.s - r.s;
      if (d > 5 || d < -along * dt - 0.02 || Math.abs(r.x - p.x) > p.hw + 0.4) continue;
      if (d > 0) r.lift = (1 - d / 5) * (0.6 + p.up * 0.09);
      else { const pop = r.charge > 0.15 ? 3.2 : 0; this.takeOff(r, p.up * clamp(0.62 + r.v / 80, 0.8, 1.15) + pop); r.Y += 0.6 + p.up * 0.09; r.charge = 0; this.emit('ramp', r, r.vY); return; }
    }
    for (const p of this.track.pads) if (p.path === r.path && r.s >= p.s && r.s < p.s + p.len && Math.abs(r.x - p.x) < p.hw + 0.5 && (r.boostT < 0.75 || r.boostK < 15)) { this.boost(r, 1.05, 15); r.boostT = Math.max(r.boostT, 0.9); this.emit('pad', r); }

    // --- hop
    if (ctl.jump && able) r.charge = Math.min(1, r.charge + dt / 0.5);
    else if (r.wasJump && able && r.charge > 0) { const p = 7.6 + 6 * smooth(r.charge); r.charge = 0; this.takeOff(r, p); this.emit('hop', r, p); return; }
    else r.charge = 0;

    // --- the ground falls away: over a crest, off a lip, through a hole
    if (!this.solid(r.path, r.s, r.x, q)) { this.takeOff(r, 0); return; }
    if (!sticky) {
      const kn = q.kv * ca - q.kh * sa, ny = q.uy * ca - q.ry * sa;
      if (kn * along * along + G * ny < -1.5) { this.takeOff(r, 0); this.emit('air', r, 2); }
    }
    if (q.surf !== SURF.wood || !(q.flag & BRIDGE)) r.safe = r.s;
  }
  private open(r: Rider, right: boolean): boolean { const p = this.track.paths[r.path], i = r.q.i; return p.around[i] !== AROUND.cave && (right ? p.nearR[i] : p.nearL[i]) < 40; }

  /** Leave the ground with `up` along the surface normal. */
  takeOff(r: Rider, up: number): void {
    const c = r.c, s = Math.sin(c.a), k = Math.cos(c.a), vx = r.v * Math.sin(r.yaw) + r.slide;
    r.air = true; r.airT = 0; r.X = c.X; r.Y = c.Y; r.vX = vx * k - up * s; r.vY = vx * s + up * k; r.tricks = 0; r.trick = null; r.lift = 0; r.slide = 0;
  }

  /** Seconds until the ground, roughly. */
  airLeft(r: Rider): number { const g = G * Math.max(0.4, r.q.uy) + r.q.kv * r.v * r.v * 0.5, h = Math.max(0, r.Y - r.c.Y); return (r.vY + Math.sqrt(Math.max(0, r.vY * r.vY + 2 * Math.max(8, g) * h))) / Math.max(8, g); }

  private airborne(r: Rider, st: number, able: boolean, dt: number): void {
    const q = r.q, ctl = r.ctl, tube = q.ar > 1.7;
    const along = r.v / clamp(1 - q.kh * r.X - q.kv * r.Y, 0.5, 1.9);
    r.airT += dt; r.charge = 0;
    if (q.flag & STICKY) { r.vY -= (G + 14) * dt; } else { r.vY -= (G * q.uy + q.kv * along * along) * dt; r.vX -= (G * q.ry * 0.3 + q.kh * along * along * 0.22) * dt; }
    r.vX += (st * 13 * r.board.turn - r.vX * 0.9) * dt; r.yaw += (st * 0.35 - r.yaw * 1.6) * dt;
    r.X += r.vX * dt; r.Y += r.vY * dt; r.s += along * dt;
    this.track.paths[r.path].at(r.s, q);

    // --- tricks: jump again plus a direction
    if (able && ctl.press && !r.trick && r.airT > 0.05 && this.airLeft(r) > 0.3) {
      r.trick = ctl.tuck ? 'flip' : ctl.brake ? 'backflip' : st < -0.3 ? 'spinL' : st > 0.3 ? 'spinR' : 'grab';
      r.trickLen = r.trick === 'grab' ? 0.42 : 0.52; r.trickT = 0; this.emit('trick', r, r.tricks);
    }
    if (r.trick && (r.trickT += dt) >= r.trickLen) { r.trick = null; r.tricks++; }

    // --- walls in the air
    const lim = (r.X > 0 ? q.fr + q.rad * Math.sin(Math.min(1.571, q.ar)) : q.fl + q.rad * Math.sin(Math.min(1.571, q.al))) - 0.35;
    if (Math.abs(r.X) > lim) { const sg = Math.sign(r.X); r.X = sg * lim; if (r.vX * sg > 0) { if (r.vX * sg > 5 && r.wallT <= 0) { r.wallT = 0.3; this.emit('wall', r, sg * 6); } r.vX *= -0.25; } }

    // --- ground
    const c = r.c; let x = uncross(q, r.X, r.Y); cross(q, x, c);
    let down = r.Y <= c.Y;
    if (tube) { const f = r.X >= 0 ? q.fr : q.fl, d = Math.max(0, Math.abs(r.X) - f); down = Math.hypot(d, q.rad - r.Y) >= q.rad - 0.02; if (d === 0 && r.Y > q.rad) { r.Y = Math.min(r.Y, q.rad * 2 - 2.2); r.vY = Math.min(0, r.vY); down = false; } }
    if (!down) return;
    if (!this.solid(r.path, r.s, x, q)) { if (r.Y < -5.5) this.lose(r); return; }
    if (r.Y < c.Y - 2.2 && !tube) { if (r.airT > 0.12 && r.vY < 0) { this.lose(r); return; } } // met the far wall of a gap
    this.land(r, x);
  }

  private land(r: Rider, x: number): void {
    const hard = -r.vY, lv = r.init.human && r.init.level <= 2 ? 0.5 : 0.76;
    r.air = false; r.x = x; r.slide = clamp((r.vX - r.v * Math.sin(r.yaw)) * 0.8, -9, 9);
    if (r.stun === 'fly') { r.stun = 'tumble'; r.stunT = 0.45; r.trick = null; this.emit('crash', r, 1); r.vY = 0; return; }
    if (r.trick && r.trickT / r.trickLen < lv) { r.trick = null; r.tricks = 0; this.emit('crash', r, hard); this.knock(r, 'tumble', 0.95); r.v *= 0.72; r.inv = 0.6; }
    else {
      if (r.trick) { r.tricks++; r.trick = null; }
      if (r.tricks && !r.helpless) {
        this.boost(r, Math.min(2.1, 0.5 + r.tricks * 0.38), 13 + Math.min(3, r.tricks)); r.bestTrick = Math.max(r.bestTrick, r.tricks); this.emit('clean', r, r.tricks);
        if (r.blind > 0) r.blind = 0;
      } else this.emit('land', r, hard);
    }
    r.tricks = 0; r.vY = 0;
  }

  /** Side roads begin and end here. */
  private seams(r: Rider): void {
    if (r.path === 0) {
      for (const b of this.track.branches) {
        if (r.s < b.s0 || r.s >= b.s0 + 3) continue;
        const X = r.air ? r.X : r.c.X; if (X * b.side < b.gate) continue;
        r.path = b.path.index; r.s = Math.max(0, r.s - b.s0); this.shift(r, -b.o0); return;
      }
      return;
    }
    const b = this.track.branches[r.path - 1]; if (r.s < b.path.len) return;
    r.s = b.s1 + (r.s - b.path.len); r.path = 0; this.shift(r, b.o1);
  }
  private shift(r: Rider, dx: number): void {
    this.track.paths[r.path].at(r.s, r.q);
    if (r.air) r.X += dx; else r.x = clamp(uncross(r.q, r.c.X + dx, r.c.Y), -lipL(r.q) + HALF, lipR(r.q) - HALF);
    cross(r.q, r.air ? uncross(r.q, r.X, r.Y) : r.x, r.c); r.brain.fork = -1;
  }

  /** A blow. Returns false when it did not count. */
  hit(r: Rider, kind: Stun, seconds: number, by = -1): boolean {
    if (r.inv > 0 || r.done || r.mode !== 'ride' || r.stunT > 0 || r.giant > 0) return false;
    if (r.shield > 0) { r.shield = 0; r.inv = 0.7; this.emit('shieldpop', r); return false; }
    this.knock(r, kind, seconds); r.hits++; this.emit('hit', r, by); return true;
  }
  private knock(r: Rider, kind: Stun, seconds: number): void {
    r.stun = kind; r.stunT = seconds; r.drift = 0; r.driftLv = 0; r.boostT = 0; r.boostK = 0; r.charge = 0; r.magnet = 0; r.fire = 0; r.trick = null; r.tricks = 0; r.slip = 0;
    if (kind === 'fly') { if (!r.air) { cross(r.q, r.x, r.c); this.takeOff(r, 17); } else r.vY = Math.max(r.vY, 15); r.v *= 0.62; }
    else if (kind !== 'tumble') r.v *= 0.55;
  }
  private lose(r: Rider): void { if (r.mode !== 'ride') return; r.mode = 'lost'; r.modeT = 0; r.stunT = 0; r.stun = ''; r.trick = null; r.boostT = 0; r.drift = 0; this.emit('lost', r); }

  /** Falling, being swallowed, rolling inside a snowball. */
  private carried(r: Rider, dt: number): void {
    r.modeT += dt; const P = this.track.paths[r.path];
    if (r.mode === 'lost') {
      r.v = approach(r.v, 9, 30 * dt); r.vY -= G * dt; r.Y += r.vY * dt; r.s += r.v * 0.5 * dt; P.at(r.s, r.q);
      if (r.modeT > 0.85) { // back on the road behind the hole, dropped from above
        let s = r.s; const q = r.q; for (let k = 0; k < 220 && (!this.solidFor(r.path, s, q)); k++) s += 1;
        r.s = s + 3; P.at(r.s, q); r.path === 0 || r.s < P.len || (r.s = P.len - 1); r.X = 0; r.x = 0; r.Y = 6.5; r.vY = -1; r.vX = 0; r.v = 15; r.yaw = 0; r.air = true; r.airT = 0; r.mode = 'ride'; r.inv = 1.6; cross(q, 0, r.c); this.emit('back', r);
      }
    } else if (r.mode === 'lava') {
      this.setMain(r, Math.max(5, this.ava - 4)); r.Y = Math.sin(r.modeT * 9) * 0.8 - 0.4; r.X *= 0.97;
      if (r.modeT > 1.5) { r.mode = 'spat'; r.modeT = 0; this.setMain(r, this.ava); r.v = 34; r.vY = 17; r.Y = 1; r.vX = -r.X * 0.4; this.emit('spit', r); }
    } else if (r.mode === 'spat') {
      r.vY -= G * 0.92 * dt; r.Y += r.vY * dt; r.X += r.vX * dt; r.s += Math.max(34, this.avaV + 12) * dt; P.at(r.s, r.q);
      if (r.Y < 0.5 && r.vY < 0) { if (!this.solid(r.path, r.s, 0, r.q)) { r.vY = 8; r.Y = 0.6; return; } r.mode = 'ride'; r.air = true; r.v = 27; r.inv = 1.4; r.yaw = 0; r.airT = 0; }
    } else if (r.mode === 'ball') {
      const b = r.ball; if (!b || !b.on || r.modeT > 1.15) { r.mode = 'ride'; r.ball = null; r.inv = 0; if (b) { r.path = b.path; r.s = b.s; r.x = b.x; } P.at(r.s, r.q); cross(r.q, r.x, r.c); this.takeOff(r, 7); r.v = 24; r.stun = 'tumble'; r.stunT = 0.3; r.inv = 1.4; return; }
      r.path = b.path; r.s = b.s; this.track.paths[r.path].at(r.s, r.q); r.x = b.x; r.v = b.v; cross(r.q, r.x, r.c); const an = b.spin + r.id * 2; r.X = r.c.X; r.Y = r.c.Y + b.r * (1 + Math.cos(an) * 0.75);
    }
  }
  private solidFor(path: number, s: number, q: Spot): boolean { this.track.paths[path].at(s, q); return !(q.flag & (HOLE | BRIDGE)); }
  private setMain(r: Rider, s: number): void { r.path = 0; r.s = s; this.track.main.at(s, r.q); r.air = true; }

  /** Riders with boxes, coins, obstacles and each other. */
  private contact(): void {
    const tr = this.track, rs = this.riders;
    for (const r of rs) {
      if (r.mode !== 'ride') continue;
      const X = r.air ? r.X : r.c.X, Y = r.air ? r.Y : r.c.Y, up = r.air ? r.Y - r.c.Y : 0, big = r.giant > 0 ? 1.4 : 0;
      for (let i = lower(tr.boxes, r.path, r.s - 2); i < tr.boxes.length; i++) {
        const b = tr.boxes[i]; if (b.path !== r.path || b.s > r.s + 2) break;
        if (this.boxOff[i] > 0 || Math.abs(b.x - X) > 1.75 + big || up > 4) continue;
        this.boxOff[i] = 3.5; tr.paths[b.path].at(b.s, _q); plane(_q, b.x, 1.4, _v); this.at('box', r.id, _v.x, _v.y, _v.z);
        if (!r.item && r.rolling <= 0 && !r.done) { r.next = pickItem(this, r); r.rolling = r.human ? 1.25 : 1.25; }
      }
      const cr = r.magnet > 0 ? 5 : 1.6 + big;
      for (let i = lower(tr.coins, r.path, r.s - cr); i < tr.coins.length; i++) {
        const k = tr.coins[i]; if (k.path !== r.path || k.s > r.s + cr) break;
        if (this.coinOff[i] || Math.abs(k.x - X) > cr || Math.abs(k.y - 0.9 - (Y - (r.air ? 0 : r.c.Y))) > 2.4) continue;
        if (r.human) { this.coinOff[i] = 1; r.coins++; tr.paths[k.path].at(k.s, _q); plane(_q, k.x, k.y, _v); this.at('coin', r.id, _v.x, _v.y, _v.z); }
      }
      const list = this.obOf[r.path], idx = this.obAt[r.path], cell = clamp(Math.floor((r.s - 40) / 32), 0, idx.length - 1);
      for (let k = idx[cell]; k < list.length; k++) {
        const o = tr.obstacles[list[k]]; if (o.s > r.s + 40) break; if (this.broken[o.id]) continue;
        danger(o, this.t, _d); if (_d.on < 2) continue;
        const ds = o.s + _d.ds - r.s, dx = _d.x - X, rr = o.r + 0.55 + big * 0.5; if (Math.abs(ds) > rr || ds * ds + dx * dx > rr * rr) continue;
        if (o.kind !== 'geyser' && o.kind !== 'icicle' && (Y + 0.2 > _d.y + o.h || Y + 2.2 < _d.y - 0.4)) continue;
        if (o.kind === 'icicle' && _d.y > Y + 2.2) continue;
        this.bang(r, o.id, o.kind, dx);
      }
    }
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j]; if (a.path !== b.path || a.mode !== 'ride' || b.mode !== 'ride') continue;
      const ds = b.s - a.s; if (Math.abs(ds) > 18) continue;
      const ax = a.air ? a.X : a.x, bx = b.air ? b.X : b.x, dx = bx - ax, dy = (b.air ? b.Y : b.c.Y) - (a.air ? a.Y : a.c.Y);
      if (a.fire > 0 && ds > 0 && ds < 7 && Math.abs(dx) < 1.9 && Math.abs(dy) < 2.5) this.hit(b, 'spin', 0.8, a.id);
      if (b.fire > 0 && ds < 0 && ds > -7 && Math.abs(dx) < 1.9 && Math.abs(dy) < 2.5) this.hit(a, 'spin', 0.8, b.id);
      const reach = 1.5 + (a.giant > 0 ? 1.2 : 0) + (b.giant > 0 ? 1.2 : 0); if (Math.abs(ds) > reach + 0.7 || Math.abs(dx) > reach || Math.abs(dy) > 1.9) continue;
      if (a.giant > 0 && b.giant <= 0) { this.hit(b, 'flat', 1, a.id); continue; } if (b.giant > 0 && a.giant <= 0) { this.hit(a, 'flat', 1, b.id); continue; }
      if (a.inv > 0.5 || b.inv > 0.5) continue;
      const wa = a.board.weight * (a.shield > 0 ? 2 : 1), wb = b.board.weight * (b.shield > 0 ? 2 : 1), sg = dx === 0 ? (i & 1 ? 1 : -1) : Math.sign(dx), deep = reach - Math.abs(dx), p = 4 + deep * 5;
      const pa = (p * wb) / (wa + wb), pb = (p * wa) / (wa + wb);
      if (a.air) a.vX -= sg * pa * 0.5; else a.slide = clamp(a.slide - sg * pa * 0.5, -12, 12); if (b.air) b.vX += sg * pb * 0.5; else b.slide = clamp(b.slide + sg * pb * 0.5, -12, 12);
      if (a.wallT <= 0) { a.wallT = b.wallT = 0.35; this.emit('bump', a, b.id); }
    }
    // Riding in somebody's wake: less air in the face, and a push when the wake is full.
    for (const r of rs) {
      let on = false;
      if (!r.helpless && !r.air) for (const o of rs) { if (o === r || o.path !== r.path) continue; const ds = o.s - r.s; if (ds > 3 && ds < 17 && Math.abs(o.x - r.x) < 1.9 && o.v > 16) { on = true; break; } }
      if (on) r.slip = Math.min(1, r.slip + 1 / 60); else { if (r.slip >= 0.98 && r.slipOn) { this.boost(r, 0.6, 11); } r.slip = Math.max(0, r.slip - 1 / 24); if (r.slip < 0.6) r.slipOn = false; }
    }
  }
  private bang(r: Rider, id: number, kind: string, dx: number): void {
    if (r.giant > 0 && kind !== 'geyser') { if (kind === 'crate' || kind === 'snowman' || kind === 'rock') { this.broken[id] = 1; this.emit('crate', r, id); } return; }
    if (kind === 'crate' || kind === 'snowman') { this.broken[id] = 1; this.emit('crate', r, id); if (r.fire <= 0 && r.shield <= 0) { r.v *= 0.84; } if (r.human) r.coins += 1; return; }
    if (kind === 'geyser') { this.hit(r, 'fly', 3); return; }
    if (kind === 'rock') { const sg = dx > 0 ? -1 : 1; if (r.air) r.vX = sg * 7; else r.slide = sg * 9; r.yaw = sg * 0.1; if (r.wallT <= 0) { r.wallT = 0.4; if (r.inv <= 0) r.v *= 0.66; this.emit('bump', r, -1); } return; }
    this.hit(r, kind === 'icicle' ? 'flat' : 'spin', 0.95);
  }

  // ------------------------------------------------------------------------------------------------ items in flight
  shoot(kind: ShotKind, r: Rider, back: boolean, target = -1): Shot | null {
    const b = this.shots.find((x) => !x.on); if (!b) return null;
    b.on = true; b.kind = kind; b.path = r.path; b.owner = r.id; b.target = target; b.t = 0; b.back = back; b.spin = 0; b.riders = 0; b.vx = 0; b.y = 0; b.x = r.air ? uncross(r.q, r.X, r.Y) : r.x;
    if (kind === 'slipper') { b.s = r.s + 2; b.v = r.v + 14; b.r = 0.9; b.y = 2.6; }
    else if (kind === 'snowball') { b.s = r.s + (back ? -2.5 : 2.5); b.v = back ? 12 : r.v + 13; b.r = 0.75; b.vx = back ? 0 : r.v * Math.sin(r.yaw) * 0.8; }
    else { b.s = r.s - 3.2; b.v = 0; b.r = 1.5; }
    this.placeShot(b); return b;
  }
  private placeShot(b: Shot): void { this.track.reach(b.path, b.s, _q); cross(_q, b.x, _c); const s = Math.sin(_c.a), c = Math.cos(_c.a), h = b.kind === 'geyser' ? 0 : b.kind === 'snowball' ? b.r : b.y; plane(_q, _c.X - s * h, _c.Y + c * h, b.p); b.u.x = _q.ux * c - _q.rx * s; b.u.y = _q.uy * c - _q.ry * s; b.u.z = _q.uz * c - _q.rz * s; }

  private fly(dt: number): void {
    for (const b of this.shots) {
      if (!b.on) continue; b.t += dt; b.spin += (b.v / b.r) * dt;
      const tg = b.target >= 0 ? this.riders[b.target] : null;
      if (b.kind === 'slipper') {
        const sp = tg ? this.track.progress(b.path, b.s) : 0, gap = tg ? tg.prog - sp : 0;
        b.v = approach(b.v, tg ? clamp(tg.v + 12 + gap * 0.25, 46, 78) : 60, 60 * dt); b.s += b.v * dt;
        if (tg && b.path !== tg.path && gap < 60) { b.path = tg.path; b.s = tg.path ? Math.max(0, tg.s - Math.max(8, gap)) : tg.prog - Math.max(8, gap); }
        const P = this.track.paths[b.path]; P.at(b.s, _q); const near = tg && tg.path === b.path && gap < 34;
        b.x = approach(b.x, near ? (tg.air ? uncross(tg.q, tg.X, tg.Y) : tg.x) : P.lineAt(b.s) * 0.5, (near ? 26 : 9) * dt); b.y = approach(b.y, near ? 1.5 : 3.2, 5 * dt);
        if (!tg || tg.done || b.t > 14 || (gap < -9 && b.path === tg.path)) { b.on = false; if (tg) this.at('dodge', tg.id, b.p.x, b.p.y, b.p.z); continue; }
        if (b.path === tg.path && Math.abs(b.s - tg.s) < 1.6 + b.v * dt * 0.5 && Math.abs(b.x - (tg.air ? tg.X : tg.x)) < 1.8 && b.back === false) {
          if (tg.air && tg.Y - tg.c.Y > 1.5) { b.back = true; this.emit('dodge', tg, 1); } // a well-timed jump, and it flies on
          else { b.on = false; if (this.hit(tg, 'spin', 1.05, b.owner)) this.emit('slap', tg, b.owner); continue; }
        }
      } else if (b.kind === 'snowball') {
        b.r = Math.min(2.7, b.r + dt * (b.back ? 0.35 : 0.62)); b.v = approach(b.v, b.back ? 17 : 34, 12 * dt); b.s += b.v * dt; b.x += b.vx * dt;
        const P = this.track.paths[b.path]; P.at(b.s, _q); b.vx -= (clamp(b.x, -1, 1) * 0.6 + Math.sin(cross(_q, b.x, _c).a) * 16) * dt;
        const hi = lipR(_q) - b.r, lo = -lipL(_q) + b.r; if (b.x > hi) { b.x = hi; b.vx = -Math.abs(b.vx) * 0.6; } if (b.x < lo) { b.x = lo; b.vx = Math.abs(b.vx) * 0.6; }
        if (b.t > 6.5 || !this.solid(b.path, b.s, b.x, _q) || b.s > P.len - 4) { b.on = false; this.at('crate', -1, b.p.x, b.p.y, b.p.z, -1); continue; }
        for (const r of this.riders) {
          if (r.path !== b.path || (r.id === b.owner && b.t < 1.4) || Math.abs(r.s - b.s) > b.r + 0.8 || Math.abs((r.air ? r.X : r.x) - b.x) > b.r + 0.5) continue;
          if (r.air && r.Y - r.c.Y > b.r * 2) continue; if (r.mode !== 'ride' || r.inv > 0 || r.giant > 0 || r.done) { if (r.giant > 0) { b.on = false; this.at('crate', -1, b.p.x, b.p.y, b.p.z, -1); } continue; }
          if (r.shield > 0) { this.hit(r, 'spin', 1); b.on = false; this.at('crate', -1, b.p.x, b.p.y, b.p.z, -1); break; }
          this.knock(r, 'spin', 0); r.hits++; r.mode = 'ball'; r.modeT = 0; r.ball = b; b.riders++; this.emit('hit', r, b.owner);
        }
      } else {
        if (b.t > 45) { b.on = false; continue; }
        if (b.t > 0.4) for (const r of this.riders) if (r.path === b.path && r.mode === 'ride' && Math.abs(r.s - b.s) < 1.7 && Math.abs((r.air ? r.X : r.x) - b.x) < 1.9 && !(r.air && r.Y - r.c.Y > 1.2) && !r.done) {
          if (r.inv > 0) continue; b.on = false; this.at('geyser', r.id, b.p.x, b.p.y, b.p.z); this.hit(r, 'fly', 3, b.owner); break;
        }
      }
      if (b.path && b.s > this.track.paths[b.path].len) { const br = this.track.branches[b.path - 1]; b.s = br.s1 + b.s - br.path.len; b.x += br.o1; b.path = 0; }
      this.placeShot(b);
    }
  }

  // ------------------------------------------------------------------------------------------------ the avalanche
  private lava(dt: number): void {
    // It wants to be 25 m behind the last rider, but never far from the people who came to be scared.
    let near = Infinity, last = Infinity, first = -Infinity;
    for (const r of this.riders) { if (r.done || r.mode === 'out') continue; if (r.human) near = Math.min(near, r.prog); if (r.mode === 'ride' && r.inv <= 0) last = Math.min(last, r.prog); first = Math.max(first, r.prog); }
    if (near === Infinity) near = first; if (near === -Infinity) near = last = this.track.finish;
    let want: number; const gap = near - this.ava;
    if (this.endless) { want = 23.5 + Math.min(26, this.t * 0.085); if (gap > 62) want = Math.max(want, 27 + (gap - 62) * 0.6); if (gap < 30) want = Math.min(want, 23 + this.t * 0.06); }
    else want = clamp(27 + (Math.max(near - 112, Math.min(near - 52, last - 27)) - this.ava) * 0.4, 18, 48);
    this.full = Math.max(0, this.full - dt); if (this.full > 0 && !this.endless) want = Math.min(want, 25);
    this.avaV = approach(this.avaV, this.t < 1.2 ? 12 : want, 14 * dt); this.ava = Math.min(this.ava + this.avaV * dt, this.endless ? 1e9 : this.track.finish - 24);
    for (const r of this.riders) {
      if (r.prog > this.ava + 1.5 || r.done || r.mode === 'lava' || r.mode === 'spat' || r.mode === 'out' || r.mode === 'ball') continue;
      r.stunT = 0; r.stun = ''; r.trick = null; r.drift = 0; r.boostT = 0; r.item = null; r.rolling = 0; r.tallySwallow++; this.full = 7; this.emit('swallow', r);
      r.X = clamp(r.air ? r.X : r.c.X, -6, 6); r.air = true; r.modeT = 0; r.mode = this.endless ? 'out' : 'lava'; if (this.endless) { r.time = this.t; this.emit('out', r); }
    }
  }

  private rules(r: Rider): void {
    if (r.done || r.mode === 'out') return;
    const cp = this.track.finish / 3; while (r.splits.length < 2 && r.prog >= cp * (r.splits.length + 1)) r.splits.push(this.t);
    for (const b of this.track.bridges) if (b.old && this.bridgeT[b.id] < 0 && b.path === r.path && r.s > b.a) { this.bridgeT[b.id] = this.t; this.emit('plank', r, b.id); }
    if (!this.endless && r.prog >= this.track.finish) { r.done = true; r.time = this.t - (r.prog - this.track.finish) / Math.max(5, r.v); r.splits.push(r.time); r.place = ++this.finished; r.item = null; r.rolling = 0; this.emit('finish', r, r.place); }
    if (r.ctl.use && r.item && !r.helpless && r.rolling <= 0) ITEM_LIST[r.item].use(this, r);
    r.ctl.use = false;
  }

  private rank(): void {
    const o = this.order, key = (r: Rider): number => (r.done ? 1e7 - r.place * 1e3 : r.mode === 'out' ? -1e6 + r.prog : r.prog);
    for (let i = 1; i < o.length; i++) for (let j = i; j > 0 && key(o[j]) > key(o[j - 1]); j--) { const t = o[j]; o[j] = o[j - 1]; o[j - 1] = t; }
    for (let i = 0; i < o.length; i++) { const r = o[i]; if (r.done) continue; if (r.place > i + 1 && this.t > 2) { r.overs++; this.emit('overtake', r, i + 1); } r.place = i + 1; }
  }

  /** World place, forward and up for drawing. */
  private pose(r: Rider): void {
    copy(r.p0, r.p1); copy(r.f0, r.f1); copy(r.u0, r.u1);
    const q = r.q; this.track.paths[r.path].at(r.s, q);
    let a: number;
    if (r.air || r.mode !== 'ride') { plane(q, r.X, r.Y + 0.02, r.p1); r.high = r.Y - r.c.Y; a = r.high > 3 ? 0 : r.c.a * (1 - r.high / 3); }
    else { cross(q, r.x, r.c); a = r.c.a; r.high = r.lift; plane(q, r.c.X - Math.sin(a) * r.lift, r.c.Y + Math.cos(a) * r.lift, r.p1); }
    r.tilt += (a - r.tilt) * 0.22; const s = Math.sin(r.tilt), c = Math.cos(r.tilt), y = r.yaw, sy = Math.sin(y), cy = Math.cos(y);
    // sideways direction on the surface, then forward turned by the yaw
    const lx = q.rx * c + q.ux * s, ly = q.ry * c + q.uy * s, lz = q.rz * c + q.uz * s;
    r.u1.x = q.ux * c - q.rx * s; r.u1.y = q.uy * c - q.ry * s; r.u1.z = q.uz * c - q.rz * s;
    r.f1.x = q.tx * cy + lx * sy; r.f1.y = q.ty * cy + ly * sy; r.f1.z = q.tz * cy + lz * sy;
  }
}

/** First index with this path and s ≥ value, in a list sorted by path and s. */
export function lower(list: readonly { path: number; s: number }[], path: number, s: number): number {
  let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1, o = list[m]; if (o.path < path || (o.path === path && o.s < s)) a = m + 1; else b = m; } return a;
}
const copy = (a: V3, b: V3): void => { a.x = b.x; a.y = b.y; a.z = b.z; };
