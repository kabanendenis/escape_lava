// Seeded island generator. Pure: runs in the world worker and in tests.
import { B, FLOODABLE, SOLID } from './blocks';
import { newRayHit, raycast } from './physics';
import { Grid, Noise, type Dims } from './grid';
import { stamp } from './stamps';
import { Rng, clamp, hashString, smooth, invLerp } from '../core/math';

export type ThemeName = 'volcano' | 'winter' | 'cherry' | 'desert' | 'ashland';
export interface Theme {
  /** Height of the volcano above its base; 0 = no volcano. */
  peak: number;
  craterRadius: number;
  /** Everything above this height is snow. */
  snowLine: number;
  /** 0..1 */
  trees: number; pines: number; cherry: number; grass: number;
  /** Width of the beaches in blocks of height. */
  beach: number;
  /** How strongly the land is cut into terraces, 0..1. */
  terraces: number;
  /** 0..1, how many caves. */
  caves: number;
  /** Top block of the lowland and what lies under it. */
  ground: number; soil: number;
  /** Extra patches of glowing rock. */
  magma: number;
  buildings: boolean;
}
export const THEMES: Record<ThemeName, Theme> = {
  volcano: { peak: 90, craterRadius: 11, snowLine: 43, trees: 0.6, pines: 0.35, cherry: 0.35, grass: 0.5, beach: 2.6, terraces: 0.75, caves: 0.6, ground: B.grass, soil: B.dirt, magma: 0.5, buildings: true },
  winter: { peak: 74, craterRadius: 9, snowLine: 17, trees: 0.55, pines: 1, cherry: 0, grass: 0.25, beach: 1.6, terraces: 0.8, caves: 0.6, ground: B.snowy_dirt, soil: B.dirt, magma: 0.3, buildings: true },
  cherry: { peak: 62, craterRadius: 9, snowLine: 40, trees: 0.7, pines: 0.1, cherry: 1, grass: 0.8, beach: 2.4, terraces: 1, caves: 0.5, ground: B.grass, soil: B.dirt, magma: 0.2, buildings: true },
  desert: { peak: 66, craterRadius: 12, snowLine: 200, trees: 0.08, pines: 0, cherry: 0, grass: 0.08, beach: 5, terraces: 1, caves: 0.8, ground: B.sand, soil: B.sand, magma: 0.5, buildings: true },
  ashland: { peak: 80, craterRadius: 14, snowLine: 200, trees: 0.06, pines: 1, cherry: 0, grass: 0.05, beach: 1.2, terraces: 0.6, caves: 0.9, ground: B.scorched, soil: B.basalt, magma: 1, buildings: true },
};

export interface TerrainOptions extends Partial<Theme> { seed?: number; theme?: ThemeName; seaLevel?: number }
export interface Spot { x: number; y: number; z: number }
export interface TerrainResult {
  grid: Grid;
  /** Lava already lying in the crater and in deep caves, 0..240 per block. */
  lava: Uint8Array;
  spots: { spawn: Spot; crater: Spot; house: Spot; ruins: Spot; tower: Spot; cave: Spot; river: Spot[]; build: Spot[] };
}

