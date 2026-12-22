// All block textures, painted in code. Pure: runs in the mesh workers. v (the row index) points up on side faces.
// Every layer gives two RGBA images: albedo (sRGB) + alpha, and normal x, normal y, roughness, mask.
// The mask means: glow for hot things, metal for gold, sparkle for crystal.
import { LAYERS, type LayerName } from './blocks';
import { Rng, clamp, hashString, lerp, smooth } from '../core/math';

type RGB = readonly [number, number, number];
const hex = (h: number): RGB => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const mix3 = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul3 = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const mod = (a: number, n: number): number => ((a % n) + n) % n;

class Tile {
  readonly n: number; readonly c: Float32Array; readonly h: Float32Array; readonly rough: Float32Array; readonly mask: Float32Array; readonly a: Float32Array;
  readonly rng: Rng; private seed: number;
  constructor(n: number, name: string) {
    this.n = n; const k = n * n; this.c = new Float32Array(k * 3); this.h = new Float32Array(k); this.rough = new Float32Array(k).fill(0.9); this.mask = new Float32Array(k); this.a = new Float32Array(k).fill(1);
    this.seed = hashString(name); this.rng = new Rng(this.seed);
  }
  /** Run f for every texel; u, v in 0..1. */
  each(f: (u: number, v: number, i: number) => void): this { const n = this.n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) f((x + 0.5) / n, (y + 0.5) / n, x + y * n); return this; }
  set(i: number, c: RGB, h?: number, r?: number): void { this.c[i * 3] = c[0]; this.c[i * 3 + 1] = c[1]; this.c[i * 3 + 2] = c[2]; if (h !== undefined) this.h[i] = h; if (r !== undefined) this.rough[i] = r; }
  get(i: number): RGB { return [this.c[i * 3], this.c[i * 3 + 1], this.c[i * 3 + 2]]; }
  blend(i: number, c: RGB, t: number): void { for (let k = 0; k < 3; k++) this.c[i * 3 + k] = lerp(this.c[i * 3 + k], c[k], t); }
  private r2(x: number, y: number, s: number): number { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + this.seed, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  /** Tileable value noise with whole periods fx, fy. 0..1 */
  noise(u: number, v: number, fx: number, fy: number, s = 0): number {
    const x = u * fx, y = v * fy, X = Math.floor(x), Y = Math.floor(y), a = smooth(x - X), b = smooth(y - Y), g = (i: number, j: number): number => this.r2(mod(i, fx), mod(j, fy), s);
    return lerp(lerp(g(X, Y), g(X + 1, Y), a), lerp(g(X, Y + 1), g(X + 1, Y + 1), a), b);
  }
  fbm(u: number, v: number, f: number, oct = 4, s = 0): number { let a = 0.5, r = 0, t = 0; for (let i = 0; i < oct; i++) { r += a * this.noise(u, v, f, f, s + i * 17); t += a; a *= 0.5; f *= 2; } return r / t; }
  /** Tileable cells: distance to the nearest and second nearest point (in cells), id of the nearest. */
  cells(u: number, v: number, fx: number, fy: number, s = 0, jitter = 0.85): Cell {
    const x = u * fx, y = v * fy, X = Math.floor(x), Y = Math.floor(y); let a = 9, b = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = mod(X + i, fx), cy = mod(Y + j, fy), px = X + i + 0.5 + (this.r2(cx, cy, s) - 0.5) * jitter, py = Y + j + 0.5 + (this.r2(cx, cy, s + 1) - 0.5) * jitter, d = Math.hypot(px - x, py - y);
      if (d < a) { b = a; a = d; id = this.r2(cx, cy, s + 2); cell.x = px - x; cell.y = py - y; } else if (d < b) b = d;
    }
    cell.d = a; cell.e = b - a; cell.id = id; return cell;
  }
  /** Soft stroke from (x0,y0) by (dx,dy) in texels, wrapping around the tile. */
  stroke(x0: number, y0: number, dx: number, dy: number, w0: number, w1: number, c0: RGB, c1: RGB, h0: number, h1: number, alpha = false): void {
    const n = this.n, L = Math.max(1, Math.hypot(dx, dy)), st = Math.ceil(L * 1.6);
    for (let k = 0; k <= st; k++) {
      const t = k / st, x = x0 + dx * t, y = y0 + dy * t, w = lerp(w0, w1, t), R = Math.ceil(w + 0.5);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const X = Math.floor(x) + i, Y = Math.floor(y) + j, d = Math.hypot(X + 0.5 - x, Y + 0.5 - y); if (d > w) continue; if (alpha && (X < 0 || Y < 0 || X >= n || Y >= n)) continue;
        const q = mod(X, n) + mod(Y, n) * n, hh = lerp(h0, h1, t) + (1 - d / (w + 0.01)) * 0.12; if (!alpha && hh < this.h[q] - 0.02) continue;
        const l = lerp(0.82, 1.1, 1 - d / (w + 0.01)); this.set(q, mul3(mix3(c0, c1, t), l), hh); if (alpha) this.a[q] = 1;
      }
    }
  }
  out(albedo: Uint8Array, normal: Uint8Array, at: number, strength: number): void {
    const n = this.n, S = strength * n / 64;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = x + y * n, o = at + i * 4, hx = this.h[mod(x + 1, n) + y * n] - this.h[mod(x - 1, n) + y * n], hy = this.h[x + mod(y + 1, n) * n] - this.h[x + mod(y - 1, n) * n];
      for (let k = 0; k < 3; k++) albedo[o + k] = clamp(this.c[i * 3 + k]) * 255 + 0.5; albedo[o + 3] = clamp(this.a[i]) * 255;
      const nx = -hx * S, ny = -hy * S, l = 1 / Math.hypot(nx, ny, 1);
      normal[o] = nx * l * 127 + 128; normal[o + 1] = ny * l * 127 + 128; normal[o + 2] = clamp(this.rough[i], 0.04, 1) * 255; normal[o + 3] = clamp(this.mask[i]) * 255;
    }
  }
}
interface Cell { d: number; e: number; id: number; x: number; y: number }
const cell: Cell = { d: 0, e: 0, id: 0, x: 0, y: 0 };
const edge = (e: number, w: number): number => smooth(clamp(e / w));

