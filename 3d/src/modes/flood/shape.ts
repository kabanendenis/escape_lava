// A small toolkit for hand-shaped levels: a height field with terraces and strata, then stamps, paths, rivers and ore.
// Pure data in, a block array out, so that every level can also be built in a test.
import { Noise, type Dims, Grid } from '../../voxel/grid';
import { stamp, type StampName } from '../../voxel/stamps';
import { B, SOLID } from '../../voxel/blocks';
import { Rng, clamp, smooth } from '../../core/math';

export interface Look { top: number; soil: number; rock: number; deep: number; plants: number[]; tree: StampName; snowy?: boolean }
export const LOOKS = {
  meadow: { top: B.grass, soil: B.dirt, rock: B.stone, deep: B.basalt, plants: [B.tall_grass, B.tall_grass, B.tall_grass, B.flower_red, B.flower_yellow, B.flower_blue, B.fern], tree: 'oak' },
  winter: { top: B.snowy_dirt, soil: B.dirt, rock: B.stone, deep: B.basalt, plants: [B.sprout_snow], tree: 'pine', snowy: true },
  ash: { top: B.basalt, soil: B.basalt, rock: B.basalt, deep: B.basalt, plants: [B.mushroom], tree: 'pine' },
  desert: { top: B.sand, soil: B.sand, rock: B.stone, deep: B.basalt, plants: [B.tall_grass], tree: 'oak' },
  cherry: { top: B.grass, soil: B.dirt, rock: B.stone, deep: B.basalt, plants: [B.tall_grass, B.tall_grass, B.flower_red, B.flower_yellow], tree: 'cherry' },
} satisfies Record<string, Look>;

