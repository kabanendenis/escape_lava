// Light field: sky light and three colours of block light, one byte each per block, spread by flood fill and stored in a
// 3D texture. Meshes do not contain light, so lava can flow and torches can be set without rebuilding any geometry.
// Pure: runs in the light worker and in tests. Works on bricks of 16³; an edit recomputes the bricks it can reach.
import { COOL, OPAQUE, PASSES, PASS, SHAPES, SHAPE, TORCH, WARM } from './blocks';
import type { Dims } from './grid';

export const BRICK = 16;
/** Light lost per block. 255 / 17 = reaches 15 blocks. */
const FALL = 17;
const LEVELS = 256;

export class LightField {
  readonly w: number; readonly h: number; readonly d: number; readonly sy: number;
  readonly bw: number; readonly bh: number; readonly bd: number;
  readonly blocks: Uint8Array; readonly lava: Uint8Array;
  /** sky, warm (lava, fire), cool (crystal), torch */
  readonly ch: [Uint8Array, Uint8Array, Uint8Array, Uint8Array];
  /** First y with open sky above, per column. */
  readonly skyTop: Uint8Array;
  /** Height below which the sun is hidden by land further towards it; 1/2 block units. */
  readonly sunTop: Uint8Array;
  readonly dirty: Uint8Array;
  dirtyCount = 0;
  private inSet: Uint8Array;
  private q: Int32Array[] = []; private qn = new Int32Array(LEVELS);

  constructor(dims: Dims, blocks: Uint8Array, lava: Uint8Array) {
    this.w = dims.w; this.h = dims.h; this.d = dims.d; this.sy = dims.w * dims.d; this.blocks = blocks; this.lava = lava;
    this.bw = Math.ceil(dims.w / BRICK); this.bh = Math.ceil(dims.h / BRICK); this.bd = Math.ceil(dims.d / BRICK);
    const n = blocks.length; this.ch = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
    this.skyTop = new Uint8Array(this.sy); this.sunTop = new Uint8Array(this.sy);
    this.dirty = new Uint8Array(this.bw * this.bh * this.bd); this.inSet = new Uint8Array(this.dirty.length);
    for (let i = 0; i < LEVELS; i++) this.q.push(new Int32Array(256));
    for (let i = 0; i < this.sy; i++) this.columnTop(i);
  }
  private columnTop(c: number): boolean {
    let y = this.h - 1; while (y >= 0) { const b = this.blocks[c + y * this.sy]; if (OPAQUE[b] || (PASSES[b] === PASS.cutout && SHAPES[b] === SHAPE.cube) || SHAPES[b] === SHAPE.water) break; y--; }
    const t = y + 1, was = this.skyTop[c]; this.skyTop[c] = t; return t !== was;
  }
  brick(i: number): number { const x = i % this.w, z = ((i / this.w) | 0) % this.d, y = (i / this.sy) | 0; return (x >> 4) + (z >> 4) * this.bw + (y >> 4) * this.bw * this.bd; }
  private mark(b: number): void { if (!this.dirty[b]) { this.dirty[b] = 1; this.dirtyCount++; } }

  setBlock(i: number, id: number): void {
    const was = this.blocks[i]; if (was === id) return; this.blocks[i] = id; if (OPAQUE[id] && this.lava[i]) this.lava[i] = 0;
    if (OPAQUE[was] === OPAQUE[id] && SHAPES[was] === SHAPES[id] && PASSES[was] === PASSES[id] && WARM[was] === WARM[id] && COOL[was] === COOL[id] && TORCH[was] === TORCH[id]) return;
    this.mark(this.brick(i));
    const c = i % this.sy, old = this.skyTop[c];
    if (this.columnTop(c)) { const lo = Math.min(old, this.skyTop[c]) >> 4, hi = Math.min(this.h - 1, Math.max(old, this.skyTop[c])) >> 4, b = this.brick(c); for (let y = lo; y <= hi; y++) this.mark(b + y * this.bw * this.bd); }
  }
  setLava(i: number, v: number): void { const was = this.lava[i]; this.lava[i] = v; if (!was !== !v) this.mark(this.brick(i)); }

