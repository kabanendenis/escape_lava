// Plain block storage. Index = x + z*W + y*W*D, the same order as the 3D light texture (x, z, y).
export interface Dims { w: number; h: number; d: number }

export class Grid {
  readonly w: number; readonly h: number; readonly d: number;
  /** Index step of +1 in y. */
  readonly sy: number;
  readonly blocks: Uint8Array;
  constructor(dims: Dims, blocks?: Uint8Array) {
    this.w = dims.w; this.h = dims.h; this.d = dims.d; this.sy = dims.w * dims.d;
    this.blocks = blocks ?? new Uint8Array(this.w * this.h * this.d);
  }
  inside(x: number, y: number, z: number): boolean { return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d; }
  index(x: number, y: number, z: number): number { return x + z * this.w + y * this.sy; }
  /** Integer coordinates. Outside the world: bedrock below, air elsewhere. */
  get(x: number, y: number, z: number): number { return this.inside(x, y, z) ? this.blocks[x + z * this.w + y * this.sy] : y < 0 ? 1 : 0; }
  set(x: number, y: number, z: number, id: number): void { if (this.inside(x, y, z)) this.blocks[x + z * this.w + y * this.sy] = id; }
}

/** Seeded gradient noise, about -1..1. */
export class Noise {
  private p = new Uint8Array(512);
  constructor(seed: number) {
    let s = (seed >>> 0) || 1;
    const rnd = (): number => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const a = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    for (let i = 0; i < 512; i++) this.p[i] = a[i & 255];
  }
  n2(x: number, y: number): number {
    const p = this.p, X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, xi = X & 255, yi = Y & 255;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const g = (h: number, a: number, b: number): number => { switch (h & 7) { case 0: return a + b; case 1: return a - b; case 2: return b - a; case 3: return -a - b; case 4: return 1.4 * a; case 5: return -1.4 * a; case 6: return 1.4 * b; default: return -1.4 * b; } };
    const A = p[xi] + yi, C = p[xi + 1] + yi;
    const a = g(p[A], fx, fy), b = g(p[C], fx - 1, fy), c = g(p[A + 1], fx, fy - 1), d = g(p[C + 1], fx - 1, fy - 1);
    const l = a + (b - a) * u;
    return l + (c + (d - c) * u - l) * v;
  }
  n3(x: number, y: number, z: number): number {
    const p = this.p, X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z, xi = X & 255, yi = Y & 255, zi = Z & 255;
    const f = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10), u = f(fx), v = f(fy), w = f(fz);
    const g = (h: number, a: number, b: number, c: number): number => { const k = h & 15, q = k < 8 ? a : b, r = k < 4 ? b : k === 12 || k === 14 ? a : c; return ((k & 1) ? -q : q) + ((k & 2) ? -r : r); };
    const A = p[xi] + yi, AA = p[A] + zi, AB = p[A + 1] + zi, C = p[xi + 1] + yi, CA = p[C] + zi, CB = p[C + 1] + zi;
    const m = (a: number, b: number, t: number): number => a + (b - a) * t;
    return m(m(m(g(p[AA], fx, fy, fz), g(p[CA], fx - 1, fy, fz), u), m(g(p[AB], fx, fy - 1, fz), g(p[CB], fx - 1, fy - 1, fz), u), v),
      m(m(g(p[AA + 1], fx, fy, fz - 1), g(p[CA + 1], fx - 1, fy, fz - 1), u), m(g(p[AB + 1], fx, fy - 1, fz - 1), g(p[CB + 1], fx - 1, fy - 1, fz - 1), u), v), w);
  }
  fbm(x: number, y: number, oct: number): number { let a = 0.5, s = 0; for (let i = 0; i < oct; i++) { s += a * this.n2(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= 0.5; } return s; }
}
