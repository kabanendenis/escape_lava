// Lava as a cellular fluid. Pure: runs in the world worker and in tests.
//
// Two kinds of lava share one byte per block:
//  1..FULL  finite lava. Its volume is conserved exactly: it only moves, and it leaves only through sinks (sponge, cooling, water).
//  SEA      the tide. Every block connected to the sea below `seaLevel` fills up, however deep the player dug; `rise()` moves it.
// A sea block next to a hole pours finite lava into it; a hole that has filled up joins the sea. So a breach streams in,
// fills the room from the floor up, and a good wall keeps it dry.
import { B, FLOODABLE, MELT, REACTION, REACTIONS, WARM } from './blocks';
import type { Grid } from './grid';

export const FULL = 240;
export const SEA = 255;
/** A sheet thinner than this does not creep onto flat ground: that is the viscosity you see at the edge of a flow. */
const FILM = 34;
/** Over an edge even thin lava runs. */
const DRIP = 10;
const SETTLE = 6;

export const enum LavaEvent { Steam, Ignite, BurnOut, Melt, Freeze, Soak, Bake, Splash }

export interface LavaStep {
  /** Changed lava cells since the last step: index, value. */
  lava: number; lavaIdx: Int32Array; lavaVal: Uint8Array;
  /** Changed blocks: index, new id, id it had. */
  blocks: number; blockIdx: Int32Array; blockNew: Uint8Array; blockOld: Uint8Array;
  events: number; eventIdx: Int32Array; eventType: Uint8Array;
  active: number;
}

const WHEEL = 2048;

export class LavaSim {
  readonly g: Grid;
  readonly lava: Uint8Array;
  /** Blocks the player set. They melt; natural ground only bakes, so the island itself stays. */
  readonly placed: Uint8Array;
  /** Surface of the tide in world units. */
  seaLevel = 0;
  tick = 0;
  /** Simulation steps per second the timings are tuned for. */
  rate = 10;
  /** Most finite cells worked on in one step. */
  maxActive = 9000;
  /** Focus: cells near it are always worked on, far ones take turns when there are too many. */
  fx = 0; fy = 0; fz = 0;
  /** Finite lava created by sources and the sea, and removed by sinks. For bookkeeping and tests. */
  poured = 0; drained = 0;

  private inList: Uint8Array;
  private list: Int32Array; private count = 0;
  private work: Int32Array;
  private perY: Int32Array;
  private seaIn: Uint8Array; private seaList: Int32Array; private seaCount = 0; private seaWork: Int32Array;
  private wheel: number[][] = Array.from({ length: WHEEL }, () => []);
  private due = new Uint8Array(0);
  private fire = new Map<number, number>();
  private soaked = new Map<number, number>();
  private lavaMark: Uint8Array;
  private sources: { i: number; rate: number; left: number }[] = [];
  private seed = 12345;
  private out: LavaStep;
  private readonly W: number; private readonly D: number; private readonly H: number; private readonly SY: number;

  constructor(g: Grid, lava?: Uint8Array) {
    this.g = g; this.W = g.w; this.D = g.d; this.H = g.h; this.SY = g.sy;
    const n = g.blocks.length;
    this.lava = lava ?? new Uint8Array(n); this.placed = new Uint8Array(n);
    this.inList = new Uint8Array(n); this.list = new Int32Array(n); this.work = new Int32Array(n); this.perY = new Int32Array(g.h + 1);
    this.seaIn = new Uint8Array(n); this.seaList = new Int32Array(n); this.seaWork = new Int32Array(n);
    this.due = new Uint8Array(n); this.lavaMark = new Uint8Array(n);
    this.out = {
      lava: 0, lavaIdx: new Int32Array(n), lavaVal: new Uint8Array(n), blocks: 0, blockIdx: new Int32Array(65536), blockNew: new Uint8Array(65536), blockOld: new Uint8Array(65536),
      events: 0, eventIdx: new Int32Array(4096), eventType: new Uint8Array(4096), active: 0,
    };
  }
  private rnd(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return (this.seed >>> 0) / 4294967296; }

