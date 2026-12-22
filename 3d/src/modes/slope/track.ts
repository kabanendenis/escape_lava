// A race track as numbers: a line down the mountain with a frame at every metre, a cross-section you can ride up,
// and lists of what stands on it. No drawing here, so bots, tests and the mesh builder all read the same thing.
//
// A rider lives in track coordinates: `s` metres along a path, `x` metres across it measured on the curved surface.
// The world only appears in world(). That is why loops, tubes and half-pipes cost nothing extra and cannot be fallen through.
import { clamp, lerp, smooth } from '../../core/math';

export const G = 26;
/** Surface kinds: they change grip, sound and spray. */
export const SURF = { ash: 0, snow: 1, ice: 2, wood: 3, sand: 4, rock: 5, metal: 6 } as const;
export type Surf = keyof typeof SURF;
/** What is around the road. land: mountainside · air: a free-standing deck · cave: a rock vault over it. */
export const AROUND = { land: 0, air: 1, cave: 2 } as const;
export const HOLE = 1, STICKY = 2, BRIDGE = 4;

/** Height of the mountain beside the road, close to it (6 m) and far away (60 m). */
export type Side = 'cliff' | 'wall' | 'hill' | 'flat' | 'drop' | 'deep';
const SIDE: Record<Side, [number, number]> = { cliff: [15, 27], wall: [7, 13], hill: [1.6, 9], flat: [0.2, -2], drop: [-9, -52], deep: [-26, -80] };

export type ObstacleKind = 'boulder' | 'hammer' | 'geyser' | 'cart' | 'rock' | 'crate' | 'saw' | 'icicle' | 'snowman';
/** [where 0..1 in the segment, x, amplitude or 0, period s, phase 0..1] */
type ObSpec = [kind: ObstacleKind, at: number, x?: number, amp?: number, period?: number, phase?: number];
export interface Put {
  /** Item boxes: [at 0..1, how many across, x of the middle] */
  box?: [number, number?, number?][];
  /** Boost strips: [at, x, half width] */
  pad?: [number, number?, number?][];
  /** Kickers: [at, upward speed, x, half width] */
  ramp?: [number, number, number?, number?][];
  /** Coin lines: [from, to, x from, x to, height] */
  coin?: [number, number, number?, number?, number?][];
  ob?: ObSpec[];
  /** Big things for the scenery builder: [name, at, side or x, size] */
  show?: [string, number, number?, number?][];
}
export interface Fork extends Put {
  /** Metres of the main road it goes round, and how far out and up it swings. */
  span: number; side: 1 | -1; out: number; lift?: number; w?: number;
  around?: keyof typeof AROUND; surf?: Surf; L?: Side; R?: Side; bridge?: boolean;
  /** 0..1: how brave a bot must be to take it. */ risk?: number;
}
export interface Seg extends Put {
  len: number;
  /** Degrees, right is positive. */ turn?: number;
  /** Percent down. Negative climbs. Stays until changed, like everything below. */ drop?: number;
  /** Half width of the flat part. */ w?: number;
  /** Curl of the edges: [radius, degrees]. 'road' is a soft shoulder, 'pipe' a half-pipe, 'tube' closes above your head. */
  edge?: 'road' | 'pipe' | 'tube' | 'gutter' | [number, number];
  surf?: Surf; around?: keyof typeof AROUND; L?: Side; R?: Side;
  /** 0 ash · 1 jungle · 2 beach · 3 snow · 4 ice · 5 mine · 6 gold canyon. Blends over some 40 m. */ zone?: number;
  /** A full loop over this length. */ loop?: boolean;
  /** Barrel roll of the road, degrees. */ roll?: number;
  /** Nothing to ride on here: fly or fall. */ gap?: boolean;
  /** Planks; 'old' ones fall one after another once the first rider has crossed. */ bridge?: boolean | 'old';
  fork?: Fork;
}
export interface TrackDef { id: string; segs: Seg[]; /** Where the finish line is, metres before the end. */ runout: number }

