// Queries against blocks. No allocation: results are written into objects the caller owns or a shared one.
import { SOLID, SHAPES, SHAPE, isLadder } from './blocks';
import type { Grid } from './grid';

export interface MoveResult { x: number; y: number; z: number; hitX: boolean; hitY: boolean; hitZ: boolean; grounded: boolean; /** Height climbed by stepping up. */ stepped: number; /** Block under the feet, 0 when in the air. */ ground: number }
export const newMoveResult = (): MoveResult => ({ x: 0, y: 0, z: 0, hitX: false, hitY: false, hitZ: false, grounded: false, stepped: 0, ground: 0 });
export interface Vec { x: number; y: number; z: number }

const EPS = 1e-4;

/** Outside the world on the sides is a wall, above is air. */
export function solidAt(g: Grid, x: number, y: number, z: number): boolean {
  if (y < 0) return true; if (y >= g.h) return false;
  if (x < 0 || z < 0 || x >= g.w || z >= g.d) return true;
  return SOLID[g.blocks[x + z * g.w + y * g.sy]] === 1;
}
/** Does the box centred at p touch a solid block? */
export function boxBlocked(g: Grid, x: number, y: number, z: number, hx: number, hy: number, hz: number): boolean {
  const x0 = Math.floor(x - hx + EPS), x1 = Math.floor(x + hx - EPS), y0 = Math.floor(y - hy + EPS), y1 = Math.floor(y + hy - EPS), z0 = Math.floor(z - hz + EPS), z1 = Math.floor(z + hz - EPS);
  for (let Y = y0; Y <= y1; Y++) for (let Z = z0; Z <= z1; Z++) for (let X = x0; X <= x1; X++) if (solidAt(g, X, Y, Z)) return true;
  return false;
}

const p = [0, 0, 0], h = [0, 0, 0], c = [0, 0, 0];
/** Move along one axis up to the first solid block; returns the distance actually moved. Works for any speed. */
function sweep(g: Grid, axis: 0 | 1 | 2, d: number): number {
  if (d === 0) return 0;
  const a = (axis + 1) % 3, b = (axis + 2) % 3, s = d > 0 ? 1 : -1;
  const a0 = Math.floor(p[a] - h[a] + EPS), a1 = Math.floor(p[a] + h[a] - EPS), b0 = Math.floor(p[b] - h[b] + EPS), b1 = Math.floor(p[b] + h[b] - EPS);
  const edge = p[axis] + s * h[axis], first = s > 0 ? Math.floor(edge - EPS) + 1 : Math.ceil(edge + EPS) - 2, last = Math.floor(edge + d + (s > 0 ? -EPS : EPS));
  for (let k = first; s > 0 ? k <= last : k >= last; k += s) {
    c[axis] = k;
    for (let i = a0; i <= a1; i++) for (let j = b0; j <= b1; j++) {
      c[a] = i; c[b] = j;
      if (solidAt(g, c[0], c[1], c[2])) { const stop = s > 0 ? k - edge : k + 1 - edge; return s > 0 ? Math.max(0, stop) : Math.min(0, stop); }
    }
  }
  return d;
}

/**
 * Swept move of an axis-aligned box (centre `pos`, half size `half`) by `delta`. Tries to step up walls no higher than
 * `step` when it stands on the ground, and never tunnels, however large delta is.
 */