export class Land {
  readonly grid: Grid; readonly rng: Rng; readonly noise: Noise; readonly look: Look; readonly h: Float32Array;
  /** Columns that belong to a building or a path: no trees or plants there. */
  readonly taken: Uint8Array;
  /** Lava that is there from the start; made on first use. */
  lava: Uint8Array | undefined;
  /** What a player has built, in a saved world. */
  placed: Uint8Array | undefined;
  constructor(readonly dims: Dims, readonly seed: number, look: Look) {
    this.grid = new Grid(dims); this.rng = new Rng(seed); this.noise = new Noise(seed); this.look = look; this.h = new Float32Array(dims.w * dims.d); this.taken = new Uint8Array(dims.w * dims.d);
  }
  get(x: number, y: number, z: number): number { return this.grid.get(Math.round(x), Math.round(y), Math.round(z)); }
  set(x: number, y: number, z: number, id: number): void { this.grid.set(Math.round(x), Math.round(y), Math.round(z), id); }
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number): void { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, z, id); }

  /** Raise the land. f gives the wanted height; steep places show rock. The last solid block of a column is at y = height - 1. */
  terrain(f: (x: number, z: number) => number): this {
    const { w, d, h } = this.dims, { h: H, look: L, noise } = this;
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) H[x + z * w] = clamp(Math.round(f(x, z)), 1, h - 12);
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
      const t = H[x + z * w], low = Math.min(H[Math.max(0, x - 1) + z * w], H[Math.min(w - 1, x + 1) + z * w], H[x + Math.max(0, z - 1) * w], H[x + Math.min(d - 1, z + 1) * w]), cliff = t - low > 3, soil = cliff ? 0 : 2 + Math.floor((noise.n2(x * 0.13, z * 0.13) + 1) * 1.2);
      for (let y = 0; y < t; y++) {
        const strata = noise.n2(x * 0.035 + 40, y * 0.34 + z * 0.028), n = noise.n2(x * 0.11 + y * 0.1, z * 0.11 - y * 0.13);
        this.grid.set(x, y, z, y === 0 ? B.bedrock : y === t - 1 ? L.top : y >= t - 1 - soil ? L.soil : y < 6 + n * 3 ? L.deep : strata > 0.34 ? L.deep : n > 0.62 ? B.gravel : L.rock);
      }
    }
    return this;
  }
  pour(x: number, y: number, z: number): void { this.lava ??= new Uint8Array(this.grid.blocks.length); if (this.grid.inside(x, y, z) && !SOLID[this.grid.get(x, y, z)]) this.lava[this.grid.index(x, y, z)] = 240; }
  /** Height of the first free layer over the highest solid block. */
  top(x: number, z: number): number { const X = Math.round(x), Z = Math.round(z); for (let y = this.dims.h - 1; y >= 0; y--) if (SOLID[this.grid.get(X, y, Z)]) return y + 1; return 0; }
  mark(x: number, z: number, r: number): void { const { w, d } = this.dims; for (let Z = Math.max(0, Math.floor(z - r)); Z <= Math.min(d - 1, z + r); Z++) for (let X = Math.max(0, Math.floor(x - r)); X <= Math.min(w - 1, x + r); X++) this.taken[X + Z * w] = 1; }
  /** Level ground around a point; the rim is blended by the terrain function, so use it for small pads. */
  pad(x: number, z: number, r: number, y: number, id = this.look.top): void {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { if (dx * dx + dz * dz > r * r + 1) continue; const X = x + dx, Z = z + dz; for (let k = y; k < this.dims.h; k++) this.set(X, k, Z, 0); for (let k = y - 2; k > 0 && !SOLID[this.get(X, k, Z)]; k--) this.set(X, k, Z, this.look.rock); this.set(X, y - 1, Z, id); this.set(X, y - 2, Z, this.look.soil); } this.mark(x, z, r + 1);
  }
  /** A walkable way: gravel or bricks that follow the ground, steps never higher than one block. Points are [x, z] or [x, z, y]. */
  path(points: readonly (readonly [number, number, number?])[], width: number, ids: readonly number[]): void {
    let last = points[0][2] ?? this.top(points[0][0], points[0][1]);
    for (let k = 1; k < points.length; k++) {
      const [ax, az] = points[k - 1], [bx, bz, by] = points[k], n = Math.ceil(Math.hypot(bx - ax, bz - az)), from = last, to = by;
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; let y = to !== undefined ? Math.round(from + (to - from) * t) : this.top(x, z); y = clamp(y, last - 1, last + 1); last = y;
        const r = width / 2; for (let dz = -Math.ceil(r); dz <= Math.ceil(r); dz++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
          if (dx * dx + dz * dz > r * r + 0.3) continue; const X = Math.round(x + dx), Z = Math.round(z + dz);
          for (let q = y; q < y + 5; q++) this.set(X, q, Z, 0); for (let q = y - 2; q > 0 && !SOLID[this.get(X, q, Z)]; q--) this.set(X, q, Z, this.look.soil === B.dirt ? B.dirt : this.look.rock); this.set(X, y - 1, Z, ids[Math.floor(this.rng.next() * ids.length)]); this.mark(X, Z, 0);
        }
      }
    }
  }
  /** Hollow out a round tunnel or cave between points [x, y, z, radius]. */
  tunnel(points: readonly (readonly [number, number, number, number])[], fill = 0): void {
    for (let k = 1; k < points.length; k++) {
      const [ax, ay, az, ar] = points[k - 1], [bx, by, bz, br] = points[k], n = Math.ceil(Math.hypot(bx - ax, by - ay, bz - az)) + 1;
      for (let i = 0; i <= n; i++) { const t = i / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t, r = ar + (br - ar) * t; this.ball(x, y, z, r, fill); }
    }
  }
  ball(x: number, y: number, z: number, r: number, id: number, rough = 0.35): void {
    const R = Math.ceil(r + rough); for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) { const X = Math.round(x + dx), Y = Math.round(y + dy), Z = Math.round(z + dz); if (Y < 1) continue; if (Math.hypot(X - x, (Y - y) * 1.08, Z - z) < r + this.noise.n3(X * 0.23, Y * 0.23, Z * 0.23) * rough * 2) this.set(X, Y, Z, id); }
  }
  stamp(name: StampName, x: number, y: number, z: number, seed = 1): void { stamp(this.grid, name, Math.round(x), Math.round(y), Math.round(z), seed, !!this.look.snowy); }
  /** A house with its door on +z; the point is the middle of the house. Clears the way in front of the door. */
  house(x: number, z: number, seed = 1): number { const y = this.top(x, z + 5); this.stamp('house', x - 4, y, z - 4, seed); for (let dx = -1; dx <= 1; dx++) for (let k = 0; k < 4; k++) for (let dz = 5; dz < 8; dz++) this.set(x + dx, y + k, z + dz, 0); this.mark(x, z, 8); return y; }
  /** Small wooden hut, 5 by 5, burns in no time. Returns the height of its floor. */
  hut(x: number, z: number, wool: number, y = this.top(x, z)): number {
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { for (let k = 0; k < 9; k++) this.set(x + dx, y + k, z + dz, 0); if (Math.abs(dx) < 3 && Math.abs(dz) < 3) for (let k = y - 1; k > 0 && !SOLID[this.get(x + dx, k, z + dz)]; k--) this.set(x + dx, k, z + dz, B.cobble); }
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const ex = Math.abs(dx) === 2, ez = Math.abs(dz) === 2; this.set(x + dx, y - 1, z + dz, ex || ez ? B.cobble : B.planks);
      if (ex || ez) for (let k = 0; k < 4; k++) this.set(x + dx, y + k, z + dz, ex && ez ? B.log : k === 3 ? B.planks_dark : B.planks);
    }
    for (let k = 0; k < 3; k++) this.set(x, y + k, z + 2, 0); this.set(x - 2, y + 1, z, B.glass); this.set(x + 2, y + 1, z, B.glass); this.set(x, y + 1, z - 2, B.glass);
    for (let i = 0; i <= 3; i++) for (let dz = -3; dz <= 3; dz++) { this.set(x - 3 + i, y + 4 + i, z + dz, wool); this.set(x + 3 - i, y + 4 + i, z + dz, wool); if (Math.abs(dz) === 2) for (let q = -3 + i + 1; q < 3 - i; q++) this.set(x + q, y + 4 + i, z + dz, B.planks); }
    this.set(x + 1, y, z - 1, B.gift); this.set(x - 1, y + 2, z + 3, B.torch_nz); this.mark(x, z, 5); return y;
  }
  /** Trees and plants on free ground. */
  dress(trees: number, plants: number, minY = 0, tree: StampName = this.look.tree): void {
    const { w, d } = this.dims, { rng, look } = this;
    for (let k = 0; k < trees * 6 && trees > 0; k++) {
      const x = rng.int(5, w - 6), z = rng.int(5, d - 6), y = this.top(x, z); if (y < minY || y > this.dims.h - 18 || this.taken[x + z * w] || this.get(x, y - 1, z) !== look.top) continue;
      let flat = true; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.abs(this.top(x + a, z + b) - y) > 1 || this.taken[x + a * 2 + (z + b * 2) * w]) flat = false; if (!flat) continue;
      this.stamp(tree, x, y, z, rng.int(1, 9999)); this.mark(x, z, 3); if (--trees <= 0) break;
    }
    if (look.plants.length) for (let z = 1; z < d - 1; z++) for (let x = 1; x < w - 1; x++) { if (this.taken[x + z * w] || rng.next() > plants * (0.35 + smooth(this.noise.n2(x * 0.09, z * 0.09) + 0.5))) continue; const y = this.top(x, z); if (y >= minY && this.get(x, y - 1, z) === look.top && !this.get(x, y, z)) this.set(x, y, z, look.plants[Math.floor(rng.next() * look.plants.length)]); }
  }
  /** Veins of ore in solid rock. */
  ore(id: number, veins: number, size: number, y0: number, y1: number): void {
    const { rng } = this; for (let k = 0; k < veins; k++) { let x = rng.int(3, this.dims.w - 4), y = rng.int(y0, y1), z = rng.int(3, this.dims.d - 4); for (let i = 0; i < size; i++) { const b = this.get(x, y, z); if (b === B.stone || b === B.basalt || b === B.gravel) this.set(x, y, z, id); x += rng.int(-1, 1); y += rng.int(-1, 1); z += rng.int(-1, 1); } }
  }
  /** String of lanterns and coloured wool between two posts: the New Year has reached the valley too. */
  garland(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0)), c = [B.lantern, B.wool_red, B.wool_yellow, B.wool_teal]; for (let i = 0; i <= n; i++) { const t = i / n, y = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * Math.min(2, n * 0.12); if (i % 2 === 0) this.set(x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t, c[(i / 2) % 4]); }
  }
  /** New Year tree: a pine with lanterns, presents around it. */
  newYearTree(x: number, y: number, z: number): void {
    for (let i = 0; i < 8; i++) this.set(x, y + i, z, B.pine_log);
    for (let i = 2; i <= 9; i++) { const r = [0, 0, 3, 2, 3, 2, 2, 1, 1, 0][i]; for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (Math.abs(dx) + Math.abs(dz) <= r + (r > 2 ? 1 : 0) && (dx || dz || i > 7)) this.set(x + dx, y + i, z + dz, B.leaves_pine); if (r > 1) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) this.set(x + a, y + i, z + b, i % 4 === 0 ? B.lantern : i % 3 === 0 ? B.wool_red : B.wool_yellow); }
    this.set(x, y + 10, z, B.crystal); this.mark(x, z, 5);
  }
}
/** Soft step from a to b while x goes from x0 to x1. */
export const ramp = (x: number, x0: number, x1: number, a: number, b: number): number => a + (b - a) * smooth((x - x0) / (x1 - x0));
/** Distance from a polyline, and how far along it (0..1). */
export function along(points: readonly (readonly [number, number])[], x: number, z: number, out: { d: number; t: number } = { d: 0, t: 0 }): { d: number; t: number } {
  out.d = Infinity; const n = points.length - 1;
  for (let k = 0; k < n; k++) { const [ax, az] = points[k], [bx, bz] = points[k + 1], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < out.d) { out.d = d; out.t = (k + t) / n; } }
  return out;
}