const EDGE: Record<string, [number, number]> = { road: [5.5, 40], gutter: [6.5, 62], pipe: [9, 84], tube: [7.5, 166] };

/** Everything about one spot of a path. Reuse one object; at() overwrites it. */
export class Spot {
  s = 0; i = 0;
  px = 0; py = 0; pz = 0; tx = 0; ty = 0; tz = 0; ux = 0; uy = 1; uz = 0; rx = 0; ry = 0; rz = 0;
  kh = 0; kv = 0; fl = 6; fr = 6; rad = 5; al = 0.7; ar = 0.7;
  surf = 0; flag = 0; around = 0;
}
/** A point of the cross-section: X right and Y up of the centre line, `a` = tilt of the surface, right side positive. */
export interface Cross { X: number; Y: number; a: number }
export interface V3 { x: number; y: number; z: number }

export class Path {
  readonly n: number;
  readonly P: Float32Array; readonly T: Float32Array; readonly U: Float32Array; readonly R: Float32Array;
  readonly kh: Float32Array; readonly kv: Float32Array;
  readonly fl: Float32Array; readonly fr: Float32Array; readonly rad: Float32Array; readonly al: Float32Array; readonly ar: Float32Array;
  readonly nearL: Float32Array; readonly farL: Float32Array; readonly nearR: Float32Array; readonly farR: Float32Array;
  /** Room for scenery beside the road before something else is in the way. */
  readonly extL: Float32Array; readonly extR: Float32Array;
  readonly zone: Float32Array; readonly surf: Uint8Array; readonly flag: Uint8Array; readonly around: Uint8Array;
  /** The bots' line: x every 4 m. */
  line: Float32Array = new Float32Array(0);
  constructor(readonly index: number, /** metres */ readonly len: number) {
    const n = (this.n = Math.ceil(len) + 2), f = (): Float32Array => new Float32Array(n);
    this.P = new Float32Array(n * 3); this.T = new Float32Array(n * 3); this.U = new Float32Array(n * 3); this.R = new Float32Array(n * 3);
    this.kh = f(); this.kv = f(); this.fl = f(); this.fr = f(); this.rad = f(); this.al = f(); this.ar = f();
    this.nearL = f(); this.farL = f(); this.nearR = f(); this.farR = f(); this.extL = f(); this.extR = f(); this.zone = f();
    this.surf = new Uint8Array(n); this.flag = new Uint8Array(n); this.around = new Uint8Array(n);
  }
  at(s: number, q: Spot): Spot {
    const c = s < 0 ? 0 : s > this.n - 1.001 ? this.n - 1.001 : s, i = c | 0, f = c - i, g = 1 - f, a = i * 3, b = a + 3, { P, T, U, R } = this;
    q.s = s; q.i = i;
    q.px = P[a] * g + P[b] * f; q.py = P[a + 1] * g + P[b + 1] * f; q.pz = P[a + 2] * g + P[b + 2] * f;
    q.tx = T[a] * g + T[b] * f; q.ty = T[a + 1] * g + T[b + 1] * f; q.tz = T[a + 2] * g + T[b + 2] * f;
    q.ux = U[a] * g + U[b] * f; q.uy = U[a + 1] * g + U[b + 1] * f; q.uz = U[a + 2] * g + U[b + 2] * f;
    q.rx = R[a] * g + R[b] * f; q.ry = R[a + 1] * g + R[b + 1] * f; q.rz = R[a + 2] * g + R[b + 2] * f;
    const over = s - c; if (over) { q.px += q.tx * over; q.py += q.ty * over; q.pz += q.tz * over; }
    q.kh = this.kh[i] * g + this.kh[i + 1] * f; q.kv = this.kv[i] * g + this.kv[i + 1] * f;
    q.fl = this.fl[i] * g + this.fl[i + 1] * f; q.fr = this.fr[i] * g + this.fr[i + 1] * f; q.rad = this.rad[i] * g + this.rad[i + 1] * f;
    q.al = this.al[i] * g + this.al[i + 1] * f; q.ar = this.ar[i] * g + this.ar[i + 1] * f;
    q.surf = this.surf[i]; q.flag = this.flag[i]; q.around = this.around[i];
    return q;
  }
  lineAt(s: number): number {
    const t = clamp(s / 4, 0, this.line.length - 1.001), i = t | 0; return lerp(this.line[i], this.line[i + 1], t - i);
  }
}

