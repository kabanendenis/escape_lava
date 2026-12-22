// Shapes and surfaces the arenas are cut from: bevelled prisms of any outline and four painted stones.
// Everything is made once and kept for the next visit (userData.shared), so a rematch loads at once.
import * as THREE from 'three';
import { patchMaterial } from '../../fx/materials';
import { clamp, lerp, Rng } from '../../core/math';

export type StoneKind = 'pave' | 'rough' | 'ice' | 'metal' | 'plank' | 'bone';
const N = 512;

/** Tileable value noise. `cells` = lattice size. */
function lattice(cells: number, seed: number): (u: number, v: number) => number {
  const r = new Rng(seed), g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = r.next();
  return (u, v) => {
    const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, sx = a * a * (3 - 2 * a), sy = b * b * (3 - 2 * b);
    const X = ((xi % cells) + cells) % cells, Y = ((yi % cells) + cells) % cells, X1 = (X + 1) % cells, Y1 = (Y + 1) % cells;
    return lerp(lerp(g[Y * cells + X], g[Y * cells + X1], sx), lerp(g[Y1 * cells + X], g[Y1 * cells + X1], sx), sy);
  };
}
function fbm(seed: number, base = 4, oct = 5): (u: number, v: number) => number {
  const l = Array.from({ length: oct }, (_, i) => lattice(base << i, seed + i * 17));
  return (u, v) => { let s = 0, a = 0.5, n = 0; for (const f of l) { s += f(u, v) * a; n += a; a *= 0.55; } return s / n; };
}
/** Distance to the nearest border between cells, for cracks and floes; second value names the cell. */
function voronoi(cells: number, seed: number): (u: number, v: number) => [number, number] {
  const r = new Rng(seed), px = new Float32Array(cells * cells), py = new Float32Array(cells * cells); for (let i = 0; i < px.length; i++) { px[i] = 0.15 + 0.7 * r.next(); py[i] = 0.15 + 0.7 * r.next(); }
  return (u, v) => {
    const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y); let a = 9, b = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = (((xi + i) % cells) + cells) % cells, cy = (((yi + j) % cells) + cells) % cells, k = cy * cells + cx, d = Math.hypot(xi + i + px[k] - x, yi + j + py[k] - y); if (d < a) { b = a; a = d; id = k; } else if (d < b) b = d; }
    return [b - a, id];
  };
}
/** Offset rows of blocks: [distance to the joint, id]. */
function bricks(rows: number, cols: number, seed: number): (u: number, v: number) => [number, number] {
  const r = new Rng(seed), off = Array.from({ length: rows }, (_, i) => (i % 2 ? 0.5 : 0) + r.range(-0.12, 0.12));
  return (u, v) => { const y = v * rows, yi = Math.floor(y) % rows, x = u * cols + off[yi], xi = ((Math.floor(x) % cols) + cols) % cols, fx = x - Math.floor(x), fy = y - Math.floor(y); return [Math.min(Math.min(fx, 1 - fx) / cols * rows, Math.min(fy, 1 - fy)), yi * cols + xi]; };
}