// ---- recipes -----------------------------------------------------------------------------------------------------
const rock = (t: Tile, a: RGB, b: RGB, f = 4, crack = 0.09): Tile => t.each((u, v, i) => {
  const wu = u + (t.fbm(u, v, 5, 3, 50) - 0.5) * 0.12, wv = v + (t.fbm(u, v, 5, 3, 60) - 0.5) * 0.12, c = t.cells(wu, wv, f, f), e = edge(c.e, crack), id = c.id, tilt = (c.x * (id - 0.5) + c.y * (0.5 - id)) * 0.35;
  const g = t.fbm(u, v, 12, 3, 9), col = mix3(a, b, clamp(id * 0.75 + (g - 0.5) * 0.7 + tilt * 0.4));
  t.set(i, mul3(col, 0.62 + 0.38 * e + tilt * 0.25), e * 0.5 + id * 0.16 + tilt + g * 0.22, 0.86 - g * 0.12);
});
const DIRT_A = hex(0x9a6844), DIRT_B = hex(0x6a4229);
const dirt = (t: Tile): Tile => {
  t.each((u, v, i) => { const g = t.fbm(u, v, 5, 4), s = t.fbm(u, v, 20, 2, 5); t.set(i, mul3(mix3(DIRT_B, DIRT_A, smooth(g * 1.5 - 0.25)), 0.86 + s * 0.28), g * 0.5 + s * 0.2, 0.97); });
  for (let k = 0; k < 15; k++) { const r = t.rng.range(1.2, 3.1) * t.n / 64, c = mix3(hex(0xb89a7a), hex(0x7d6a5a), t.rng.next()); blot(t, t.rng.next() * t.n, t.rng.next() * t.n, r, r * t.rng.range(0.6, 0.9), c, 0.65); }
  for (let k = 0; k < 9; k++) blot(t, t.rng.next() * t.n, t.rng.next() * t.n, t.rng.range(1, 2) * t.n / 64, 1.4 * t.n / 64, hex(0x4c2d1a), 0.2);
  return t;
};
/** Rounded pebble. */
function blot(t: Tile, cx: number, cy: number, rx: number, ry: number, c: RGB, h: number, mask = 0, rough = 0.8): void {
  const n = t.n, a = t.rng.range(0, 3.14), ca = Math.cos(a), sa = Math.sin(a), R = Math.ceil(Math.max(rx, ry)) + 1;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
    const X = Math.floor(cx) + i, Y = Math.floor(cy) + j, x = X + 0.5 - cx, y = Y + 0.5 - cy, d = Math.hypot((x * ca + y * sa) / rx, (y * ca - x * sa) / ry); const q = mod(X, n) + mod(Y, n) * n;
    if (d < 1) { const k = Math.sqrt(1 - d * d); t.set(q, mul3(c, 0.72 + 0.42 * k + y / ry * 0.1), h + k * 0.35, rough); t.mask[q] = mask * smooth(k * 1.6); } else if (d < 1.35) for (let m = 0; m < 3; m++) t.c[q * 3 + m] *= 0.86;
  }
}
const GRASS: RGB[] = [hex(0x3d722e), hex(0x558f36), hex(0x76ad45), hex(0xa0c95c)];
const grassTop = (t: Tile): Tile => {
  t.each((u, v, i) => { const g = t.fbm(u, v, 4, 3); t.set(i, mul3(mix3(GRASS[0], GRASS[1], g), 0.78), g * 0.15, 0.95); });
  const n = t.n, k = n / 64, count = 620;
  for (let b = 0; b < count; b++) {
    const x = t.rng.next() * n, y = t.rng.next() * n, g = t.fbm(x / n, y / n, 3, 2, 3), a = t.rng.range(0, 6.28) * 0.35 + g * 6, l = t.rng.range(4, 8.5) * k, z = b / count, tip = mix3(GRASS[2], GRASS[3], t.rng.next() * 0.75 * (0.4 + g));
    t.stroke(x, y, Math.cos(a) * l, Math.sin(a) * l, 1.25 * k, 0.45 * k, mix3(GRASS[0], GRASS[1], z), tip, z * 0.35, 0.3 + z * 0.55);
  }
  return t;
};
const overhang = (t: Tile, deep: (u: number) => number, paint: (depth: number, u: number, v: number, i: number) => void): void => {
  const n = t.n; t.each((u, v, i) => { const d = deep(u), top = 1 - v; if (top < d) { paint(top / d, u, v, i); t.h[i] += 0.55; } else { const s = clamp((top - d) / 0.09); if (s < 1) for (let m = 0; m < 3; m++) t.c[i * 3 + m] *= 0.5 + 0.5 * s; } }); void n;
};
const grassSide = (t: Tile): Tile => {
  dirt(t); const n = t.n, k = n / 64;
  overhang(t, (u) => 0.24 + 0.12 * t.noise(u, 0, 5, 1, 40), (d, u, v, i) => t.set(i, mul3(mix3(GRASS[1], GRASS[0], d), 0.8 + 0.3 * t.noise(u, v, 24, 8, 41)), 0.4, 0.95));
  for (let b = 0; b < 240; b++) { const x = t.rng.next() * n, len = (t.rng.range(10, 24) + 10 * t.noise(x / n, 0, 6, 1, 44)) * k, y = n - 1 - t.rng.next() * 5 * k; if (y - len < 1) continue; const z = b / 240; strokeDown(t, x, y, t.rng.range(-2.5, 2.5) * k, len, 1.35 * k, mix3(GRASS[2], GRASS[3], t.rng.next() * 0.7), mix3(GRASS[0], GRASS[1], z), 0.75 + z * 0.3); }
  return t;
};
/** Hanging blade: wraps left-right only. */
function strokeDown(t: Tile, x: number, y: number, dx: number, len: number, w: number, c0: RGB, c1: RGB, h: number): void {
  const n = t.n; for (let k = 0; k <= len; k++) { const f = k / len, yy = Math.floor(y - k); if (yy < 0) break; const xx = x + dx * f * f, ww = w * (1 - f * 0.75); for (let i = Math.floor(xx - ww); i <= xx + ww; i++) { const d = Math.abs(i + 0.5 - xx) / ww; if (d > 1) continue; const q = mod(i, n) + yy * n; if (t.h[q] > h + 0.15) continue; t.set(q, mul3(mix3(c0, c1, f), 1.06 - d * 0.22), h - f * 0.1 - d * 0.08, 0.95); } }
}
const SNOW_A = hex(0xf6faff), SNOW_B = hex(0xcfe1f4);
const snowPx = (t: Tile, u: number, v: number, i: number, add = 0): void => { const g = t.fbm(u, v, 3, 4, 70), s = t.fbm(u, v, 16, 2, 77); t.set(i, mix3(SNOW_B, SNOW_A, clamp(g * 1.6 - 0.15 + (s - 0.5) * 0.25)), g * 0.55 + s * 0.12 + add, 0.62); t.mask[i] = t.noise(u, v, 64, 64, 78) > 0.965 ? 1 : 0; };
const wood = (t: Tile, a: RGB, b: RGB, boards = 4): Tile => {
  t.each((u, v, i) => {
    const y = v * boards, k = Math.floor(y), f = y - k, off = [0.23, 0.68, 0.41, 0.9][k & 3], uu = mod(u + off, 1), tone = t.noise(k / boards, 0, boards, 1, 7);
    const wave = Math.sin((f * 5 + t.noise(u, v, 3, boards * 2, 3) * 3.2) * 3.1), grain = t.noise(u, v, 5, 64, 1) * 0.6 + t.noise(u, v, 10, 32, 2) * 0.4;
    const gap = Math.min(edge(f, 0.07), edge(1 - f, 0.07)), end = Math.min(edge(uu, 0.018), edge(1 - uu, 0.018)), e = Math.min(gap, end);
    t.set(i, mul3(mix3(b, a, clamp(0.28 + tone * 0.35 + grain * 0.35 + wave * 0.1)), 0.42 + 0.58 * e), e * 0.6 + grain * 0.16, 0.74 - grain * 0.12);
    const nail = Math.min(Math.hypot((uu - 0.05) * boards, f - 0.5), Math.hypot((uu - 0.95) * boards, f - 0.5)); if (nail < 0.09) t.set(i, hex(0x4a4038), 0.75, 0.45);
  }); return t;
};
const bricks = (t: Tile, a: RGB, b: RGB, mortar: RGB, rows: number, cols: number, worn: number): Tile => t.each((u, v, i) => {
  const y = v * rows, r = Math.floor(y), x = u * cols + (r & 1) * 0.5, c = Math.floor(x), fx = x - c, fy = y - r, w = t.fbm(u, v, 8, 3, 21) * 0.05 * worn;
  const ex = Math.min(fx, 1 - fx) / cols, ey = Math.min(fy, 1 - fy) / rows, e = edge(Math.min(ex, ey) - 0.006 - w * 0.55, 0.026), g = t.fbm(u, v, 10, 3, 4), id = t.noise(mod(c, cols) / cols, r / rows, cols, rows, 90 + r);
  const col = mix3(b, a, clamp(id * 0.8 + (g - 0.5) * 0.6 + 0.1)); t.set(i, mix3(mul3(mortar, 0.8 + g * 0.3), mul3(col, 0.86 + 0.2 * smooth(fy)), e), e * 0.75 + g * 0.2 + id * 0.08, 0.86 - e * 0.1);
});
const bark = (t: Tile, a: RGB, b: RGB, f = 7): Tile => t.each((u, v, i) => {
  // Long upright ridges that wander and split, crossed by a few short breaks.
  const x = u * f + (t.noise(u, v, 4, 2, 5) - 0.5) * 1.5 + (t.noise(u, v, 9, 5, 6) - 0.5) * 0.6, k = Math.floor(x), fx = x - k, id = t.noise(mod(k, f) / f, 0, f, 1, 7), g = t.noise(u, v, 30, 5, 8), g2 = t.fbm(u, v, 8, 3, 9);
  const br = mod(v * 2 + id * 3 + (t.noise(u, v, 8, 6, 11) - 0.5) * 0.25, 1), r = edge(Math.min(fx, 1 - fx), 0.3) * (0.55 + 0.45 * edge(Math.min(br, 1 - br), 0.09));
  t.set(i, mul3(mix3(b, a, clamp(0.1 + r * 0.5 + g * 0.32 + (id - 0.5) * 0.35)), 0.84 + 0.16 * r + g2 * 0.1), r * 0.7 + g * 0.22, 0.95);
});
const rings = (t: Tile, a: RGB, b: RGB, skin: RGB): Tile => t.each((u, v, i) => {
  const x = u - 0.5, y = v - 0.5, d = Math.max(Math.abs(x), Math.abs(y)) * 0.45 + Math.hypot(x, y) * 0.62 + (t.fbm(u, v, 4, 3) - 0.5) * 0.05, k = 0.5 + 0.5 * Math.sin(d * 62), out = Math.max(Math.abs(x), Math.abs(y)) > 0.44, cr = Math.abs(Math.atan2(y, x) - 0.7) < 0.03 && d > 0.08;
  t.set(i, out ? mul3(skin, 0.7 + t.noise(u, v, 20, 20, 3) * 0.5) : mul3(mix3(b, a, k * 0.75 + t.noise(u, v, 32, 32, 2) * 0.25), cr ? 0.6 : 1), out ? 0.7 : 0.4 + k * 0.12, 0.8);
});
const foliage = (t: Tile, cols: RGB[], count: number, len: number, wid: number, needle: boolean): Tile => {
  const n = t.n, k = n / 64; t.a.fill(0); t.each((_u, _v, i) => t.set(i, mul3(cols[0], 0.7), 0, 0.85));
  for (let b = 0; b < count; b++) {
    const x = t.rng.next() * n, y = t.rng.next() * n, a = needle ? t.rng.range(-0.8, 0.8) - 1.57 : t.rng.range(0, 6.28), L = len * k * t.rng.range(0.75, 1.25), W = wid * k * t.rng.range(0.8, 1.2), z = b / count;
    const c = mix3(cols[Math.min(cols.length - 1, Math.floor(z * cols.length))], cols[Math.min(cols.length - 1, 1 + Math.floor(z * cols.length))], t.rng.next()), ca = Math.cos(a), sa = Math.sin(a), R = Math.ceil(L);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const X = Math.floor(x) + i, Y = Math.floor(y) + j, px = X + 0.5 - x, py = Y + 0.5 - y, s = (px * ca + py * sa) / L, w = (py * ca - px * sa) / W; if (s < -0.5 || s > 0.5) continue; const lim = needle ? 1 : Math.cos(s * 3.1) * (1 - s * 0.35); if (Math.abs(w) > lim) continue;
      const q = mod(X, n) + mod(Y, n) * n; t.set(q, mul3(c, (0.8 + 0.3 * (s + 0.5)) * (Math.abs(w) < 0.16 ? 1.12 : 1) * (0.72 + z * 0.4)), 0.15 + z * 0.75 - Math.abs(w) * 0.16, 0.72); t.a[q] = 1;
    }
  }
  return t;
};
const knit = (t: Tile, c: RGB): Tile => t.each((u, v, i) => {
  // Rows of V-shaped stitches.
  const x = u * 6, y = v * 8, fx = x - Math.floor(x), side = fx < 0.5 ? -1 : 1, lx = Math.abs(fx - 0.5) * 2, yy = y - lx * 0.62 + 10, fy = yy - Math.floor(yy), d = Math.hypot((lx - 0.5) * 1.9, (fy - 0.5) * 1.7), k = Math.sqrt(Math.max(0, 1 - d * d)), fiber = t.noise(u + side * v * 0.5, v, 40, 40, 2);
  t.set(i, mul3(c, 0.5 + 0.55 * k + fiber * 0.12), k * 0.9 + fiber * 0.1, 1);
});
const plant = (t: Tile): Tile => { t.a.fill(0); t.each((_u, _v, i) => t.set(i, hex(0x4d8a30), 0, 0.85)); return t; };
const blades = (t: Tile, num: number, hMin: number, hMax: number, a: RGB, b: RGB, spread = 0.34, wide = 2): void => { const n = t.n, k = n / 64; for (let i = 0; i < num; i++) { const x = n * (0.5 + t.rng.range(-spread, spread)), h = t.rng.range(hMin, hMax) * n, lean = (x / n - 0.5) * t.rng.range(6, 24) * k + t.rng.range(-3, 3) * k; t.stroke(x, 0, lean, h, wide * k, 0.5 * k, mul3(a, 0.62), mix3(a, b, t.rng.range(0.5, 1)), 0.2, 0.7, true); } };
const flower = (t: Tile, petal: RGB, dark: RGB, heart: RGB, petals: number): Tile => {
  plant(t); const n = t.n, k = n / 64; blades(t, 5, 0.2, 0.42, GRASS[0], GRASS[2], 0.24);
  for (const [fx, fy, r] of [[0.48, 0.74, 9.5], [0.24, 0.5, 6.5], [0.75, 0.55, 7]]) {
    const x = fx * n, y = fy * n; t.stroke(n * (0.5 + (fx - 0.5) * 0.3), 0, x - n * (0.5 + (fx - 0.5) * 0.3), y, 1.3 * k, 1 * k, GRASS[0], GRASS[1], 0.3, 0.5, true);
    for (let p = 0; p < petals; p++) { const a = (p / petals) * 6.283 + fx * 9; t.stroke(x + Math.cos(a) * r * 0.25 * k, y + Math.sin(a) * r * 0.25 * k, Math.cos(a) * r * 0.62 * k, Math.sin(a) * r * 0.62 * k, 1.5 * k, r * 0.36 * k, dark, petal, 0.6, 0.8, true); }
    t.stroke(x, y, 0.1, 0, r * 0.27 * k, r * 0.27 * k, heart, heart, 1, 1, true);
  }
  return t;
};
const STONE_A = hex(0xa39c92), STONE_B = hex(0x77716a), BAS_A = hex(0x5b585b), BAS_B = hex(0x343236);
const basaltTop = (t: Tile, u: number, v: number, i: number): number => { const c = t.cells(u, v, 4, 4, 0, 0.55), e = edge(c.e, 0.14), g = t.fbm(u, v, 14, 3, 5); t.set(i, mul3(mix3(BAS_B, BAS_A, clamp(c.id * 0.7 + g * 0.45 - 0.1)), 0.5 + 0.5 * e), e * 0.6 + c.id * 0.35 + g * 0.16, 0.72 - g * 0.15); return c.e; };
const TNT_FONT: Record<string, string[]> = { T: ['11111', '11111', '00100', '00100', '00100', '00100', '00100'], N: ['10001', '11001', '11101', '10111', '10011', '10001', '10001'] };

