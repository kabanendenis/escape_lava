#!/usr/bin/env node
// Bakes the UI stone: node src/ui/art/bake.mjs   (writes the .webp files next to this script; they are committed)
// Every slab is lit the same way: cold sky light from the top left, orange bounce light from the lava below.
import sharp from 'sharp';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x, y, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mod = (a, n) => ((a % n) + n) % n;

/** Value noise with a period of `n` cells over `size` px. */
function noise(x, y, size, n, s) {
  const u = (x / size) * n, v = (y / size) * n, x0 = Math.floor(u), y0 = Math.floor(v);
  const fx = u - x0, fy = v - y0, a = fx * fx * (3 - 2 * fx), b = fy * fy * (3 - 2 * fy);
  const g = (i, j) => hash(mod(i, n), mod(j, n), s);
  return mix(mix(g(x0, y0), g(x0 + 1, y0), a), mix(g(x0, y0 + 1), g(x0 + 1, y0 + 1), a), b);
}
const fbm = (x, y, size, n, s, oct = 5) => { let v = 0, a = 0.5, t = 0; for (let i = 0; i < oct; i++) { v += a * noise(x, y, size, n << i, s + i); t += a; a *= 0.5; } return v / t; };
/** Periodic cells: id of the nearest one and how close the border is. */
function cells(x, y, size, n, s) {
  const u = (x / size) * n, v = (y / size) * n, cx = Math.floor(u), cy = Math.floor(v);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const gx = cx + i, gy = cy + j, wx = mod(gx, n), wy = mod(gy, n);
    const px = gx + 0.15 + 0.7 * hash(wx, wy, s), py = gy + 0.15 + 0.7 * hash(wx, wy, s + 9);
    const d = Math.hypot(px - u, py - v);
    if (d < d1) { d2 = d1; d1 = d; id = wx * 131 + wy; } else if (d < d2) d2 = d;
  }
  return { id, edge: d2 - d1 };
}

const SKY = [0.80, 0.90, 1.0], LAVA = [1.0, 0.42, 0.12], ICE = [0.35, 0.88, 1.0];
const norm = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const L1 = norm(-0.45, -0.8, 0.62), L2 = norm(0.15, 0.95, 0.35);
function lit(nx, ny, base, bounce = LAVA, bounceK = 0.5) {
  const n = norm(nx, ny, 1);
  const a = Math.max(0, n[0] * L1[0] + n[1] * L1[1] + n[2] * L1[2]);
  const b = Math.max(0, n[0] * L2[0] + n[1] * L2[1] + n[2] * L2[2] - 0.3) * bounceK;
  return [0, 1, 2].map((i) => base * (0.22 + 1.05 * a * SKY[i]) + base * 2.6 * b * bounce[i]);
}
async function write(name, w, h, f, q = 88) {
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = f(x, y), i = (y * w + x) * 4;
    buf[i] = clamp(p[0]) * 255; buf[i + 1] = clamp(p[1]) * 255; buf[i + 2] = clamp(p[2]) * 255; buf[i + 3] = clamp(p[3] ?? 1) * 255;
  }
  const info = await sharp(buf, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: q, alphaQuality: 92, effort: 6 }).toFile(resolve(here, name));
  console.log(name, `${w}x${h}`, `${(info.size / 1024).toFixed(1)} KB`);
}

// ---- 1. Basalt face, tileable ------------------------------------------------------------------------------------
await write('rock.webp', 512, 512, (x, y) => {
  const wx = x + 26 * (fbm(x, y, 512, 6, 3) - 0.5) * 2, wy = y + 26 * (fbm(x, y, 512, 6, 21) - 0.5) * 2;
  const big = cells(wx, wy, 512, 5, 5), small = cells(wx, wy, 512, 17, 40);
  const e = 1.2, f = (a, b) => fbm(a, b, 512, 16, 70, 4);
  const gx = (f(x + e, y) - f(x - e, y)) * 3.2, gy = (f(x, y + e) - f(x, y - e)) * 3.2;
  const nx = (hash(big.id, 1, 7) - 0.5) * 0.34 + (hash(small.id, 1, 8) - 0.5) * 0.2 - gx;
  const ny = (hash(big.id, 2, 7) - 0.5) * 0.34 + (hash(small.id, 2, 8) - 0.5) * 0.2 - gy;
  const crease = 1 - 0.34 * (1 - ss(0, 0.045, big.edge));
  const c = lit(nx, ny, 0.142 * crease, LAVA, 0.25);
  return [c[0] * 1.03, c[1] * 0.97, c[2] * 0.97, 1];
}, 82);

