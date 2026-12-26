// Turns one padded 34³ block of the world into packed triangles. Pure: runs in the mesh workers and in tests.
//
// Solid vertex, 12 bytes:
//   a: x10 y10 z10 (1/16 block, +64)  ao2
//   b: layer8 normal3 corner2 w5 h5 edges4 (which of the quad's sides are convex edges: they catch the sun)
//   c: section number, filled in by the batch
// Lava vertex, 12 bytes:
//   a: x6 z6 yTo10 (1/32 block) section10, filled in by the batch
//   b: flowX6 flowZ6 kind2 (0 finite top, 1 side, 2 sea top) dir2 heat4 rim4 depth4
//   c: normalX8 normalZ8 yFrom10
// Four vertices per quad; all quads share one index buffer. A quad whose ambient occlusion would crease the wrong way
// starts at its second corner, which flips the diagonal.
import { B, FACE_LAYER, OPAQUE, PASSES, PASS, SHAPES, SHAPE, FLOODABLE } from './blocks';
import { FULL, SEA } from './fluid';

/** Section edge. */
export const S = 32;
/** Padded edge. */
export const P = S + 2;
export const PADDED = P * P * P;
const PY = P * P;

export interface SolidMesh { opaque: Uint32Array; cutout: Uint32Array; translucent: Uint32Array }

let buf = new Uint32Array(1 << 18), len = 0;
const need = (n: number): void => { if (len + n > buf.length) { const b = new Uint32Array(buf.length * 2); b.set(buf.subarray(0, len)); buf = b; } };
const enc = (x: number, y: number, z: number, ao: number): number => ((x * 16 + 64) | ((y * 16 + 64) << 10) | ((z * 16 + 64) << 20) | (ao << 30)) >>> 0;

// Per face: normal axis, sign, and the axes the texture's u and v run along (v is always up on side faces).
// Order +x -x +y -y +z -z. `flip` keeps the winding counter-clockwise from outside.
const STEP = [1, PY, P]; // x, y, z
interface Face { n: number; s: number; u: number; v: number; flip: boolean }
const FACES: Face[] = [
  { n: 0, s: 1, u: 2, v: 1, flip: true }, { n: 0, s: -1, u: 2, v: 1, flip: false },
  { n: 1, s: 1, u: 0, v: 2, flip: true }, { n: 1, s: -1, u: 0, v: 2, flip: false },
  { n: 2, s: 1, u: 0, v: 1, flip: false }, { n: 2, s: -1, u: 0, v: 1, flip: true },
];
const mask = new Int32Array(S * S), maskE = new Uint8Array(S * S);
const occ = new Uint8Array(PADDED); // casts ambient occlusion
const c3 = [0, 0, 0];

function quad(f: number, slice: number, u: number, v: number, w: number, h: number, key: number, edges: number): void {
  need(12);
  const F = FACES[f], layer = key & 255, ao = key >> 8, plane = slice + (F.s > 0 ? 1 : 0);
  const a00 = ao & 3, a10 = (ao >> 2) & 3, a11 = (ao >> 4) & 3, a01 = (ao >> 6) & 3;
  const b = (layer | (f << 8) | ((w - 1) << 13) | ((h - 1) << 18) | (edges << 23)) >>> 0;
  // corners: 0 (0,0) 1 (w,0) 2 (w,h) 3 (0,h); the triangles are 0-1-2 and 0-2-3, so the crease runs 0-2.
  const start = a00 + a11 < a10 + a01 ? 1 : 0;
  for (let k = 0; k < 4; k++) {
    let c = (k + start) & 3; if (F.flip) c = (4 - c) & 3; // reversed order keeps corner 0/2 on the crease
    c3[F.n] = plane; c3[F.u] = u + (c === 1 || c === 2 ? w : 0); c3[F.v] = v + (c >= 2 ? h : 0);
    buf[len++] = enc(c3[0], c3[1], c3[2], c === 0 ? a00 : c === 1 ? a10 : c === 2 ? a11 : a01);
    buf[len++] = (b | (c << 11)) >>> 0; buf[len++] = 0;
  }
}

