// Small deterministic noise, and the few textures of the slope, painted once at start.
import * as THREE from 'three';
import { clamp, lerp } from '../../core/math';

const h3 = (x: number, y: number, z: number): number => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
/** Value noise, 0..1. */
export function noise3(x: number, y: number, z: number): number {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = x - X, b = y - Y, c = z - Z; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c);
  const l = (p: number, q: number, t: number): number => p + (q - p) * t;
  return l(l(l(h3(X, Y, Z), h3(X + 1, Y, Z), a), l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), a), b), l(l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), a), l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), a), b), c);
}
/** Craggy, -1..1. */
export const crag = (x: number, y: number, z: number): number => { const a = noise3(x, y, z) * 2 - 1, b = 1 - Math.abs(noise3(x * 2.3 + 7, y * 2.3, z * 2.3 - 3) * 2 - 1) * 2, c = noise3(x * 5.1, y * 5.1 + 9, z * 5.1) * 2 - 1; return a * 0.55 + b * 0.32 + c * 0.13; };

/** Noise that repeats after `p` cells across and `r` along. */
const tiled = (x: number, y: number, p: number, seed: number, r = p): number => {
  const X = Math.floor(x), Y = Math.floor(y); let a = x - X, b = y - Y; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const m = (v: number, n: number): number => ((v % n) + n) % n, x0 = m(X, p), x1 = m(X + 1, p), y0 = m(Y, r), y1 = m(Y + 1, r);
  return lerp(lerp(h3(x0, y0, seed), h3(x1, y0, seed), a), lerp(h3(x0, y1, seed), h3(x1, y1, seed), a), b);
};

/** Height field → albedo (grey, multiplied by vertex colours) and normal map. `h` gets u, v in 0..1 and must repeat. */
function paint(size: number, bump: number, h: (u: number, v: number) => number, tone: (h: number, u: number, v: number) => number): { map: THREE.DataTexture; normalMap: THREE.DataTexture } {
  const H = new Float32Array(size * size), A = new Uint8Array(size * size * 4), N = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = h(x / size, y / size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, o = i * 4, dx = H[y * size + ((x + 1) % size)] - H[y * size + ((x + size - 1) % size)], dy = H[((y + 1) % size) * size + x] - H[((y + size - 1) % size) * size + x];
    const g = clamp(tone(H[i], x / size, y / size)) * 255; A[o] = A[o + 1] = A[o + 2] = g; A[o + 3] = 255;
    const nx = -dx * bump, ny = -dy * bump, l = 1 / Math.hypot(nx, ny, 1); N[o] = (nx * l * 0.5 + 0.5) * 255; N[o + 1] = (ny * l * 0.5 + 0.5) * 255; N[o + 2] = (l * 0.5 + 0.5) * 255; N[o + 3] = 255;
  }
  const make = (d: Uint8Array<ArrayBuffer>, srgb: boolean): THREE.DataTexture => { const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { map: make(A, true), normalMap: make(N, false) };
}
/** Swept ground: long soft streaks along the way of travel (v), pebbles here and there. Nothing regular: it goes by at 45 m/s. */
export const groundTexture = (): ReturnType<typeof paint> => paint(512, 3.4, (u, v) => {
  const wave = tiled(u * 4, v * 2, 4, 5, 2) * 0.12, long = tiled((u + wave) * 18, v * 2, 18, 4, 2), fine = tiled(u * 46, v * 7, 46, 6, 7), soft = tiled(u * 6, v * 6, 6, 3), peb = tiled(u * 30, v * 30, 30, 1);
  return long * 0.42 + fine * 0.16 + soft * 0.5 + Math.max(0, peb - 0.72) * 1.7;
}, (h, u, v) => 0.66 + h * 0.2 + (tiled(u * 3, v * 3, 3, 9) - 0.5) * 0.16);
/** Ice: long scratches and pale clouds under a smooth skin. */
export const iceTexture = (): ReturnType<typeof paint> => paint(512, 2.2, (u, v) => {
  const a = Math.abs(tiled(u * 22, v * 3, 22, 4, 3) - 0.5), b = Math.abs(tiled(u * 5 + 3, v * 5, 5, 6) - 0.5); return Math.min(1, a * 4) * 0.35 + Math.min(1, b * 9) * 0.5;
}, (h, u, v) => 0.66 + h * 0.26 + (tiled(u * 4, v * 4, 4, 8) - 0.5) * 0.2);
/** Boards lying across the way, nails and gaps. One tile = 4 boards. */
export const woodTexture = (): ReturnType<typeof paint> => paint(512, 4, (u, v) => {
  const k = v * 4, f = k - Math.floor(k), edge = Math.min(f, 1 - f), gap = clamp(edge * 22), grain = tiled(u * 5, v * 88, 5, 11 + Math.floor(k), 88) * 0.5 + tiled(u * 22, v * 60, 22, 3, 60) * 0.2; return gap * (0.6 + grain * 0.4);
}, (h, u, v) => 0.2 + h * 0.62 + h3(Math.floor(v * 4), 3, 1) * 0.14);
/** Chevrons for boost strips: alpha in all channels, v runs forward. */
export function chevronTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(8, 118); g.lineTo(64, 52); g.lineTo(120, 118); g.lineTo(120, 76); g.lineTo(64, 10); g.lineTo(8, 76); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