/** Metres across to the upper lip. */
export const lipR = (q: Spot): number => q.fr + q.rad * q.ar;
export const lipL = (q: Spot): number => q.fl + q.rad * q.al;
export function cross(q: Spot, x: number, out: Cross): Cross {
  const right = x >= 0, d = right ? x - q.fr : -x - q.fl;
  if (d <= 0) { out.X = x; out.Y = 0; out.a = 0; return out; }
  const a = d / q.rad; out.Y = q.rad * (1 - Math.cos(a)); const X = q.rad * Math.sin(a);
  if (right) { out.X = q.fr + X; out.a = a; } else { out.X = -q.fl - X; out.a = -a; }
  return out;
}
/** The surface point under or beside a point in the air. */
export function uncross(q: Spot, X: number, Y: number): number {
  const right = X >= 0, f = right ? q.fr : q.fl, m = right ? q.ar : q.al, d = Math.abs(X) - f;
  if (d <= 0 && !(m > 1.6 && Y > q.rad)) return X;
  const a = m > 1.6 ? Math.min(m, Math.atan2(Math.max(0, d), q.rad - Y)) : Math.min(m, Math.asin(clamp(d / q.rad, 0, 1)));
  return right ? f + a * q.rad : -f - a * q.rad;
}
/** Track coordinates in the air (X, Y in the plane of the cross-section) to the world. */
export function plane(q: Spot, X: number, Y: number, out: V3): void {
  out.x = q.px + q.rx * X + q.ux * Y; out.y = q.py + q.ry * X + q.uy * Y; out.z = q.pz + q.rz * X + q.uz * Y;
}
const _c: Cross = { X: 0, Y: 0, a: 0 };
/** A point `h` above the surface at x. */
export function world(q: Spot, x: number, h: number, out: V3): void {
  cross(q, x, _c); const s = Math.sin(_c.a), c = Math.cos(_c.a); plane(q, _c.X - s * h, _c.Y + c * h, out);
}

export interface Pad { path: number; s: number; x: number; hw: number; len: number }
export interface Ramp { path: number; s: number; x: number; hw: number; up: number }
export interface Box { path: number; s: number; x: number; id: number }
export interface Coin { path: number; s: number; x: number; y: number; id: number }
export interface Obstacle { id: number; path: number; s: number; kind: ObstacleKind; x: number; amp: number; period: number; phase: number; r: number; h: number }
export interface Bridge { path: number; a: number; b: number; old: boolean; id: number }
export interface Show { path: number; s: number; name: string; x: number; size: number }
export interface Branch { path: Path; s0: number; s1: number; /** centre of the branch on the main road at both ends */ o0: number; o1: number; side: 1 | -1; /** riders further out than this at s0 take it */ gate: number; risk: number }

const R_OF: Record<ObstacleKind, number> = { boulder: 1.9, hammer: 1.7, geyser: 1.7, cart: 1.5, rock: 1.5, crate: 1, saw: 1.6, icicle: 1.4, snowman: 1 };
const H_OF: Record<ObstacleKind, number> = { boulder: 3.4, hammer: 5, geyser: 9, cart: 2.2, rock: 3, crate: 1.7, saw: 1.7, icicle: 4, snowman: 2.4 };

/** Average over ±w metres, three times: a soft bell that keeps the total. */
function blur(a: Float32Array, w: number, times = 2): void {
  const n = a.length; let src: Float32Array = a, dst: Float32Array = new Float32Array(n);
  for (let k = 0; k < times; k++) {
    let sum = 0; for (let i = -w; i <= w; i++) sum += src[clamp(i, 0, n - 1)];
    for (let i = 0; i < n; i++) { dst[i] = sum / (2 * w + 1); sum += src[Math.min(n - 1, i + w + 1)] - src[Math.max(0, i - w)]; }
    const t: Float32Array = src === a ? new Float32Array(n) : src; src = dst; dst = t;
  }
  a.set(src);
}