/** blocks: padded copy, index = (x+1) + (z+1)*34 + (y+1)*34². fancy: draw leaves with extra loose foliage. */
export function meshSolid(blocks: Uint8Array, fancy = true): SolidMesh {
  for (let i = 0; i < PADDED; i++) { const b = blocks[i]; occ[i] = OPAQUE[b] | +(PASSES[b] === PASS.cutout && SHAPES[b] === SHAPE.cube); }
  let any = 0; for (let y = 1; y <= S; y++) for (let z = 1; z <= S; z++) { const o = 1 + z * P + y * PY; for (let i = o; i < o + S; i++) any |= blocks[i]; }
  const res: SolidMesh = { opaque: EMPTY, cutout: EMPTY, translucent: EMPTY };
  if (!any) return res;
  for (let pass = 0; pass < 3; pass++) {
    len = 0; if (pass > 0 && !hasPass(blocks, pass)) continue;
    for (let f = 0; f < 6; f++) faces(blocks, f, pass);
    if (pass === PASS.cutout) extras(blocks, fancy);
    const out = len ? buf.slice(0, len) : EMPTY;
    if (pass === 0) res.opaque = out; else if (pass === 1) res.cutout = out; else res.translucent = out;
  }
  return res;
}
const EMPTY = new Uint32Array(0);
function hasPass(b: Uint8Array, pass: number): boolean { for (let i = 0; i < PADDED; i++) if (b[i] && PASSES[b[i]] === pass) return true; return false; }

const closed = (b: Uint8Array, k: number, id: number): number => (b[k] === 0 || (occ[k] === 0 && b[k] !== id) ? 0 : 1);
function faces(blocks: Uint8Array, f: number, pass: number): void {
  const F = FACES[f], dn = STEP[F.n] * F.s, du = STEP[F.u], dv = STEP[F.v], ds = STEP[F.n];
  for (let s = 0; s < S; s++) {
    let any = false;
    const base = 1 + P + PY + s * ds;
    for (let v = 0, m = 0; v < S; v++) {
      let i = base + v * dv;
      for (let u = 0; u < S; u++, m++, i += du) {
        const id = blocks[i]; mask[m] = -1;
        if (id === 0 || OPAQUE[blocks[i + dn]] !== 0 || PASSES[id] !== pass) continue;
        const shape = SHAPES[id]; if (shape !== SHAPE.cube && shape !== SHAPE.water) continue;
        const j = i + dn, nb = blocks[j];
        if (nb === id) continue; // leaves against leaves, glass against glass
        if (shape === SHAPE.water && (f !== 2 || nb !== 0)) { if (nb !== 0 || f === 3) continue; }
        // Ambient occlusion from the eight blocks around the face, in the layer in front of it.
        const l = occ[j - du], r = occ[j + du], d = occ[j - dv], t = occ[j + dv];
        const a00 = l & d ? 0 : 3 - l - d - occ[j - du - dv], a10 = r & d ? 0 : 3 - r - d - occ[j + du - dv], a11 = r & t ? 0 : 3 - r - t - occ[j + du + dv], a01 = l & t ? 0 : 3 - l - t - occ[j - du + dv];
        mask[m] = FACE_LAYER[id * 6 + f] | ((a00 | (a10 << 2) | (a11 << 4) | (a01 << 6)) << 8);
        // Convex edges: nothing beside the block and nothing beside the free block in front.
        maskE[m] = pass === 0 ? (l | closed(blocks, i - du, id) ? 0 : 1) | (r | closed(blocks, i + du, id) ? 0 : 2) | (d | closed(blocks, i - dv, id) ? 0 : 4) | (t | closed(blocks, i + dv, id) ? 0 : 8) : 0;
        any = true;
      }
    }
    if (!any) continue;
    for (let v = 0, m = 0; v < S; v++) for (let u = 0; u < S;) {
      const key = mask[m]; if (key < 0) { u++; m++; continue; }
      const ao = key >> 8, a00 = ao & 3, a10 = (ao >> 2) & 3, a11 = (ao >> 4) & 3, a01 = (ao >> 6) & 3, e0 = maskE[m], tb = e0 & 12;
      let w = 1, h = 1;
      if (a00 === a10 && a01 === a11) while (u + w < S && mask[m + w] === key && (maskE[m + w] & 12) === tb) w++;
      let e = e0 | (maskE[m + w - 1] & 2); e = (e & ~2) | (maskE[m + w - 1] & 2);
      if (a00 === a01 && a10 === a11) {
        grow: while (v + h < S) {
          const o = m + h * S, top = maskE[o] & 8;
          for (let k = 0; k < w; k++) if (mask[o + k] !== key || (maskE[o + k] & 8) !== top || (maskE[o + k] & 4) !== 0) break grow;
          if ((maskE[o] & 1) !== (e & 1) || (maskE[o + w - 1] & 2) !== (e & 2)) break;
          e = (e & ~8) | top; h++;
        }
      }
      quad(f, s, u, v, w, h, key, e);
      for (let q = 0; q < h; q++) mask.fill(-1, m + q * S, m + q * S + w);
      u += w; m += w;
    }
  }
}