  /**
   * Recompute up to `max` dirty bricks (nearest to the focus first) and everything they can light.
   * Returns the list of bricks whose light may have changed.
   */
  update(max: number, fx: number, fy: number, fz: number): number[] {
    const { bw, bh, bd, dirty, inSet } = this; if (!this.dirtyCount) return [];
    let pick: number[] = []; for (let b = 0; b < dirty.length; b++) if (dirty[b]) pick.push(b);
    if (pick.length > max) {
      const dist = (b: number): number => Math.hypot((b % bw) * 16 + 8 - fx, (((b / (bw * bd)) | 0) * 16 + 8 - fy) * 1.5, (((b / bw) | 0) % bd) * 16 + 8 - fz);
      pick = pick.sort((a, b) => dist(a) - dist(b)).slice(0, max);
    }
    inSet.fill(0); const set: number[] = [];
    for (const b of pick) {
      dirty[b] = 0; this.dirtyCount--; const x = b % bw, z = ((b / bw) | 0) % bd, y = (b / (bw * bd)) | 0;
      for (let Y = Math.max(0, y - 1); Y <= Math.min(bh - 1, y + 1); Y++) for (let Z = Math.max(0, z - 1); Z <= Math.min(bd - 1, z + 1); Z++) for (let X = Math.max(0, x - 1); X <= Math.min(bw - 1, x + 1); X++) { const k = X + Z * bw + Y * bw * bd; if (!inSet[k]) { inSet[k] = 1; set.push(k); } }
    }
    this.solve(set);
    return set;
  }
  all(): number[] { const s = Array.from(this.dirty, (_, i) => i); this.inSet.fill(1); this.dirty.fill(0); this.dirtyCount = 0; this.solve(s); return s; }

  private enq(i: number, v: number): void { const l = v; let a = this.q[l]; const n = this.qn[l]++; if (n >= a.length) { const b = new Int32Array(a.length * 2); b.set(a); this.q[l] = a = b; } a[n] = i; }