const RECIPES: Record<LayerName, (t: Tile) => number | void> = {
  stone: (t) => { rock(t, STONE_A, STONE_B, 3, 0.08); return 2.4; },
  basalt_top: (t) => { t.each((u, v, i) => { basaltTop(t, u, v, i); }); return 2.6; },
  basalt_side: (t) => { t.each((u, v, i) => { const x = u * 4 + (t.noise(u, v, 4, 2, 2) - 0.5) * 0.12, c = Math.floor(mod(x, 4)), f = mod(x, 1), id = [0.2, 0.8, 0.45, 0.95][c], e = Math.min(edge(f, 0.11), edge(1 - f, 0.11)), yy = v * 2 + id * 1.7, br = Math.min(edge(mod(yy, 1), 0.05), edge(1 - mod(yy, 1), 0.05)), g = t.fbm(u, v, 12, 3, 6), facet = f < 0.38 ? 0.12 : f > 0.7 ? -0.08 : 0, k = Math.min(e, 0.35 + br * 0.65); t.set(i, mul3(mix3(BAS_B, BAS_A, clamp(id * 0.55 + g * 0.5 - 0.1 + facet)), 0.48 + 0.52 * k), k * 0.7 + id * 0.12 + g * 0.18 + Math.sin(f * 3.14) * 0.15, 0.72 - g * 0.15); }); return 2.6; },
  magma: (t) => { t.each((u, v, i) => { const wu = u + (t.fbm(u, v, 4, 3, 50) - 0.5) * 0.2, wv = v + (t.fbm(u, v, 4, 3, 60) - 0.5) * 0.2, c = t.cells(wu, wv, 3, 3, 8), e = c.e, id = c.id, f = t.cells(wu, wv, 7, 7, 15).e, g = t.fbm(u, v, 12, 3, 5), s = clamp(1 - e / 0.13) + clamp(1 - f / 0.09) * 0.45 * smooth(clamp(1 - e / 0.6)); t.set(i, mix3(mul3(mix3(BAS_B, BAS_A, id * 0.5 + g * 0.4), 0.8), hex(0x1c0d08), clamp(s)), edge(e, 0.2) * 0.8 + g * 0.2, 0.8); t.mask[i] = clamp(Math.pow(clamp(s), 1.4)); }); return 2.4; },
  dirt: (t) => { dirt(t); return 2.2; },
  grass_top: (t) => { grassTop(t); return 1.5; },
  grass_side: (t) => { grassSide(t); return 1.7; },
  sand: (t) => { t.each((u, v, i) => { const w = t.fbm(u, v, 3, 3, 4), r = 0.5 + 0.5 * Math.sin((v * 5 + u + w * 1.6) * 6.283), g = t.noise(u, v, 64, 64, 2), g2 = t.noise(u, v, 32, 32, 3); t.set(i, mul3(mix3(hex(0xd9b87c), hex(0xf7e3b2), r * 0.6 + w * 0.4), 0.9 + g * 0.12 + (g2 > 0.93 ? -0.14 : 0)), r * 0.42 + g * 0.12, 0.92); t.mask[i] = 0; }); return 1.3; },
  gravel: (t) => { t.each((u, v, i) => { const c = t.cells(u, v, 7, 7, 1), e = edge(c.e, 0.35), id = c.id; t.set(i, mul3(mix3(mix3(hex(0x5c5753), hex(0xa79f96), id), hex(0x8a6c55), id > 0.8 ? 0.6 : 0), (0.4 + 0.6 * e) * (0.9 + c.y * 0.25)), e * 0.8 + id * 0.2, 0.85); }); return 2.4; },
  snow: (t) => { t.each((u, v, i) => snowPx(t, u, v, i)); return 1; },
  snow_side: (t) => { dirt(t); overhang(t, (u) => 0.3 + 0.14 * t.noise(u, 0, 4, 1, 42) + 0.05 * t.noise(u, 0, 11, 1, 43), (d, u, v, i) => { snowPx(t, u, v, i, 0.5 + 0.25 * Math.sqrt(1 - d)); if (d > 0.72) t.blend(i, hex(0x9fbfe0), (d - 0.72) * 2); }); return 1.9; },
  ice: (t) => { t.each((u, v, i) => { const wu = u + (t.fbm(u, v, 3, 2, 5) - 0.5) * 0.3, c = t.cells(wu, v, 2, 2, 3), l = clamp(1 - c.e / 0.045), c2 = t.cells(u, wu, 5, 5, 6), l2 = clamp(1 - c2.e / 0.03) * 0.4, g = t.fbm(u, v, 3, 4, 8); t.set(i, mix3(mix3(hex(0x5fb2de), hex(0xaee4f8), g), hex(0xf2fcff), clamp(l * 0.8 + l2)), g * 0.12 - l * 0.12, 0.08 + g * 0.14 + l * 0.3); t.mask[i] = 0; }); return 1.1; },
  obsidian: (t) => { t.each((u, v, i) => { const c = t.cells(u + (t.fbm(u, v, 3, 2, 5) - 0.5) * 0.25, v, 3, 3, 3), arc = 0.5 + 0.5 * Math.sin(c.d * 26 + c.id * 9), e = edge(c.e, 0.05), g = t.fbm(u, v, 4, 3, 8); t.set(i, mix3(mul3(mix3(hex(0x0b1116), hex(0x24414b), c.id * 0.55 + g * 0.35), 0.7 + arc * 0.3), hex(0x4f7f88), (1 - e) * 0.5), c.id * 0.4 + arc * 0.1 + c.x * (c.id - 0.5), 0.1 + g * 0.12); }); return 2; },
  bedrock: (t) => { rock(t, hex(0x4a474b), hex(0x1c1b1e), 4, 0.16); return 3; },
  log_side: (t) => { bark(t, hex(0x9a7048), hex(0x53361f)); return 2.6; },
  log_top: (t) => { rings(t, hex(0xe0b77c), hex(0xb98548), hex(0x6a4628)); return 1.2; },
  pine_log_side: (t) => { bark(t, hex(0x7d5a44), hex(0x3a261c), 5); return 2.8; },
  pine_log_top: (t) => { rings(t, hex(0xd2a06a), hex(0x9c6a3c), hex(0x4a3224)); return 1.2; },
  planks: (t) => { wood(t, hex(0xe6b574), hex(0xb27a40)); return 2; },
  planks_dark: (t) => { wood(t, hex(0x94673f), hex(0x5a3a24)); return 2; },
  leaves: (t) => { foliage(t, [hex(0x3f7a2c), hex(0x548f33), hex(0x72ab3e), hex(0x9cca54)], 110, 15, 5, false); return 1.6; },
  leaves_pine: (t) => { foliage(t, [hex(0x1c4c3a), hex(0x26644a), hex(0x347f5a), hex(0x529a6c)], 300, 13, 1.15, true); return 1.6; },
  leaves_cherry: (t) => { foliage(t, [hex(0xcf6288), hex(0xe67c9f), hex(0xf598b5), hex(0xffbfd1)], 140, 11, 4.6, false); return 1.4; },
  cobble: (t) => { t.each((u, v, i) => { const c = t.cells(u, v, 4, 4, 1, 0.75), e = edge(c.e, 0.3), g = t.fbm(u, v, 14, 3, 3); t.set(i, mul3(mix3(STONE_B, STONE_A, clamp(c.id * 0.8 + g * 0.4 - 0.1)), (0.36 + 0.64 * e) * (0.95 + c.y * 0.22)), e * 0.95 + g * 0.16, 0.84); }); return 2.5; },
  stone_bricks: (t) => { bricks(t, hex(0xb3aba0), hex(0x857d73), hex(0x57514b), 4, 2, 1); return 2.4; },
  mossy_bricks: (t) => { bricks(t, hex(0xaaa497), hex(0x7f786e), hex(0x4d4f3e), 4, 2, 1.3); t.each((u, v, i) => { const m = smooth(clamp((t.fbm(u, v, 4, 4, 33) - 0.47) * 6)); if (m > 0) { t.blend(i, mul3(mix3(GRASS[0], GRASS[2], t.fbm(u, v, 20, 2, 35)), 0.95), m * 0.92); t.h[i] += m * 0.25; } }); return 2.2; },
  basalt_bricks: (t) => { bricks(t, hex(0x66626a), hex(0x423f45), hex(0x201e22), 2, 2, 0.6); t.each((u, v, i) => { const y = mod(v * 2, 1), x = mod(u * 2 + (Math.floor(v * 2) & 1) * 0.5, 1), d = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)); if (d < 0.3 && d > 0.24) { for (let m = 0; m < 3; m++) t.c[i * 3 + m] *= 0.62; t.h[i] -= 0.35; } }); return 2.3; },
  glass: (t) => { t.each((u, v, i) => { const d = Math.min(u, v, 1 - u, 1 - v), f = d < 0.055, s = Math.abs(mod(u + v, 1) - 0.42), s2 = Math.abs(mod(u + v, 1) - 0.56), g = clamp(1 - s / 0.05) * 0.5 + clamp(1 - s2 / 0.018) * 0.4; t.set(i, f ? mul3(hex(0xeef8fb), 0.86 + 0.14 * edge(d, 0.03)) : hex(0xd8f3fb), f ? 0.7 * Math.min(1, (0.055 - d) * 40) : 0, 0.06); t.a[i] = f ? 0.92 : 0.1 + g * 0.5; }); return 1; },
  gold_ore: (t) => { rock(t, STONE_A, STONE_B, 3, 0.08); for (let k = 0; k < 11; k++) { const a = t.rng.range(0, 6.28), r = t.rng.range(0.1, 0.4) * t.n, x = t.n / 2 + Math.cos(a) * r, y = t.n / 2 + Math.sin(a) * r, s = t.rng.range(2.6, 5.4) * t.n / 64; blot(t, x, y, s, s * t.rng.range(0.6, 0.95), mix3(hex(0xffc22e), hex(0xffe27a), t.rng.next()), 0.75, 1, 0.24); } return 2.4; },
  crystal_ore: (t) => { t.each((u, v, i) => { basaltTop(t, u, v, i); }); shards(t, 9, 0.32); return 2.4; },
  gold_block: (t) => { t.each((u, v, i) => { const d = Math.min(u, v, 1 - u, 1 - v), e = edge(d, 0.05), inn = d > 0.12 && d < 0.17, g = t.fbm(u, v, 5, 4, 3); t.set(i, mul3(mix3(hex(0xe09a1c), hex(0xffd858), clamp(0.35 + g * 0.5 + (u + v) * 0.12)), (0.7 + 0.3 * e) * (inn ? 0.72 : 1)), e * 0.7 - (inn ? 0.35 : 0) + g * 0.06, 0.2 + g * 0.14); t.mask[i] = 1; }); return 1.7; },
  crystal: (t) => { t.each((u, v, i) => { const wu = u + v * 0.35, c = t.cells(mod(wu, 1), v, 3, 2, 3, 0.9), e = edge(c.e, 0.06), f = clamp(0.5 + c.x * (c.id - 0.5) * 2.4 + c.y * 0.5); t.set(i, mix3(mix3(hex(0x129a92), hex(0x6cf5e2), f), hex(0xe6fffb), (1 - e) * 0.75), f * 0.8 + c.id * 0.3, 0.1); t.mask[i] = 0.32 + f * 0.4 + (1 - e) * 0.4; }); return 2; },
  wool_white: (t) => { knit(t, hex(0xf6f1e7)); return 1.8; }, wool_red: (t) => { knit(t, hex(0xe03c2e)); return 1.8; }, wool_orange: (t) => { knit(t, hex(0xf8902a)); return 1.8; },
  wool_yellow: (t) => { knit(t, hex(0xffd640)); return 1.8; }, wool_green: (t) => { knit(t, hex(0x66b040)); return 1.8; }, wool_teal: (t) => { knit(t, hex(0x24bdad)); return 1.8; },
  wool_blue: (t) => { knit(t, hex(0x3f82dd)); return 1.8; }, wool_black: (t) => { knit(t, hex(0x44434a)); return 1.8; },
  tnt_side: (t) => {
    t.each((u, v, i) => { const x = u * 4, f = x - Math.floor(x), r = Math.sin(f * Math.PI), cap = v < 0.06 || v > 0.94, g = t.noise(u, v, 32, 32, 2); t.set(i, mul3(cap ? hex(0xf0dcb8) : hex(0xe23b28), 0.45 + 0.6 * r + g * 0.06), r * 1.1, 0.6); if (v > 0.32 && v < 0.68) { const e = Math.min(edge(v - 0.32, 0.03), edge(0.68 - v, 0.03)); t.set(i, mul3(hex(0xf6ecd6), 0.78 + 0.22 * e + g * 0.05), 1.15 + e * 0.1, 0.85); } });
    'TNT'.split('').forEach((c, k) => TNT_FONT[c].forEach((row, y) => row.split('').forEach((b, x) => { if (b === '1') { const s = t.n / 64 * 3, X = Math.round((k * 6 + x) * s + 5.5 * t.n / 64), Y = Math.round(t.n * 0.5 + (3 - y) * s - s / 2); for (let q = 0; q < s; q++) for (let p = 0; p < s; p++) t.set(mod(X + p, t.n) + (Y + q) * t.n, hex(0x2a2422), 1.1, 0.8); } })));
    return 1.3;
  },
  tnt_top: (t) => { t.each((u, v, i) => { const x = mod(u * 4, 1) - 0.5, y = mod(v * 4, 1) - 0.5, d = Math.hypot(x, y), e = edge(0.46 - d, 0.08); t.set(i, d < 0.46 ? (d < 0.1 ? hex(0x2a2422) : mul3(hex(0xf0dcb8), 0.75 + 0.25 * e)) : hex(0x7a1c12), e, 0.8); const c = Math.hypot(u - 0.5, v - 0.5); if (c < 0.17) t.set(i, c < 0.06 ? hex(0xffd36a) : mul3(hex(0x4a4038), 1.1 - c * 3), 1.3 - c, 0.6); t.mask[i] = 0; }); return 1.8; },
  sponge: (t) => { t.each((u, v, i) => { const g = t.fbm(u, v, 6, 3, 2); t.set(i, mul3(mix3(hex(0xe2ae2e), hex(0xffe26c), g), 0.95), 0.6 + g * 0.2, 1); const c = t.cells(u, v, 5, 5, 4), r = 0.16 + c.id * 0.2; if (c.d < r) { const k = Math.sqrt(1 - (c.d / r) ** 2); t.set(i, mul3(hex(0xb07a18), 1 - k * 0.55), 0.6 - k * 0.7, 1); } const c2 = t.cells(u, v, 11, 11, 9); if (c2.d < 0.2) { t.blend(i, hex(0xa8741a), 0.7); t.h[i] -= 0.2; } }); return 2.3; },
  torch: (t) => { t.each((u, v, i) => { const hot = clamp((v - 0.52) * 9); t.set(i, mix3(mul3(hex(0x8a5c34), 0.7 + t.noise(u, v, 24, 8, 1) * 0.5), hex(0xffcf6a), hot), 0.3, 0.8); t.mask[i] = hot; }); return 1; },
  ladder: (t) => { t.a.fill(0); t.each((u, v, i) => { const rail = Math.abs(Math.abs(u - 0.5) - 0.36), y = mod(v * 4, 1), rung = Math.abs(y - 0.5) / 4, g = t.noise(u, v, 8, 40, 1); if (rail < 0.065) { t.set(i, mul3(mix3(hex(0x8f6136), hex(0xd09a5c), g), 0.6 + 0.45 * (1 - rail / 0.065)), 0.8, 0.8); t.a[i] = 1; } else if (rung < 0.045 && Math.abs(u - 0.5) < 0.43) { t.set(i, mul3(mix3(hex(0x9a6a3c), hex(0xe0ac6a), t.noise(u, v, 40, 8, 2)), 0.6 + 0.45 * (1 - rung / 0.045)), 0.6, 0.8); t.a[i] = 1; } else t.set(i, hex(0x7a522e), 0, 0.8); }); return 1.6; },
  ash: (t) => { t.each((u, v, i) => { const g = t.fbm(u, v, 4, 4), s = t.noise(u, v, 48, 48, 4); t.set(i, mul3(mix3(hex(0x7a7470), hex(0xc4beb6), g), 0.9 + s * 0.16), g * 0.7 + s * 0.12, 1); if (s > 0.94) t.set(i, hex(0x3a3634), 0.4, 1); }); return 1.6; },
  scorched: (t) => { t.each((u, v, i) => { const wu = u + (t.fbm(u, v, 5, 3, 50) - 0.5) * 0.18, c = t.cells(wu, v, 4, 4, 2), e = c.e, id = c.id, g = t.fbm(u, v, 12, 3, 5); t.set(i, mul3(mix3(hex(0x2a2524), hex(0x574943), clamp(id * 0.7 + g * 0.5 - 0.15)), 0.5 + 0.5 * edge(e, 0.14)), edge(e, 0.16) * 0.7 + g * 0.3, 0.9); t.mask[i] = clamp(1 - e / 0.075) * smooth(clamp(t.fbm(u, v, 3, 2, 80) * 3 - 1.5)); }); return 2.4; },
  charred: (t) => { t.each((u, v, i) => { const c = t.cells(u, v, 5, 7, 2, 0.5), e = c.e, id = c.id, g = t.fbm(u, v, 12, 3, 5), s = clamp(1 - e / 0.17); t.set(i, mul3(mix3(hex(0x1a1514), hex(0x3a312d), id * 0.6 + g * 0.4), 1 - s * 0.5), edge(e, 0.25) * 0.9, 0.9); t.mask[i] = s * (0.45 + 0.55 * t.fbm(u, v, 3, 2, 80)); }); return 2.4; },
  water: (t) => { t.each((u, v, i) => { const g = t.fbm(u, v, 4, 4); t.set(i, mix3(hex(0x1c7f98), hex(0x45c4c8), g), g, 0.05); t.a[i] = 0.72; }); return 1; },
  roof: (t) => { t.each((u, v, i) => { const y = (1 - v) * 4, r = Math.floor(y), fy = y - r, x = u * 4 + (r & 1) * 0.5, c = Math.floor(x), fx = x - c - 0.5, lim = 0.62 + Math.sqrt(Math.max(0, 0.25 - fx * fx)) * 0.72, id = t.noise(mod(c, 4) / 4, r / 4, 4, 4, 9 + r), g = t.fbm(u, v, 12, 3, 3); const inTile = fy < lim, k = inTile ? fy / lim : 0; t.set(i, inTile ? mul3(mix3(hex(0xb5482a), hex(0xe0764a), clamp(id * 0.8 + g * 0.3)), (0.72 + 0.34 * k) * (1 - Math.pow(Math.abs(fx) * 2, 6) * 0.4)) : mul3(hex(0x8a3520), 0.62 + g * 0.2), inTile ? 0.3 + k * 0.6 : 0.1, 0.72); }); return 2.2; },
  lantern: (t) => { t.each((u, v, i) => { const d = Math.min(u, v, 1 - u, 1 - v), bar = d < 0.1 || Math.abs(u - 0.5) < 0.035 || Math.abs(v - 0.5) < 0.035, c = Math.hypot(u - 0.5, v - 0.5); t.set(i, bar ? mul3(hex(0x6a4a30), 0.75 + t.noise(u, v, 24, 24, 1) * 0.4) : mix3(hex(0xfff0b8), hex(0xffb648), smooth(c * 1.7)), bar ? 0.8 : 0.1, bar ? 0.6 : 0.3); t.mask[i] = bar ? 0 : 0.75 - c * 0.5; }); return 1.8; },
  lantern_top: (t) => { t.each((u, v, i) => { const d = Math.min(u, v, 1 - u, 1 - v), r = d < 0.1 ? 0 : 1; t.set(i, mul3(hex(0x6a4a30), 0.65 + (r ? d : 0.35) + t.noise(u, v, 24, 24, 1) * 0.25), d < 0.1 ? 0.8 : 0.5 + d * 0.6, 0.6); }); return 1.8; },
  gift_side: (t) => { t.each((u, v, i) => { const rb = Math.abs(u - 0.5), st = mod(u * 4 + v * 4, 1) < 0.3, g = t.noise(u, v, 32, 32, 1); t.set(i, rb < 0.11 ? mul3(hex(0xffd766), 0.8 + 0.25 * (1 - rb / 0.11)) : mul3(st ? hex(0xf0ece2) : hex(0xd8322c), 0.92 + g * 0.1), rb < 0.11 ? 0.6 : 0.2, 0.42); }); return 1.4; },
  gift_top: (t) => { t.each((u, v, i) => { const x = Math.abs(u - 0.5), y = Math.abs(v - 0.5), st = mod(u * 4 + v * 4, 1) < 0.3, rb = Math.min(x, y), bow = Math.hypot(x - 0.16, y * 1.7) < 0.15 || Math.hypot(x, y) < 0.08; t.set(i, bow ? mul3(hex(0xffe48a), 0.85 + 0.3 * smooth(1 - y * 5)) : rb < 0.11 ? mul3(hex(0xffd766), 0.8 + 0.25 * (1 - rb / 0.11)) : st ? hex(0xf0ece2) : hex(0xd8322c), bow ? 1 : rb < 0.11 ? 0.6 : 0.2, 0.42); }); return 1.5; },
  tall_grass: (t) => { plant(t); blades(t, 24, 0.28, 0.78, GRASS[0], GRASS[3], 0.4, 1.35); return 1; },
  fern: (t) => { plant(t); const n = t.n, k = n / 64; for (let f = 0; f < 7; f++) { const s = (f - 3) / 3, len = n * (0.86 - Math.abs(s) * 0.3), steps = 12; for (let q = 0; q < steps; q++) { const p = q / steps, x = n * 0.5 + s * n * 0.42 * p * (0.6 + 0.5 * p), y = len * p * (1 - 0.16 * p * Math.abs(s)), l = (1 - p) * 8 * k + 1.5 * k; for (const d of [-1, 1]) t.stroke(x, y, d * l, l * 0.4, 1.4 * k, 0.5 * k, hex(0x2f7a3a), mix3(hex(0x5cb052), hex(0x9fdc70), p), 0.3 + p * 0.3, 0.7, true); } } return 1; },
  flower_red: (t) => { flower(t, hex(0xff5a3c), hex(0xc22318), hex(0x2c1a14), 5); return 1; },
  flower_yellow: (t) => { flower(t, hex(0xffe14a), hex(0xf2a516), hex(0xa85a12), 7); return 1; },
  flower_blue: (t) => { flower(t, hex(0x86c4ff), hex(0x3a74d8), hex(0xfff0a8), 6); return 1; },
  mushroom: (t) => { plant(t); const n = t.n, k = n / 64; for (const [x, h, r] of [[0.5, 0.5, 13], [0.25, 0.3, 8], [0.76, 0.24, 8.5]]) { t.stroke(x * n, 0, 0.5, h * n, 2.7 * k, 2 * k, hex(0xd8d2c4), hex(0xf6f1e6), 0.4, 0.5, true); for (let q = 0; q < 7; q++) { const f = q / 6, w = r * k * Math.sqrt(1 - f * f * 0.92); t.stroke(x * n - w, h * n + f * r * 0.8 * k, w * 2, 0, 1.2 * k, 1.2 * k, mix3(hex(0x18a89c), hex(0x74f4e2), f), mix3(hex(0x0f8c88), hex(0x4be0d0), f), 0.7, 0.7, true); } for (let q = 0; q < 3; q++) t.stroke(x * n + (q - 1) * r * 0.5 * k, h * n + (q === 1 ? 0.5 : 0.25) * r * k, 0.1, 0, 1.4 * k, 1.4 * k, hex(0xeafffb), hex(0xeafffb), 1, 1, true); } return 1; },
  sprout_snow: (t) => { plant(t); blades(t, 11, 0.25, 0.6, hex(0x3f7a5c), hex(0xeef8ff)); return 1; },
  plaster: (t) => { t.each((u, v, i) => { const g = t.fbm(u, v, 4, 4, 1), s = t.fbm(u, v, 18, 2, 3), c = clamp(1 - t.cells(u, v, 2, 2, 5).e / 0.02) * (g > 0.55 ? 0.5 : 0); t.set(i, mul3(mix3(hex(0xe2d0ae), hex(0xfbf2dd), clamp(g * 1.3 - 0.1)), 0.94 + s * 0.08 - c * 0.3), g * 0.3 + s * 0.2 - c * 0.3, 0.95); }); return 1.3; },
  target: (t) => { t.each((u, v, i) => { const d = Math.hypot(u - 0.5, v - 0.5), k = Math.floor(d * 10), g = t.noise(u, v, 30, 30, 2); t.set(i, mul3(d > 0.49 ? hex(0xc99b62) : k % 2 === 0 ? hex(0xe03c2e) : hex(0xf6f1e7), 0.88 + g * 0.16), g * 0.3, 0.95); }); return 1; },
};
/** Pointed crystals growing out of the tile. */
function shards(t: Tile, count: number, spread: number): void {
  const n = t.n, k = n / 64;
  for (let s = 0; s < count; s++) {
    const x = n * (0.5 + t.rng.range(-spread, spread)), y = n * (0.5 + t.rng.range(-spread, spread)), a = t.rng.range(0, 6.28), L = t.rng.range(5, 11) * k, W = t.rng.range(2, 3.6) * k, ca = Math.cos(a), sa = Math.sin(a), R = Math.ceil(L);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const X = Math.floor(x) + i, Y = Math.floor(y) + j, px = X + 0.5 - x, py = Y + 0.5 - y, l = (px * ca + py * sa) / L, w = (py * ca - px * sa) / W, lim = l > 0.5 ? (1 - l) * 2 : 1; if (l < -0.8 || l > 1 || Math.abs(w) > lim) continue; const q = mod(X, n) + mod(Y, n) * n, lit = w > 0 ? 1 : 0.55; t.set(q, mul3(mix3(hex(0x1db0a6), hex(0xa8fff2), clamp(l * 0.5 + 0.5)), lit), 0.8 + (1 - Math.abs(w)) * 0.3, 0.08); t.mask[q] = 0.35 + 0.5 * lit; }
  }
}

