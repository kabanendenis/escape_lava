// The particle sheet: 4 × 4 sprites, drawn once at start. Red = shape, green = light on the shape.
import * as THREE from 'three';
import { Rng } from '../core/math';

export const SPR = { glow: 0, spark: 1, puffA: 2, puffB: 3, puffC: 4, flame: 5, star: 6, shard: 7, square: 8, leaf: 9, flake: 10, drop: 11, twinkle: 12, bubble: 13, cross: 14, streak: 15 } as const;
export type Sprite = keyof typeof SPR;
const N = 128;

function puff(d: ImageData, seed: number, balls: number): void {
  // overlapping balls with real height, lit from above: reads as thick billowing smoke
  const r = new Rng(seed), b: [number, number, number][] = [[0, 0, 0.5]];
  for (let i = 0; i < balls; i++) { const a = r.range(0, 6.283), q = r.range(0.2, 0.5); b.push([Math.cos(a) * q, Math.sin(a) * q, r.range(0.16, 0.33)]); }
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = (x / N) * 2 - 1, py = (y / N) * 2 - 1; let s = 0;
    for (const [bx, by, br] of b) { const q = 1 - ((px - bx) ** 2 + (py - by) ** 2) / (br * br); if (q > 0) s += Math.pow(q, 1.5) * br * br * 9; }
    h[y * N + x] = Math.sqrt(s);
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, dx = (h[y * N + Math.min(N - 1, x + 2)] - h[y * N + Math.max(0, x - 2)]) * 5, dy = (h[Math.min(N - 1, y + 2) * N + x] - h[Math.max(0, y - 2) * N + x]) * 5;
    const l = (0.35 * dx + 0.85 * dy + 0.75) / Math.sqrt(1 + dx * dx + dy * dy), a = Math.min(1, h[i] * 1.15) ** 1.6;
    d.data[i * 4] = a * 255; d.data[i * 4 + 1] = Math.max(0, Math.min(1, 0.42 + 0.5 * l)) * 255; d.data[i * 4 + 3] = 255;
  }
}
function field(d: ImageData, f: (x: number, y: number) => [number, number]): void {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let a = 0, l = 0; // 4 samples per texel keep the edges clean
    for (let k = 0; k < 4; k++) { const [p, q] = f(((x + 0.25 + 0.5 * (k & 1)) / N) * 2 - 1, 1 - ((y + 0.25 + 0.5 * (k >> 1)) / N) * 2); a += Math.max(0, Math.min(1, p)); l += Math.max(0, Math.min(1, q)); }
    const i = (y * N + x) * 4; d.data[i] = a * 63.75; d.data[i + 1] = l * 63.75; d.data[i + 3] = 255;
  }
}
const st = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function makeAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = N * 4;
  const g = c.getContext('2d', { willReadFrequently: false })!;
  const cell = (s: Sprite, draw: (d: ImageData) => void): void => { const d = g.createImageData(N, N); draw(d); g.putImageData(d, (SPR[s] % 4) * N, Math.floor(SPR[s] / 4) * N); };
  cell('glow', (d) => field(d, (x, y) => { const r = Math.hypot(x, y); return [(Math.exp(-r * r * 4.5) - 0.011) * (1 - st(0.85, 1, r)), 1]; }));
  cell('spark', (d) => field(d, (x, y) => { const r = Math.hypot(x, y); return [1 - st(0.45, 0.85, r), 1]; }));
  cell('puffA', (d) => puff(d, 5, 11)); cell('puffB', (d) => puff(d, 23, 14)); cell('puffC', (d) => puff(d, 71, 9));
  cell('flame', (d) => field(d, (x, y) => {
    const v = (y + 1) / 2, w = 0.62 * Math.pow(Math.max(0, 1 - v), 0.65) * Math.pow(Math.max(v, 0), 0.35) * 1.5, sx = x + 0.16 * Math.sin(v * 7) * v;
    const e = 1 - Math.abs(sx) / Math.max(w, 0.001); return [st(0, 0.55, e), 0.35 + 0.65 * st(0.1, 0.8, e) * (1 - v * 0.6)];
  }));
  cell('star', (d) => field(d, (x, y) => {
    const a = Math.atan2(x, y), r = Math.hypot(x, y), k = Math.abs(((a / (Math.PI * 2)) * 5 + 10.5) % 1 - 0.5) * 2; // 1 at a tip
    const edge = 0.40 + 0.50 * Math.pow(k, 1.25); return [1 - st(edge - 0.02, edge + 0.02, r), 0.55 + 0.45 * (1 - st(edge * 0.45, edge * 0.85, r)) + 0.12 * y];
  }));
  cell('shard', (d) => field(d, (x, y) => {
    const e = Math.max(x * 0.8 + y * 0.55 - 0.55, -x * 0.95 + y * 0.35 - 0.6, -y * 0.9 - x * 0.25 - 0.55, x * 0.7 - y * 0.75 - 0.62); return [1 - st(-0.02, 0.02, e), x * 0.6 + y * 0.8 > 0.05 ? 0.95 : x > 0.1 ? 0.62 : 0.4];
  }));
  cell('square', (d) => field(d, (x, y) => [1 - st(0.60, 0.64, Math.max(Math.abs(x) * 0.72, Math.abs(y))), 0.75 + 0.25 * y]));
  cell('leaf', (d) => field(d, (x, y) => { const w = 0.42 * Math.sqrt(Math.max(0, 1 - y * y)) * (1 - y * 0.35); return [1 - st(w - 0.03, w + 0.01, Math.abs(x)), Math.abs(x) < 0.035 ? 0.45 : x > 0 ? 0.95 : 0.7]; }));
  cell('flake', (d) => field(d, (x, y) => {
    const a = Math.atan2(y, x), r = Math.hypot(x, y), s = Math.PI / 3, q = Math.abs(((a + Math.PI * 4) % s) - s / 2), px = r * Math.cos(q), py = r * Math.sin(q);
    const arm = Math.abs(((a + Math.PI * 4 + s / 2) % s) - s / 2), ax = r * Math.cos(arm), ay = r * Math.sin(arm);
    const main = 1 - st(0.04, 0.09, ay), tw = Math.min(1 - st(0.03, 0.08, Math.abs(ay - (ax - 0.42) * 0.9)), ax > 0.42 && ax < 0.72 ? 1 : 0), hex = 1 - st(0.02, 0.07, Math.abs(px - 0.26 + py * 0.0));
    return [Math.max(main, tw, r < 0.36 ? hex : 0) * (1 - st(0.82, 0.92, r)), 1];
  }));
  cell('drop', (d) => field(d, (x, y) => { const a = Math.atan2(y, x), r = Math.hypot(x, y) / (0.74 + 0.10 * Math.sin(a * 3 + 0.6) + 0.07 * Math.sin(a * 5 + 2)); return [1 - st(0.86, 1.0, r), 0.95 * (1 - st(0.15, 1.0, r)) + 0.06]; }));
  cell('twinkle', (d) => field(d, (x, y) => { const r = Math.hypot(x, y), c4 = 0.018 / (Math.abs(x * y) + 0.018 + 0.05 * r * r); return [Math.min(1, c4 * (1 - st(0.05, 0.92, r)) ** 2 + Math.exp(-r * r * 30)), 1]; }));
  cell('bubble', (d) => field(d, (x, y) => { const r = Math.hypot(x, y); return [(st(0.55, 0.84, r) * 0.9 + 0.12) * (1 - st(0.86, 0.92, r)) + Math.exp(-((x + 0.32) ** 2 + (y - 0.36) ** 2) * 60), 1]; }));
  cell('cross', (d) => field(d, (x, y) => { const e = Math.min(Math.max(Math.abs(x) - 0.24, Math.abs(y) - 0.74), Math.max(Math.abs(y) - 0.24, Math.abs(x) - 0.74)); return [1 - st(0, 0.05, e), e < -0.09 ? 1 : 0.7]; }));
  cell('streak', (d) => field(d, (x, y) => [(1 - st(0.02, 0.3, Math.abs(x))) * (1 - st(0.3, 0.98, Math.abs(y))), 1]));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 2;
  return t;
}