  /** Total finite lava, in units of 1/240 block. */
  volume(): number { let s = 0; for (let i = 0; i < this.lava.length; i++) if (this.lava[i] !== SEA) s += this.lava[i]; return s; }
  get activeCells(): number { return this.count; }
  get burning(): number { return this.fire.size; }

  // ---- editing -------------------------------------------------------------------------------------------------
  /** Tell the simulation that a block changed. `placed`: the player built it. */
  setBlock(i: number, id: number, placed: boolean): void {
    this.g.blocks[i] = id; this.placed[i] = +placed; this.fire.delete(i); this.soaked.delete(i);
    if (!FLOODABLE[id] && this.lava[i]) {
      const m = this.lava[i];
      if (m !== SEA) { const up = i + this.SY, room = up < this.lava.length && FLOODABLE[this.g.blocks[up]] && this.lava[up] !== SEA ? Math.min(m, FULL - this.lava[up]) : 0; if (room) this.put(up, this.lava[up] + room); this.drained += m - room; }
      this.put(i, 0);
    }
    this.wake(i); this.touch(i);
    if (id === B.charred) this.ignite(i, 2);
  }
  /** Add finite lava to a block (0..240). Returns how much fitted. */
  add(i: number, amount: number): number {
    if (!FLOODABLE[this.g.blocks[i]] || this.lava[i] === SEA) return 0;
    const a = Math.min(amount, FULL - this.lava[i]); if (a > 0) { this.put(i, this.lava[i] + a); this.poured += a; } return a;
  }
  /** A spring that pours `rate` units per step (240 = one block), `total` units in all. */
  addSource(i: number, rate: number, total = Infinity): void { this.sources.push({ i, rate, left: total }); }
  clearSources(): void { this.sources.length = 0; }
  removeAll(): void { for (let i = 0; i < this.lava.length; i++) if (this.lava[i]) { if (this.lava[i] !== SEA) this.drained += this.lava[i]; this.put(i, 0); } }

  /** Move the tide. Rising floods layer by layer; falling drains everything above the new level. */
  rise(level: number): void {
    const { lava, SY, H } = this, old = this.seaLevel; this.seaLevel = Math.max(0, Math.min(H - 1, level));
    const from = Math.ceil(this.seaLevel), to = Math.min(H, Math.ceil(old) + 1);
    for (let y = from; y < to; y++) for (let i = y * SY; i < (y + 1) * SY; i++) if (lava[i] === SEA) this.put(i, 0);
    // The world's edge is open sea: it lets the tide in layer by layer.
    for (let y = Math.max(0, Math.ceil(old) - 1); y < from; y++) this.seedEdge(y);
    if (Math.ceil(level) !== Math.ceil(old) || Math.floor(level * 8) !== Math.floor(old * 8)) { const y = Math.ceil(this.seaLevel) - 1; for (const l of [y, y - 1]) if (l >= 0) for (let i = l * SY; i < (l + 1) * SY; i++) if (lava[i] === SEA) this.wakeSea(i); }
  }
  private seedEdge(y: number): void {
    const { W, D, SY, lava } = this, b = this.g.blocks, o = y * SY, e = (i: number): void => { if (FLOODABLE[b[i]] && lava[i] !== SEA) { this.drained += lava[i]; this.put(i, SEA); } };
    for (let x = 0; x < W; x++) { e(o + x); e(o + x + (D - 1) * W); } for (let z = 0; z < D; z++) { e(o + z * W); e(o + W - 1 + z * W); }
  }
  /** Fill everything below `level` that is connected to the edge of the world. Use once, at the start. */
  initSea(level: number): void {
    this.seaLevel = level; const { W, D, SY, lava } = this, b = this.g.blocks, top = Math.ceil(level), q: number[] = [];
    const push = (i: number): void => { if (FLOODABLE[b[i]] && lava[i] !== SEA) { lava[i] = SEA; q.push(i); } };
    for (let y = 0; y < top; y++) { for (let x = 0; x < W; x++) { push(x + y * SY); push(x + (D - 1) * W + y * SY); } for (let z = 0; z < D; z++) { push(z * W + y * SY); push(W - 1 + z * W + y * SY); } }
    while (q.length) { const i = q.pop() as number, x = i % W, z = ((i / W) | 0) % D, y = (i / SY) | 0; if (x > 0) push(i - 1); if (x < W - 1) push(i + 1); if (z > 0) push(i - W); if (z < D - 1) push(i + W); if (y > 0) push(i - SY); if (y < top - 1) push(i + SY); }
  }
  /** Wake every finite cell once, so that generated lava checks its surroundings. */
  wakeAll(): void { for (let i = 0; i < this.lava.length; i++) if (this.lava[i] && this.lava[i] !== SEA) this.push(i); }