interface Painted { map: THREE.Texture; normal: THREE.Texture }
const painted = new Map<StoneKind, Painted>();
function paint(kind: StoneKind): Painted {
  const ready = painted.get(kind); if (ready) return ready;
  const h = new Float32Array(N * N), rgb = new Uint8ClampedArray(N * N * 4), big = fbm(3, 3, 4), fine = fbm(9, 16, 4), hue = fbm(21, 2, 3);
  const cell = kind === 'pave' ? bricks(4, 4, 5) : kind === 'plank' ? bricks(5, 1, 8) : kind === 'metal' ? bricks(2, 2, 2) : voronoi(kind === 'ice' ? 5 : 4, 12), crack = voronoi(3, 31);
  const pick = (id: number, s: number): number => { const x = Math.sin(id * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
  const put = (i: number, r: number, g: number, b: number): void => { rgb[i * 4] = r; rgb[i * 4 + 1] = g; rgb[i * 4 + 2] = b; rgb[i * 4 + 3] = 255; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, v = y / N, B = big(u, v), F = fine(u, v), H = hue(u, v), [e, id] = cell(u, v), wob = e + (F - 0.5) * 0.05;
    if (kind === 'pave' || kind === 'plank') {
      const groove = clamp(wob / (kind === 'pave' ? 0.07 : 0.045)), tone = 0.72 + pick(id, 1) * 0.4, c = kind === 'plank' && crack(u * 1, v)[0] < 0.02 + F * 0.02 ? 0.75 : 1;
      h[i] = groove * (0.75 + pick(id, 2) * 0.25) + F * 0.22 + B * 0.12 - (1 - c) * 0.5;
      const k = (0.55 + 0.45 * groove) * tone * (0.82 + F * 0.36) * c, moss = kind === 'pave' ? clamp((H - 0.56) * 5) * (1 - groove * 0.75) : 0;
      put(i, lerp(158 * k, 92, moss * 0.6), lerp(142 * k, 104, moss * 0.6), lerp(124 * k, 58, moss * 0.6));
    } else if (kind === 'rough') {
      const g = clamp(e / 0.09); h[i] = B * 0.9 + F * 0.45 + g * 0.25; const k = (0.5 + B * 0.55 + F * 0.25) * (0.65 + 0.35 * g); put(i, 104 * k, 92 * k, 88 * k);
    } else if (kind === 'ice') {
      const g = clamp(e / 0.028), c2 = clamp(crack(u, v)[0] / 0.018), k = 0.75 + B * 0.35, snow = clamp((H + F * 0.35 - 0.72) * 6);
      h[i] = 0.6 + g * 0.12 + c2 * 0.08 + snow * 0.25 + F * 0.04; const w = (1 - g) * 0.55 + (1 - c2) * 0.35 + snow * 0.85;
      put(i, lerp(118 * k, 236, clamp(w)), lerp(186 * k, 246, clamp(w)), lerp(212 * k, 252, clamp(w)));
    } else if (kind === 'metal') {
      const g = clamp(wob / 0.03), cx = (u * 2) % 1, cy = (v * 2) % 1, rd = Math.min(...[[0.09, 0.09], [0.91, 0.09], [0.09, 0.91], [0.91, 0.91]].map(([a, b]) => Math.hypot(cx - a, cy - b))), rivet = clamp((0.045 - rd) / 0.012), rust = clamp((H + F * 0.5 - 0.78) * 5);
      const brush = lattice4(v, u) * 0.12; h[i] = g * 0.6 + rivet * 0.5 + F * 0.05 + rust * 0.12; const k = (0.62 + 0.38 * g) * (0.8 + pick(id, 3) * 0.2 + brush) + rivet * 0.25;
      put(i, lerp(150 * k, 132, rust), lerp(112 * k, 70, rust), lerp(72 * k, 44, rust));
    } else { const g = clamp(e / 0.06); h[i] = B * 0.5 + F * 0.3 + g * 0.35; const k = (0.72 + B * 0.3 + F * 0.12) * (0.75 + 0.25 * g); put(i, 226 * k, 212 * k, 184 * k); }
  }
  const nrm = new Uint8ClampedArray(N * N * 4), str = kind === 'ice' ? 2.2 : kind === 'metal' ? 3 : 4.2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, dx = (h[y * N + ((x + N - 1) % N)] - h[y * N + ((x + 1) % N)]) * str, dy = (h[((y + N - 1) % N) * N + x] - h[((y + 1) % N) * N + x]) * str, l = Math.hypot(dx, dy, 1);
    nrm[i * 4] = (dx / l) * 127 + 128; nrm[i * 4 + 1] = (-dy / l) * 127 + 128; nrm[i * 4 + 2] = 127 / l + 128; nrm[i * 4 + 3] = 255;
  }
  const tex = (data: Uint8ClampedArray, srgb: boolean): THREE.Texture => { const c = document.createElement('canvas'); c.width = c.height = N; c.getContext('2d')!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, N, N), 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const p = { map: tex(rgb, true), normal: tex(nrm, false) }; painted.set(kind, p); return p;
}
const lattice4 = lattice(64, 77);

const mats = new Map<string, THREE.MeshStandardMaterial>();
export function stone(kind: StoneKind, o: { tint?: string; glow?: number; vertexColors?: boolean; /** May snow lie on it? */ snow?: boolean } = {}): THREE.MeshStandardMaterial {
  const key = `${kind}|${o.tint ?? ''}|${o.glow ?? 0}|${o.vertexColors ? 1 : 0}|${o.snow === false ? 0 : 1}`; let m = mats.get(key);
  if (!m) {
    const p = paint(kind);
    m = new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.normal, color: o.tint ?? '#ffffff', roughness: kind === 'ice' ? 0.16 : kind === 'metal' ? 0.42 : 0.88, metalness: kind === 'metal' ? 0.65 : 0, vertexColors: !!o.vertexColors });
    if (kind === 'ice') { m.emissive.set('#0d4a66'); m.emissiveIntensity = 0.3; }
    m.userData.shared = true; m.name = `arena-${kind}`; m = patchMaterial(m, { snow: o.snow }) as THREE.MeshStandardMaterial; mats.set(key, m);
  }
  return m;
}
/** Flat colour that glows: runes, furnace light, marks. */
const glows = new Map<string, THREE.MeshStandardMaterial>();
export function glow(color: string, strength = 2.2): THREE.MeshStandardMaterial {
  const key = `${color}|${strength}`; let m = glows.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: '#120c0a', emissive: color, emissiveIntensity: strength, roughness: 0.6 }); m.userData.shared = true; glows.set(key, m); }
  return m;
}

