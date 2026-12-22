// A tiny modeller for things worn and held: chunky, bevelled, painted with vertical gradients like KayKit's own models.
// Everything is shaped in the hero's rest pose (metres, +Z forward, +X is the hero's left) and rides on named bones, so a whole
// outfit bakes into one skinned mesh. Weapons use the same tool without bones. Set-up time only, nothing here runs per frame.
import * as THREE from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';

export type V3 = readonly [number, number, number];
/** How a glowing surface lives: steady, slow breath, blinking lamp, bass beat (also swells), flicker of fire, cracks with running heat. */
export type Beat = 'steady' | 'breathe' | 'lamp' | 'bass' | 'flicker' | 'cracks';
const BEATS: readonly Beat[] = ['steady', 'breathe', 'lamp', 'bass', 'flicker', 'cracks'];

export interface Paint {
  /** Top colour, and the bottom one (default: a darker, richer shade of the top). */
  c: string; d?: string;
  /** Gradient along the height ('y', default) or along the shape itself ('t', from its first to its last ring). */
  by?: 'y' | 't';
  rough?: number; metal?: number;
  /** Light it gives off, in multiples of its colour; `glowTo` = at the end of the gradient. */
  glow?: number; glowTo?: number; beat?: Beat; phase?: number;
  /** Degrees above which an edge stays sharp. */
  crease?: number;
}
/** What the see-through layer draws. */
export type FxKind = 'flame' | 'glass' | 'mist' | 'ring' | 'mote' | 'flake' | 'spark';
const KINDS: readonly FxKind[] = ['flame', 'glass', 'mist', 'ring', 'mote', 'flake', 'spark'];

export interface Joint { name: string; parent: string; at: V3 }

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Color(), _e = new THREE.Euler();

/** Darker and richer, the way KayKit's palette goes: warm colours sink to wine red, cold ones to indigo. */
export function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex), h = { h: 0, s: 0, l: 0 }; c.getHSL(h, THREE.SRGBColorSpace);
  const warm = h.h < 0.18 || h.h > 0.86;
  if (k < 0) {
    const to = warm ? (h.h > 0.5 ? 0.95 : -0.05) : 0.69;
    h.h = (h.h + (to - h.h) * -k * 0.34 + 1) % 1; h.l *= 1 + k; h.s = Math.min(1, h.s * (1 - k * 0.15));
  } else { h.l += (1 - h.l) * k; h.s *= 1 - k * 0.15; }
  return '#' + c.setHSL(h.h, h.s, h.l, THREE.SRGBColorSpace).getHexString();
}

/** Nothing on a hero is pure black: in the sun's hard shadows it would become a hole. */
export function lift(c: THREE.Color): THREE.Color { c.getHSL(_h, THREE.SRGBColorSpace); return _h.l < 0.36 ? c.setHSL(_h.h, _h.s * 0.92, 0.36 - (0.36 - _h.l) * 0.64, THREE.SRGBColorSpace) : c; }
const _h = { h: 0, s: 0, l: 0 };

class Bucket {
  copy(o: Bucket): this { for (const k of ['pos', 'nor', 'col', 'mat', 'uv', 'joint', 'weight', 'index'] as const) this[k] = o[k].slice(); return this; }
  pos: number[] = []; nor: number[] = []; col: number[] = []; mat: number[] = []; uv: number[] = []; joint: number[] = []; weight: number[] = []; index: number[] = [];
}

/** Small repeatable random numbers, so a rock looks the same every time. */
export const seeded = (s: number) => () => { s = (s * 16807 + 11) % 2147483647; return s / 2147483647; };

export class Sculpt {
  readonly solid = new Bucket(); readonly air = new Bucket();
  readonly joints: Joint[] = [];
  /** 1 on the hero's left, -1 inside the mirrored half of `both`. */
  side = 1;
  private readonly m = new THREE.Matrix4(); private readonly region = new THREE.Matrix4();
  private bones: [string, number][] = [];
  constructor(private readonly boneIndex: (name: string) => number = () => 0) {}