export function generate(dims: Dims, o: TerrainOptions = {}): TerrainResult {
  const t: Theme = { ...THEMES[o.theme ?? 'volcano'], ...o };
  const seed = o.seed ?? 1, sea = o.seaLevel ?? 9, { w: W, h: H, d: D } = dims;
  const g = new Grid(dims), lava = new Uint8Array(g.blocks.length), rng = new Rng(hashString(`island${seed}`)), n = new Noise(rng.int(1, 1e9));
  const S = W / 192, cx = W / 2, cz = D / 2, R = Math.min(W, D) * 0.455;
  // The volcano stands behind the island's middle; low meadows and the start lie toward +x +z.
  const px = cx - 22 * S, pz = cz - 20 * S, vs = Math.min(1, (H - 12) / Math.max(1, t.peak)), peak = t.peak * vs;
  const heights = new Float32Array(W * D), river = new Float32Array(W * D), hmap = new Uint8Array(W * D), near = new Float32Array(W * D);
  const exit = 0.72 + rng.range(-0.25, 0.25), bend = rng.range(-1, 1);
  const cone = (d: number): number => peak * Math.exp(-Math.pow(d / (29 * Math.max(0.45, S)), 1.28));
  const cr = t.craterRadius * Math.max(0.5, S), rimY = sea + 7 + cone(cr), lakeY = Math.floor(rimY - 5), craterFloor = Math.floor(rimY - 13);

  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const i = x + z * W, wx = x + n.n2(x / 30, z / 30) * 9, wz = z + n.n2(x / 30 + 40, z / 30 - 11) * 9;
    const ang = Math.atan2(wz - cz, wx - cx), dist = Math.hypot(wx - cx, wz - cz);
    const shore = R * (0.93 + 0.16 * n.n2(Math.cos(ang) * 1.7 + 5, Math.sin(ang) * 1.7) + 0.06 * n.n2(x / 12, z / 12));
    const land = smooth(invLerp(shore, shore * 0.72, dist)), deep = smooth(invLerp(shore * 1.12, shore * 0.94, dist));
    let h = 2 + deep * (sea - 1.5) + land * (5.5 + 5 * n.fbm(x / 42 + 7, z / 42, 4));
    // Terraces: broad steps with steep faces.
    const p = n.fbm(x / 58 - 3, z / 58 + 20, 3) + 0.1 * n.n2(x / 9, z / 9) * 0.5, k = land * t.terraces;
    h += k * (8 * smooth(invLerp(0.02, 0.055, p)) + 7 * smooth(invLerp(0.17, 0.2, p)) + 7 * smooth(invLerp(0.3, 0.33, p)));
    // Level ground between short slopes: good for running and building.
    { const st = 3.5, f = h / st, fr = f - Math.floor(f); h += (st * (Math.floor(f) + smooth(clamp((fr - 0.36) / 0.28))) - h) * 0.85 * t.terraces * land; }
    if (peak > 0) {
      const vx = x - px + n.n2(x / 17, z / 17 + 3) * 4.5, vz = z - pz + n.n2(x / 17 + 9, z / 17) * 4.5, d = Math.hypot(vx, vz), a = Math.atan2(vz, vx);
      const ridge = (1 - Math.abs(n.n2(Math.cos(a) * 3.1 + 2, Math.sin(a) * 3.1))) * 2 - 1;
      const flank = smooth(invLerp(cr, cr + 14, d)) * smooth(invLerp(75 * S, 26 * S, d));
      const c = cone(Math.max(d, cr * 0.98));
      h = Math.max(h * (1 - 0.75 * smooth(c / 26)), 0) + c + (sea + 7) * 0.75 * smooth(c / 26) + ridge * 5.5 * flank;
      // Cut the slopes into rocky steps too.
      const st = 5; const f = h / st, fr = f - Math.floor(f); h = h + (st * (Math.floor(f) + smooth(clamp((fr - 0.3) / 0.4))) - h) * 0.55 * flank * t.terraces;
      if (d < cr + 3) { const rim = rimY + n.n2(x / 6, z / 6) * 1.8; h = d < cr ? craterFloor + (rim - craterFloor) * smooth(invLerp(cr * 0.72, cr, d)) : Math.max(h, rim - (d - cr) * 0.3); }
      // Lava river bed: from a notch in the rim down to the sea.
      const w2 = a - exit - Math.sin(d / 13 + bend) * (0.2 + bend * 0.06), lat = Math.abs(Math.atan2(Math.sin(w2), Math.cos(w2))) * Math.max(d, 4), half = 2.2 + d * 0.012;
      if (d > cr * 0.6 && lat < half + 2.5 && dist < shore) { const cut = smooth(invLerp(half + 2.5, half - 0.8, lat)); river[i] = cut; h -= cut * (d < cr + 5 ? 6.2 : 3.4); if (d < cr + 5) h = Math.max(h, lakeY - (1 - cut) * -2 + 0.2); }
      near[i] = d;
    } else near[i] = 1e3;
    heights[i] = clamp(h, 2, H - 14);
    hmap[i] = Math.floor(heights[i]);
  }

  // Caves: two crossing noise sheets make tunnels, a third makes halls. Sampled every 4 blocks and interpolated.
  const Q = 4, lw = Math.ceil(W / Q) + 2, lh = Math.ceil(Math.min(H, 72) / Q) + 2, ld = Math.ceil(D / Q) + 2;
  const la = new Float32Array(lw * lh * ld), lb = new Float32Array(la.length), lc = new Float32Array(la.length);
  for (let y = 0, i = 0; y < lh; y++) for (let z = 0; z < ld; z++) for (let x = 0; x < lw; x++, i++) {
    const X = x * Q, Y = y * Q, Z = z * Q;
    la[i] = n.n3(X / 25, Y / 17, Z / 25); lb[i] = n.n3(X / 25 + 31, Y / 17 + 7, Z / 25 - 13); lc[i] = n.n3(X / 31 - 8, Y / 15 + 50, Z / 31);
  }
  const tw = 0.055 + 0.05 * t.caves, hall = 0.62 - 0.14 * t.caves, blocks = g.blocks, sy = g.sy;
  const col = new Float32Array(3 * lh);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const i = x + z * W, top = hmap[i], h = heights[i], xf = (x % Q) / Q, zf = (z % Q) / Q, xi = Math.floor(x / Q), zi = Math.floor(z / Q);
    for (let y = 0; y < lh; y++) { // bilinear in x,z once per lattice row
      const o0 = xi + zi * lw + y * lw * ld, o1 = o0 + lw;
      for (let q = 0; q < 3; q++) { const a = q === 0 ? la : q === 1 ? lb : lc, u = a[o0] + (a[o0 + 1] - a[o0]) * xf, v = a[o1] + (a[o1 + 1] - a[o1]) * xf; col[y * 3 + q] = u + (v - u) * zf; }
    }
    const hx = hmap[x > 0 ? i - 1 : i], hX = hmap[x < W - 1 ? i + 1 : i], hz = hmap[z > 0 ? i - W : i], hZ = hmap[z < D - 1 ? i + W : i];
    const slope = Math.max(Math.abs(hx - hX), Math.abs(hz - hZ), top - Math.min(hx, hX, hz, hZ));
    const nn = n.n2(x / 11, z / 11), d = near[i], volcanic = d < cr + 7 + nn * 4 || river[i] > 0.3, hot = nn * 0.5 + n.n2(x / 5 + 60, z / 5) * 0.5;
    const snowy = top > t.snowLine + nn * 4 && d > cr + 4 + nn * 3, beach = h < sea + 1 + t.beach + nn * 0.8, rocky = slope >= 4 || (top > sea + 34 + nn * 6 && !snowy);
    const coreBasalt = d < 46 * S + nn * 8;
    for (let y = 0; y <= top; y++) {
      const depth = top - y, band = (y + Math.round(nn * 3)) % 11;
      let id: number = y === 0 || (y === 1 && hot > 0) ? B.bedrock : coreBasalt || band < 2 || y < 7 ? B.basalt : B.stone;
      if (y > 1) {
        if (volcanic && depth < 3) id = hot > 0.34 - 0.3 * t.magma && depth < 2 ? B.magma : B.basalt;
        else if (depth === 0) id = beach ? B.sand : snowy && slope < 9 ? (t.ground === B.snowy_dirt && !coreBasalt ? B.snowy_dirt : B.snow) : rocky ? id : hot > 0.42 && t.ground === B.grass ? B.gravel : t.ground;
        else if (depth < 4 && beach) id = B.sand;
        else if (depth < 3 && snowy && slope < 9) id = coreBasalt || t.ground !== B.snowy_dirt ? B.snow : B.dirt;
        else if (depth < 3 + (nn > 0 ? 1 : 0) && !rocky && !snowy) id = t.soil;
        else if (rocky && !volcanic && hot > 0.35) id = B.gravel === id ? id : B.cobble;
        // Carve.
        if (y > 2 && y < (lh - 2) * Q) {
          const yi = Math.floor(y / Q), f = (y % Q) / Q, a = col[yi * 3] + (col[yi * 3 + 3] - col[yi * 3]) * f, b = col[yi * 3 + 1] + (col[yi * 3 + 4] - col[yi * 3 + 1]) * f, c = col[yi * 3 + 2] + (col[yi * 3 + 5] - col[yi * 3 + 2]) * f;
          const cover = depth > 4 || (slope >= 3 && top > sea + 5), safe = top > sea + 3 && (d > cr + 9 || y < craterFloor - 5) && !(river[i] > 0 && depth < 7);
          if (safe && cover && ((Math.abs(a) < tw && Math.abs(b) < tw * 1.15) || c > hall - (y < 26 ? 0.06 : 0))) { if (y <= sea - 1) lava[i + y * sy] = 240; continue; }
        }
      }
      blocks[i + y * sy] = id;
    }
    if (peak > 0 && d < cr + 1.5) for (let y = top + 1; y < lakeY; y++) lava[i + y * sy] = 240;
  }

  // Ore veins and crystal clusters on cave walls.
  const interior = (x: number, y: number, z: number): boolean => { const b = g.get(x, y, z); return b === B.stone || b === B.basalt; };
  for (let y = 3; y < Math.min(H, 60); y++) for (let z = 2; z < D - 2; z++) for (let x = 2; x < W - 2; x++) {
    const i = x + z * W + y * sy; if (blocks[i] !== 0 || y >= hmap[x + z * W]) continue;
    const r = rng.next(); if (r > 0.05) continue;
    if (r < 0.013) { const id = rng.chance(y < 24 ? 0.5 : 0.8) ? B.gold_ore : B.crystal_ore; let ox = x + rng.int(-2, 2), oy = y + rng.int(-2, 2), oz = z + rng.int(-2, 2); for (let k = 0; k < 5; k++) { if (interior(ox, oy, oz)) g.set(ox, oy, oz, id); ox += rng.int(-1, 1); oy += rng.int(-1, 1); oz += rng.int(-1, 1); } }
    else if (r < 0.022 && y < 40 && interior(x, y - 1, z) && !lava[i]) { const hgt = rng.int(1, 3); for (let k = 0; k < hgt; k++) if (g.get(x, y + k, z) === 0) g.set(x, y + k, z, B.crystal); if (rng.chance(0.6) && g.get(x + 1, y, z) === 0 && interior(x + 1, y - 1, z)) g.set(x + 1, y, z, B.crystal); }
    else if (r < 0.03 && !lava[i] && interior(x, y - 1, z)) blocks[i] = B.mushroom;
    else if (r < 0.034 && y < 20 && interior(x, y - 1, z)) blocks[i - sy] = B.magma;
  }

  const groundAt = (x: number, z: number): number => { for (let y = H - 1; y > 0; y--) { const b = g.get(x, y, z); if (b !== 0 && !FLOODABLE[b]) return y + 1; } return 1; };
  /** Flattest dry place for a footprint of radius r nearest to (tx, tz). */
  const taken: { x: number; z: number; r: number }[] = [];
  const place = (tx: number, tz: number, r: number, reach: number, minY = sea + 3, maxY = 60): Spot => {
    let best = Infinity, bx = Math.round(tx), bz = Math.round(tz);
    for (let z = Math.max(r + 1, tz - reach) | 0; z < Math.min(D - r - 1, tz + reach); z += 2) for (let x = Math.max(r + 1, tx - reach) | 0; x < Math.min(W - r - 1, tx + reach); x += 2) {
      let lo = 99, hi = 0, bad = 0;
      for (let q = -r; q <= r; q += Math.max(1, r >> 1)) for (let s = -r; s <= r; s += Math.max(1, r >> 1)) { const i = x + q + (z + s) * W, h = hmap[i]; lo = Math.min(lo, h); hi = Math.max(hi, h); if (river[i] > 0) bad = 40; }
      if (lo < minY || hi > maxY) bad += 60;
      for (const k of taken) if (Math.hypot(k.x - x, k.z - z) < k.r + r + 2) bad += 80;
      const s = (hi - lo) * 3 + Math.hypot(x - tx, z - tz) * 0.12 + bad;
      if (s < best) { best = s; bx = x; bz = z; }
    }
    taken.push({ x: bx, z: bz, r });
    let sum = 0, c = 0; for (let q = -r; q <= r; q++) for (let s = -r; s <= r; s++) { sum += hmap[clamp(bx + q, 0, W - 1) + clamp(bz + s, 0, D - 1) * W]; c++; }
    return { x: bx, y: Math.round(sum / c) + 1, z: bz };
  };
  const rx = Math.cos(exit), rz = Math.sin(exit);
  const spawn = place(cx + 38 * S, cz + 48 * S, 3, 22 * S, sea + 1, sea + 12);
  const houseP = place(cx + 26 * S, cz + 24 * S, 6, 26 * S), ruinsP = place(cx + 40 * S, cz - 28 * S, 8, 26 * S), towerP = place(cx - 26 * S, cz + 42 * S, 4, 26 * S);
  const build = [place(cx + 8 * S, cz + 40 * S, 7, 20 * S), place(cx + 48 * S, cz + 4 * S, 7, 20 * S), place(cx + 5 * S, cz - 55 * S, 6, 24 * S)];
  const second = place(houseP.x + 14 * S, houseP.z + 6 * S, 6, 14 * S);
  if (t.buildings && S > 0.6) {
    stamp(g, 'house', houseP.x - 4, houseP.y, houseP.z - 4, seed * 7 + 1); stamp(g, 'house', second.x - 4, second.y, second.z - 4, seed * 7 + 2);
    stamp(g, 'ruins', ruinsP.x, ruinsP.y, ruinsP.z, seed + 3); stamp(g, 'tower', towerP.x, towerP.y, towerP.z, seed + 4);
    const wl = place(houseP.x + 7, houseP.z + 12, 1, 6); stamp(g, 'well', wl.x, groundAt(wl.x, wl.z), wl.z, 1);
    const ar = place(spawn.x - 8, spawn.z - 8, 5, 12 * S); stamp(g, 'arch', ar.x, ar.y - 1, ar.z, seed + 5);
    const sh = place(cx - 45 * S, cz + 8 * S, 3, 20 * S, sea + 3, 70); stamp(g, 'shrine', sh.x, sh.y, sh.z, 1);
  }
  // A pond in a hollow of the lowland; ice when it is cold.
  if (t.ground !== B.scorched) {
    const p = place(cx + 14 * S, cz + 14 * S, 5, 34 * S, sea + 4), py = p.y - 1;
    for (let z = -6; z <= 6; z++) for (let x = -7; x <= 7; x++) {
      const q = Math.hypot(x / 1.15, z) + n.n2((p.x + x) / 3, (p.z + z) / 3) * 1.1; if (q > 5.6) continue;
      const X = p.x + x, Z = p.z + z; for (let y = py; y < py + 5; y++) g.set(X, y + 1, Z, 0);
      const dep = q < 3 ? 3 : q < 4.6 ? 2 : 0;
      for (let k = 0; k <= dep; k++) g.set(X, py - k, Z, k === dep ? (dep ? B.sand : t.ground) : t.snowLine < 30 ? B.ice : B.water);
      if (dep && g.get(X, py - dep - 1, Z) === 0) g.set(X, py - dep - 1, Z, B.stone);
    }
    taken.push({ x: p.x, z: p.z, r: 6 });
  }

  // Trees on a jittered grid, denser inside woods; then grass and flowers.
  const isSoil = (b: number): boolean => b === B.grass || b === B.dirt || b === B.snowy_dirt || b === B.snow || (b === t.ground && b !== B.scorched);
  const free = (x: number, z: number, m: number): boolean => { for (const k of taken) if (Math.hypot(k.x - x, k.z - z) < k.r + m) return false; return true; };
  for (let gz = 4; gz < D - 5; gz += 5) for (let gx = 4; gx < W - 5; gx += 5) {
    const x = gx + rng.int(-2, 2), z = gz + rng.int(-2, 2), i = x + z * W, wood = n.n2(x / 26 + 90, z / 26), y = hmap[i] + 1, r = rng.next();
    if (river[i] > 0 || y < sea + 3 || r > t.trees * clamp(0.32 + wood * 1.6, 0.03, 1) || !free(x, z, 3)) continue;
    if (!isSoil(g.get(x, y - 1, z)) || g.get(x, y, z) !== 0 || y > H - 22) continue;
    const cold = y > t.snowLine - 6, grove = n.n2(x / 34 - 20, z / 34 + 4);
    if (cold || rng.next() < t.pines * clamp(0.5 + (y - sea - 14) / 20)) stamp(g, 'pine', x, y, z, rng.int(1, 1e9), y > t.snowLine - 8);
    else if (grove < -0.12 + 0.35 * (t.cherry - 0.35) * 2 && t.cherry > 0) stamp(g, 'cherry', x, y, z, rng.int(1, 1e9));
    else stamp(g, rng.chance(0.16) ? 'bigOak' : 'oak', x, y, z, rng.int(1, 1e9));
  }
  for (let z = 1; z < D - 1; z++) for (let x = 1; x < W - 1; x++) {
    const i = x + z * W, y = hmap[i] + 1, b = blocks[i + (y - 1) * sy]; if (blocks[i + y * sy] !== 0 || lava[i + y * sy]) continue;
    const m = n.n2(x / 8 + 200, z / 8), r = rng.next();
    if (b === B.grass) { if (r < t.grass * clamp(0.3 + m)) blocks[i + y * sy] = r < 0.03 ? (m > 0.3 ? B.flower_red : B.flower_yellow) : r < 0.045 ? B.flower_blue : r < 0.09 ? B.fern : B.tall_grass; }
    else if ((b === B.snowy_dirt || b === B.snow) && r < 0.05 * t.grass) blocks[i + y * sy] = B.sprout_snow;
  }

  // A good look-out in a cave: the spot from which most lava can be seen.
  let cave: Spot = { x: Math.round(px), y: 12, z: Math.round(pz) }, bestCave = -1; const hit = newRayHit(), eye = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };
  for (let k = 0; k < 9000; k++) {
    const x = rng.int(12, W - 13), z = rng.int(12, D - 13), y = rng.int(sea, sea + 9);
    if (g.get(x, y, z) !== 0 || g.get(x, y + 1, z) !== 0 || g.get(x, y + 2, z) !== 0 || !SOLID[g.get(x, y - 1, z)] || y > hmap[x + z * W] - 5) continue;
    let s = 0; eye.x = x + 0.5; eye.y = y + 2; eye.z = z + 0.5;
    for (let q = 0; q < 40; q++) {
      const a = q * 2.4, e = -0.55 + (q % 5) * 0.2; dir.x = Math.cos(a) * Math.cos(e); dir.y = Math.sin(e); dir.z = Math.sin(a) * Math.cos(e); raycast(g, eye, dir, 34, hit); s += Math.min(hit.t, 20) * 0.05;
      for (let r = 2; r < hit.t; r++) if (lava[g.index(Math.floor(eye.x + dir.x * r), Math.floor(eye.y + dir.y * r), Math.floor(eye.z + dir.z * r))]) { s += r > 4 ? 3 : 1; break; }
      if (hit.id === B.crystal) s += 0.7;
    }
    if (s > bestCave) { bestCave = s; cave = { x, y, z }; }
  }
  const riverPts: Spot[] = [];
  for (let d = cr + 2; d < 90 * S; d += 4) { const a = exit + Math.sin(d / 13 + bend) * (0.2 + bend * 0.06), x = Math.round(px + Math.cos(a) * d), z = Math.round(pz + Math.sin(a) * d); if (g.inside(x, 0, z)) riverPts.push({ x, y: hmap[x + z * W] + 1, z }); }
  return { grid: g, lava, spots: { spawn: { ...spawn, y: groundAt(spawn.x, spawn.z) }, crater: { x: Math.round(px), y: lakeY, z: Math.round(pz) }, house: houseP, ruins: ruinsP, tower: towerP, cave, river: riverPts, build } };
}