  // ---- internals -----------------------------------------------------------------------------------------------
  private push(i: number): void { if (!this.inList[i]) { this.inList[i] = 1; this.list[this.count++] = i; } }
  private wakeSea(i: number): void { if (!this.seaIn[i]) { this.seaIn[i] = 1; this.seaList[this.seaCount++] = i; } }
  private wake(i: number): void {
    const { W, D, SY, lava } = this, x = i % W, z = ((i / W) | 0) % D, w = (j: number): void => { const m = lava[j]; if (m === SEA) this.wakeSea(j); else if (m) this.push(j); };
    w(i); if (x > 0) w(i - 1); if (x < W - 1) w(i + 1); if (z > 0) w(i - W); if (z < D - 1) w(i + W); if (i >= SY) w(i - SY); if (i + SY < lava.length) w(i + SY);
  }
  private put(i: number, v: number): void {
    const was = this.lava[i]; if (was === v) return;
    this.lava[i] = v;
    if (!this.lavaMark[i]) { this.lavaMark[i] = 1; this.out.lavaIdx[this.out.lava++] = i; }
    if (v) { if (v === SEA) this.wakeSea(i); else this.push(i); }
    this.wake(i);
    if (!was) { const b = this.g.blocks[i]; if (b !== 0) this.changeBlock(i, 0, LavaEvent.Ignite); this.touchAll(i); }
  }
  private event(type: number, i: number): void { const o = this.out; if (o.events < o.eventIdx.length) { o.eventIdx[o.events] = i; o.eventType[o.events++] = type; } }
  private changeBlock(i: number, id: number, ev: number): void {
    const o = this.out, b = this.g.blocks; if (o.blocks >= o.blockIdx.length) return;
    o.blockIdx[o.blocks] = i; o.blockOld[o.blocks] = b[i]; o.blockNew[o.blocks++] = id; b[i] = id; this.placed[i] = 0; if (ev >= 0) this.event(ev, i);
    this.wake(i);
  }
  private schedule(i: number, seconds: number): void {
    if (this.due[i]) return; this.due[i] = 1;
    this.wheel[(this.tick + Math.max(1, Math.min(WHEEL - 1, Math.round(seconds * this.rate)))) % WHEEL].push(i);
  }
  /** Lava arrived at i: its neighbours start to react. */
  private touchAll(i: number): void {
    const { W, D, SY } = this, x = i % W, z = ((i / W) | 0) % D;
    if (x > 0) this.react(i - 1); if (x < W - 1) this.react(i + 1); if (z > 0) this.react(i - W); if (z < D - 1) this.react(i + W); if (i >= SY) this.react(i - SY); if (i + SY < this.lava.length) this.react(i + SY);
  }
  private react(i: number): void {
    const id = this.g.blocks[i], r = REACTION[id]; if (!r || this.due[i]) return;
    let s = MELT[id]; if (r === REACTIONS.bake && !this.placed[i]) s = 0.6 + this.rnd() * 2.2;
    this.schedule(i, s * (0.75 + this.rnd() * 0.5));
  }
  /** Block i is new: does lava touch it? */
  private touch(i: number): void { if (REACTION[this.g.blocks[i]] && this.lavaNear(i) >= 0) this.react(i); }
  private lavaNear(i: number): number {
    const { W, D, SY, lava } = this, x = i % W, z = ((i / W) | 0) % D;
    if (i + SY < lava.length && lava[i + SY]) return i + SY; if (x > 0 && lava[i - 1]) return i - 1; if (x < W - 1 && lava[i + 1]) return i + 1;
    if (z > 0 && lava[i - W]) return i - W; if (z < D - 1 && lava[i + W]) return i + W; if (i >= SY && lava[i - SY]) return i - SY; return -1;
  }
  /** Set a block on fire. `energy` is how many blocks further the fire can jump. */
  ignite(i: number, energy: number): void {
    const id = this.g.blocks[i]; if (this.fire.has(i)) return;
    if (id !== B.charred) {
      if (REACTION[id] !== REACTIONS.burn) return;
      const solid = id === B.log || id === B.pine_log || id === B.planks || id === B.planks_dark || (id >= B.wool_white && id <= B.wool_black) || id === B.gift || id === B.target;
      this.changeBlock(i, solid ? B.charred : 0, LavaEvent.Ignite);
      if (!solid) { if (energy > 0) this.spread(i, energy); return; }
    }
    this.fire.set(i, energy); this.due[i] = 0; this.schedule(i, 1.6 + this.rnd() * 3);
  }
  private spread(i: number, energy: number): void {
    const { W, D, H, SY } = this, x = i % W, z = ((i / W) | 0) % D, y = (i / SY) | 0, b = this.g.blocks;
    for (let k = 0; k < 9; k++) {
      const X = x + Math.floor(this.rnd() * 3) - 1, Z = z + Math.floor(this.rnd() * 3) - 1, Y = y + Math.floor(this.rnd() * 3.4) - 1;
      if (X < 0 || Z < 0 || Y < 1 || X >= W || Z >= D || Y >= H) continue;
      const j = X + Z * W + Y * SY; if (REACTION[b[j]] === REACTIONS.burn && !this.due[j]) { this.pendingFire.set(j, energy - 1); this.schedule(j, 0.25 + this.rnd() * 0.9); }
    }
  }
  private pendingFire = new Map<number, number>();

