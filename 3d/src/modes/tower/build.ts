// Turns a chunk written in its own simple coordinates into the world: models, colliders, machines and the bots' map in one call.
//
// A chunk is one side of the tower. In its own frame it starts in the middle of a corner landing at (0, 0, 0), runs
// along +z, has the masonry of the tower on the left at x = -3 and open air on +x, and ends on the next corner
// landing at (0, h, 32). Everything is placed by the height of its TOP. Rotations are multiples of 90° for floors.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { RAPIER, type Mover, type Surface, type Tag } from '../../core/physics';
import { smooth, type Rng } from '../../core/math';
import { Kit, type Color, type Crumble, type HazardKind } from '../../game/kit';
import type { CharacterMotor } from '../../game/motor';
import type { Theme } from './theme';
import type { LinkKind, NavHazard, NavLink, NavNode } from './nav';

/** Distance from the lane to the middle of the tower, half the thickness of the core, length of a side. */
export const LANE = 16, CORE = 13, SIDE = 32, WALL_X = -(LANE - CORE);
export interface Frame { x: number; y: number; z: number; yaw: number; /** 1 = the tower is on the left of the lane, -1 = mirrored */ m: 1 | -1 }
export interface P3 { x: number; y: number; z: number }
export type PowerKind = 'ice' | 'boots' | 'magnet' | 'shield' | 'jetpack';
export interface Danger { kind: HazardKind; power: number; up: number; test(t: number, m: CharacterMotor, dir: THREE.Vector3): boolean }
export interface Wind { x: number; z: number; r: number; y0: number; y1: number; up: number; on: ((t: number) => boolean) | null }
export interface Cannon { p: THREE.Vector3; r: number; from: THREE.Vector3; to: THREE.Vector3; time: number; barrel: THREE.Object3D | null; busy: number }
/** r makes it round. A custom object has its top at its own y = 0. */
export interface Size { w: number; h: number; l: number; r?: number }
export interface Placed { name: string; matrix: THREE.Matrix4 }
export interface LinkOptions { kind?: LinkKind; cost?: number; brave?: number; gap?: number; via?: THREE.Vector3; hazards?: NavHazard[]; wait?: (t: number) => boolean; back?: boolean }
export interface DecoOptions { rot?: number; s?: number | [number, number, number]; rx?: number; rz?: number }
export interface Node extends NavNode { /** the same place in chunk coordinates */ lx: number; ly: number; lz: number; w: number; l: number }

const Y = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const HALF_PI = Math.PI / 2;
const cosR = (a: number): number => { const c = Math.cos(a); return Math.abs(c) < 1e-9 ? 0 : c; };
const sinR = (a: number): number => { const c = Math.sin(a); return Math.abs(c) < 1e-9 ? 0 : c; };
let ids = 0;

/** Remembers what a chunk put into the physics world, so an endless tower can forget the floors under the lava. */
function recording(ctx: Ctx, group: THREE.Group, colliders: RAPIER.Collider[], movers: Mover[]): Ctx {
  const real = ctx.physics, ph = Object.create(real) as typeof real;
  ph.box = (...a) => { const c = real.box(...a); colliders.push(c); return c; };
  ph.cylinder = (...a) => { const c = real.cylinder(...a); colliders.push(c); return c; };
  ph.hull = (...a) => { const c = real.hull(...a); colliders.push(c); return c; };
  ph.mesh = (...a) => { const c = real.mesh(...a); colliders.push(c); return c; };
  ph.mover = (...a) => { const m = real.mover(...a); movers.push(m); return m; };
  return { ...ctx, physics: ph, scene: group as unknown as THREE.Scene };
}