/** Free-form quad for plants, torches, ladders and loose leaves. Corners in block units. n: shading normal 0..5, 6 = up-lit foliage. */
function free(p: ArrayLike<number>, layer: number, n: number, ao: number): void {
  need(12); for (let k = 0; k < 4; k++) { buf[len++] = enc(p[k * 3], p[k * 3 + 1], p[k * 3 + 2], ao); buf[len++] = (layer | (n << 8) | (k << 11)) >>> 0; buf[len++] = 0; }
}
const Q = new Float32Array(12);
const setQ = (...v: number[]): Float32Array => { Q.set(v); return Q; };
const hash = (x: number, y: number, z: number): number => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };

function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, layer: number, lean: number, lx: number, lz: number, top: boolean): void {
  // Slanted by (lx, lz)*lean per unit height, for wall torches.
  const X = (x: number, y: number): number => x + lx * lean * (y - y0), Z = (z: number, y: number): number => z + lz * lean * (y - y0);
  free(setQ(X(x1, y0), y0, Z(z1, y0), X(x1, y0), y0, Z(z0, y0), X(x1, y1), y1, Z(z0, y1), X(x1, y1), y1, Z(z1, y1)), layer, 0, 3);
  free(setQ(X(x0, y0), y0, Z(z0, y0), X(x0, y0), y0, Z(z1, y0), X(x0, y1), y1, Z(z1, y1), X(x0, y1), y1, Z(z0, y1)), layer, 1, 3);
  free(setQ(X(x0, y0), y0, Z(z1, y0), X(x1, y0), y0, Z(z1, y0), X(x1, y1), y1, Z(z1, y1), X(x0, y1), y1, Z(z1, y1)), layer, 4, 3);
  free(setQ(X(x1, y0), y0, Z(z0, y0), X(x0, y0), y0, Z(z0, y0), X(x0, y1), y1, Z(z0, y1), X(x1, y1), y1, Z(z0, y1)), layer, 5, 3);
  if (top) free(setQ(X(x0, y1), y1, Z(z1, y1), X(x1, y1), y1, Z(z1, y1), X(x1, y1), y1, Z(z0, y1), X(x0, y1), y1, Z(z0, y1)), layer, 2, 3);
}

function extras(blocks: Uint8Array, fancy: boolean): void {
  for (let y = 0; y < S; y++) for (let z = 0; z < S; z++) {
    let i = 1 + (z + 1) * P + (y + 1) * PY;
    for (let x = 0; x < S; x++, i++) {
      const id = blocks[i]; if (!id || PASSES[id] !== PASS.cutout) continue;
      const shape = SHAPES[id], layer = FACE_LAYER[id * 6];
      if (shape === SHAPE.cube) {
        if (!fancy) continue;
        // Loose foliage: one tilted card through every leaf block that touches the air.
        if (blocks[i + 1] && blocks[i - 1] && blocks[i + PY] && blocks[i + P] && blocks[i - P] && blocks[i - PY]) continue;
        const h = hash(x, y, z);
        const r = 0.86, a = ((h >> 3) & 63) / 63 * Math.PI, ca = Math.cos(a) * r, sa = Math.sin(a) * r, t = (((h >> 9) & 15) / 15 - 0.5) * 0.7, cx = x + 0.5, cy = y + 0.5, cz = z + 0.5;
        free(setQ(cx - ca - sa * t, cy - r, cz - sa + ca * t, cx + ca - sa * t, cy - r, cz + sa + ca * t, cx + ca + sa * t, cy + r, cz + sa - ca * t, cx - ca + sa * t, cy + r, cz - sa - ca * t), layer, 6, 3);
      } else if (shape === SHAPE.cross) {
        const h = hash(x, y, z), ox = x + 0.5 + ((h & 15) / 15 - 0.5) * 0.4, oz = z + 0.5 + (((h >> 4) & 15) / 15 - 0.5) * 0.4, r = 0.46, hh = 0.85 + ((h >> 8) & 7) / 7 * 0.25;
        free(setQ(ox - r, y, oz - r, ox + r, y, oz + r, ox + r, y + hh, oz + r, ox - r, y + hh, oz - r), layer, 6, 3);
        free(setQ(ox - r, y, oz + r, ox + r, y, oz - r, ox + r, y + hh, oz - r, ox - r, y + hh, oz + r), layer, 6, 3);
      } else if (shape === SHAPE.torch) {
        const k = id - B.torch, wx = k === 1 ? 0.42 : k === 2 ? -0.42 : 0, wz = k === 3 ? 0.42 : k === 4 ? -0.42 : 0, y0 = k ? y + 0.2 : y, r = 0.075;
        box(x + 0.5 + wx - r, y0, z + 0.5 + wz - r, x + 0.5 + wx + r, y0 + 0.68, z + 0.5 + wz + r, layer, k ? 0.45 : 0, -Math.sign(wx), -Math.sign(wz), true);
      } else if (shape === SHAPE.ladder) {
        const d = 0.08;
        if (id === B.ladder_px) free(setQ(x + 1 - d, y, z, x + 1 - d, y, z + 1, x + 1 - d, y + 1, z + 1, x + 1 - d, y + 1, z), layer, 1, 3);
        else if (id === B.ladder_nx) free(setQ(x + d, y, z + 1, x + d, y, z, x + d, y + 1, z, x + d, y + 1, z + 1), layer, 0, 3);
        else if (id === B.ladder_pz) free(setQ(x + 1, y, z + 1 - d, x, y, z + 1 - d, x, y + 1, z + 1 - d, x + 1, y + 1, z + 1 - d), layer, 5, 3);
        else free(setQ(x, y, z + d, x + 1, y, z + d, x + 1, y + 1, z + d, x, y + 1, z + d), layer, 4, 3);
      }
    }
  }
}