export class Track {
  readonly main: Path; readonly paths: Path[] = []; readonly branches: Branch[] = [];
  readonly pads: Pad[] = []; readonly ramps: Ramp[] = []; readonly boxes: Box[] = []; readonly coins: Coin[] = [];
  readonly obstacles: Obstacle[] = []; readonly bridges: Bridge[] = []; readonly shows: Show[] = []; readonly gaps: { path: number; a: number; b: number }[] = [];
  readonly length: number; readonly finish: number;
  /** Height that stays under everything still to come: the sea, the clouds, the lava far below. One value per 16 m. */
  readonly floor: Float32Array;

  constructor(readonly def: TrackDef) {
    let total = 0; for (const s of def.segs) total += s.len;
    this.length = total; this.finish = total - def.runout;
    const m = (this.main = new Path(0, total)); this.paths.push(m);
    this.lay(m, def.segs);
    let at = 0;
    for (const s of def.segs) { if (s.fork) this.branch(at, s.fork); at += s.len; }
    for (const p of this.paths) this.curvature(p);
    this.room();
    for (const p of this.paths) p.line = racingLine(p);
    for (const l of [this.pads, this.ramps, this.boxes, this.coins, this.obstacles] as { path: number; s: number }[][]) l.sort((a, b) => a.path - b.path || a.s - b.s);
    this.boxes.forEach((b, i) => (b.id = i)); this.coins.forEach((c, i) => (c.id = i)); this.obstacles.forEach((o, i) => (o.id = i));
    const k = Math.ceil(m.n / 16) + 1; this.floor = new Float32Array(k);
    let low = Infinity;
    for (let i = k - 1; i >= 0; i--) { for (let j = 0; j < 16; j++) { const h = m.P[Math.min(m.n - 1, i * 16 + j) * 3 + 1]; if (h < low) low = h; } this.floor[i] = low; }
    for (let i = 0; i < k; i++) this.floor[i] = this.floor[Math.min(k - 1, i + 30)] - 26;
    blur(this.floor, 6, 2);
  }
  floorAt(s: number): number { const t = clamp(s / 16, 0, this.floor.length - 1.001), i = t | 0; return lerp(this.floor[i], this.floor[i + 1], t - i); }