export class Builder {
  readonly group = new THREE.Group();
  readonly ctx: Ctx; readonly kit: Kit;
  readonly nodes: Node[] = []; readonly dangers: Danger[] = []; readonly winds: Wind[] = []; readonly cannons: Cannon[] = [];
  readonly crystals: THREE.Vector3[] = []; readonly bonuses: THREE.Vector3[] = [];
  readonly torches: THREE.Vector3[] = []; readonly steam: THREE.Vector3[] = [];
  readonly statics: Placed[] = [];
  private readonly baked: THREE.BufferGeometry[] = [];
  readonly movers: Mover[] = []; private readonly colliders: RAPIER.Collider[] = [];
  /** Called when the first runner reaches the chunk. */
  readonly onEnter: ((t: number) => void)[] = [];
  private readonly drops: (() => void)[] = [];
  /** Called when the piece is thrown away. */
  onDrop(f: () => void): void { this.drops.push(f); }
  /** Level time at which somebody first set foot here; -1 before. */
  t0 = -1;
  private readonly c: number; private readonly s: number;

  constructor(readonly outer: Ctx, readonly frame: Frame, readonly theme: Theme, readonly rng: Rng, /** 0 gentle … 1 fierce */ public d: number, readonly index: number) {
    this.ctx = recording(outer, this.group, this.colliders, this.movers); this.kit = new Kit(this.ctx);
    this.c = cosR(frame.yaw); this.s = sinR(frame.yaw);
  }