  private solve(set: number[]): void {
    const { w, d, h, sy, bw, bd, bh, blocks, lava, skyTop, inSet } = this;
    for (let c = 0; c < 4; c++) {
      const f = this.ch[c];
      for (const b of set) {
        const x0 = (b % bw) * 16, z0 = (((b / bw) | 0) % bd) * 16, y0 = ((b / (bw * bd)) | 0) * 16, x1 = Math.min(w, x0 + 16), z1 = Math.min(d, z0 + 16), y1 = Math.min(h, y0 + 16);
        for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0, i = x0 + z * w + y * sy; x < x1; x++, i++) {
          const id = blocks[i]; let v = 0;
          if (c === 0) {
            const col = x + z * w;
            if (y >= skyTop[col]) { v = 255; f[i] = v; if ((x > 0 && skyTop[col - 1] > y) || (x < w - 1 && skyTop[col + 1] > y) || (z > 0 && skyTop[col - w] > y) || (z < d - 1 && skyTop[col + w] > y) || y === skyTop[col]) this.enq(i, v); continue; }
          } else if (c === 1) v = lava[i] ? 255 : WARM[id]; else if (c === 2) v = COOL[id]; else v = TORCH[id];
          f[i] = v; if (v) this.enq(i, v);
        }
        // Light coming in from bricks that are not being recomputed.
        const nb = (dx: number, dy: number, dz: number): void => {
          const X = (b % bw) + dx, Z = (((b / bw) | 0) % bd) + dz, Y = ((b / (bw * bd)) | 0) + dy; if (X < 0 || Y < 0 || Z < 0 || X >= bw || Y >= bh || Z >= bd || inSet[X + Z * bw + Y * bw * bd]) return;
          const ax = dx ? (dx < 0 ? x0 - 1 : x1) : x0, bx = dx ? ax + 1 : x1, ay = dy ? (dy < 0 ? y0 - 1 : y1) : y0, by = dy ? ay + 1 : y1, az = dz ? (dz < 0 ? z0 - 1 : z1) : z0, bz = dz ? az + 1 : z1;
          for (let y = ay; y < by; y++) for (let z = az; z < bz; z++) for (let x = ax; x < bx; x++) { const i = x + z * w + y * sy; if (f[i] > FALL) this.enq(i, f[i]); }
        };
        nb(-1, 0, 0); nb(1, 0, 0); nb(0, -1, 0); nb(0, 1, 0); nb(0, 0, -1); nb(0, 0, 1);
      }
      // Brightest first: every block is settled the first time it is taken from the queue.
      for (let l = 255; l > FALL; l--) {
        for (let k = 0; k < this.qn[l]; k++) {
          const i = this.q[l][k]; if (f[i] !== l) continue;
          const x = i % w, z = ((i / w) | 0) % d;
          for (let s = 0; s < 6; s++) {
            if (s === 0 ? x === 0 : s === 1 ? x === w - 1 : s === 2 ? z === 0 : s === 3 ? z === d - 1 : s === 4 ? i < sy : i + sy >= blocks.length) continue;
            const j = s === 0 ? i - 1 : s === 1 ? i + 1 : s === 2 ? i - w : s === 3 ? i + w : s === 4 ? i - sy : i + sy, id = blocks[j];
            if (OPAQUE[id]) continue;
            const v = l - (id !== 0 && PASSES[id] === PASS.cutout && SHAPES[id] === SHAPE.cube ? 34 : SHAPES[id] === SHAPE.water ? 26 : FALL);
            if (v > f[j]) { f[j] = v; this.enq(j, v); }
          }
        }
        this.qn[l] = 0;
      }
      this.qn.fill(0);
    }
  }

  /** RGBA bytes of one brick for the 3D texture. Solid blocks get the dimmest open neighbour, so nothing leaks through walls. */
  pack(b: number, out: Uint8Array, at = 0): void {
    const { w, d, h, sy, bw, bd, blocks } = this, x0 = (b % bw) * 16, z0 = (((b / bw) | 0) % bd) * 16, y0 = ((b / (bw * bd)) | 0) * 16;
    let o = at;
    for (let y = y0; y < y0 + 16; y++) for (let z = z0; z < z0 + 16; z++) for (let x = x0; x < x0 + 16; x++, o += 4) {
      const i = x + z * w + y * sy, solid = OPAQUE[blocks[i]] === 1;
      const e = x > 0 && x < w - 1 && z > 0 && z < d - 1 && y > 0 && y < h - 1;
      for (let c = 0; c < 4; c++) {
        const f = this.ch[c]; let v = f[i];
        if (e) {
          if (solid) { if (c === 0 || !v) { let m = 256; for (let s = 0; s < 6; s++) { const j = s === 0 ? i - 1 : s === 1 ? i + 1 : s === 2 ? i - w : s === 3 ? i + w : s === 4 ? i - sy : i + sy; if (!OPAQUE[blocks[j]] && f[j] < m) m = f[j]; } v = m === 256 ? 0 : m; } }
          else if (v < 238 || c === 0) { // Round off the diamond shapes of the flood fill.
            let sum = v * 3, k = 3; for (let s = 0; s < 6; s++) { const j = s === 0 ? i - 1 : s === 1 ? i + 1 : s === 2 ? i - w : s === 3 ? i + w : s === 4 ? i - sy : i + sy; if (!OPAQUE[blocks[j]]) { sum += f[j]; k++; } } v = sum / k;
          }
        } else if (solid) v = c === 0 ? 255 : 0;
        out[o + c] = v;
      }
    }
  }

  /** Shadow line of the land for the far view: sun direction (towards the sun), y > 0. */
  sunShadow(sx: number, sy: number, sz: number): Uint8Array {
    const { w, d, skyTop, sunTop } = this, L = Math.hypot(sx, sz) || 1e-3, dx = sx / L, dz = sz / L, tan = sy / L, steps = Math.min(140, Math.ceil(96 / Math.max(0.15, tan)));
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
      let m = 0;
      for (let k = 1.5; k < steps; k += k < 12 ? 1 : 2) { const X = Math.round(x + dx * k), Z = Math.round(z + dz * k); if (X < 0 || Z < 0 || X >= w || Z >= d) break; const v = skyTop[X + Z * w] - k * tan; if (v > m) m = v; }
      sunTop[x + z * w] = Math.min(255, m * 2);
    }
    return sunTop;
  }
}