// ---------------------------------------------------------------------------------------------------------- shapes
export type P2 = readonly [number, number];
export interface PrismOptions {
  /** Height of the walking surface. Default 0. */ top?: number;
  height: number;
  /** Rounded upper edge. */ bevel?: number;
  /** Outline shrinks to this share at the bottom: hanging rocks. */ taper?: number;
  /** Bottom points are pushed down by up to this much, for torn rock. */ torn?: number;
  /** Texture repeats per unit. */ uv?: number;
  /** Polar texture: u along the arc, v along the radius. Give the arc length per turn in repeats. */ polar?: number;
  seed?: number;
}
/** Stands on an outline in the XZ plane (counter-clockwise seen from above or not: it is fixed here). */
export function prism(outline: readonly P2[], o: PrismOptions): THREE.BufferGeometry {
  const pts = outline.map((p) => new THREE.Vector2(p[0], p[1])); if (THREE.ShapeUtils.area(pts) > 0) pts.reverse(); // clockwise in (x, z) = up-facing top
  const n = pts.length, top = o.top ?? 0, b = o.bevel ?? 0, bottom = top - o.height, k = o.taper ?? 1, s = o.uv ?? 0.25, r = new Rng(o.seed ?? 7);
  const c = pts.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(n), inset = pts.map((p, i) => {
    const a = pts[(i + n - 1) % n], q = pts[(i + 1) % n], e1 = p.clone().sub(a).normalize(), e2 = q.clone().sub(p).normalize(), nx = e1.y + e2.y, ny = -(e1.x + e2.x), l = Math.hypot(nx, ny) || 1, m = Math.min(2, 1 / Math.max(0.35, (1 + e1.dot(e2)) / 2) ** 0.5);
    return new THREE.Vector2(p.x - (nx / l) * b * m * -1, p.y - (ny / l) * b * m * -1);
  });
  // The inward side depends on the winding: check once.
  if (b > 0 && Math.abs(THREE.ShapeUtils.area(inset)) > Math.abs(THREE.ShapeUtils.area(pts))) for (let i = 0; i < n; i++) inset[i].set(2 * pts[i].x - inset[i].x, 2 * pts[i].y - inset[i].y);
  const low = pts.map((p) => ({ x: lerp(c.x, p.x, k) + (o.torn ? r.range(-0.2, 0.2) * o.torn : 0), z: lerp(c.y, p.y, k) + (o.torn ? r.range(-0.2, 0.2) * o.torn : 0), y: bottom - (o.torn ? r.next() * o.torn : 0) }));
  const pos: number[] = [], uv: number[] = [];
  const planar = (x: number, z: number): [number, number] => o.polar ? [(Math.atan2(x, z) / (Math.PI * 2)) * o.polar, Math.hypot(x, z) * s] : [x * s, z * s];
  const tri = (a: number[], q: number[], d: number[], ua: number[], uq: number[], ud: number[]): void => { pos.push(...a, ...q, ...d); uv.push(...ua, ...uq, ...ud); };
  for (const [i, j, l] of THREE.ShapeUtils.triangulateShape(inset, [])) {
    const A = inset[i], B = inset[j], C = inset[l], up = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) < 0, q = up ? B : C, d = up ? C : B;
    tri([A.x, top, A.y], [q.x, top, q.y], [d.x, top, d.y], planar(A.x, A.y), planar(q.x, q.y), planar(d.x, d.y));
  }
  let run = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, A = pts[i], B = pts[j], a = inset[i], q = inset[j], len = A.distanceTo(B), u0 = run * s, u1 = (run + len) * s; run += len;
    const quad = (p0: number[], p1: number[], p2: number[], p3: number[], v0: number, v1: number): void => { tri(p0, p2, p1, [u0, v0], [u1, v1], [u1, v0]); tri(p0, p3, p2, [u0, v0], [u0, v1], [u1, v1]); };
    // Outward is on the left of a clockwise walk seen from above.
    if (b > 0) quad([a.x, top, a.y], [q.x, top, q.y], [B.x, top - b, B.y], [A.x, top - b, A.y], 0, b * s * 1.4);
    quad([A.x, top - b, A.y], [B.x, top - b, B.y], [low[j].x, low[j].y, low[j].z], [low[i].x, low[i].y, low[i].z], b * s, o.height * s);
  }
  for (const [i, j, l] of THREE.ShapeUtils.triangulateShape(low.map((p) => new THREE.Vector2(p.x, p.z)), [])) {
    const A = low[i], B = low[j], C = low[l], up = (B.x - A.x) * (C.z - A.z) - (B.z - A.z) * (C.x - A.x) < 0, q = up ? C : B, d = up ? B : C;
    tri([A.x, A.y, A.z], [q.x, q.y, q.z], [d.x, d.y, d.z], [A.x * s, A.z * s], [q.x * s, q.z * s], [d.x * s, d.z * s]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
/** Piece of a ring between two radii and two angles (0 = +z). r0 = 0 gives a slice of cake. */
export function wedge(r0: number, r1: number, a0: number, a1: number, gap = 0.05): P2[] {
  const out: P2[] = [], n = Math.max(2, Math.round((a1 - a0) / 0.13)), at = (r: number, a: number): P2 => [Math.sin(a) * r, Math.cos(a) * r];
  const g1 = gap / r1, g0 = r0 > 0 ? gap / r0 : 0;
  for (let i = 0; i <= n; i++) out.push(at(r1 - gap, lerp(a0 + g1, a1 - g1, i / n)));
  if (r0 <= 0.01) out.push([0, 0]); else for (let i = n; i >= 0; i--) out.push(at(r0 + gap, lerp(a0 + g0, a1 - g0, i / n)));
  return out;
}
export const circle = (r: number, n = 40): P2[] => Array.from({ length: n }, (_, i) => [Math.sin((i / n) * Math.PI * 2) * r, Math.cos((i / n) * Math.PI * 2) * r]);
export function gear(r: number, teeth: number, depth: number): P2[] {
  const out: P2[] = [], s = (Math.PI * 2) / teeth, at = (q: number, a: number): void => { out.push([Math.sin(a) * q, Math.cos(a) * q]); };
  for (let i = 0; i < teeth; i++) { const a = i * s; at(r, a); at(r, a + s * 0.24); at(r + depth, a + s * 0.36); at(r + depth, a + s * 0.68); at(r, a + s * 0.8); }
  return out;
}
/** Corner points for a convex collider of an outline. */
export function hullPoints(outline: readonly P2[], top: number, height: number): Float32Array { const a = new Float32Array(outline.length * 6); outline.forEach((p, i) => { a.set([p[0], top, p[1], p[0], top - height, p[1]], i * 6); }); return a; }

/** Merge plain geometries (position, normal, uv) into one. */
export function join(list: { g: THREE.BufferGeometry; m?: THREE.Matrix4 }[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  for (const { g, m } of list) {
    const q = g.index ? g.toNonIndexed() : g.clone(); if (!q.getAttribute('normal')) q.computeVertexNormals(); if (m) q.applyMatrix4(m);
    const P = q.getAttribute('position').array, M = q.getAttribute('normal').array, U = q.getAttribute('uv')?.array; for (let i = 0; i < P.length; i++) { pos.push(P[i]); nor.push(M[i]); } for (let i = 0; i < (P.length / 3) * 2; i++) uv.push(U ? U[i] : 0);
    const C = q.getAttribute('color')?.array; if (C) for (let i = 0; i < C.length; i++) col.push(C[i]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (col.length === pos.length) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