  /** A copy to go on from: a hat on top of a finished skin. */
  fork(): Sculpt { const s = new Sculpt(this.boneIndex); s.solid.copy(this.solid); s.air.copy(this.air); s.joints.push(...this.joints); s.bones = this.bones; return s; }
  /** Bones the next shapes follow. Two names share the weight, e.g. a shoulder plate between chest and arm. Left-side names end in 'l'. */
  on(a: string, b?: string, wb = 0.5): this { this.bones = b ? [[a, 1 - wb], [b, wb]] : [[a, 1]]; return this; }
  /** Heroes differ in size: everything after this is moved from the standard body to this one's. */
  fit(m: THREE.Matrix4 | null): this { if (m) this.region.copy(m); else this.region.identity(); return this; }
  /** Where the next shapes go; angles in radians. */
  at(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: number | V3 = 1): this {
    this.m.compose(_v.set(x, y, z), new THREE.Quaternion().setFromEuler(_e.set(rx, ry, rz, 'YXZ')), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s)); return this;
  }
  /** Runs twice, the second time mirrored to the hero's right with the bones swapped. */
  both(f: (side: 1 | -1) => void): this { this.side = 1; f(1); this.side = -1; f(-1); this.side = 1; return this; }
  /** An extra bone for things that move on their own. Its rest place is in the hero's space. */
  joint(name: string, parent: string, at: V3): string {
    const n = this.boneName(name), p = this.boneName(parent);
    if (!this.joints.some((j) => j.name === n)) { _v.set(at[0] * this.side, at[1], at[2]).applyMatrix4(this.region); this.joints.push({ name: n, parent: p, at: [_v.x, _v.y, _v.z] }); }
    return name;
  }
  private boneName(n: string): string { return this.side < 0 && /[a-z]l$/.test(n) && n !== 'pelvil' ? n.slice(0, -1) + 'r' : n; }

  // ------------------------------------------------------------------------------------------------ shapes

  /** A tube along a path: horns, straps, feathers, cloth tails, rings. `r` gives the half width and half depth at 0..1. */
  loft(path: readonly V3[], r: (t: number) => number | readonly [number, number], paint: Paint, o: { sides?: number; closed?: boolean; twist?: number; up?: V3; profile?: readonly (readonly [number, number])[]; blunt?: boolean } = {}): this {
    const n = path.length, prof = o.profile ?? Array.from({ length: o.sides ?? 6 }, (_, i, a = (i + 0.5) / (o.sides ?? 6) * Math.PI * 2) => [Math.cos(a), Math.sin(a)] as const), k = prof.length;
    const P = path.map((p) => new THREE.Vector3(...p)), N = new THREE.Vector3(...(o.up ?? [0, 0, 0])), T = new THREE.Vector3(), B = new THREE.Vector3();
    if (!o.up) { _a.subVectors(P[Math.min(1, n - 1)], P[0]).normalize(); N.set(Math.abs(_a.y) > 0.8 ? 1 : 0, Math.abs(_a.y) > 0.8 ? 0 : 1, 0); }
    const pts: V3[] = [], ts: number[] = [], faces: number[][] = [];
    for (let i = 0; i < n; i++) {
      const p0 = P[o.closed ? (i + n - 1) % n : Math.max(0, i - 1)], p1 = P[o.closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      T.subVectors(p1, p0).normalize(); N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N);
      const t = o.closed ? i / n : i / (n - 1), rr = r(t), rx = typeof rr === 'number' ? rr : rr[0], rz = typeof rr === 'number' ? rr : rr[1], tw = (o.twist ?? 0) * t, cs = Math.cos(tw), sn = Math.sin(tw);
      for (const [x, y] of prof) { const a = (x * cs - y * sn) * rx, b = (x * sn + y * cs) * rz; pts.push([P[i].x + N.x * a + B.x * b, P[i].y + N.y * a + B.y * b, P[i].z + N.z * a + B.z * b]); ts.push(t); }
    }
    for (let i = 0; i < (o.closed ? n : n - 1); i++) for (let j = 0; j < k; j++) { const a = i * k + j, b = i * k + (j + 1) % k, c = ((i + 1) % n) * k + j, d = ((i + 1) % n) * k + (j + 1) % k; faces.push([a, b, d], [a, d, c]); }
    if (!o.closed) for (let j = 1; j < k - 1; j++) faces.push([0, j + 1, j], [(n - 1) * k, (n - 1) * k + j, (n - 1) * k + j + 1]);
    return this.emit(pts, ts, faces, paint);
  }
  /** Turned on a lathe around local Y. Profile points are [radius, height]. `flat` squeezes Z, `arc` leaves it open. */
  lathe(profile: readonly (readonly [number, number])[], paint: Paint, o: { seg?: number; flat?: number; arc?: [number, number]; wobble?: (a: number, t: number) => number } = {}): this {
    const seg = o.seg ?? 10, full = !o.arc, [a0, a1] = o.arc ?? [0, Math.PI * 2], cols = full ? seg : seg + 1, pts: V3[] = [], ts: number[] = [], faces: number[][] = [], n = profile.length;
    if (profile[n - 1][1] < profile[0][1]) profile = [...profile].reverse();
    profile.forEach(([r, y], i) => { for (let j = 0; j < cols; j++) { const a = a0 + (a1 - a0) * (j / seg), w = o.wobble ? o.wobble(a, i / (n - 1)) : 1; pts.push([Math.sin(a) * r * w, y, Math.cos(a) * r * w * (o.flat ?? 1)]); ts.push(i / (n - 1)); } });
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * cols + j, b = i * cols + (j + 1) % cols, c = a + cols, d = b + cols; faces.push([a, b, d], [a, d, c]); }
    return this.emit(pts, ts, faces, paint);
  }
  /** The tightest skin around some points: bevelled boxes, rocks, gems. */
  hull(points: readonly V3[], paint: Paint): this {
    const h = new ConvexHull().setFromPoints(points.map((p) => new THREE.Vector3(...p))), pts: V3[] = [], faces: number[][] = [], ids = new Map<string, number>();
    const id = (v: THREE.Vector3): number => { const k = `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`; let i = ids.get(k); if (i === undefined) { i = pts.length; pts.push([v.x, v.y, v.z]); ids.set(k, i); } return i; };
    for (const f of h.faces) { const loop: number[] = []; let e = f.edge; do { loop.push(id(e.head().point)); e = e.next; } while (e !== f.edge); for (let i = 1; i < loop.length - 1; i++) faces.push([loop[0], loop[i], loop[i + 1]]); }
    return this.emit(pts, null, faces, paint);
  }
  /** A box with chamfered edges, centred. `taper` shrinks the top. */
  box(w: number, h: number, d: number, paint: Paint, bevel = 0.03, taper = 1): this {
    const p: V3[] = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const k = y > 0 ? taper : 1, X = x * w * 0.5 * k, Y = y * h * 0.5, Z = z * d * 0.5 * k, b = Math.min(bevel, w * 0.3, h * 0.3, d * 0.3); p.push([X - x * b, Y - y * b, Z], [X - x * b, Y, Z - z * b], [X, Y - y * b, Z - z * b]); }
    return this.hull(p, paint);
  }
  /** A faceted stone. */
  rock(rx: number, ry: number, rz: number, seed: number, paint: Paint, n = 14): this {
    const r = seeded(seed), p: V3[] = [];
    for (let i = 0; i < n; i++) { const y = 1 - ((i + 0.5) / n) * 2, a = i * 2.39996 + r() * 0.5, s = Math.sqrt(1 - y * y), k = 0.82 + r() * 0.3; p.push([Math.cos(a) * s * rx * k, y * ry * k, Math.sin(a) * s * rz * k]); }
    return this.hull(p, { crease: 12, ...paint });
  }
  /** A cut crystal along +Y from 0 to h, thickest at `mid`. */
  gem(r: number, h: number, paint: Paint, sides = 6, mid = 0.3, tip = 0.02): this {
    return this.lathe([[0.001, 0], [r * 0.62, h * 0.02], [r, h * mid], [r * 0.86, h * (mid + (1 - mid) * 0.45)], [r * tip, h]], { crease: 12, ...paint }, { seg: sides });
  }
  /** A flat outline with thickness and a bevelled rim, facing +Z. Any simple polygon, counter-clockwise. */
  plate(outline: readonly (readonly [number, number])[], thick: number, paint: Paint, o: { bevel?: number; warp?: (p: THREE.Vector3) => void } = {}): this {
    const n = outline.length, b = o.bevel ?? 0.02, inset = outline.map((p, i) => {
      const q = outline[(i + n - 1) % n], s = outline[(i + 1) % n], ax = p[0] - q[0], ay = p[1] - q[1], bx = s[0] - p[0], by = s[1] - p[1], la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
      let nx = -ay / la - by / lb, ny = ax / la + bx / lb; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; const cos = Math.max(0.45, nx * (-ay / la) + ny * (ax / la));
      return [p[0] + nx * b / cos, p[1] + ny * b / cos] as const;
    });
    const pts: V3[] = [], faces: number[][] = [], h = thick / 2;
    for (const [x, y] of inset) pts.push([x, y, h]); for (const [x, y] of outline) pts.push([x, y, h - b]); for (const [x, y] of outline) pts.push([x, y, -h + b]); for (const [x, y] of inset) pts.push([x, y, -h]);
    for (const f of THREE.ShapeUtils.triangulateShape(inset.map((p) => new THREE.Vector2(...p)), [])) { faces.push([f[0], f[1], f[2]]); faces.push([f[0] + 3 * n, f[2] + 3 * n, f[1] + 3 * n]); }
    for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) { const a = r * n + i, c = r * n + (i + 1) % n; faces.push([a, a + n, c + n], [a, c + n, c]); }
    if (o.warp) for (let i = 0; i < pts.length; i++) { _a.set(...pts[i]); o.warp(_a); pts[i] = [_a.x, _a.y, _a.z]; }
    return this.emit(pts, null, faces, paint);
  }
  /** A bent sheet with thickness: capes, breast plates, lenses. f(u, v) → point; u and v run 0..1, the outside faces u × v. */
  shell(f: (u: number, v: number) => V3, nu: number, nv: number, thick: number, paint: Paint, weigh?: (u: number, v: number) => [string, number][]): this {
    const pts: V3[] = [], ts: number[] = [], faces: number[][] = [], W = nu + 1, rows = nv + 1, cnt = W * rows, bones: [string, number][][] | undefined = weigh ? [] : undefined;
    const g: THREE.Vector3[] = []; for (let j = 0; j < rows; j++) for (let i = 0; i < W; i++) g.push(new THREE.Vector3(...f(i / nu, j / nv)));
    const nrm = g.map((_, q) => { const i = q % W, j = (q / W) | 0; _a.subVectors(g[j * W + Math.min(nu, i + 1)], g[j * W + Math.max(0, i - 1)]); _b.subVectors(g[Math.min(nv, j + 1) * W + i], g[Math.max(0, j - 1) * W + i]); return new THREE.Vector3().crossVectors(_a, _b).normalize(); });
    for (const s of [0, -thick]) g.forEach((p, q) => { pts.push([p.x + nrm[q].x * s, p.y + nrm[q].y * s, p.z + nrm[q].z * s]); ts.push(((q / W) | 0) / nv); bones?.push(weigh!((q % W) / nu, ((q / W) | 0) / nv)); });
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; faces.push([a, b, d], [a, d, c], [a + cnt, d + cnt, b + cnt], [a + cnt, c + cnt, d + cnt]); }
    const rim = (a: number, b: number) => faces.push([a, a + cnt, b + cnt], [a, b + cnt, b]);
    for (let i = 0; i < nu; i++) { rim(i, i + 1); rim(nv * W + i + 1, nv * W + i); } for (let j = 0; j < nv; j++) { rim((j + 1) * W, j * W); rim(j * W + nu, (j + 1) * W + nu); }
    return this.emit(pts, ts, faces, paint, bones);
  }
  /** Ready-made geometry (a KayKit part): keeps its shape, takes a new paint, or a colour per vertex from `colour`. */
  import(geo: THREE.BufferGeometry, paint: Paint, colour?: (i: number, out: THREE.Color) => Partial<Paint> | void): this {
    const P = geo.getAttribute('position'), N = geo.getAttribute('normal'), I = geo.index!, b = this.solid, base = b.pos.length / 3, full = this.full(), nm = new THREE.Matrix3().getNormalMatrix(full), [j, w] = this.weights(this.bones);
    for (let i = 0; i < P.count; i++) {
      _a.fromBufferAttribute(P, i).applyMatrix4(full); _b.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); _c.set(paint.c); const q = { ...paint, ...(colour?.(i, _c) ?? {}) };
      b.pos.push(_a.x, _a.y, _a.z); b.nor.push(_b.x, _b.y, _b.z); b.col.push(_c.r, _c.g, _c.b); b.mat.push(q.rough ?? 0.7, q.metal ?? 0, q.glow ?? 0, code(q)); b.joint.push(...j); b.weight.push(...w);
    }
    const flip = full.determinant() < 0; for (let i = 0; i < I.count; i += 3) b.index.push(base + I.getX(i), base + I.getX(i + (flip ? 2 : 1)), base + I.getX(i + (flip ? 1 : 2)));
    return this;
  }

  // ------------------------------------------------------------------------------------------------ the see-through layer

  /** A sheet between two curves, from its foot (hot) to its tips. Fire, breath, light. `wide` = how many tongues fit along it. */
  sheet(kind: FxKind, foot: readonly V3[], tip: readonly V3[], o: { c: string; d: string; power?: number; phase?: number; wide?: number; rows?: number; edge?: boolean }): this {
    const n = foot.length, rows = o.rows ?? 4, b = this.air, base = b.pos.length / 3, full = this.full(), [j, w] = this.weights(this.bones), c0 = new THREE.Color(o.c), c1 = new THREE.Color(o.d);
    for (let r = 0; r <= rows; r++) for (let i = 0; i < n; i++) {
      const v = r / rows, f = foot[i], t = tip[i], u = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
      _a.set(f[0] + (t[0] - f[0]) * v, f[1] + (t[1] - f[1]) * v, f[2] + (t[2] - f[2]) * v).applyMatrix4(full); b.pos.push(_a.x, _a.y, _a.z); b.nor.push(0, 1, 0);
      _c.copy(c0).lerp(c1, v); b.col.push(_c.r, _c.g, _c.b); b.mat.push(KINDS.indexOf(kind), o.phase ?? 0, o.power ?? 1, o.wide ?? 1); b.uv.push(o.edge === false ? 0 : u, v); if (o.edge === false) b.uv[b.uv.length - 2] = u * 0.55; b.joint.push(...j); b.weight.push(...w);
    }
    for (let r = 0; r < rows; r++) for (let i = 0; i < n - 1; i++) { const a = base + r * n + i; b.index.push(a, a + 1, a + n + 1, a, a + n + 1, a + n); }
    return this;
  }
  /** One tongue of fire standing at a point: two or three crossed sheets that lean and lick. */
  flame(at: V3, dir: V3, w: number, h: number, o: { c?: string; d?: string; power?: number; phase?: number; cards?: number; bend?: V3 } = {}): this {
    const D = new THREE.Vector3(...dir).normalize(), S = new THREE.Vector3(Math.abs(D.x) > 0.9 ? 0 : 1, 0, Math.abs(D.x) > 0.9 ? 1 : 0), cards = o.cards ?? 2, bend = o.bend ?? [0, 0, 0];
    S.addScaledVector(D, -S.dot(D)).normalize();
    for (let k = 0; k < cards; k++) {
      const q = S.clone().applyAxisAngle(D, (k / cards) * Math.PI + 0.4), foot: V3[] = [], tip: V3[] = [];
      for (let i = 0; i <= 2; i++) { const u = (i - 1) * w * 0.5; foot.push([at[0] + q.x * u, at[1] + q.y * u, at[2] + q.z * u]); tip.push([at[0] + q.x * u + D.x * h + bend[0], at[1] + q.y * u + D.y * h + bend[1], at[2] + q.z * u + D.z * h + bend[2]]); }
      this.sheet('flame', foot, tip, { c: o.c ?? '#ffd24a', d: o.d ?? '#ff3a08', power: o.power, phase: (o.phase ?? 0) + k * 0.37 });
    }
    return this;
  }
  /** A clear shell: visors, helmets. Same grid as `shell`, one skin. */
  glass(f: (u: number, v: number) => V3, nu: number, nv: number, c: string, power = 1): this {
    const b = this.air, base = b.pos.length / 3, full = this.full(), [j, w] = this.weights(this.bones), nm = new THREE.Matrix3().getNormalMatrix(full), g: THREE.Vector3[] = [], W = nu + 1; _c.set(c);
    for (let r = 0; r <= nv; r++) for (let i = 0; i <= nu; i++) g.push(new THREE.Vector3(...f(i / nu, r / nv)));
    g.forEach((p, q) => {
      const i = q % W, r = (q / W) | 0; _a.subVectors(g[r * W + Math.min(nu, i + 1)], g[r * W + Math.max(0, i - 1)]); _b.subVectors(g[Math.min(nv, r + 1) * W + i], g[Math.max(0, r - 1) * W + i]); _v.crossVectors(_a, _b); if (_v.lengthSq() < 1e-10) _v.set(0, 1, 0); _v.applyMatrix3(nm).normalize();
      const col = _c.clone(); _a.copy(p).applyMatrix4(full); b.pos.push(_a.x, _a.y, _a.z); b.nor.push(_v.x, _v.y, _v.z); b.col.push(col.r, col.g, col.b); b.mat.push(KINDS.indexOf('glass'), 0, power, 1); b.uv.push(i / nu, r / nv); b.joint.push(...j); b.weight.push(...w);
    });
    for (let r = 0; r < nv; r++) for (let i = 0; i < nu; i++) { const a = base + r * W + i; b.index.push(a, a + 1, a + W + 1, a, a + W + 1, a + W); }
    return this;
  }
  /** Specks that fly along `move` over and over, turned to the camera by the shader: embers, snowflakes, sparkles. */
  mote(kind: 'mote' | 'flake' | 'spark', at: V3, move: V3, size: number, c: string, speed: number, phase: number): this {
    const b = this.air, base = b.pos.length / 3, full = this.full(), [j, w] = this.weights(this.bones); _c.set(c); _a.set(...at).applyMatrix4(full); _b.set(...move).transformDirection(full).multiplyScalar(Math.hypot(...move));
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { b.pos.push(_a.x, _a.y, _a.z); b.nor.push(_b.x, _b.y, _b.z); b.col.push(_c.r, _c.g, _c.b); b.mat.push(KINDS.indexOf(kind), phase, size, speed); b.uv.push(x, y); b.joint.push(...j); b.weight.push(...w); }
    b.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }

  // ------------------------------------------------------------------------------------------------ baking
  private full(): THREE.Matrix4 { const m = new THREE.Matrix4().copy(this.region); if (this.side < 0) m.multiply(MIRROR); return m.multiply(this.m); }
  private weights(list: [string, number][]): [number[], number[]] {
    const j = [0, 0, 0, 0], w = [0, 0, 0, 0]; if (!list.length) { w[0] = 1; return [j, w]; }
    list.slice(0, 4).forEach(([n, k], i) => { const name = this.boneName(n), extra = this.joints.findIndex((x) => x.name === name); j[i] = extra >= 0 ? -1 - extra : this.boneIndex(name); w[i] = k; });
    return [j, w];
  }
  private emit(pts: V3[], ts: number[] | null, faces: number[][], paint: Paint, bones?: [string, number][][]): this {
    const full = this.full(), flip = full.determinant() < 0, P = pts.map((p) => new THREE.Vector3(...p).applyMatrix4(full)), b = this.solid;
    let lo = Infinity, hi = -Infinity; for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
    const top = lift(new THREE.Color(paint.c)), bot = lift(new THREE.Color(paint.d ?? shade(paint.c, -0.42))), along = paint.by === 't' && ts, limit = Math.cos(((paint.crease ?? 38) * Math.PI) / 180);
    // corners in the same place share their light; everything is keyed by numbers, this loop is what putting on a new skin costs
    const seen = new Map<number, number>(), spot = P.map((p) => { const k = (Math.round(p.x * 2e3) + 32768) * 4294967296 + (Math.round(p.y * 2e3) + 32768) * 65536 + Math.round(p.z * 2e3) + 32768; let i = seen.get(k); if (i === undefined) seen.set(k, (i = seen.size)); return i; });
    const around: number[][] = Array.from({ length: seen.size }, () => []), fx: number[] = [], fy: number[] = [], fz: number[] = [], area: number[] = [], tri: number[][] = [];
    for (const f of faces) {
      const q = flip ? [f[0], f[2], f[1]] : f; _a.subVectors(P[q[1]], P[q[0]]); _b.subVectors(P[q[2]], P[q[0]]); _a.cross(_b); const l = _a.length(); if (l < 1e-9) continue;
      const id = tri.length; tri.push(q); fx.push(_a.x / l); fy.push(_a.y / l); fz.push(_a.z / l); area.push(l); for (const i of q) around[spot[i]].push(id);
    }
    const share = this.weights(this.bones), made = new Map<number, number>();
    tri.forEach((q, id) => { const nx = fx[id], ny = fy[id], nz = fz[id]; for (const i of q) {
      let x = 0, y = 0, z = 0; for (const o of around[spot[i]]) if (fx[o] * nx + fy[o] * ny + fz[o] * nz >= limit) { const w = area[o]; x += fx[o] * w; y += fy[o] * w; z += fz[o] * w; }
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      const k = ((i * 128 + Math.round(x * 50) + 50) * 128 + Math.round(y * 50) + 50) * 128 + Math.round(z * 50) + 50; let at = made.get(k);
      if (at === undefined) {
        at = b.pos.length / 3; made.set(k, at);
        const t = along ? ts![i] : hi > lo ? 1 - (pts[i][1] - lo) / (hi - lo) : 0, [j, w] = bones ? this.weights(bones[i]) : share; _c.copy(top).lerp(bot, t);
        b.pos.push(P[i].x, P[i].y, P[i].z); b.nor.push(x, y, z); b.col.push(_c.r, _c.g, _c.b); b.mat.push(paint.rough ?? 0.72, paint.metal ?? 0, (paint.glow ?? 0) + ((paint.glowTo ?? paint.glow ?? 0) - (paint.glow ?? 0)) * t, code(paint)); b.joint.push(j[0], j[1], j[2], j[3]); b.weight.push(w[0], w[1], w[2], w[3]);
        if (paint.beat === 'flicker') b.mat[b.mat.length - 1] = 4 + Math.min(0.99, ts ? ts[i] : 1 - t); // solid fire sways, the tip most
      }
      b.index.push(at);
    } });
    return this;
  }
  /** `heroBones` = how many bones the hero has; the extra joints are numbered after them. */
  bake(which: 'solid' | 'air', heroBones = 0): THREE.BufferGeometry | null {
    const b = this[which]; if (!b.index.length) return null;
    const g = new THREE.BufferGeometry(), f = (name: string, a: number[], n: number) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), n));
    f('position', b.pos, 3); f('normal', b.nor, 3); f('color', b.col, 3); f('aMat', b.mat, 4); if (which === 'air') f('uv', b.uv, 2);
    if (this.bones.length) { g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(b.joint.map((j) => (j < 0 ? heroBones - 1 - j : j))), 4)); f('skinWeight', b.weight, 4); }
    g.setIndex(new THREE.BufferAttribute(b.pos.length / 3 > 65535 ? new Uint32Array(b.index) : new Uint16Array(b.index), 1));
    g.userData.shared = true; // cached here: the app must not throw it away with the scene
    return g;
  }
}
const MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);
const code = (p: Partial<Paint>): number => BEATS.indexOf(p.beat ?? 'steady') + Math.min(0.99, Math.max(0, (p.phase ?? 0) % 1));

// ------------------------------------------------------------------------------------------------ little helpers for shapes
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Smooth curve through the given points. */
export const curve = (pts: readonly V3[], n: number, closed = false): V3[] => {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'centripetal');
  return Array.from({ length: n }, (_, i) => c.getPoint(i / (closed ? n : n - 1)).toArray() as unknown as V3);
};
export const circle = (r: number, n: number, y = 0, rz = r, from = 0): V3[] => Array.from({ length: n }, (_, i, a = from + (i / n) * Math.PI * 2) => [Math.sin(a) * r, y, Math.cos(a) * rz] as V3);
/** Regular star or polygon outline for `plate`. */
export const star = (points: number, r: number, inner: number, turn = Math.PI / 2): [number, number][] => Array.from({ length: points * 2 }, (_, i) => { const a = turn + (i / points) * Math.PI, k = i % 2 ? inner : r; return [Math.cos(a) * k, Math.sin(a) * k]; });