// ---- lava --------------------------------------------------------------------------------------------------------
/** Finite cells never quite reach the top of their block, so they do not fight with the ground beside them. */
const TOP = 0.95;
const G = S + 1;
const hTo = new Float32Array(G * G), hFrom = new Float32Array(G * G), hot = new Float32Array(G * G), rim = new Uint8Array(G * G);
let L: Uint8Array, LP: Uint8Array, BL: Uint8Array, seaFrac = 1, seaTopY = -1;

/** Height of the surface at a block corner: the mean of the four cells around it; full where lava stands above. */
function corner(l: Uint8Array, i: number): number {
  // cells: i, i-1, i-P, i-P-1 share the corner at the low x, low z side of cell i
  let sum = 0, w = 0;
  for (let k = 0; k < 4; k++) {
    const j = i - (k & 1) - (k & 2 ? P : 0), m = l[j];
    if (m) { if (j + PY < PADDED && l[j + PY]) return 1; const h = m === SEA ? seaFrac : m / FULL * TOP; const q = h > 0.85 ? 3 : 1; sum += h * q; w += q; }
    else if (!OPAQUE[BL[j]] && FLOODABLE[BL[j]]) w += 0.55;
  }
  return w ? sum / w : 0;
}

export interface LavaMesh { data: Uint32Array; quads: number }
/**
 * blocks and lava are padded copies; prev is the lava at the time of the last mesh of this section, so the shader can
 * glide between simulation steps. seaTop: y of the tide's top layer relative to this section, seaFrac: how full it is.
 */
export function meshLava(blocks: Uint8Array, lava: Uint8Array, prev: Uint8Array, seaTop: number, frac: number): LavaMesh {
  L = lava; LP = prev; BL = blocks; seaTopY = seaTop; len = 0;
  for (let y = 0; y < S; y++) {
    const o = 1 + P + (y + 1) * PY; let any = false;
    for (let z = 0; z < S && !any; z++) for (let i = o + z * P, e = i + S; i < e; i++) if (lava[i]) { any = true; break; }
    if (!any) continue;
    seaFrac = y === seaTopY ? Math.max(0.03, frac) : 1;
    for (let z = 0; z <= S; z++) for (let x = 0; x <= S; x++) {
      const i = o + x + z * P, k = x + z * G; hTo[k] = corner(L, i); hFrom[k] = corner(LP, i);
      let s = 0, t = 0; for (let q = 0; q < 4; q++) { const j = i - (q & 1) - (q & 2 ? P : 0); if (OPAQUE[blocks[j]]) s++; if (lava[j]) t++; }
      rim[k] = s ? 15 : t < 4 ? 8 : 0;
    }
    lavaTops(y, o); lavaSides(y, o);
  }
  return { data: len ? buf.slice(0, len) : EMPTY, quads: len / 12 };
}
const vtx = (x: number, z: number, to: number, from: number, b: number, nx: number, nz: number): void => {
  buf[len++] = (x | (z << 6) | (Math.max(0, Math.min(1023, Math.round(to * 31))) << 12)) >>> 0;
  buf[len++] = b >>> 0;
  buf[len++] = ((Math.round(nx * 127) + 128) | ((Math.round(nz * 127) + 128) << 8) | (Math.max(0, Math.min(1023, Math.round(from * 31))) << 16)) >>> 0;
};
const seaDone = new Uint8Array(S * S);
const s6 = (v: number): number => Math.max(0, Math.min(63, Math.round(v * 31) + 32));

