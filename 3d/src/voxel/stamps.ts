// Ready-made builds that can be stamped into any block target: the world, or a bare Grid while generating.
import { B } from './blocks';
import { Rng } from '../core/math';

export interface BlockTarget { get(x: number, y: number, z: number): number; set(x: number, y: number, z: number, id: number): void }
export type StampName = 'oak' | 'bigOak' | 'pine' | 'cherry' | 'house' | 'tower' | 'ruins' | 'arch' | 'well' | 'shrine';

const soft = (t: BlockTarget, x: number, y: number, z: number, id: number): void => { const b = t.get(x, y, z); if (b === 0 || (b >= B.tall_grass && b <= B.sprout_snow)) t.set(x, y, z, id); };

function blob(t: BlockTarget, cx: number, cy: number, cz: number, r: number, ry: number, id: number, rng: Rng): void {
  const R = Math.ceil(r);
  for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    const d = (x * x + z * z) / (r * r) + (y * y) / (ry * ry);
    if (d < 1 && (d < 0.7 || rng.next() < 0.75)) soft(t, cx + x, cy + y, cz + z, id);
  }
}
function oak(t: BlockTarget, x: number, y: number, z: number, rng: Rng, leaf: number): void {
  const h = rng.int(4, 6);
  for (let i = 0; i < h; i++) t.set(x, y + i, z, B.log);
  blob(t, x, y + h, z, rng.range(2.3, 3.1), 2.2, leaf, rng);
  blob(t, x + rng.int(-1, 1), y + h + 1, z + rng.int(-1, 1), 1.9, 1.9, leaf, rng);
}
function bigOak(t: BlockTarget, x: number, y: number, z: number, rng: Rng, leaf: number): void {
  const h = rng.int(8, 10);
  for (let i = -1; i < h; i++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (i < h - 2 || (a === 0 && b === 0)) t.set(x + a, y + i, z + b, B.log);
  for (const [a, b] of [[-1, 0], [2, 1], [0, 2], [1, -1]]) if (rng.chance(0.7)) t.set(x + a, y, z + b, B.log);
  for (let k = 0; k < 5; k++) {
    const an = (k / 5) * Math.PI * 2 + rng.next(), l = rng.range(2.5, 4.2), by = y + h - rng.int(2, 4);
    const ex = Math.round(x + 0.5 + Math.cos(an) * l), ez = Math.round(z + 0.5 + Math.sin(an) * l);
    for (let i = 1; i <= 4; i++) t.set(Math.round(x + (ex - x) * i / 4), by + Math.floor(i / 2), Math.round(z + (ez - z) * i / 4), B.log);
    blob(t, ex, by + 3, ez, rng.range(2.4, 3.2), 2, leaf, rng);
  }
  blob(t, x, y + h + 1, z, 3.4, 2.6, leaf, rng);
}
function pine(t: BlockTarget, x: number, y: number, z: number, rng: Rng, snowy: boolean): void {
  const h = rng.int(8, 13);
  for (let i = 0; i < h; i++) t.set(x, y + i, z, B.pine_log);
  let r = 0.6;
  for (let i = h + 1; i >= 3; i--) {
    const R = Math.ceil(r);
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) if (dx * dx + dz * dz <= r * r + 0.4 && !(R > 1 && Math.abs(dx) === R && Math.abs(dz) === R)) {
      soft(t, x + dx, y + i, z + dz, B.leaves_pine);
      if (snowy && t.get(x + dx, y + i + 1, z + dz) === 0 && rng.chance(0.55)) t.set(x + dx, y + i + 1, z + dz, B.snow);
    }
    r = (h + 1 - i) % 3 === 2 ? Math.max(1, r - 0.9) : r + 0.75;
    if (r > 3.4) r = 2.2;
  }
}
/** Two floors, gabled roof, windows, porch with lanterns. Door on the +z side. */
function house(t: BlockTarget, x0: number, y: number, z0: number, rng: Rng): void {
  const W = 9, D = 8, H = 5, wall = rng.pick([B.plaster, B.plaster, B.planks]), dark = B.planks_dark;
  const at = (x: number, yy: number, z: number, id: number): void => t.set(x0 + x, y + yy, z0 + z, id);
  for (let z = -1; z <= D; z++) for (let x = -1; x <= W; x++) {
    for (let k = -1; k >= -5; k--) { const b = t.get(x0 + x, y + k, z0 + z); if (b !== 0 && b < B.tall_grass) break; at(x, k, z, B.cobble); }
    for (let k = 0; k < H + 7; k++) at(x, k, z, 0);
  }
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const ex = x === 0 || x === W - 1, ez = z === 0 || z === D - 1;
    at(x, -1, z, ex || ez ? B.stone_bricks : B.planks);
    if (!ex && !ez) continue;
    for (let k = 0; k < H; k++) at(x, k, z, ex && ez ? B.log : k === 0 ? B.stone_bricks : k === H - 1 ? dark : wall);
  }
  for (const x of [2, 6]) for (const k of [1, 2]) { at(x, k, 0, B.glass); at(x, k, D - 1, B.glass); }
  for (const z of [2, 5]) for (const k of [1, 2]) { at(0, k, z, B.glass); at(W - 1, k, z, B.glass); }
  for (const k of [0, 1, 2]) at(4, k, D - 1, 0);
  at(4, -1, D, B.stone_bricks); at(3, -1, D, B.stone_bricks); at(5, -1, D, B.stone_bricks);
  // Gable roof along x.
  for (let i = 0; i <= 4; i++) for (let x = -1; x <= W; x++) {
    at(x, H + i, -1 + i, B.roof); at(x, H + i, D - i, B.roof);
    if (x === 0 || x === W - 1) for (let z = i; z < D - i; z++) at(x, H + i, z, wall);
  }
  for (const x of [0, W - 1]) at(x, H + 1, D / 2, B.glass), at(x, H + 1, D / 2 - 1, B.glass);
  for (let k = 1; k < 9; k++) at(7, H - 1 + k, 1, k > 1 ? B.cobble : B.cobble);
  at(2, 0, 1, B.planks_dark); at(3, 0, 1, B.planks_dark); at(1, 0, 5, B.wool_red); at(1, 0, 6, B.wool_white); at(7, 0, 1, B.gift);
  at(4, H - 1, 3, dark); at(4, H - 2, 3, B.lantern);
  at(2, 2, D, B.torch_nz); at(6, 2, D, B.torch_nz);
}
/** Watchtower with a ladder inside. */
function tower(t: BlockTarget, x0: number, y: number, z0: number, rng: Rng): void {
  const H = 13;
  for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) {
    const d = Math.hypot(x, z), ring = d < 3.5 && d > 2.4;
    if (d < 3.5) for (let k = -1; k > -7; k--) { const b = t.get(x0 + x, y + k, z0 + z); if (b !== 0 && b < B.tall_grass) break; t.set(x0 + x, y + k, z0 + z, B.basalt_bricks); }
    for (let k = 0; k < H; k++) if (d < 3.5) t.set(x0 + x, y + k, z0 + z, ring ? (rng.chance(0.18) ? B.mossy_bricks : B.stone_bricks) : k === H - 1 && !(x === 2 && z === 0) ? B.planks : 0);
    if (ring && (x + z) % 2 === 0) t.set(x0 + x, y + H, z0 + z, B.stone_bricks);
  }
  for (const k of [0, 1, 2]) t.set(x0, y + k, z0 + 3, 0);
  for (const [a, b] of [[3, 0], [-3, 0], [0, -3]]) for (const k of [5, 6]) t.set(x0 + a, y + k, z0 + b, 0);
  for (let k = 0; k < H; k++) { t.set(x0 + 3, y + k, z0, B.stone_bricks); t.set(x0 + 2, y + k, z0, B.ladder_px); }
  t.set(x0, y + H, z0, B.lantern);
}
function ruins(t: BlockTarget, x0: number, y: number, z0: number, rng: Rng): void {
  const R = 8, brick = (): number => rng.pick([B.stone_bricks, B.stone_bricks, B.mossy_bricks, B.cobble]);
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    const d = Math.hypot(x, z);
    if (d > R + 0.3) continue;
    for (let k = -1; k > -6; k--) { const b = t.get(x0 + x, y + k, z0 + z); if (k < -1 && b !== 0 && b < B.tall_grass) break; if (k < -1 || rng.chance(0.75)) t.set(x0 + x, y + k, z0 + z, brick()); }
    for (let k = 0; k < 9; k++) t.set(x0 + x, y + k, z0 + z, 0);
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.39, x = Math.round(x0 + Math.cos(a) * 6.5), z = Math.round(z0 + Math.sin(a) * 6.5), h = k % 3 === 0 ? 7 : rng.int(2, 7);
    for (let i = 0; i < h; i++) t.set(x, y + i, z, i === 0 || i === 6 ? B.basalt_bricks : brick());
    if (h === 7) for (let i = 0; i < 6; i++) { const b = a + (i / 6) * 0.6; t.set(Math.round(x0 + Math.cos(b) * 6.5), y + 7, Math.round(z0 + Math.sin(b) * 6.5), brick()); }
  }
  for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) t.set(x0 + x, y, z0 + z, B.basalt_bricks);
  t.set(x0, y + 1, z0, B.crystal); t.set(x0, y + 2, z0, B.crystal);
}
function arch(t: BlockTarget, x0: number, y: number, z0: number, rng: Rng): void {
  for (let a = 0; a <= Math.PI + 0.01; a += 0.09) for (let w = 0; w < 2; w++) {
    const x = Math.round(x0 + Math.cos(a) * 5), yy = Math.round(y + Math.sin(a) * 6);
    if (rng.chance(0.94)) t.set(x, yy, z0 + w, rng.chance(0.3) ? B.mossy_bricks : B.stone_bricks);
  }
}
function well(t: BlockTarget, x0: number, y: number, z0: number): void {
  for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) for (let k = -3; k <= 0; k++) t.set(x0 + x, y + k, z0 + z, x || z ? B.cobble : k === -3 ? B.cobble : k === 0 ? 0 : B.water);
  for (const x of [-1, 1]) for (let k = 1; k < 3; k++) t.set(x0 + x, y + k, z0, B.log);
  for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) t.set(x0 + x, y + 3, z0 + z, B.roof);
}
function shrine(t: BlockTarget, x0: number, y: number, z0: number): void {
  for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) { t.set(x0 + x, y - 1, z0 + z, B.basalt_bricks); if (Math.abs(x) === 2 && Math.abs(z) === 2) for (let k = 0; k < 4; k++) t.set(x0 + x, y + k, z0 + z, k === 3 ? B.lantern : B.basalt_bricks); }
  t.set(x0, y, z0, B.gold_block); t.set(x0, y + 1, z0, B.crystal);
}

/** y is the first free layer above the ground. */
export function stamp(t: BlockTarget, name: StampName, x: number, y: number, z: number, seed = 1, snowy = false): void {
  const rng = new Rng(seed);
  switch (name) {
    case 'oak': return oak(t, x, y, z, rng, B.leaves);
    case 'cherry': return rng.chance(0.4) ? bigOak(t, x, y, z, rng, B.leaves_cherry) : oak(t, x, y, z, rng, B.leaves_cherry);
    case 'bigOak': return bigOak(t, x, y, z, rng, B.leaves);
    case 'pine': return pine(t, x, y, z, rng, snowy);
    case 'house': return house(t, x, y, z, rng);
    case 'tower': return tower(t, x, y, z, rng);
    case 'ruins': return ruins(t, x, y, z, rng);
    case 'arch': return arch(t, x, y, z, rng);
    case 'well': return well(t, x, y, z);
    case 'shrine': return shrine(t, x, y, z);
  }
}