  // ---- Frames ----
  to(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 { const f = this.frame, X = x * f.m; return out.set(f.x + X * this.c + z * this.s, f.y + y, f.z - X * this.s + z * this.c); }
  dir(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 { const X = x * this.frame.m; return out.set(X * this.c + z * this.s, 0, -X * this.s + z * this.c); }
  rot(r = 0): number { return this.frame.yaw + r * this.frame.m; }
  /** Local x of a world point, for hazards that think in chunk coordinates. */
  local(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 { const f = this.frame, dx = p.x - f.x, dz = p.z - f.z; return out.set((dx * this.c - dz * this.s) * f.m, p.y - f.y, dx * this.s + dz * this.c); }
  private quarter(): boolean { return Math.abs(this.s) > 0.5; }

  // ---- Models without behaviour ----
  deco(name: string, x: number, y: number, z: number, o: DecoOptions = {}): void {
    const s = o.s ?? 1; if (typeof s === 'number') _s.set(s, s, s); else _s.set(s[0], s[1], s[2]);
    _q.setFromEuler(_e.set(o.rx ?? 0, this.rot(o.rot), (o.rz ?? 0) * this.frame.m, 'YXZ'));
    this.statics.push({ name, matrix: new THREE.Matrix4().compose(this.to(x, y, z, _v), _q, _s) });
  }
  /** The model stands with its top at `top`. */
  topped(name: string, x: number, top: number, z: number, o: DecoOptions = {}): void {
    const p = this.outer.assets.part(name), k = typeof o.s === 'number' ? o.s : o.s ? o.s[1] : 1; this.deco(name, x, top - p.max.y * k, z, o);
  }
  solid(x: number, y0: number, y1: number, z: number, w: number, l: number, tag: Tag = {}): void {
    this.ctx.physics.box(this.to(x, (y0 + y1) / 2, z, _v), _w.set(this.quarter() ? l : w, y1 - y0, this.quarter() ? w : l), undefined, { surface: 'stone', ...tag });
  }

  // ---- The map ----
  node(x: number, top: number, z: number, w: number, l: number, o: Partial<NavNode> = {}): Node {
    const q = this.quarter(), n: Node = { id: ids++, chunk: this.index, p: this.to(x, top, z), hx: (q ? l : w) / 2, hz: (q ? w : l) / 2, at: null, safe: false, crumble: null, there: null, round: false, spin: 0, links: [], left: Infinity, lx: x, ly: top, lz: z, w, l, ...o };
    this.nodes.push(n); return n;
  }
  link(a: Node, b: Node, o: LinkOptions = {}): NavLink {
    const gx = Math.max(0, Math.abs(a.p.x - b.p.x) - a.hx - b.hx), gz = Math.max(0, Math.abs(a.p.z - b.p.z) - a.hz - b.hz), gap = Math.hypot(gx, gz), dy = b.p.y - a.p.y;
    const kind = o.kind ?? (gap < 0.45 && Math.abs(dy) < 0.55 ? 'walk' : 'jump');
    const cost = o.cost ?? Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) / 8.5 + (kind === 'jump' ? 0.12 : 0) + Math.max(0, dy) * 0.05 + (a.at || b.at ? 0.5 : 0) + (o.hazards?.length ?? 0) * 0.35;
    const l: NavLink = { from: a, to: b, kind, cost, brave: o.brave ?? 0, gap: o.gap ?? 5.6, via: o.via ?? null, hazards: o.hazards ?? [], wait: o.wait ?? null };
    a.links.push(l);
    if (o.back) this.link(b, a, { ...o, back: false });
    return l;
  }
  /** a → b → c → …, and back again, so a bot that was knocked down a step finds its way. */
  chain(...n: Node[]): void { for (let i = 0; i + 1 < n.length; i++) this.link(n[i], n[i + 1]); }

  // ---- Floors ----
  /** Stone floor in the chapter's style. Sizes are even numbers. */
  slab(x: number, top: number, z: number, w: number, l: number, o: { thick?: number; support?: boolean; node?: boolean; safe?: boolean; surface?: Surface; grip?: number } = {}): Node {
    const th = o.thick ?? 1.2, surface = o.surface ?? this.theme.surface;
    this.theme.slab(this, x, top, z, w, l, th);
    this.solid(x, top - th, top, z, w, l, { surface, grip: o.grip }); this.fill(x, top, z, w, l);
    if (o.support !== false) this.hold(x, top - th, z, w, l);
    return this.node(x, top, z, w, l, { safe: o.safe ?? true });
  }
  /** A slit as wide as a hero between floor and wall would swallow children: planks close it. */
  private fill(x: number, top: number, z: number, w: number, l: number): void {
    const gap = x - w / 2 - WALL_X; if (gap < 0.15 || gap > 1.6) return;
    this.solid(WALL_X + gap / 2, top - 0.6, top - 0.04, z, gap, l, { surface: 'wood' }); for (let j = 0; j < l / 2; j++) this.topped('floor_wood_2x2', WALL_X + gap / 2, top - 0.04, z - l / 2 + 1 + j * 2, { s: [gap / 2, 1, 0.98] });
  }
  /** Planks on beams. */
  wood(x: number, top: number, z: number, w: number, l: number, o: { support?: boolean; safe?: boolean } = {}): Node {
    for (let i = 0; i < w / 2; i++) for (let j = 0; j < l / 2; j++) this.topped('floor_wood_2x2', x - w / 2 + 1 + i * 2, top, z - l / 2 + 1 + j * 2, { rot: (i + j) & 1 ? HALF_PI : 0 });
    this.solid(x, top - 0.5, top, z, w, l, { surface: 'wood' }); this.fill(x, top, z, w, l);
    if (o.support !== false) this.hold(x, top - 0.5, z, w, l);
    return this.node(x, top, z, w, l, { safe: o.safe ?? true });
  }
  /** Beams into the wall and a brace under them: nothing here floats by magic. */
  hold(x: number, y: number, z: number, w: number, l: number): void {
    const inner = x - w / 2, reach = x + w / 2 - 0.4 - WALL_X; if (reach <= 0.5 || inner > 9) return;
    const span = Math.min(l / 2 - 0.5, 1.4);
    for (const g of l > 2 ? [-span, span] : [0]) {
      this.deco('strut_horizontal', WALL_X + reach / 2, y - 0.2, z + g, { s: [reach / 2, 0.8, 0.8] });
      const r = Math.min(reach * 0.8, 4), len = r * 1.36; if (reach > 1.4) this.deco('strut_horizontal', WALL_X + r / 2, y - 0.35 - r * 0.46, z + g, { s: [len / 2, 0.6, 0.6], rz: 0.745 });
    }
  }
  /** One model as a floor, standing still. */
  piece(name: string, x: number, top: number, z: number, o: { rot?: number; safe?: boolean; surface?: Surface; grip?: number; support?: boolean } = {}): Node {
    const p = this.outer.assets.part(name), q = Math.abs(Math.sin(o.rot ?? 0)) > 0.5, w = q ? p.size.z : p.size.x, l = q ? p.size.x : p.size.z;
    this.topped(name, x, top, z, { rot: o.rot }); this.solid(x, top - p.size.y, top, z, w, l, { surface: o.surface ?? 'metal', grip: o.grip });
    if (o.support) this.hold(x, top - p.size.y, z, w, l);
    return this.node(x, top, z, w, l, { safe: o.safe ?? true });
  }

  // ---- Moving floors: coloured, so a child knows at once what will move ----
  private carrier(name: string | THREE.Object3D, x: number, top: number, z: number, size: Size, rot: number, tag: Tag): { mover: Mover; off: number } {
    const object = typeof name === 'string' ? this.outer.assets.model(name) : name; this.group.add(object);
    const max = typeof name === 'string' ? this.outer.assets.part(name).max.y : 0, off = -max;
    const shape = (size.r ? RAPIER.ColliderDesc.cylinder(size.h / 2, size.r) : RAPIER.ColliderDesc.cuboid(size.w / 2, size.h / 2, size.l / 2)).setTranslation(0, max - size.h / 2, 0);
    return { mover: this.ctx.physics.mover(object, this.to(x, top + off, z), [shape], { quat: new THREE.Quaternion().setFromAxisAngle(Y, this.rot(rot)), tag }), off };
  }
  private sizeOf(name: string): Size { const p = this.outer.assets.part(name); return { w: p.size.x, h: p.size.y, l: p.size.z }; }
  /** A floor whose top follows `path` (chunk coordinates). Everything that moves by a rule is made with this. */
  ride(name: string | THREE.Object3D, path: (t: number, out: THREE.Vector3) => THREE.Vector3, o: { size?: Size; rot?: number; spin?: number; surface?: Surface; grip?: number; there?: (t: number) => boolean; margin?: number; round?: boolean } = {}): Node {
    const size = o.size ?? this.sizeOf(name as string), start = path(0, new THREE.Vector3()), lx = start.x, ly = start.y, lz = start.z;
    const { mover, off } = this.carrier(name, lx, ly, lz, size, o.rot ?? 0, { surface: o.surface ?? 'metal', grip: o.grip }), q = Math.abs(Math.sin(o.rot ?? 0)) > 0.5;
    const l = new THREE.Vector3(), w = new THREE.Vector3(), rq = new THREE.Quaternion();
    this.kit.tick((t) => { path(t, l); this.to(l.x, l.y + off, l.z, w); if (o.spin) mover.moveTo(w, rq.setFromAxisAngle(Y, this.rot(o.rot) + t * o.spin * this.frame.m)); else mover.moveTo(w); });
    const tmp = new THREE.Vector3(), k = o.margin ?? 1;
    const n = this.node(lx, ly, lz, (q ? size.l : size.w) * k, (q ? size.w : size.l) * k, { at: (t, out) => { path(t, tmp); return this.to(tmp.x, tmp.y, tmp.z, out); }, there: o.there ?? null, spin: o.spin ?? 0, round: !!o.round });
    n.mover = mover; return n;
  }
  /** There and back through the points, easing at the ends. `dwell` = share of the time spent standing at each end. */
  shuttle(points: P3[], period: number, phase = 0, dwell = 0.12): (t: number, out: THREE.Vector3) => THREE.Vector3 {
    const n = points.length;
    return (t, out) => {
      let u = (((t / period + phase) % 1) + 1) % 1; u = u < 0.5 ? u * 2 : 2 - u * 2; u = Math.min(1, Math.max(0, (u - dwell) / (1 - 2 * dwell)));
      const f = u * (n - 1), i = Math.min(n - 2, Math.floor(f)), k = smooth(f - i), a = points[i], b = points[i + 1];
      return out.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
    };
  }
  /** Round in a circle that stands (`plane` 'zy' = like a mill wheel along the lane, 'xy' = across) or lies ('xz'). */
  circle(cx: number, cy: number, cz: number, r: number, period: number, phase = 0, plane: 'zy' | 'xy' | 'xz' = 'zy'): (t: number, out: THREE.Vector3) => THREE.Vector3 {
    return (t, out) => { const a = (t / period + phase) * Math.PI * 2, s = Math.sin(a) * r, c = Math.cos(a) * r; return plane === 'zy' ? out.set(cx, cy + c, cz + s) : plane === 'xy' ? out.set(cx + s, cy + c, cz) : out.set(cx + s, cy, cz + c); };
  }
  /** Turntable. */
  spin(name: string, x: number, top: number, z: number, speed: number, o: { margin?: number } = {}): Node { return this.ride(name, (_t, out) => out.set(x, top, z), { spin: speed, margin: o.margin ?? 0.75, round: true }); }
  /** Shakes and falls when stepped on, comes back later. */
  crumble(name: string, x: number, top: number, z: number, o: { delay?: number; back?: number; rot?: number } = {}): Node {
    const p = this.outer.assets.part(name), flip = this.quarter();
    // The kit has no rotation for these, so only square planks are used here, or the two long ones that fit the side.
    const c: Crumble = this.kit.crumble(name, this.to(x, top - p.max.y, z), { delay: o.delay ?? 0.75, back: o.back ?? 3.2 });
    return this.node(x, top, z, flip ? p.size.z : p.size.x, flip ? p.size.x : p.size.z, { crumble: c });
  }

  // ---- Things that throw you ----
  pad(x: number, top: number, z: number, power: number, color: Color = 'yellow'): THREE.Vector3 { this.kit.pad(this.to(x, top - 0.62, z), power, color); return this.to(x, top, z); }
  /** Rising air. Bots and children float up in it. */
  wind(x: number, z: number, y0: number, y1: number, r: number, up: number, on: ((t: number) => boolean) | null = null): THREE.Vector3 {
    const p = this.to(x, y0, z), w: Wind = { x: p.x, z: p.z, r, y0: p.y, y1: this.frame.y + y1, up, on }; this.winds.push(w); return p;
  }
  cannon(x: number, top: number, z: number, target: P3, time: number, barrel: THREE.Object3D | null): THREE.Vector3 {
    const p = this.to(x, top, z); this.cannons.push({ p, r: 1.7, from: this.to(x, top + 2.6, z), to: this.to(target.x, target.y + 0.1, target.z), time, barrel, busy: -9 }); return p;
  }

  // ---- Hazards. Each returns what a bot needs to know. ----
  /** Hammer swinging across the lane; the head passes `x` one unit above `top`. */
  hammer(x: number, top: number, z: number, o: { period?: number; phase?: number; big?: boolean; spikes?: boolean; color?: Color; along?: boolean; arc?: number } = {}): NavHazard {
    const len = o.big ? 7.5 : 5.5, r = o.big ? 2.1 : 1.6, a = this.kit.hammer(this.to(x, top + len + (o.big ? 1.7 : 1.35), z), { rot: this.rot(o.along ? HALF_PI : 0), period: o.period, phase: o.phase, big: o.big, spikes: o.spikes, color: o.color ?? this.theme.hot, arc: o.arc });
    this.gallows(x, top + len + (o.big ? 1.7 : 1.35), z);
    return { p: this.to(x, top, z), r: r + 0.4, clear: (t) => Math.abs(Math.sin(a(t)) * len) > r + 1.05 };
  }
  /** The frame a hammer or a ship hangs from. */
  gallows(x: number, y: number, z: number, out = 1.2): void {
    const reach = x + out - WALL_X; this.deco('strut_horizontal', WALL_X + reach / 2, y + 0.1, z, { s: [reach / 2, 1.3, 1.3] });
    this.deco('strut_horizontal', WALL_X + reach * 0.3, y + 0.1 + reach * 0.27, z, { s: [reach * 0.36, 0.8, 0.8], rz: -0.75 });
  }
  /** Beam turning over a round floor: jump it. */
  roller(x: number, top: number, z: number, o: { speed?: number; length?: number; color?: Color } = {}): NavHazard {
    const at = this.to(x, top, z), len = o.length ?? 9, half = len / 2, sp = (o.speed ?? 1.6) * this.frame.m, a = this.kit.roller(at, { speed: sp, length: o.length, color: o.color ?? this.theme.hot });
    this.deco('pillar_1x1x1', x, top - 0.4, z, { s: [0.9, 1.2, 0.9] });
    // The model lies along x: the arm points at angle -a from +x. Asked with the runner's own place by the bot.
    return { p: at, r: half, hop: true, clear: () => true, arm: (t: number, px: number, pz: number): number => {
      const dx = px - at.x, dz = pz - at.z, d = Math.hypot(dx, dz); if (d < 0.7 || d > half + 0.7) return 99;
      const me = Math.atan2(-dz, dx), rel = ((((me - a(t)) * Math.sign(sp)) % Math.PI) + Math.PI) % Math.PI; return rel / Math.abs(sp);
    } } as NavHazard;
  }
  /** Circular saw running in a slot of the floor, there and back between a and b. */
  saw(a: P3, b: P3, period: number, phase = 0, along = false): NavHazard {
    const blade = this.outer.assets.model('sawblade'), piv = new THREE.Group(), span = Math.hypot(a.x - b.x, a.z - b.z), l = new THREE.Vector3();
    blade.scale.setScalar(0.5); blade.rotation.z = HALF_PI; piv.add(blade); piv.rotation.y = this.rot(along ? 0 : HALF_PI); this.group.add(piv);
    const path = (t: number, out: THREE.Vector3): THREE.Vector3 => { const u = Math.sin((t / period + phase) * Math.PI * 2) * 0.5 + 0.5; return out.set(a.x + (b.x - a.x) * u, a.y + 0.15 + (b.y - a.y) * u, a.z + (b.z - a.z) * u); };
    this.kit.tick((t) => { path(t, l); this.to(l.x, l.y, l.z, piv.position); blade.rotation.x = t * 9; });
    this.dangerBall('saw', path, 1.35, 13, 0.6);
    this.deco('platform_1x1x1_yellow', (a.x + b.x) / 2, a.y - 0.96, (a.z + b.z) / 2, { s: along ? [0.3, 1, span + 2] : [span + 2, 1, 0.3] });
    return { p: this.to((a.x + b.x) / 2, a.y, (a.z + b.z) / 2), r: along ? 1.9 : 1.2, clear: (t) => Math.abs(Math.sin((t / period + phase) * Math.PI * 2) * 0.5 * span) > 2.35 };
  }
  spikes(x: number, top: number, z: number, o: { size?: 2 | 4; period?: number; phase?: number; up?: number } = {}): NavHazard {
    const f = this.kit.spikes(this.to(x, top - 0.12, z), o), r = (o.size ?? 2) / 2; return { p: this.to(x, top, z), r: r + 0.3, clear: (t) => !f(t) && !f(t + 0.12) && !f(t - 0.12) };
  }
  /** Own hazard; `test` gets the runner and fills the direction to throw them. */
  danger(kind: HazardKind, power: number, up: number, test: Danger['test']): void { this.dangers.push({ kind, power, up, test }); }
  /** A ball that follows `path` (chunk coordinates). */
  dangerBall(kind: HazardKind, path: (t: number, out: THREE.Vector3) => THREE.Vector3, r: number, power: number, up = 0.5, active: ((t: number) => boolean) | null = null): void {
    const l = new THREE.Vector3(), w = new THREE.Vector3();
    this.danger(kind, power, up, (t, m, dir) => {
      if (active && !active(t)) return false;
      path(t, l); this.to(l.x, l.y, l.z, w); const dx = m.pos.x - w.x, dz = m.pos.z - w.z, y = Math.max(m.pos.y, Math.min(m.pos.y + m.tuning.height, w.y)) - w.y, R = r + m.tuning.radius * 0.7;
      if (dx * dx + dz * dz + y * y > R * R) return false;
      const d = Math.hypot(dx, dz) || 1; dir.set(dx / d, 0, dz / d); return true;
    });
  }

  /** Floor that carries you along, chunk direction. */
  belt(x: number, top: number, z: number, along: number, speed: number, size: '4x4' | '4x8' | '2x8' = '4x8'): Node {
    const name = `conveyor_${size}x1_${this.theme.ride}`, w = size[0] === '2' ? 2 : 4, l = size === '4x4' ? 4 : 8; this.topped(name, x, top, z, { rot: along > 0 ? 0 : Math.PI });
    this.solid(x, top - 1, top, z, w, l, { surface: 'metal', belt: this.dir(0, along * speed) }); this.hold(x, top - 1, z, w, l);
    return this.node(x, top, z, w, l, { safe: false });
  }
  /** Sloping floor from (z0, y0) up to (z1, y1). */
  ramp(x: number, y0: number, z0: number, y1: number, z1: number, w: number, skin: string): Node {
    const len = Math.hypot(z1 - z0, y1 - y0), a = Math.atan2(y1 - y0, z1 - z0), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-a, this.rot(0), 0, 'YXZ')), n = Math.round(len / 2);
    const c = this.to(x, (y0 + y1) / 2, (z0 + z1) / 2), down = new THREE.Vector3(0, -0.25, 0).applyQuaternion(q); this.ctx.physics.box(c.clone().add(down), { x: w, y: 0.5, z: len + 0.3 }, q, { surface: 'wood' });
    for (let i = 0; i < n; i++) for (let j = 0; j < w / 2; j++) { const u = (i + 0.5) / n, p = this.outer.assets.part(skin); this.deco(skin, x - w / 2 + 1 + j * 2, y0 + (y1 - y0) * u - p.max.y * Math.cos(a), z0 + (z1 - z0) * u + p.max.y * Math.sin(a), { rx: -a, s: [1, 1, (len + 0.3) / n / 2] }); }
    return this.node(x, (y0 + y1) / 2, (z0 + z1) / 2, w, z1 - z0, { safe: false, slope: (y1 - y0) / (z1 - z0) });
  }