export function moveBox(g: Grid, pos: Vec, half: Vec, delta: Vec, step = 0, out: MoveResult = newMoveResult()): MoveResult {
  p[0] = pos.x; p[1] = pos.y; p[2] = pos.z; h[0] = half.x; h[1] = half.y; h[2] = half.z;
  out.hitX = out.hitY = out.hitZ = false; out.stepped = 0;
  const was = delta.y <= 0 && Math.abs(sweep(g, 1, -0.06)) < 0.05;
  let d = sweep(g, 1, delta.y); out.hitY = d !== delta.y; p[1] += d;
  const y0 = p[1], x0 = p[0], z0 = p[2];
  // The longer way first: it slides better along corners.
  const order: (0 | 2)[] = Math.abs(delta.x) >= Math.abs(delta.z) ? XZ : ZX;
  for (let o = 0; o < 2; o++) { const ax = order[o], want = ax === 0 ? delta.x : delta.z; d = sweep(g, ax, want); p[ax] += d; if (d !== want) { if (ax === 0) out.hitX = true; else out.hitZ = true; } }
  if (step > 0 && (out.hitX || out.hitZ) && (was || (out.hitY && delta.y < 0))) {
    const nx = p[0], nz = p[2], ny = p[1], hx = out.hitX, hz = out.hitZ;
    p[0] = x0; p[2] = z0; p[1] = y0;
    const up = sweep(g, 1, step); p[1] += up; let bx = false, bz = false;
    for (let o = 0; o < 2; o++) { const ax = order[o], want = ax === 0 ? delta.x : delta.z; d = sweep(g, ax, want); p[ax] += d; if (d !== want) { if (ax === 0) bx = true; else bz = true; } }
    const down = sweep(g, 1, -up); p[1] += down;
    const gain = Math.abs(p[0] - x0) + Math.abs(p[2] - z0) - Math.abs(nx - x0) - Math.abs(nz - z0);
    if (gain > 1e-5 && p[1] - y0 > 1e-3) { out.hitX = bx; out.hitZ = bz; out.stepped = p[1] - y0; out.hitY = true; }
    else { p[0] = nx; p[1] = ny; p[2] = nz; out.hitX = hx; out.hitZ = hz; }
  }
  out.x = p[0]; out.y = p[1]; out.z = p[2];
  out.grounded = delta.y <= 0 && Math.abs(sweep(g, 1, -0.06)) < 0.05;
  out.ground = 0;
  if (out.grounded) { const fy = Math.floor(p[1] - h[1] - 0.05); out.ground = g.get(Math.floor(p[0]), fy, Math.floor(p[2])); if (!out.ground) for (let k = 0; k < 4 && !out.ground; k++) out.ground = g.get(Math.floor(p[0] + (k & 1 ? h[0] : -h[0]) * 0.98), fy, Math.floor(p[2] + (k & 2 ? h[2] : -h[2]) * 0.98)); }
  return out;
}
const XZ: (0 | 2)[] = [0, 2], ZX: (0 | 2)[] = [2, 0];

export interface RayHit {
  hit: boolean; id: number;
  /** The block that was hit. */
  x: number; y: number; z: number;
  /** Outward normal of the face; also the offset to the free block in front. */
  nx: number; ny: number; nz: number;
  /** Exact point and distance. */
  px: number; py: number; pz: number; t: number;
}
export const newRayHit = (): RayHit => ({ hit: false, id: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, px: 0, py: 0, pz: 0, t: 0 });

/** Exact grid walk (Amanatides–Woo). Plants, torches and ladders count when `pickAll` is on; water never does. */
export function raycast(g: Grid, o: Vec, dir: Vec, max: number, out: RayHit = newRayHit(), pickAll = true): RayHit {
  const L = Math.hypot(dir.x, dir.y, dir.z) || 1, dx = dir.x / L, dy = dir.y / L, dz = dir.z / L;
  let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z), t = 0;
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ix = dx !== 0 ? Math.abs(1 / dx) : Infinity, iy = dy !== 0 ? Math.abs(1 / dy) : Infinity, iz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tx = dx !== 0 ? (dx > 0 ? x + 1 - o.x : o.x - x) * ix : Infinity, ty = dy !== 0 ? (dy > 0 ? y + 1 - o.y : o.y - y) * iy : Infinity, tz = dz !== 0 ? (dz > 0 ? z + 1 - o.z : o.z - z) * iz : Infinity;
  let nx = 0, ny = 0, nz = 0;
  out.hit = false; out.id = 0;
  while (t <= max) {
    if (g.inside(x, y, z)) {
      const id = g.blocks[x + z * g.w + y * g.sy];
      if (id !== 0 && (SOLID[id] || (pickAll && SHAPES[id] !== SHAPE.water)) && (SOLID[id] || insideThin(id, o, dx, dy, dz, t, x, y, z))) {
        out.hit = true; out.id = id; out.x = x; out.y = y; out.z = z; out.nx = nx; out.ny = ny; out.nz = nz; out.t = t; out.px = o.x + dx * t; out.py = o.y + dy * t; out.pz = o.z + dz * t; return out;
      }
    } else if (y < 0 && dy <= 0) break;
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += ix; nx = -sx; ny = 0; nz = 0; } else if (ty < tz) { y += sy; t = ty; ty += iy; nx = 0; ny = -sy; nz = 0; } else { z += sz; t = tz; tz += iz; nx = 0; ny = 0; nz = -sz; }
  }
  out.t = max; out.px = o.x + dx * max; out.py = o.y + dy * max; out.pz = o.z + dz * max; out.nx = out.ny = out.nz = 0;
  return out;
}
/** Plants and torches are only picked when the ray passes close to their middle; ladders always. */
function insideThin(id: number, o: Vec, dx: number, dy: number, dz: number, t: number, x: number, y: number, z: number): boolean {
  if (isLadder(id)) return true;
  const k = Math.max(0, (x + 0.5 - o.x) * dx + (y + 0.4 - o.y) * dy + (z + 0.5 - o.z) * dz); if (k < t - 0.8) return false;
  const a = o.x + dx * k - x - 0.5, b = o.y + dy * k - y - 0.4, c = o.z + dz * k - z - 0.5;
  return a * a + c * c < 0.12 && Math.abs(b) < 0.5;
}