  private lay(p: Path, segs: Seg[]): void {
    const n = p.n, f = (): Float32Array => new Float32Array(n), rate = f(), slope = f(), loop = f(), roll = f(), side = f();
    let i = 0, w = 7, drop = 12, edge = EDGE.road, surf = 0 as number, around = 0 as number, zone = 0, L = SIDE.hill, R = SIDE.drop, at = 0;
    for (const s of segs) {
      w = s.w ?? w; drop = s.drop ?? drop; surf = s.surf ? SURF[s.surf] : surf; around = s.around ? AROUND[s.around] : around; zone = s.zone ?? zone;
      if (s.edge) edge = typeof s.edge === 'string' ? EDGE[s.edge] : s.edge;
      if (s.L) L = SIDE[s.L]; if (s.R) R = SIDE[s.R];
      const end = Math.min(n, Math.round(at + s.len)), hole = s.gap ? HOLE : 0, br = s.bridge ? BRIDGE : 0, deep = s.gap || s.bridge;
      for (; i < end; i++) {
        rate[i] = ((s.turn ?? 0) * Math.PI) / 180 / s.len; slope[i] = -Math.atan(drop / 100); if (s.loop) { loop[i] = (Math.PI * 2) / s.len; side[i] = (w * 2 + 20) / s.len; }
        roll[i] = ((s.roll ?? 0) * Math.PI) / 180 / s.len;
        p.fl[i] = p.fr[i] = w; p.rad[i] = edge[0]; p.al[i] = p.ar[i] = (edge[1] * Math.PI) / 180;
        p.nearL[i] = deep ? -30 : L[0]; p.farL[i] = deep ? -34 : L[1]; p.nearR[i] = deep ? -30 : R[0]; p.farR[i] = deep ? -34 : R[1];
        p.zone[i] = zone; p.surf[i] = br ? SURF.wood : surf; p.around[i] = s.loop || s.roll ? AROUND.air : around; p.flag[i] = hole | br | (s.loop || s.roll ? STICKY : 0);
      }
      this.fill(p, at, s.len, s, w);
      if (s.gap) this.gaps.push({ path: p.index, a: at, b: at + s.len });
      if (s.bridge) this.bridges.push({ path: p.index, a: at, b: at + s.len, old: s.bridge === 'old', id: this.bridges.length });
      at += s.len;
    }
    for (; i < n; i++) for (const a of [p.fl, p.fr, p.rad, p.al, p.ar, p.nearL, p.farL, p.nearR, p.farR, p.zone, slope, p.surf, p.around] as { [k: number]: number }[]) a[i] = a[i - 1];
    blur(rate, 13, 3); blur(slope, 13, 2); blur(loop, 7, 2); blur(side, 7, 2); blur(roll, 10, 2);
    for (const a of [p.fl, p.fr, p.rad, p.al, p.ar]) blur(a, 9, 2);
    for (const a of [p.nearL, p.farL, p.nearR, p.farR]) blur(a, 7, 2);
    blur(p.zone, 18, 2);
    let x = 0, y = 0, z = 0, th = 0, lp = 0, rl = 0;
    for (i = 0; i < n; i++) {
      th -= rate[i]; lp += loop[i]; rl += roll[i];
      const ph = slope[i] + lp, st = Math.sin(th), ct = Math.cos(th), sp = Math.sin(ph), cp = Math.cos(ph), o = i * 3;
      // T forward, U up, R = T × U right
      const Tx = st * cp, Ty = sp, Tz = ct * cp, Ux = -st * sp, Uy = cp, Uz = -ct * sp, Rx = -ct, Rz = st;
      const b = clamp(rate[i] * 17, -0.42, 0.42) + rl, cb = Math.cos(b), sb = Math.sin(b);
      p.T[o] = Tx; p.T[o + 1] = Ty; p.T[o + 2] = Tz;
      p.U[o] = Ux * cb + Rx * sb; p.U[o + 1] = Uy * cb; p.U[o + 2] = Uz * cb + Rz * sb;
      p.R[o] = Rx * cb - Ux * sb; p.R[o + 1] = -Uy * sb; p.R[o + 2] = Rz * cb - Uz * sb;
      p.P[o] = x; p.P[o + 1] = y; p.P[o + 2] = z;
      x += Tx + Rx * side[i]; y += Ty; z += Tz + Rz * side[i];
    }
  }

  /** Turns the relative lists of a segment into absolute ones. */
  private fill(p: Path, at: number, len: number, o: Put, w: number): void {
    const path = p.index;
    for (const [t, n = 4, x = 0] of o.box ?? []) for (let i = 0; i < n; i++) this.boxes.push({ path, s: at + t * len, x: x + (i - (n - 1) / 2) * Math.min(3.4, (w * 1.7) / n), id: 0 });
    for (const [t, x = 0, hw = 2.2] of o.pad ?? []) this.pads.push({ path, s: at + t * len, x, hw, len: 7 });
    for (const [t, up, x = 0, hw = w] of o.ramp ?? []) this.ramps.push({ path, s: at + t * len, x, hw, up });
    for (const [a, b, x0 = 0, x1 = x0, y = 0.9] of o.coin ?? []) { const m = Math.max(2, Math.round(((b - a) * len) / 5)); for (let i = 0; i < m; i++) { const t = i / (m - 1); this.coins.push({ path, s: at + (a + (b - a) * t) * len, x: lerp(x0, x1, smooth(t)), y, id: 0 }); } }
    for (const [kind, t, x = 0, amp = 0, period = 4, phase = 0] of o.ob ?? []) this.obstacles.push({ id: 0, path, s: at + t * len, kind, x, amp, period, phase, r: R_OF[kind], h: H_OF[kind] });
    for (const [name, t, x = 0, size = 1] of o.show ?? []) this.shows.push({ path, s: at + t * len, name, x, size });
  }