  // ---- Rewards ----
  coins(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, n: number, arc = 0): void { this.kit.coinLine(this.to(x0, y0 + 1.1, z0), this.to(x1, y1 + 1.1, z1), n, arc); }
  ring(x: number, y: number, z: number, n: number, r: number): void { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.kit.coin(this.to(x + Math.cos(a) * r, y + Math.sin(a) * r, z)); } }
  /** The hidden place of this chunk; three of them in a level get a crystal. */
  crystal(x: number, y: number, z: number): void { this.crystals.push(this.to(x, y + 1.2, z)); }
  /** Where a power-up may stand. */
  bonus(x: number, y: number, z: number): void { this.bonuses.push(this.to(x, y + 1.2, z)); }

  // ---- Things on the wall ----
  /** kind names a dungeon model whose back is flat: banners, torches, shields, shelves. */
  onWall(name: string, y: number, z: number, o: { s?: number; out?: number } = {}): void { this.deco(name, WALL_X + (o.out ?? 0), y, z, { rot: HALF_PI, s: o.s ?? 1 }); }
  torch(y: number, z: number): void { this.onWall('torch_mounted', y, z, { s: 1.5, out: 0.05 }); this.torches.push(this.to(WALL_X + 0.55, y + 1.15, z)); }
  banner(y: number, z: number, s = 1.6): void { this.onWall(this.rng.pick(this.theme.banners), y, z, { s, out: -0.35 * s }); }
  mesh(m: THREE.Object3D, x: number, y: number, z: number, rot = 0): THREE.Object3D { this.to(x, y, z, m.position); m.rotation.y = this.rot(rot); this.group.add(m); return m; }

  /** Bake everything that stands still. */
  finish(): void {
    if (this.statics.length) for (const m of this.outer.assets.merged(this.statics)) { this.baked.push(m.geometry); this.group.add(m); }
    this.kit.finish();
  }
  dispose(): void {
    for (const c of this.colliders) this.outer.physics.remove(c); for (const m of this.movers) this.outer.physics.removeMover(m);
    this.colliders.length = this.movers.length = 0; this.group.removeFromParent();
    for (const g of this.baked) g.dispose(); for (const f of this.drops) f();
    this.group.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); });
  }
}
declare module './nav' { interface NavNode { mover?: Mover; /** rise per unit along the lane of a ramp */ slope?: number } interface NavHazard { /** seconds until a turning arm reaches this place */ arm?(t: number, x: number, z: number): number } }