/** Paint layers `from`..`to` (exclusive). Returns albedo and normal arrays, size*size*4 bytes per layer. */
export function paintLayers(size: number, from: number, to: number): { albedo: Uint8Array; normal: Uint8Array } {
  const bytes = size * size * 4, albedo = new Uint8Array(bytes * (to - from)), normal = new Uint8Array(albedo.length);
  for (let l = from; l < to; l++) { const t = new Tile(size, LAYERS[l]), s = RECIPES[LAYERS[l]](t) ?? 1; t.out(albedo, normal, bytes * (l - from), s); }
  return { albedo, normal };
}

/** Tileable helper noise for lava, water and wind: fbm, crust edges, fine grain, large slow shapes. */
export function paintNoise(size: number): Uint8Array {
  const t = new Tile(size, 'noise'), o = new Uint8Array(size * size * 4);
  t.each((u, v, i) => {
    const wu = u + (t.fbm(u, v, 4, 3, 7) - 0.5) * 0.16, wv = v + (t.fbm(u, v, 4, 3, 8) - 0.5) * 0.16;
    const c = t.cells(wu, wv, 6, 6, 1, 0.95), e1 = c.e, e2 = t.cells(wu, wv, 14, 14, 5, 0.95).e;
    o[i * 4] = clamp((t.fbm(u, v, 4, 5, 1) - 0.5) * 1.7 + 0.5) * 255; o[i * 4 + 1] = clamp(Math.min(e1 * 1.5, 0.35 + e2 * 0.9)) * 255; o[i * 4 + 2] = t.fbm(u, v, 24, 3, 11) * 255; o[i * 4 + 3] = clamp((t.fbm(u, v, 2, 3, 21) - 0.5) * 2 + 0.5) * 255;
  });
  return o;
}