  private branch(at: number, f: Fork): void {
    const m = this.main, s0 = Math.round(at), s1 = Math.round(at + f.span), sd = f.side, wb = f.w ?? 4.5, [rad, deg] = EDGE.road, ang = (deg * Math.PI) / 180, sh = rad * Math.sin(ang);
    const edge = sd > 0 ? m.fr : m.fl, g0 = edge[s0 - 1], g1 = edge[s1 + 1], o0 = g0 + 2 * sh + wb, o1 = g1 + 2 * sh + wb, extra = 2 * sh + 2 * wb;
    // The main road opens towards the fork, then closes at once.
    for (let k = 1; k <= 60; k++) { const e = extra * smooth((60 - k) / 42); edge[s0 - k] += e; if (s1 + k < m.n) edge[s1 + k] += e; }
    // The way round, as an offset of the main road, resampled to one point a metre.
    const pts: number[] = [], ups: number[] = [], q = new Spot(); let run = 0; const lens: number[] = [0];
    for (let i = 0; i <= s1 - s0; i++) {
      const t = i / (s1 - s0), k = smooth(Math.min(t, 1 - t) / 0.36), o = sd * (lerp(o0, o1, t) + (f.out - Math.min(o0, o1)) * k), v = { x: 0, y: 0, z: 0 };
      m.at(s0 + i, q); plane(q, o, 0, v); v.y += (f.lift ?? 0) * k; pts.push(v.x, v.y, v.z); ups.push(q.ux, q.uy, q.uz);
      if (i) { const j = i * 3; run += Math.hypot(pts[j] - pts[j - 3], pts[j + 1] - pts[j - 2], pts[j + 2] - pts[j - 1]); lens.push(run); }
    }
    const p = new Path(this.paths.length, run), last = s1 - s0; this.paths.push(p);
    const around = f.around ? AROUND[f.around] : AROUND.land, L = SIDE[f.L ?? 'flat'], R = SIDE[f.R ?? 'flat'];
    for (let i = 0, j = 0; i < p.n; i++) {
      const d = Math.min(i, run); while (j < last - 1 && lens[j + 1] < d) j++;
      const t = (i - lens[j]) / Math.max(1e-6, lens[j + 1] - lens[j]), a = j * 3, o = i * 3;
      for (let k = 0; k < 3; k++) { p.P[o + k] = lerp(pts[a + k], pts[a + 3 + k], t); p.U[o + k] = lerp(ups[a + k], ups[a + 3 + k], clamp(t)); }
      p.fl[i] = p.fr[i] = wb; p.rad[i] = rad; p.al[i] = p.ar[i] = ang;
      const br = f.bridge && i > 22 && i < run - 22; p.zone[i] = m.zone[s0 + j]; p.surf[i] = br ? SURF.wood : f.surf ? SURF[f.surf] : m.surf[s0 + j];
      p.around[i] = around === AROUND.cave && (i < 8 || i > run - 8) ? AROUND.land : around; p.flag[i] = br ? BRIDGE : 0;
      p.nearL[i] = br ? -30 : L[0]; p.farL[i] = br ? -34 : L[1]; p.nearR[i] = br ? -30 : R[0]; p.farR[i] = br ? -34 : R[1];
    }
    for (let i = 0; i < p.n; i++) { // frames from the points
      const a = Math.max(0, i - 2) * 3, b = Math.min(p.n - 1, i + 2) * 3, o = i * 3; let x = p.P[b] - p.P[a], y = p.P[b + 1] - p.P[a + 1], z = p.P[b + 2] - p.P[a + 2], l = 1 / Math.hypot(x, y, z); x *= l; y *= l; z *= l;
      let ux = p.U[o], uy = p.U[o + 1], uz = p.U[o + 2]; const d = ux * x + uy * y + uz * z; ux -= d * x; uy -= d * y; uz -= d * z; l = 1 / Math.hypot(ux, uy, uz); ux *= l; uy *= l; uz *= l;
      p.T.set([x, y, z], o); p.U.set([ux, uy, uz], o); p.R.set([y * uz - z * uy, z * ux - x * uz, x * uy - y * ux], o);
    }
    for (const a of [p.nearL, p.farL, p.nearR, p.farR]) blur(a, 5, 2);
    this.fill(p, 0, run, f, wb);
    if (f.bridge) this.bridges.push({ path: p.index, a: 23, b: Math.floor(run - 22), old: false, id: this.bridges.length });
    this.branches.push({ path: p, s0, s1, o0: sd * o0, o1: sd * o1, side: sd, gate: g0 + sh, risk: f.risk ?? 0.4 });
  }

