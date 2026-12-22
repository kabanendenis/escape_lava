// Finding a way over blocks for everybody the computer moves. A* over cells where a two-block body can stand:
// walk, climb one block, jump two, drop four, hop over a one-block gap, use ladders; lava is never entered and its
// neighbours are avoided. One search looks at a bounded number of cells and allocates nothing.
import type { MoveIntent } from '../../core/types';
import type { VoxelMotor } from './motor';
import { SOLID, isLadder, type VoxelWorld } from '../../voxel';

const MAX = 7000, HASH = 32768;
const key = new Int32Array(HASH), slot = new Int32Array(HASH), stampOf = new Int32Array(HASH);
const cell = new Int32Array(MAX), g = new Float32Array(MAX), f = new Float32Array(MAX), from = new Int32Array(MAX), closed = new Uint8Array(MAX), heapAt = new Int32Array(MAX), heap = new Int32Array(MAX);
let gen = 0, nodes = 0, size = 0;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

function find(i: number): number { let h = Math.imul(i, 0x9e3779b1) >>> 17; for (; stampOf[h] === gen; h = (h + 1) & (HASH - 1)) if (key[h] === i) return slot[h]; if (nodes >= MAX) return -1; stampOf[h] = gen; key[h] = i; slot[h] = nodes; cell[nodes] = i; g[nodes] = Infinity; closed[nodes] = 0; heapAt[nodes] = -1; return nodes++; }
function up(k: number): void { const n = heap[k]; while (k > 0) { const p = (k - 1) >> 1; if (f[heap[p]] <= f[n]) break; heap[k] = heap[p]; heapAt[heap[k]] = k; k = p; } heap[k] = n; heapAt[n] = k; }
function pop(): number { const r = heap[0], l = heap[--size]; heapAt[r] = -1; if (size) { let k = 0; for (;;) { let c = k * 2 + 1; if (c >= size) break; if (c + 1 < size && f[heap[c + 1]] < f[heap[c]]) c++; if (f[heap[c]] >= f[l]) break; heap[k] = heap[c]; heapAt[heap[k]] = k; k = c; } heap[k] = l; heapAt[l] = k; } return r; }

/** Can a body stand with its feet in this cell? */
export function standable(w: VoxelWorld, x: number, y: number, z: number): boolean {
  const G = w.grid; if (y < 1 || !G.inside(x, y, z)) return false;
  return !SOLID[G.get(x, y, z)] && !SOLID[G.get(x, y + 1, z)] && (SOLID[G.get(x, y - 1, z)] === 1 || isLadder(G.get(x, y, z)) || isLadder(G.get(x, y - 1, z))) && !w.lavaAt(x, y, z) && !w.lavaAt(x, y - 1, z) && !w.lavaAt(x, y + 1, z);
}
/** The nearest cell to stand in at or around a point, or -1. Encoded as a grid index. */
export function footing(w: VoxelWorld, x: number, y: number, z: number, reach = 2): number {
  const X = Math.floor(x), Y = Math.floor(y + 0.05), Z = Math.floor(z);
  for (let r = 0; r <= reach; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; for (const dy of [0, 1, -1, 2, -2, -3, 3, -4]) if (standable(w, X + dx, Y + dy, Z + dz)) return w.grid.index(X + dx, Y + dy, Z + dz); }
  return -1;
}

export class Path {
  readonly cells: number[] = [];
  at = 0; /** The search reached the goal; otherwise the path leads to the closest place it saw. */ complete = false;
  get done(): boolean { return this.at >= this.cells.length; }