// ---- 2. Chiselled frames for border-image: slice 64, tile 256, drawn at 2x -----------------------------------------
const S = 384, P = 256, CUT = 30;
function frame(glow, glowK, faceTint = 1) {
  return (px, py) => {
    const x = px + 0.5, y = py + 0.5;
    const chip = (fbm(x, y, P, 10, 90, 4) - 0.5) * 9 + (cells(x, y, P, 9, 95).edge < 0.06 ? -1.2 : 0);
    const dl = x, dr = S - x, dt = y, db = S - y;
    const dx = Math.min(dl, dr), dy = Math.min(dt, db);
    const flat = Math.min(dx, dy), corner = (dx + dy - CUT) / Math.SQRT2;
    const d = Math.min(flat, corner) - 5 + chip;
    if (d < -1) return [0, 0, 0, 0];
    // outward direction
    let ox = 0, oy = 0;
    if (corner < flat) { ox = dl < dr ? -0.71 : 0.71; oy = dt < db ? -0.71 : 0.71; } else if (dx < dy) ox = dl < dr ? -1 : 1; else oy = dt < db ? -1 : 1;
    const fc = cells(x, y, P, 8, 120), jx = (hash(fc.id, 3, 1) - 0.5) * 0.8, jy = (hash(fc.id, 4, 1) - 0.5) * 0.8;
    const B = 17 + (hash(fc.id, 5, 1) - 0.5) * 5;
    const e = 1, f = (a, b) => fbm(a, b, P, 20, 170, 4);
    const gx = (f(x + e, y) - f(x - e, y)) * 2.6, gy = (f(x, y + e) - f(x, y - e)) * 2.6;
    const steep = 1.25 * (1 - ss(B - 3, B + 1, d));
    let c = lit(ox * steep + jx * (steep > 0.2 ? 1 : 0.3) - gx, oy * steep + jy * (steep > 0.2 ? 1 : 0.3) - gy, 0.235 * faceTint, glow ?? LAVA, 0.62);
    const rim = ss(0, 1, d) * (1 - ss(1.5, 4, d)) * (oy < -0.3 ? 0.35 : 0.08); c = c.map((v) => v + rim * 0.45);
    // carved groove between the bevel and the face
    const g = d - 27; const groove = Math.exp(-(g * g) / 7);
    c = c.map((v) => v * (1 - 0.8 * groove));
    let a = ss(-1, 0.6, d) * (1 - ss(24, 27, d)); a = Math.max(a, groove * 0.85);
    // light edge on the lower lip of the groove
    const lip = Math.exp(-((g - 4) * (g - 4)) / 3) * 0.16; if (g > 0) { c = c.map((v) => mix(v, 0.62, lip * 2)); a = Math.max(a, lip); }
    if (glow) {
      const pulse = 0.55 + 0.75 * ss(0.3, 0.7, fbm(x, y, P, 5, 200, 3));
      const core = Math.exp(-(g * g) / 5) * glowK * pulse, halo = Math.exp(-Math.abs(g) / 7.5) * 0.75 * glowK * pulse;
      const hot = glow === ICE ? [0.86, 1, 1] : [1, 0.86, 0.45];
      const ga = clamp(core + halo);
      c = c.map((v, i) => mix(v, mix(glow[i], hot[i], clamp(core * 1.05)), ga));
      a = Math.max(a, ga);
    }
    return [...c, a];
  };
}
await write('frame.webp', S, S, frame(null, 0));
await write('frame-hot.webp', S, S, frame(LAVA, 1.05));
await write('frame-ice.webp', S, S, frame(ICE, 1.0));

// ---- 3. Molten fill, tileable: bright enough to carry dark text -----------------------------------------------------
await write('lava.webp', 512, 256, (x, y) => {
  const per = 256, a = fbm(x, y, per, 3, 300, 5), b = fbm(x, y, per, 3, 330, 5);
  const v = fbm(x + 90 * (a - 0.5), y + 90 * (b - 0.5), per, 4, 360, 5);
  const vein = Math.pow(1 - Math.abs(v - 0.5) * 2, 7);
  const t = ss(0.22, 0.78, v), c = [mix(0.93, 1, t), mix(0.31, 0.56, t), mix(0.035, 0.11, t)];
  return [mix(c[0], 1, vein * 0.8), mix(c[1], 0.78, vein * 0.8), mix(c[2], 0.3, vein * 0.8), 1];
}, 80);

// ---- 4. Hot cracks that open from both ends of a focused slab --------------------------------------------------------
{
  const W = 720, H = 200, segs = []; let k = 0; const r = () => hash(k++, 17, 411);
  const grow = (x, y, a, len, w, depth) => {
    while (len > 0) {
      const l = 9 + r() * 15, nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l;
      segs.push([x, y, nx, ny, w, Math.max(0.12, w * 0.9)]); x = nx; y = ny; w *= 0.93; len -= l; a += (r() - 0.5) * 1.35;
      if (depth < 3 && r() < 0.34) grow(x, y, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.7), len * 0.55, w * 0.7, depth + 1);
    }
  };
  grow(-4, 60, 0.35, 190, 2.5, 0); grow(-4, 168, -0.5, 130, 2, 0); grow(W + 4, 40, Math.PI - 0.4, 175, 2.4, 0); grow(W + 4, 150, Math.PI + 0.25, 215, 2.6, 0);
  grow(210, -4, 1.3, 60, 1.6, 1); grow(500, H + 4, -1.4, 62, 1.6, 1);
  await write('cracks.webp', W, H, (x, y) => {
    let core = 0, halo = 0;
    for (const [ax, ay, bx, by, w0, w1] of segs) {
      const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)), d = Math.hypot(x - ax - dx * t, y - ay - dy * t), w = mix(w0, w1, t);
      core = Math.max(core, 1 - ss(w * 0.55, w * 1.15 + 0.5, d)); halo = Math.max(halo, Math.exp(-d / (3.2 + w * 2.4)) * Math.min(1, w * 0.5));
    }
    const a = clamp(core + halo * 0.7), h = clamp(core);
    return [1, mix(0.33, 0.86, h), mix(0.05, 0.42, h), a];
  }, 80);
}