  private fireTimer(i: number): void {
    this.due[i] = 0; const id = this.g.blocks[i], r = REACTION[id];
    if (id === B.charred) { const e = this.fire.get(i) ?? 0; this.fire.delete(i); if (e > 0) this.spread(i, e); this.changeBlock(i, this.rnd() < 0.7 ? B.ash : 0, LavaEvent.BurnOut); return; }
    const pf = this.pendingFire.get(i); if (pf !== undefined) { this.pendingFire.delete(i); if (r === REACTIONS.burn) { this.ignite(i, pf); return; } }
    if (!r) return;
    const l = this.lavaNear(i); if (l < 0) return;
    switch (r) {
      case REACTIONS.burn: this.ignite(i, 3); break;
      case REACTIONS.bake: if (this.placed[i]) this.changeBlock(i, 0, LavaEvent.Melt); else this.changeBlock(i, B.scorched, LavaEvent.Bake); break;
      case REACTIONS.melt: this.changeBlock(i, 0, LavaEvent.Melt); break;
      case REACTIONS.freeze: this.changeBlock(i, B.obsidian, LavaEvent.Freeze); this.drink(i, 1); break;
      case REACTIONS.soak: { const left = (this.soaked.get(i) ?? 14) - this.drink(i, 2); if (left <= 0) { this.soaked.delete(i); this.changeBlock(i, B.ash, LavaEvent.Soak); } else { this.soaked.set(i, left); this.event(LavaEvent.Steam, i); this.schedule(i, 0.3); } break; }
    }
  }
  /** Remove finite lava within r blocks. Returns how many blocks' worth. */
  private drink(i: number, r: number): number {
    const { W, D, H, SY, lava } = this, x = i % W, z = ((i / W) | 0) % D, y = (i / SY) | 0; let s = 0;
    for (let Y = Math.max(0, y - r); Y <= Math.min(H - 1, y + r); Y++) for (let Z = Math.max(0, z - r); Z <= Math.min(D - 1, z + r); Z++) for (let X = Math.max(0, x - r); X <= Math.min(W - 1, x + r); X++) {
      if (Math.abs(X - x) + Math.abs(Y - y) + Math.abs(Z - z) > r) continue;
      const j = X + Z * W + Y * SY, m = lava[j]; if (m && m !== SEA) { s += m; this.drained += m; this.put(j, 0); } else if (m === SEA) s += FULL / 4;
    }
    return s / FULL;
  }