  private curvature(p: Path): void {
    const { T, R, U, kh, kv, n } = p;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, o = i * 3, d = (b - a) / 3, x = (T[b] - T[a]) / d, y = (T[b + 1] - T[a + 1]) / d, z = (T[b + 2] - T[a + 2]) / d;
      kh[i] = x * R[o] + y * R[o + 1] + z * R[o + 2]; kv[i] = x * U[o] + y * U[o + 1] + z * U[o + 2];
    }
    blur(kh, 3, 1); blur(kv, 3, 1);
  }

  /** How far the mountain may reach out on each side before it meets another piece of road or its own inner bend. */
  private room(): void {
    const CELL = 48, grid = new Map<number, number[]>(), key = (x: number, z: number): number => Math.floor(x / CELL) * 73856093 ^ Math.floor(z / CELL) * 19349663;
    this.paths.forEach((p, pi) => { for (let i = 0; i < p.n; i += 6) { const k = key(p.P[i * 3], p.P[i * 3 + 2]), l = grid.get(k); if (l) l.push(pi, i); else grid.set(k, [pi, i]); } });
    for (const p of this.paths) {
      for (let i = 0; i < p.n; i += 3) {
        const o = i * 3, x = p.P[o], y = p.P[o + 1], z = p.P[o + 2], rl = Math.hypot(p.R[o], p.R[o + 2]) || 1, rx = p.R[o] / rl, rz = p.R[o + 2] / rl;
        const eL = p.fl[i] + p.rad[i] * Math.sin(Math.min(1.57, p.al[i])), eR = p.fr[i] + p.rad[i] * Math.sin(Math.min(1.57, p.ar[i]));
        let L = 62, R = 62; const k = p.kh[i];
        if (k > 0.002) R = Math.min(R, 0.78 / k - eR); else if (k < -0.002) L = Math.min(L, -0.78 / k - eL);
        for (let cx = -1; cx <= 1; cx++) for (let cz = -1; cz <= 1; cz++) {
          const l = grid.get(key(x + cx * CELL, z + cz * CELL)); if (!l) continue;
          for (let j = 0; j < l.length; j += 2) {
            const op = this.paths[l[j]], oi = l[j + 1]; if (op === p && Math.abs(oi - i) < 110) continue;
            const dx = op.P[oi * 3] - x, dy = op.P[oi * 3 + 1] - y, dz = op.P[oi * 3 + 2] - z, lat = dx * rx + dz * rz, along = dx * rz - dz * rx;
            if (Math.abs(along) > 14 || Math.abs(dy) > 60) continue;
            const oe = Math.max(op.fl[oi], op.fr[oi]) + op.rad[oi] * 0.66;
            if (op !== p && Math.abs(lat) < 3) continue;
            if (lat > 0) R = Math.min(R, (lat - eR - oe) * 0.5); else L = Math.min(L, (-lat - eL - oe) * 0.5);
          }
        }
        for (let j = i; j < Math.min(p.n, i + 3); j++) { p.extL[j] = Math.max(0.6, L); p.extR[j] = Math.max(0.6, R); }
      }
      for (const a of [p.extL, p.extR]) { const c = a.slice(); for (let i = 0; i < p.n; i++) { let m = c[i]; for (let j = -6; j <= 6; j++) m = Math.min(m, c[clamp(i + j, 0, p.n - 1)]); a[i] = m; } blur(a, 5, 1); }
    }
  }

  /** Metres of race done, the same scale on every path. */
  progress(path: number, s: number): number {
    if (path === 0) return s;
    const b = this.branches[path - 1]; return b.s0 + (s / b.path.len) * (b.s1 - b.s0);
  }
  /** Spot for any s, also before the start and after the end of a side path: the camera and long things reach over the seams. `dx` shifts x. */
  reach(path: number, s: number, q: Spot): number {
    if (path) {
      const b = this.branches[path - 1];
      if (s < 0) { this.main.at(b.s0 + s, q); return b.o0; }
      if (s > b.path.len) { this.main.at(b.s1 + s - b.path.len, q); return b.o1; }
      b.path.at(s, q); return 0;
    }
    this.main.at(s, q); return 0;
  }
}