  /** `near` = being this close to the goal counts as there. */
  search(w: VoxelWorld, sx: number, sy: number, sz: number, tx: number, ty: number, tz: number, near = 1): boolean {
    this.cells.length = 0; this.at = 0; this.complete = false;
    const start = footing(w, sx, sy, sz, 1); if (start < 0) return false;
    const G = w.grid, { w: W, d: D, sy: SY } = G, B = G.blocks, solid = (i: number): boolean => i < B.length && SOLID[B[i]] === 1, lava = (i: number): boolean => i >= 0 && i < B.length && w.lava[i] > 0;
    const gx = Math.floor(tx), gy = Math.floor(ty + 0.05), gz = Math.floor(tz), h = (i: number): number => { const x = i % W, z = ((i / W) | 0) % D, y = (i / SY) | 0, a = Math.abs(x - gx), b = Math.abs(z - gz); return (Math.max(a, b) + Math.min(a, b) * 0.41 + Math.abs(y - gy) * 0.5) * 1.15; };
    gen++; nodes = 0; size = 0; const s = find(start); g[s] = 0; f[s] = h(start); from[s] = -1; heap[size++] = s; heapAt[s] = 0; let best = s, bestH = f[s], end = -1;
    while (size) {
      const n = pop(), i = cell[n]; closed[n] = 1; const x = i % W, z = ((i / W) | 0) % D, y = (i / SY) | 0, hh = h(i);
      if (hh < bestH) { bestH = hh; best = n; }
      if (Math.abs(x - gx) + Math.abs(z - gz) <= near && Math.abs(y - gy) <= Math.max(1, near)) { end = n; break; }
      const go = (j: number, cost: number): void => {
        const X = j % W, Z = ((j / W) | 0) % D, Y = (j / SY) | 0; if (lava(j) || lava(j - SY) || lava(j + SY)) return;
        for (let k = 0; k < 4; k++) if (w.lavaAt(X + DX[k], Y, Z + DZ[k]) || w.lavaAt(X + DX[k], Y - 1, Z + DZ[k])) { cost += 5; break; }
        const m = find(j); if (m < 0 || closed[m]) return; const c = g[n] + cost; if (c >= g[m]) return; g[m] = c; f[m] = c + h(j); from[m] = n; if (heapAt[m] < 0) { heap[size] = m; heapAt[m] = size; size++; } up(heapAt[m]);
      };
      const head2 = !solid(i + SY * 2), head3 = head2 && !solid(i + SY * 3), onLadder = isLadder(B[i]);
      if (onLadder || isLadder(B[i - SY] ?? 0)) { if (!solid(i + SY * 2) && !solid(i + SY) && (isLadder(B[i + SY]) || onLadder)) go(i + SY, 1.2); if (!solid(i - SY) && isLadder(B[i - SY])) go(i - SY, 0.8); }
      for (let k = 0; k < 8; k++) {
        const X = x + DX[k], Z = z + DZ[k]; if (X < 0 || Z < 0 || X >= W || Z >= D) continue; const j = i + DX[k] + DZ[k] * W, dia = k > 3, step = dia ? 1.41 : 1;
        if (dia) { const a = i + DX[k], b = i + DZ[k] * W; if (solid(a) || solid(a + SY) || solid(b) || solid(b + SY)) continue; }
        if (!solid(j) && !solid(j + SY)) { // level or down
          if (solid(j - SY) || isLadder(B[j])) { go(j, step); continue; }
          let q = j - SY, drop = 1; while (drop < 5 && q >= SY && !solid(q - SY)) { if (lava(q)) break; q -= SY; drop++; }
          if (drop < 5 && q >= SY && solid(q - SY) && !lava(q)) go(q, step + drop * 0.5);
          if (!dia && head2) { const t = j + DX[k] + DZ[k] * W, TX = X + DX[k], TZ = Z + DZ[k]; if (TX >= 0 && TZ >= 0 && TX < W && TZ < D && !solid(j + SY * 2) && !solid(t) && !solid(t + SY) && !solid(t + SY * 2) && solid(t - SY)) go(t, 4); }
        } else if (!dia && head2 && solid(j) && !solid(j + SY) && !solid(j + SY * 2)) go(j + SY, 1.5);
        else if (!dia && head3 && solid(j + SY) && !solid(j + SY * 2) && !solid(j + SY * 3)) go(j + SY * 2, 3.5);
      }
    }
    this.complete = end >= 0; if (end < 0) end = best; if (end === s) return this.complete;
    for (let n = end; n >= 0 && n !== s; n = from[n]) this.cells.push(cell[n]); this.cells.reverse(); return this.complete;
  }
}

/** Walks a motor along a path by writing its intent. Says 'stuck' when the world has changed and a new path is needed. */
export class Walker {
  readonly path = new Path(); private last = -1; private since = 0; private hop = 0; private best = 1e9;
  constructor(private readonly w: VoxelWorld, private readonly motor: VoxelMotor) {}
  seek(x: number, y: number, z: number, near = 1): boolean { const p = this.motor.pos; this.last = -1; return this.path.search(this.w, p.x, p.y, p.z, x, y, z, near); }
  stop(): void { this.path.cells.length = 0; this.path.at = 0; }
  drive(dt: number, out: MoveIntent, pace = 1): 'walk' | 'done' | 'stuck' {
    const P = this.path, m = this.motor, G = this.w.grid; out.x = out.z = 0; out.jump = false; out.jumpHeld = this.hop > 0; this.hop = Math.max(0, this.hop - dt);
    if (P.done) return 'done';
    const i = P.cells[P.at], x = (i % G.w) + 0.5, z = (((i / G.w) | 0) % G.d) + 0.5, y = (i / G.sy) | 0, dx = x - m.pos.x, dz = z - m.pos.z, d = Math.hypot(dx, dz), dy = y - m.pos.y;
    if (P.at !== this.last) { this.last = P.at; this.since = 0; this.best = 1e9; }
    if (d + Math.abs(dy) < this.best - 0.05) { this.best = d + Math.abs(dy); this.since = 0; } else this.since += dt;
    const lad = isLadder(this.w.get(m.pos.x, m.pos.y + 0.1, m.pos.z)) && d < 0.5;
    if (d < 0.38 && Math.abs(dy) < (lad ? 0.6 : 0.95)) { P.at++; return P.done ? 'done' : 'walk'; }
    if (!lad && (SOLID[G.blocks[i]] || !standable(this.w, i % G.w, y, ((i / G.w) | 0) % G.d))) return 'stuck';
    if (this.since > 1.1) { if (this.since > 2.2) return 'stuck'; if (m.grounded) { out.jump = out.jumpHeld = true; this.hop = 0.25; } }
    if (d > 1e-3) { const k = Math.min(1, d * 3) * pace; out.x = dx / d * k; out.z = dz / d * k; }
    if (lad && dy > 0) { out.jumpHeld = true; out.x *= 0.2; out.z *= 0.2; }
    else if (m.grounded && (dy > 1.3 && d < 1.7 || (Math.abs(dy) < 0.6 && d > 1.55 && this.gap(dx / d, dz / d)))) { out.jump = out.jumpHeld = true; this.hop = 0.3; }
    return 'walk';
  }
  private gap(dx: number, dz: number): boolean { const p = this.motor.pos; return !this.w.isSolid(p.x + dx * 0.6, p.y - 0.5, p.z + dz * 0.6); }
}