  /** One simulation step. The returned object and its arrays are reused by the next call. */
  step(): LavaStep {
    const o = this.out; o.events = 0; this.tick++;
    const slot = this.wheel[this.tick % WHEEL]; if (slot.length) { const n = slot.length; for (let k = 0; k < n; k++) this.fireTimer(slot[k]); slot.splice(0, n); }
    for (let k = this.sources.length - 1; k >= 0; k--) { const s = this.sources[k]; s.left -= this.add(s.i, Math.min(s.rate, s.left)); this.push(s.i); if (s.left <= 0) this.sources.splice(k, 1); }
    this.stepSea(); this.stepFinite();
    // Seal the change lists.
    for (let k = 0; k < o.lava; k++) { const i = o.lavaIdx[k]; o.lavaVal[k] = this.lava[i]; this.lavaMark[i] = 0; }
    o.active = this.count + this.seaCount;
    const done = this.sealed; done.lava = o.lava; done.blocks = o.blocks; done.events = o.events; done.active = o.active;
    done.lavaIdx = o.lavaIdx; done.lavaVal = o.lavaVal; done.blockIdx = o.blockIdx; done.blockNew = o.blockNew; done.blockOld = o.blockOld; done.eventIdx = o.eventIdx; done.eventType = o.eventType;
    o.lava = 0; o.blocks = 0;
    return done;
  }
  private sealed = {} as LavaStep;

  private stepSea(): void {
    const { lava, W, D, H, SY, seaWork } = this, b = this.g.blocks, n = Math.min(this.seaCount, 12000);
    seaWork.set(this.seaList.subarray(0, n)); this.seaList.copyWithin(0, n, this.seaCount); this.seaCount -= n;
    const lv = this.seaLevel;
    for (let k = 0; k < n; k++) {
      const i = seaWork[k]; this.seaIn[i] = 0; if (lava[i] !== SEA) continue;
      const x = i % W, z = ((i / W) | 0) % D, y = (i / SY) | 0, mass = Math.min(FULL, Math.floor((lv - y) * FULL)); let again = false;
      const up = i + SY; if (y + 1 < H && y + 1 < lv && FLOODABLE[b[up]] && lava[up] !== SEA) { if (lava[up]) this.drained += lava[up]; this.put(up, SEA); }
      for (let s = 0; s < 5; s++) {
        if (s === 0 ? x === 0 : s === 1 ? x === W - 1 : s === 2 ? z === 0 : s === 3 ? z === D - 1 : y === 0) continue;
        const j = s === 0 ? i - 1 : s === 1 ? i + 1 : s === 2 ? i - W : s === 3 ? i + W : i - SY, m = lava[j];
        if (m === SEA || !FLOODABLE[b[j]]) continue;
        const goal = s === 4 ? FULL : mass;
        // Under pressure (a block or more below the surface) the sea takes a block over sooner, so breaches rush in.
        if (m >= (lv - y > 1.2 ? FULL * 0.55 : goal - SETTLE * 2) && goal > FILM) { this.drained += m; this.put(j, SEA); continue; }
        const below = j >= SY && FLOODABLE[b[j - SY]] && lava[j - SY] < FULL;
        if (goal - m > SETTLE && (goal > FILM || below || m > 0)) { const f = Math.max(4, Math.min(110, (goal - m) >> 1)); this.put(j, m + f); this.poured += f; again = true; }
      }
      if (again) this.wakeSea(i);
    }
  }

