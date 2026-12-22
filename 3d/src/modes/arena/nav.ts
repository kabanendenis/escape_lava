// What the bots know about the floor: a grid of heights that is measured again all the time, a few rays per step.
// From it come "how far is the edge", "which way is safe" and a way round holes, jumps included.
import type { Physics } from '../../core/physics';
import { G } from '../../core/physics';
import type { Slab } from './slabs';

const DOWN = { x: 0, y: -1, z: 0 }, VOID = -999;
const NX = [1, 0, -1, 0, 1, 1, -1, -1], NZ = [0, 1, 0, -1, 1, -1, 1, -1];

export class Nav {
  readonly n: number; readonly y: Float32Array; readonly doomed: Uint8Array; readonly edge: Float32Array;
  private next = 0; private readonly from = { x: 0, y: 0, z: 0 };
  constructor(private readonly physics: Physics, readonly half: number, readonly cell = 1.2, private readonly roof = 9) {
    this.n = Math.ceil((half * 2) / cell); const k = this.n * this.n; this.y = new Float32Array(k).fill(VOID); this.doomed = new Uint8Array(k); this.edge = new Float32Array(k);
  }
  private ray(i: number): void {
    const n = this.n; this.from.x = ((i % n) + 0.5) * this.cell - this.half; this.from.z = (Math.floor(i / n) + 0.5) * this.cell - this.half; this.from.y = this.roof;
    const h = this.physics.cast(this.from, DOWN, this.roof + 5, G.WORLD);
    if (h && h.normal.y > 0.6 && h.point.y > -4) { this.y[i] = h.point.y; const s = h.tag?.data as Slab | undefined; this.doomed[i] = s?.state === 'doomed' ? 1 : 0; } else { this.y[i] = VOID; this.doomed[i] = 0; }
  }
  /** Whole grid at once: at the start of a round. */
  scan(): void { for (let i = 0; i < this.y.length; i++) this.ray(i); this.spread(); this.next = 0; }
  step(): void {
    const per = Math.ceil(this.y.length / 20);
    for (let k = 0; k < per && this.next < this.y.length; k++) this.ray(this.next++);
    if (this.next >= this.y.length) { this.next = 0; this.spread(); }
  }
  /** Distance to the nearest hole (two chamfer passes). Doomed floor counts as a hole. */
  private spread(): void {
    const n = this.n, e = this.edge, a = this.cell, b = this.cell * 1.414;
    for (let i = 0; i < e.length; i++) e[i] = this.y[i] === VOID || this.doomed[i] ? 0 : 99;
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const i = z * n + x; let v = e[i]; if (x === 0 || z === 0 || x === n - 1 || z === n - 1) v = Math.min(v, a * 0.5); if (x > 0) v = Math.min(v, e[i - 1] + a); if (z > 0) { v = Math.min(v, e[i - n] + a); if (x > 0) v = Math.min(v, e[i - n - 1] + b); if (x < n - 1) v = Math.min(v, e[i - n + 1] + b); } e[i] = v; }
    for (let z = n - 1; z >= 0; z--) for (let x = n - 1; x >= 0; x--) { const i = z * n + x; let v = e[i]; if (x < n - 1) v = Math.min(v, e[i + 1] + a); if (z < n - 1) { v = Math.min(v, e[i + n] + a); if (x < n - 1) v = Math.min(v, e[i + n + 1] + b); if (x > 0) v = Math.min(v, e[i + n - 1] + b); } e[i] = v; }
  }
  idx(x: number, z: number): number { const i = Math.floor((x + this.half) / this.cell), j = Math.floor((z + this.half) / this.cell); return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i; }
  /** Height of the floor, or -999. */
  floor(x: number, z: number): number { const i = this.idx(x, z); return i < 0 ? VOID : this.y[i]; }
  solid(x: number, z: number): boolean { const i = this.idx(x, z); return i >= 0 && this.y[i] !== VOID; }
  safe(x: number, z: number): boolean { const i = this.idx(x, z); return i >= 0 && this.y[i] !== VOID && !this.doomed[i]; }
  /** Units to the nearest hole. */
  room(x: number, z: number): number { const i = this.idx(x, z); return i < 0 ? 0 : this.edge[i]; }
  /** Unit direction toward the nearest hole; returns the distance. */
  toEdge(x: number, z: number, out: { x: number; z: number }): number {
    let bx = 0, bz = 0; const c = this.cell;
    for (let k = 0; k < 8; k++) { const w = this.room(x, z) - this.room(x + NX[k] * c * 1.5, z + NZ[k] * c * 1.5), l = Math.hypot(NX[k], NZ[k]); bx += (NX[k] / l) * w; bz += (NZ[k] / l) * w; }
    const l = Math.hypot(bx, bz); if (l < 1e-3) { out.x = 0; out.z = 0; } else { out.x = bx / l; out.z = bz / l; } return this.room(x, z);
  }
  /** Nearest good floor around a point (for climbing back and for choosing where to run). */
  nearest(x: number, z: number, minRoom: number, out: { x: number; y: number; z: number }, maxY = 99): boolean {
    let best = 1e9; const n = this.n;
    for (let i = 0; i < this.y.length; i++) {
      if (this.y[i] === VOID || this.doomed[i] || this.edge[i] < minRoom || this.y[i] > maxY) continue;
      const cx = ((i % n) + 0.5) * this.cell - this.half, cz = (Math.floor(i / n) + 0.5) * this.cell - this.half, d = (cx - x) ** 2 + (cz - z) ** 2; if (d < best) { best = d; out.x = cx; out.y = this.y[i]; out.z = cz; }
    }
    return best < 1e9;
  }
  /** Straight way without holes, high steps or walls? */
  clear(ax: number, az: number, bx: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, bz - az), k = Math.ceil(d / (this.cell * 0.8)); let y = this.floor(ax, az); if (y === VOID) return false;
    for (let i = 1; i <= k; i++) { const h = this.floor(ax + ((bx - ax) * i) / k, az + ((bz - az) * i) / k); if (h === VOID || h - y > 0.7) return false; y = h; }
    return true;
  }
  /** Length of the hole ahead in this direction, 0 = none, 99 = no landing within reach. */
  gap(x: number, z: number, dx: number, dz: number): number { let hole = -1; for (let d = 0.6; d < 13; d += 0.6) { const s = this.solid(x + dx * d, z + dz * d); if (!s && hole < 0) { if (d > 4) return 0; hole = d; } if (s && hole >= 0) return d - hole; } return hole < 0 ? 0 : 99; }

  // Way-finding: a cost field from the goal; holes can be crossed at a price, but not wide ones.
  private readonly queue = new Int32Array(40000);
  field(gx: number, gz: number, out: Float32Array): void {
    out.fill(1e9); const g = this.idx(gx, gz); if (g < 0) return; const n = this.n, q = this.queue; let head = 0, tail = 0; out[g] = 0; q[tail++] = g;
    while (head < tail && tail < q.length - 8) {
      const i = q[head++], x = i % n, z = (i - x) / n, c = out[i], yi = this.y[i];
      for (let k = 0; k < 8; k++) {
        const nx = x + NX[k], nz = z + NZ[k]; if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue; const j = nz * n + nx, yj = this.y[j];
        // Walking happens from j to i: up is hard, down is easy.
        let w = k < 4 ? 1 : 1.41; if (yj === VOID) w *= 3.2; else { if (yi !== VOID && yi - yj > 0.7) w += yi - yj > 4.4 ? 60 : 3; if (this.doomed[j]) w += 2; if (this.edge[j] < 1.6) w += 0.8; }
        if (c + w < out[j] - 0.01) { out[j] = c + w; q[tail++] = j; }
      }
    }
  }
  /** Down the field from here: unit direction. */
  follow(f: Float32Array, x: number, z: number, out: { x: number; z: number }): boolean {
    const i = this.idx(x, z); if (i < 0) return false; const n = this.n; let bx = 0, bz = 0, cx = i % n, cz = Math.floor(i / n), c = f[i];
    for (let s = 0; s < 3; s++) { let bk = -1, bv = c; for (let k = 0; k < 8; k++) { const nx = cx + NX[k], nz = cz + NZ[k]; if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue; const v = f[nz * n + nx]; if (v < bv) { bv = v; bk = k; } } if (bk < 0) break; cx += NX[bk]; cz += NZ[bk]; c = bv; bx = (cx + 0.5) * this.cell - this.half - x; bz = (cz + 0.5) * this.cell - this.half - z; }
    const l = Math.hypot(bx, bz); if (l < 0.01) return false; out.x = bx / l; out.z = bz / l; return true;
  }
}