/** Shortest-curvature line inside the road, found by pulling a rubber band tight. */
export function racingLine(p: Path): Float32Array {
  const n = Math.ceil(p.n / 4) + 1, x = new Float32Array(n), lo = new Float32Array(n), hi = new Float32Array(n), q = new Spot(), P = new Float64Array(n * 3), R = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    p.at(Math.min(p.n - 1.01, i * 4), q); const a = i * 3; P[a] = q.px; P[a + 1] = q.py; P[a + 2] = q.pz; R[a] = q.rx; R[a + 1] = q.ry; R[a + 2] = q.rz;
    const curl = q.ar > 1.2 ? 0.35 : 0.1; hi[i] = Math.max(0.5, q.fr + q.rad * curl - 1.4); lo[i] = -Math.max(0.5, q.fl + q.rad * curl - 1.4);
  }
  for (const step of [16, 8, 4, 2, 1]) for (let it = 0; it < 90; it++) for (let i = step; i < n - step; i++) {
    const a = i * 3, b = (i - step) * 3, c = (i + step) * 3, xb = x[i - step], xc = x[i + step];
    let d = 0; for (let k = 0; k < 3; k++) d += R[a + k] * ((P[b + k] + R[b + k] * xb + P[c + k] + R[c + k] * xc) * 0.5 - P[a + k]);
    x[i] = clamp(lerp(x[i], d, 0.7), lo[i], hi[i]);
  }
  return x;
}

export interface Danger { ds: number; x: number; y: number; /** 0 harmless · 1 warning · 2 dangerous */ on: number; spin: number }
const tri = (t: number): number => { const f = t - Math.floor(t); return f < 0.5 ? f * 4 - 1 : 3 - f * 4; };
/** Where a moving obstacle is at time t. A pure function, so a good bot can look into the future just as a player learns the rhythm. */
export function danger(o: Obstacle, t: number, out: Danger): Danger {
  const c = t / o.period + o.phase, f = c - Math.floor(c);
  out.ds = 0; out.x = o.x; out.y = 0; out.on = 2; out.spin = 0;
  switch (o.kind) {
    case 'boulder': { const k = tri(c); out.x = o.x + o.amp * Math.sin(k * Math.PI * 0.5); out.spin = -out.x / o.r; break; }
    case 'saw': out.x = o.x + o.amp * Math.sin(c * Math.PI * 2); out.spin = t * 14; break;
    case 'hammer': { const a = Math.sin(c * Math.PI * 2) * 1.05; out.spin = a; out.x = o.x + Math.sin(a) * 9; out.y = 9 * (1 - Math.cos(a)); break; }
    case 'geyser': out.on = f < 0.5 ? 0 : f < 0.72 ? 1 : 2; out.spin = f; break;
    case 'icicle': out.on = f < 0.45 ? 0 : f < 0.7 ? 1 : f < 0.92 ? 2 : 0; out.y = f < 0.7 ? 14 : Math.max(0, 14 - ((f - 0.7) * o.period) ** 2 * 60); out.spin = f; if (out.on === 2 && out.y > 5) out.on = 1; break;
    case 'cart': out.ds = o.amp * tri(c); out.spin = f < 0.5 ? 1 : -1; break;
  }
  return out;
}