function lavaTops(y: number, o: number): void {
  seaDone.fill(0);
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const i = o + x + z * P, m = L[i]; if (!m || L[i + PY]) continue;
    if (OPAQUE[BL[i + PY]] && m >= FULL) continue;
    if (m === SEA && y === seaTopY) {
      if (seaDone[x + z * S]) continue;
      // The open tide: big flat quads that the shader lifts to the exact level every frame.
      const ok = (X: number, Z: number): boolean => { const j = o + X + Z * P; return X < S && Z < S && L[j] === SEA && !L[j + PY] && !seaDone[X + Z * S]; };
      let w = 1, h = 1; while (ok(x + w, z)) w++;
      grow: while (z + h < S) { for (let k = 0; k < w; k++) if (!ok(x + k, z + h)) break grow; h++; }
      for (let q = 0; q < h; q++) seaDone.fill(1, x + (z + q) * S, x + (z + q) * S + w);
      need(12); const b = 32 | (32 << 6) | (2 << 12) | (15 << 24);
      vtx(x, z + h, y + 1, y + 1, b, 0, 0); vtx(x + w, z + h, y + 1, y + 1, b, 0, 0); vtx(x + w, z, y + 1, y + 1, b, 0, 0); vtx(x, z, y + 1, y + 1, b, 0, 0);
      continue;
    }
    need(12);
    const put = (X: number, Z: number): void => {
      const q = X + Z * G, hx0 = X > 0 ? hTo[q - 1] : hTo[q], hx1 = X < S ? hTo[q + 1] : hTo[q], hz0 = Z > 0 ? hTo[q - G] : hTo[q], hz1 = Z < S ? hTo[q + G] : hTo[q];
      const nx = (hx0 - hx1) * (X > 0 && X < S ? 0.5 : 1), nz = (hz0 - hz1) * (Z > 0 && Z < S ? 0.5 : 1), l = 1 / Math.hypot(nx, 1, nz);
      // It flows down its own slope; the same at a corner for all blocks around it, so the pattern does not tear.
      const b0 = s6(Math.max(-1, Math.min(1, nx * 1.6))) | (s6(Math.max(-1, Math.min(1, nz * 1.6))) << 6);
      vtx(X, Z, y + hTo[q], y + Math.min(hFrom[q], 1), b0 | (rim[q] << 20) | (Math.min(15, Math.round(hTo[q] * 15)) << 24), nx * l, nz * l);
    };
    put(x, z + 1); put(x + 1, z + 1); put(x + 1, z); put(x, z);
  }
}
function lavaSides(y: number, o: number): void {
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const i = o + x + z * P, m = L[i]; if (!m) continue;
    const fall = FLOODABLE[BL[i - PY]] && L[i - PY] !== SEA && L[i - PY] < FULL ? 15 : 4;
    for (let s = 0; s < 4; s++) {
      const j = s === 0 ? i + 1 : s === 1 ? i - 1 : s === 2 ? i + P : i - P; if (L[j] || OPAQUE[BL[j]]) continue;
      const xa = s === 0 || s === 2 ? x + (s === 0 ? 1 : 0) : s === 1 ? x : x + 1, za = s === 0 ? z + 1 : s === 1 ? z : s === 2 ? z + 1 : z;
      const xb = s === 0 ? x + 1 : s === 1 ? x : s === 2 ? x + 1 : x, zb = s === 0 ? z : s === 1 ? z + 1 : s === 2 ? z + 1 : z;
      const ka = xa + za * G, kb = xb + zb * G, nx = s === 0 ? 1 : s === 1 ? -1 : 0, nz = s === 2 ? 1 : s === 3 ? -1 : 0, b = 32 | (32 << 6) | (1 << 12) | (s << 14) | (fall << 16) | (15 << 24);
      const lo = L[i - PY] ? y - 0.5 : y; // reaches into the lava below, whose surface may still be on its way up
      need(12); vtx(xa, za, lo, lo, b, nx, nz); vtx(xb, zb, lo, lo, b, nx, nz); vtx(xb, zb, y + hTo[kb], y + Math.min(1, hFrom[kb]), b, nx, nz); vtx(xa, za, y + hTo[ka], y + Math.min(1, hFrom[ka]), b, nx, nz);
    }
  }
}