  private stepFinite(): void {
    const { lava, list, work, perY, W, D, SY, H } = this, b = this.g.blocks, n = this.count; if (!n) return;
    // Bottom to top, so that a stream falls as one.
    perY.fill(0); for (let k = 0; k < n; k++) perY[((list[k] / SY) | 0) + 1]++;
    for (let y = 1; y <= H; y++) perY[y] += perY[y - 1];
    for (let k = 0; k < n; k++) work[perY[(list[k] / SY) | 0]++] = list[k];
    this.count = 0; for (let k = 0; k < n; k++) this.inList[work[k]] = 0;
    const share = Math.max(1, Math.ceil(n / this.maxActive)), { fx, fz } = this, t = this.tick;
    for (let k = 0; k < n; k++) {
      const i = work[k]; let m = lava[i]; if (!m || m === SEA) continue;
      const x = i % W, z = ((i / W) | 0) % D;
      if (share > 1 && Math.abs(x - fx) + Math.abs(z - fz) > 40 && (x + z + t) % share !== 0) { this.push(i); continue; }
      const dn = i - SY;
      let falling = false;
      if (dn >= 0 && FLOODABLE[b[dn]]) {
        const l = lava[dn];
        if (l === SEA) { this.drained += m; this.put(i, 0); continue; }
        if (l < FULL) {
          const f = Math.min(m, FULL - l); this.put(dn, l + f); m -= f; this.put(i, m); if (!m) continue;
          falling = l + f < FULL;
        }
      }
      if (falling) continue;
      // Sideways. Look for an edge to pour over first, then even out.
      let nb = 0, holes = 0;
      for (let s = 0; s < 4; s++) {
        if (s === 0 ? x === 0 : s === 1 ? x === W - 1 : s === 2 ? z === 0 : z === D - 1) continue;
        const j = s === 0 ? i - 1 : s === 1 ? i + 1 : s === 2 ? i - W : i + W; if (!FLOODABLE[b[j]]) continue;
        const l = lava[j]; if (l >= m) continue;
        const drop = j >= SY && FLOODABLE[b[j - SY]] && lava[j - SY] < FULL;
        if (drop) { NB[holes + 4] = j; holes++; }
        NB[nb++] = j;
      }
      if (holes && m > DRIP) {
        const f = Math.max(1, Math.floor((m - DRIP * 0.5) * 0.7 / holes));
        for (let h = 0; h < holes; h++) { const j = NB[h + 4], q = Math.min(f, m, FULL - lava[j]); if (q > 0) { this.put(j, lava[j] + q); m -= q; } }
        this.put(i, m); continue;
      }
      let left = m; const start = (t + i) & 3;
      for (let q = 0; q < nb; q++) {
        const j = NB[(q + start) % nb], l = lava[j], diff = left - l; if (diff <= SETTLE || (l === 0 && left <= FILM)) continue;
        const f = Math.max(1, Math.floor(diff * 0.22)); this.put(j, l + f); left -= f;
      }
      if (left !== m) this.put(i, left);
      else if (m <= DRIP && nb > 0 && this.rnd() < 0.03) { this.drained += m; this.put(i, 0); } // a last thin film cools away
      else if (m <= DRIP && nb > 0) this.push(i);
    }
  }
  /** Extra warmth for lighting: is this a glowing block? */
  static glows(id: number): boolean { return WARM[id] > 0; }
}
const NB = new Int32Array(8);
