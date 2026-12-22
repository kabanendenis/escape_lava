// The ruined summit: a carved stone floor of nineteen slabs over the lava, old pillars to hide behind, a rim of basalt, and
// the clouds far below. Slabs heat up, sink and come back; pillars glow, melt and fall over. Everything is built here, no files.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { G, RAPIER, type Mover } from '../../core/physics';
import { clamp, damp, lerp, Rng, smooth } from '../../core/math';
import { patchMaterial, rockMaterial } from '../../fx/materials';
import { GLSL_ENV, envRefs } from '../../fx/shared';
import type { Lava } from '../../fx/lava';

export const R0 = 7, R1 = 15, R2 = 24.4, RIM = 25.2;
const TAU = Math.PI * 2, GAP = 0.14, SPAN = 52;
export interface Tile { i: number; ring: 0 | 1 | 2; a: number; /** middle of the slab */ x: number; z: number; mover: Mover; mat: THREE.MeshStandardMaterial; side: THREE.MeshStandardMaterial; y: number; want: number; heat: number; state: 'up' | 'warn' | 'down'; t: number; safe: boolean }
export interface Pillar { x: number; z: number; mover: Mover; mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; tile: Tile; alive: boolean; heat: number; fall: number; melt: number; k: number; dx: number; dz: number }
export interface Ballista { x: number; z: number; yaw: number; root: THREE.Object3D; head: THREE.Object3D; bolt: THREE.Object3D; tile: Tile; ready: number; aim: number; tilt: number }
export interface Shard { x: number; z: number; y: number; on: boolean; wait: number; tile: Tile }

const DOWN_Y = -7;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

// ---- The carved floor, drawn once: a height picture for the relief, a colour picture, and the cracks that glow when a slab gets hot. ----
function floorTextures(size: number): { map: THREE.Texture; normal: THREE.Texture; glow: THREE.Texture } {
  const rng = new Rng(11), mk = (): [HTMLCanvasElement, CanvasRenderingContext2D] => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true })!; g.setTransform(size / SPAN, 0, 0, size / SPAN, size / 2, size / 2); return [c, g]; };
  const [hc, h] = mk(), [cc, c] = mk(), [gc, g] = mk();
  h.fillStyle = '#b4b4b4'; h.fillRect(-30, -30, 60, 60); c.fillStyle = '#93826f'; c.fillRect(-30, -30, 60, 60); g.fillStyle = '#000'; g.fillRect(-30, -30, 60, 60);
  const wedge = (x: CanvasRenderingContext2D, r0: number, r1: number, a0: number, a1: number): void => { x.beginPath(); x.arc(0, 0, r1, a0, a1); x.arc(0, 0, r0, a1, a0, true); x.closePath(); };
  // Paving: rings of stones, each with a tone of its own and a worn edge.
  const ring = (r0: number, r1: number, n: number, off: number, tone: number, raise = 0): void => {
    for (let i = 0; i < n; i++) {
      const a0 = ((i + off) / n) * TAU, a1 = ((i + 1 + off) / n) * TAU, v = rng.next(), l = tone + (v - 0.5) * 16, hue = 26 + rng.range(-8, 10);
      wedge(c, r0, r1, a0, a1); c.fillStyle = `hsl(${hue} ${15 + v * 9}% ${l}%)`; c.fill();
      wedge(h, r0, r1, a0, a1); const b = Math.round(168 + raise + v * 34); h.fillStyle = `rgb(${b},${b},${b})`; h.fill();
      h.lineWidth = 0.16; h.strokeStyle = '#4a4a4a'; h.stroke(); h.lineWidth = 0.36; h.strokeStyle = 'rgba(90,90,90,.35)'; h.stroke();
      c.lineWidth = 0.13; c.strokeStyle = 'rgba(38,26,22,.8)'; c.stroke();
    }
  };
  ring(19.6, 26, 36, 0.3, 40); ring(16.6, 19.6, 30, 0, 45); ring(11.8, 15.1, 24, 0.5, 42); ring(8.6, 11.8, 18, 0, 46); ring(0, 6.1, 1, 0, 47);
  // Two bands of carving: flames that all lean one way, and old letters.
  const band = (r0: number, r1: number, n: number, tone: string, draw: (x: CanvasRenderingContext2D, w: number, hh: number, i: number) => void): void => {
    wedge(c, r0, r1, 0, TAU); c.fillStyle = tone; c.fill(); h.fillStyle = '#9a9a9a'; wedge(h, r0, r1, 0, TAU); h.fill();
    for (const r of [r0, r1]) { h.beginPath(); h.arc(0, 0, r, 0, TAU); h.lineWidth = 0.2; h.strokeStyle = '#e6e6e6'; h.stroke(); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.lineWidth = 0.2; c.strokeStyle = '#b8a48c'; c.stroke(); }
    for (let i = 0; i < n; i++) for (const [x, col] of [[h, '#f0f0f0'], [c, '#c2ab8c']] as const) { x.save(); x.rotate((i / n) * TAU); x.translate(0, -r0); x.fillStyle = x.strokeStyle = col; x.lineWidth = 0.17; x.lineCap = 'round'; draw(x, (TAU * r0) / n, r1 - r0, i); x.restore(); }
  };
  band(6.1, 8.6, 20, '#5e4c40', (x, w, hh) => { x.beginPath(); x.moveTo(-w * 0.46, -0.25); x.quadraticCurveTo(-w * 0.1, -hh * 0.55, w * 0.32, -hh + 0.22); x.quadraticCurveTo(w * 0.22, -hh * 0.5, w * 0.46, -0.25); x.closePath(); x.fill(); });
  band(15.1, 16.6, 44, '#54463d', (x, w, hh, i) => { const k = (i * 7) % 5, t = -hh + 0.3, b = -0.3; x.beginPath(); x.moveTo(0, t); x.lineTo(0, b); if (k > 0) { x.moveTo(-w * 0.22, lerp(t, b, 0.3)); x.lineTo(w * 0.22, lerp(t, b, 0.1)); } if (k > 2) { x.moveTo(-w * 0.22, lerp(t, b, 0.9)); x.lineTo(w * 0.24, lerp(t, b, 0.6)); } if (k === 1 || k === 4) { x.moveTo(w * 0.26, t); x.lineTo(w * 0.26, b); } x.stroke(); });
  // The dragon of the mountain in the middle, coiled around the sun.
  for (const [x, col, dark] of [[h, '#f4f4f4', '#6c6c6c'], [c, '#c9b08d', '#4d3d34']] as const) {
    x.beginPath(); x.arc(0, 0, 5.5, 0, TAU); x.lineWidth = 0.22; x.strokeStyle = col; x.stroke(); x.fillStyle = dark; x.beginPath(); x.arc(0, 0, 5.2, 0, TAU); x.fill();
    x.strokeStyle = col; x.fillStyle = col; x.lineCap = 'round'; x.lineJoin = 'round';
    for (let i = 0; i <= 70; i++) { const k = i / 70, a = -0.6 + k * 4.9, r = 3.9 - k * 1.1, w = 0.10 + Math.sin(Math.min(1, k * 1.25) * Math.PI) * 0.62; x.beginPath(); x.arc(Math.cos(a) * r, Math.sin(a) * r, w, 0, TAU); x.fill(); if (i % 6 === 3 && i > 8 && i < 62) { x.save(); x.translate(Math.cos(a) * (r + w * 0.8), Math.sin(a) * (r + w * 0.8)); x.rotate(a + Math.PI / 2); x.beginPath(); x.moveTo(-0.28, 0); x.lineTo(-0.02, -0.62); x.lineTo(0.28, 0); x.fill(); x.restore(); } }
    x.save(); x.translate(Math.cos(4.3) * 2.8, Math.sin(4.3) * 2.8); x.rotate(4.3 + 1.75); x.beginPath(); x.moveTo(-0.7, 0.5); x.lineTo(-1.5, 1.2); x.lineTo(-0.5, 1.0); x.lineTo(1.5, 0.62); x.lineTo(1.9, 0.1); x.lineTo(0.5, 0.05); x.lineTo(1.6, -0.45); x.lineTo(0.2, -0.6); x.lineTo(-1.6, -0.9); x.closePath(); x.fill(); x.restore();
    x.beginPath(); for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, r = i % 2 ? 1.0 : 1.75; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fill();
  }
  // Cracks, chips, soot. The same cracks light up in the glow picture.
  for (let i = 0; i < 46; i++) {
    let a = rng.next() * TAU, r = i < 14 ? rng.range(1, 7) : rng.range(7, 24), x = Math.cos(a) * r, y = Math.sin(a) * r; a = rng.next() * TAU; const n = rng.int(5, 12), pts: [number, number][] = [[x, y]];
    for (let k = 0; k < n; k++) { a += rng.range(-0.7, 0.7); const l = rng.range(0.4, 1.3); x += Math.cos(a) * l; y += Math.sin(a) * l; pts.push([x, y]); }
    for (const [t, col, w] of [[h, '#2c2c2c', 0.1], [c, '#2a1c17', 0.09], [g, '#ff7a22', 0.13]] as const) { t.beginPath(); pts.forEach((p, k) => (k ? t.lineTo(...p) : t.moveTo(...p))); t.lineWidth = w; t.strokeStyle = col; t.lineJoin = 'round'; t.stroke(); }
    g.lineWidth = 0.55; g.strokeStyle = 'rgba(255,70,10,.22)'; g.stroke();
  }
  for (let i = 0; i < 700; i++) { const a = rng.next() * TAU, r = Math.sqrt(rng.next()) * 25, x = Math.cos(a) * r, y = Math.sin(a) * r, s = rng.range(0.03, 0.16), v = rng.chance(0.5); h.fillStyle = v ? 'rgba(40,40,40,.5)' : 'rgba(250,250,250,.25)'; h.beginPath(); h.ellipse(x, y, s, s * rng.range(0.4, 1), a, 0, TAU); h.fill(); c.fillStyle = v ? 'rgba(30,20,16,.35)' : 'rgba(255,240,215,.16)'; c.fill(new Path2D()); c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill(); }
  for (let i = 0; i < 26; i++) { const a = rng.next() * TAU, r = rng.range(3, 24), x = Math.cos(a) * r, y = Math.sin(a) * r, s = rng.range(1.2, 4), f = c.createRadialGradient(x, y, 0, x, y, s); f.addColorStop(0, `rgba(24,15,14,${rng.range(0.15, 0.42)})`); f.addColorStop(1, 'rgba(24,15,14,0)'); c.fillStyle = f; c.fillRect(x - s, y - s, s * 2, s * 2); }
  // Height → normals.
  const src = h.getImageData(0, 0, size, size).data, out = new Uint8Array(size * size * 4), noise = new Rng(5);
  const at = (x: number, y: number): number => src[(((y + size) % size) * size + ((x + size) % size)) * 4];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, n = (noise.next() - 0.5) * 9, dx = (at(x - 1, y) - at(x + 1, y) + n) / 70, dy = (at(x, y - 1) - at(x, y + 1) - n) / 70, l = 1 / Math.hypot(dx, dy, 1);
    out[i] = (dx * l * 0.5 + 0.5) * 255; out[i + 1] = (-dy * l * 0.5 + 0.5) * 255; out[i + 2] = (l * 0.5 + 0.5) * 255; out[i + 3] = 255;
  }
  const nt = new THREE.DataTexture(out, size, size, THREE.RGBAFormat); nt.flipY = true; const map = new THREE.CanvasTexture(cc); map.colorSpace = THREE.SRGBColorSpace; const glow = new THREE.CanvasTexture(gc); glow.colorSpace = THREE.SRGBColorSpace;
  for (const t of [nt, map, glow]) { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; }
  return { map, normal: nt, glow };
}

/** One slab: a flat top with a chipped bevel, then rock that narrows downwards. Local to the middle (cx, cz). */
export function slab(r0: number, r1: number, a0: number, a1: number, cx: number, cz: number, rng: Rng, deep: number): { geo: THREE.BufferGeometry; hull: Float32Array } {
  const full = r0 <= 0, no = full ? 28 : Math.max(5, Math.round(((a1 - a0) * r1) / 1.5)), ni = full ? 1 : Math.max(3, Math.round(((a1 - a0) * r0) / 1.5)), edge: [number, number][] = [];
  const g0 = full ? 0 : GAP / Math.max(r0, 1), g1 = full ? 0 : GAP / r1, chip = (): number => (rng.chance(0.24) ? -rng.range(0.1, 0.42) : -rng.range(0, 0.06));
  for (let i = 0; i <= no - (full ? 1 : 0); i++) { const a = lerp(a0 + g1, a1 - g1, i / no), r = r1 - GAP / 2 + chip(); edge.push([Math.sin(a) * r, Math.cos(a) * r]); }
  if (!full) for (let i = ni; i >= 0; i--) { const a = lerp(a0 + g0, a1 - g0, i / ni), r = r0 + GAP / 2 - chip() * 0.6; edge.push([Math.sin(a) * r, Math.cos(a) * r]); }
  const n = edge.length, pos: number[] = [], uv: number[] = [], top: number[] = [], sid: number[] = [], put = (x: number, y: number, z: number): number => { pos.push(x - cx, y, z - cz); uv.push(x / SPAN + 0.5, 0.5 - z / SPAN); return pos.length / 3 - 1; };
  const mx = edge.reduce((s, p) => s + p[0], 0) / n, mz = edge.reduce((s, p) => s + p[1], 0) / n;
  const inset = (p: [number, number], d: number): [number, number] => { const dx = mx - p[0], dz = mz - p[1], l = Math.hypot(dx, dz) || 1; return [p[0] + (dx / l) * d, p[1] + (dz / l) * d]; };
  const t0 = edge.map((p) => put(...((q) => [q[0], 0, q[1]] as [number, number, number])(inset(p, 0.14)))), t1 = edge.map((p) => put(p[0], -0.13, p[1]));
  const shape = t0.map((_, i) => new THREE.Vector2(edge[i][0], edge[i][1]));
  for (const f of THREE.ShapeUtils.triangulateShape(shape, [])) { const [A, B, C2] = f.map((i) => t0[i]); const ax = pos[A * 3], az = pos[A * 3 + 2], cr = (pos[B * 3 + 2] - az) * (pos[C2 * 3] - ax) - (pos[B * 3] - ax) * (pos[C2 * 3 + 2] - az); if (cr > 0) top.push(A, B, C2); else top.push(A, C2, B); }
  let area = 0; for (let i = 0; i < n; i++) { const p = edge[i], q = edge[(i + 1) % n]; area += p[1] * q[0] - p[0] * q[1]; } const ccw = area > 0;
  const quad = (out: number[], a: number, b: number, c: number, d: number): void => { if (ccw) out.push(a, b, c, b, d, c); else out.push(a, c, b, b, c, d); };
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; quad(top, t0[i], t0[j], t1[i], t1[j]); }
  // Rock below, its own vertices so that the edge stays hard.
  const rows = [-0.13, -0.9, -2.1, -deep], ins = [0, 0.12, 0.7, 1.9]; let prev: number[] = [];
  rows.forEach((y, r) => { const cur = edge.map((p) => { const q = inset(p, r ? ins[r] + rng.range(-0.25, 0.25) * Math.min(1, r) : 0); return put(q[0], y + (r ? rng.range(-0.2, 0.2) : 0), q[1]); }); if (r) for (let i = 0; i < n; i++) { const j = (i + 1) % n; quad(sid, prev[i], prev[j], cur[i], cur[j]); } prev = cur; });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex([...top, ...sid]); geo.addGroup(0, top.length, 0); geo.addGroup(top.length, sid.length, 1); geo.computeVertexNormals();
  const hull = new Float32Array(n * 6); edge.forEach((p, i) => { hull.set([p[0] - cx, 0, p[1] - cz, p[0] - cx, -1.6, p[1] - cz], i * 6); });
  return { geo, hull };
}

function pillarGeometry(rng: Rng): THREE.BufferGeometry {
  // Drums of an old column with flutes, a broken top.
  const pts: [number, number][] = [[1.75, 0], [1.75, 0.5], [1.5, 0.62], [1.42, 0.9], [1.24, 1.1], [1.18, 2.7], [1.24, 2.78], [1.16, 2.86], [1.12, 4.5], [1.18, 4.58], [1.1, 4.66], [1.06, 6.4], [0.5, 6.7], [0, 6.55]], seg = 20, pos: number[] = [], idx: number[] = [];
  pts.forEach(([r, y], j) => { for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, fl = j > 4 && j < 12 && i % 2 ? 0.9 : 1, br = j > 10 ? Math.sin(a * 2 + 1) * 0.45 + rng.range(-0.2, 0.2) : 0; const k = r * fl * (1 + rng.range(-0.012, 0.012)); pos.push(Math.sin(a) * k, y + br, Math.cos(a) * k); } });
  for (let j = 0; j + 1 < pts.length; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + ((i + 1) % seg), c = a + seg, d = b + seg; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const f = g.toNonIndexed(); g.dispose(); f.computeVertexNormals(); return f;
}

const CLOUD_VERT = /* glsl */`
${GLSL_ENV}
varying vec3 vW; varying float vH;
float ch(vec2 p){ return elSoft(p * .0016 + vec2(elTime * .0007, 0.)).r * .62 + elSoft(p * .0052 - vec2(0., elTime * .0011)).r * .38; }
void main(){ vec3 p = (modelMatrix * vec4(position, 1.)).xyz; float r = length(p.xz); float a = smoothstep(900., 200., r); vH = ch(p.xz); p.y += (vH - .5) * 34. * a - smoothstep(110., 60., r) * 9.; vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
const CLOUD_FRAG = /* glsl */`
${GLSL_ENV}
varying vec3 vW; varying float vH; uniform vec3 uLit; uniform vec3 uShade;
float ch(vec2 p){ return elSoft(p * .0016 + vec2(elTime * .0007, 0.)).r * .62 + elSoft(p * .0052 - vec2(0., elTime * .0011)).r * .38; }
float fine(vec2 p){ return elSoft(p * .017 + vec2(elTime * .002, 0.)).r * .6 + elSoft(p * .041).g * .4; }
void main(){
  float e = 5.; vec2 p = vW.xz; float h = ch(p) + fine(p) * .17; vec2 s = normalize(elSunDir.xz + 1e-4);
  float lit = clamp((h - ch(p + s * 26.) - fine(p + s * e) * .17) * 4.2 + .5, 0., 1.);
  vec3 to = vW - cameraPosition; float d = length(to); vec3 sky = elFogAt(to / d);
  vec3 c = mix(uShade, uLit, lit) * (.72 + .5 * smoothstep(.3, .8, h)); c = mix(c, sky, .18 + .82 * (1. - exp(-d * d * 1.9e-6)));
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Arena {
  readonly tiles: Tile[] = []; readonly pillars: Pillar[] = []; readonly ballistas: Ballista[] = []; readonly shards: Shard[] = [];
  lava!: Lava; lavaY = -3.4;
  private readonly rng: Rng; private shardMesh!: THREE.InstancedMesh; private t = 0; private readonly clouds: THREE.Mesh; private readonly cloudU = { uLit: { value: new THREE.Color('#ffd9b0') }, uShade: { value: new THREE.Color('#7a5a78') } };
  onSink: ((t: Tile) => void) | null = null; onSplash: ((t: Tile) => void) | null = null;
  readonly boltGeo: THREE.BufferGeometry; readonly iceMat: THREE.MeshStandardMaterial;

  constructor(private readonly ctx: Ctx, seed: number) {
    const { scene, physics, quality } = ctx; this.rng = new Rng(seed + 40); const rng = new Rng(21);
    const tex = this.tex = floorTextures(quality.tier === 'low' ? 1024 : 2048), rock = (): THREE.MeshStandardMaterial => rockMaterial({ dark: '#2a2326', light: '#85756a', cracks: 1.3, crackHeight: 2.2, scale: 0.9 });
    const add = (ring: 0 | 1 | 2, r0: number, r1: number, a0: number, a1: number): void => {
      const a = (a0 + a1) / 2, r = ring ? (r0 + r1) / 2 : 0, x = Math.sin(a) * r, z = Math.cos(a) * r, { geo, hull } = slab(r0, r1, a0, a1, x, z, rng, ring === 2 ? 4.4 : 5.4);
      const mat = patchMaterial(new THREE.MeshStandardMaterial({ map: tex.map, normalMap: tex.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.88, emissiveMap: tex.glow, emissive: 0xffffff, emissiveIntensity: 0 }), { snow: false }), side = rock(); side.emissive = new THREE.Color('#ff4208'); side.emissiveIntensity = 0;
      const mesh = new THREE.Mesh(geo, [mat, side]); mesh.castShadow = ring !== 0; mesh.receiveShadow = true; scene.add(mesh);
      const y = ring ? rng.range(-0.1, 0.06) : 0, mover = physics.mover(mesh, { x, y, z }, [RAPIER.ColliderDesc.convexHull(hull)!], { tag: { surface: 'stone' } });
      this.tiles.push({ i: this.tiles.length, ring, a, x, z, mover, mat, side, y, want: y, heat: 0, state: 'up', t: 0, safe: true });
    };
    add(0, 0, R0, 0, TAU); for (let i = 0; i < 6; i++) add(1, R0, R1, (i / 6) * TAU, ((i + 1) / 6) * TAU); for (let i = 0; i < 12; i++) add(2, R1, R2, ((i - 0.5) / 12) * TAU, ((i + 0.5) / 12) * TAU);
    for (let i = 0; i < 6; i++) this.pillar(this.tiles[8 + i * 2], rng);
    this.boltGeo = crystalGeometry(); this.iceMat = patchMaterial(new THREE.MeshStandardMaterial({ color: '#9fe6ff', roughness: 0.12, metalness: 0.1, emissive: '#1d7fb8', emissiveIntensity: 0.55, flatShading: true }), { snow: false });
    for (const i of [8, 12, 16]) this.ballista(this.tiles[i]);
    this.crystals(); this.rim(rng); this.ruins(); this.clouds = this.sky();
    const wall: RAPIER.ColliderDesc[] = []; for (let i = 0; i < 32; i++) { const a = (i / 32) * TAU; wall.push(RAPIER.ColliderDesc.cuboid(2.7, 12, 0.6).setTranslation(Math.sin(a) * (RIM + 0.6), 6, Math.cos(a) * (RIM + 0.6)).setRotation(_q.setFromAxisAngle(_p.set(0, 1, 0), a).clone())); }
    physics.mover(null, { x: 0, y: 0, z: 0 }, wall, { tag: { noGrab: true }, member: G.NOCAM });
    this.lava = ctx.fx.createLava({ shape: 'circle', size: 92, level: this.lavaY, swell: 0.16, bubbles: 16, open: 0.34 });
  }

  // ---- Building ----
  private pillar(tile: Tile, rng: Rng): void {
    const x = Math.sin(tile.a) * 17.6, z = Math.cos(tile.a) * 17.6, mat = rockMaterial({ dark: '#4a4040', light: '#b6a28e', cracks: 0, scale: 1.6, relief: 0.7 }); mat.emissive = new THREE.Color('#ff5a14'); mat.emissiveIntensity = 0;
    const mesh = new THREE.Mesh(pillarGeometry(rng), mat); mesh.castShadow = mesh.receiveShadow = true; mesh.rotation.y = rng.next() * TAU; this.ctx.scene.add(mesh);
    const mover = this.ctx.physics.mover(null, { x, y: 0, z }, [RAPIER.ColliderDesc.cylinder(3.2, 1.25).setTranslation(0, 3.2, 0)], { tag: { surface: 'stone', noGrab: true }, member: G.NOCAM });
    this.pillars.push({ x, z, mover, mesh, mat, tile, alive: true, heat: 0, fall: 0, melt: 0, k: 1, dx: 0, dz: 0 });
  }
  private ballista(tile: Tile): void {
    const { assets, scene, physics } = this.ctx, x = Math.sin(tile.a) * 21.6, z = Math.cos(tile.a) * 21.6, root = new THREE.Group(), head = new THREE.Group();
    const base = assets.model('turret_base'), bow = assets.model('crossbow_2handed'), bp = assets.part('turret_base'), wp = assets.part('crossbow_2handed'), kb = 2.0 / Math.max(bp.size.x, bp.size.z), kw = 4.2 / Math.max(wp.size.x, wp.size.z);
    base.scale.setScalar(kb); bow.scale.setScalar(kw); root.add(base, head); head.position.y = bp.max.y * kb + 0.15; head.add(bow); bow.position.y = -wp.min.y * kw * 0.4; if (wp.size.x > wp.size.z) bow.rotation.y = Math.PI / 2;
    const bolt = new THREE.Mesh(this.boltGeo, this.iceMat); bolt.scale.set(0.42, 0.42, 1.5); bolt.position.set(0, bow.position.y + 0.42, 0.7); bolt.castShadow = true; head.add(bolt);
    root.position.set(x, 0, z); root.traverse((o) => { o.castShadow = true; }); scene.add(root);
    physics.mover(null, { x, y: 0, z }, [RAPIER.ColliderDesc.cylinder(1, 1.05).setTranslation(0, 1, 0)], { tag: { noGrab: true, surface: 'wood' }, member: G.NOCAM });
    this.ballistas.push({ x, z, yaw: tile.a + Math.PI, root, head, bolt, tile, ready: 1, aim: tile.a + Math.PI, tilt: -0.3 });
  }
  private crystals(): void {
    for (const i of [10, 14, 18]) { const t = this.tiles[i]; this.shards.push({ x: Math.sin(t.a) * 21, z: Math.cos(t.a) * 21, y: 0, on: false, wait: 0, tile: t }); }
    for (const i of [2, 4, 6]) { const t = this.tiles[i]; this.shards.push({ x: t.x, z: t.z, y: 0, on: false, wait: 0, tile: t }); }
    this.shardMesh = new THREE.InstancedMesh(this.boltGeo, this.iceMat, this.shards.length * 3); this.shardMesh.castShadow = true; this.shardMesh.frustumCulled = false; this.ctx.scene.add(this.shardMesh);
  }
  /** Basalt all round, low where the camera looks over it, tall crags far behind. */
  private rim(rng: Rng): void {
    const { scene } = this.ctx, g = new THREE.CylinderGeometry(1, 1.06, 1, 6, 1).translate(0, 0.5, 0), list: [number, number, number, number, number][] = [];
    for (let k = 0; k < 4; k++) { const r = 26.9 + k * 1.75, n = Math.floor((TAU * r) / 2.0); for (let i = 0; i < n; i++) { const a = (i / n) * TAU + (k % 2 ? 0.035 : 0), w = Math.sin(a * 3 + 1) * 0.5 + Math.sin(a * 7) * 0.3; list.push([Math.sin(a) * (r + rng.range(-0.25, 0.25)), Math.cos(a) * (r + rng.range(-0.25, 0.25)), Math.max(-1.5, 0.2 + k * 0.5 + w * 1.5 + rng.range(-0.8, 0.9)), 1.0 + rng.range(0, 0.14), rng.next()]); } }
    for (let c = 0; c < 9; c++) { const a = (c / 9) * TAU + rng.range(-0.15, 0.15), r = rng.range(44, 52), top = rng.range(9, 21); for (let i = 0; i < 26; i++) { const x = Math.sin(a) * r + rng.range(-7, 7), z = Math.cos(a) * r + rng.range(-7, 7), d = Math.hypot(x - Math.sin(a) * r, z - Math.cos(a) * r); if (Math.hypot(x, z) > 38) list.push([x, z, top * Math.max(0.12, 1 - d / 9) + rng.range(-1, 1.2), rng.range(1.2, 1.7), rng.next()]); } }
    const m = new THREE.InstancedMesh(g, rockMaterial({ dark: '#1f1b20', light: '#6f635f', scale: 0.8, crackHeight: 3, cracks: 0.8 }), list.length), c = new THREE.Color();
    list.forEach(([x, z, h, s, v], i) => { _m.compose(_p.set(x, -9, z), _q.setFromEuler(_e.set((v - 0.5) * 0.05, v * 6, (v * 7 % 1 - 0.5) * 0.05)), _s.set(s, h + 9, s)); m.setMatrixAt(i, _m); m.setColorAt(i, c.setScalar(0.8 + v * 0.4)); });
    m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m);
    // The mountain falls away into the clouds.
    const rings = 16, seg = 96, pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= rings; j++) for (let i = 0; i < seg; i++) { const k = j / rings, a = (i / seg) * TAU, r = 33 + k * k * 120, n = Math.sin(a * 5 + j * 0.7) * 2.4 + Math.sin(a * 11 - j) * 1.3; pos.push(Math.sin(a) * (r + n), 1.2 - k * 60 + n * (0.3 + k) + (j === 0 ? -4 : 0), Math.cos(a) * (r + n)); }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + ((i + 1) % seg); idx.push(a, a + seg, b, b, a + seg, b + seg); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx); sg.computeVertexNormals(); const sm = new THREE.Mesh(sg, rockMaterial({ dark: '#241f24', light: '#6a5d5b', scale: 0.35, cracks: 0 })); sm.receiveShadow = true; scene.add(sm);
  }
  private ruins(): void {
    const { assets, scene } = this.ctx, items: { name: string; matrix: THREE.Matrix4 }[] = [];
    const put = (name: string, a: number, r: number, y: number, k: number, turn = 0, tip = 0): void => { items.push({ name, matrix: new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r), new THREE.Quaternion().setFromEuler(new THREE.Euler(tip, a + Math.PI + turn, 0, 'YXZ')), new THREE.Vector3(k, k, k)) }); };
    for (let i = 0; i < 4; i++) { const a = 0.52 + (i / 4) * TAU; put('wall_archedwindow_open', a, 37.5, 0.4, 2.6); put('wall_broken', a + 0.3, 38.5, 0.2, 2.6, 0.15); put('pillar', a - 0.17, 36.6, 0, 2.7); put('pillar', a + 0.165, 37, -0.6, 2.7, 0.1, 0.05); put('wall_cracked', a - 0.34, 38.8, -1, 2.6, -0.2); put('rubble_large', a + 0.05, 34.4, 0.5, 1.6, 1); }
    for (const m of assets.merged(items)) { m.castShadow = m.receiveShadow = true; scene.add(m); }
  }
  private sky(): THREE.Mesh {
    const g = new THREE.RingGeometry(40, 1500, 96, 48), p = g.getAttribute('position') as THREE.BufferAttribute; // more rings near the mountain
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y), k = (r - 40) / 1460, q = (40 + 1460 * k * k * 0.92 + 1460 * 0.08 * k) / r; p.setXY(i, x * q, y * q); }
    g.rotateX(-Math.PI / 2).translate(0, -27, 0);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'cloud-sea', vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, uniforms: { ...envRefs(), ...this.cloudU }, fog: false })); m.frustumCulled = false; this.ctx.scene.add(m); return m;
  }
  cloudColors(lit: string, shade: string): void { this.cloudU.uLit.value.set(lit); this.cloudU.uShade.value.set(shade); }

  // ---- Asking ----
  /** The slab under a point, or null over a gap or the lava. */
  tileAt(x: number, z: number): Tile | null {
    const r = Math.hypot(x, z); if (r < R0) return this.tiles[0]; if (r > R2 + 0.3) return null;
    const a = (Math.atan2(x, z) + TAU) % TAU; return r < R1 ? this.tiles[1 + Math.floor((a / TAU) * 6) % 6] : this.tiles[7 + Math.floor((a / TAU) * 12 + 0.5) % 12];
  }
  floorAt(x: number, z: number): number { return this.tileAt(x, z)?.mover.pos.y ?? this.lavaY; }
  /** The nearest slab that will still be there in a moment. */
  refuge(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    let best: Tile = this.tiles[0], d = Infinity;
    for (const t of this.tiles) { if (t.state !== 'up' || t.y < -0.5) continue; const q = (t.x - x) ** 2 + (t.z - z) ** 2 + (t.ring === 2 ? 30 : 0); if (q < d) { d = q; best = t; } }
    return out.set(best.x, best.mover.pos.y + 0.6, best.z);
  }
  /** First standing pillar on the way from A along a direction, and how far. */
  blockedBy(ax: number, az: number, bx: number, bz: number, wide = 1.15): Pillar | null {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1; let best: Pillar | null = null, near = l;
    for (const p of this.pillars) { if (!p.alive) continue; const px = p.x - ax, pz = p.z - az, along = (px * dx + pz * dz) / l; if (along < 0.5 || along > near) continue; if (Math.abs(px * dz - pz * dx) / l < wide) { near = along; best = p; } }
    return best;
  }

  // ---- Changing ----
  /** Phase 1: whole floor. 2: every second outer slab gone. 3: only half is left, the lava is at your boots. */
  setPhase(p: number, now = false): void {
    this.lavaY = p === 1 ? -3.4 : p === 2 ? -2.0 : -1.15;
    for (const t of this.tiles) { const gone = t.ring === 2 && (p === 3 ? t.i % 4 !== 0 : p === 2 && t.i % 2 === 1); t.safe = !gone; if (gone) { if (t.state !== 'down') this.sink(t, now ? 0 : 1.6 + (t.i % 3) * 0.35, Infinity); } else if (t.state !== 'up') this.raise(t); if (now) { t.y = t.want = gone ? DOWN_Y : t.ring ? t.y : 0; t.state = gone ? 'down' : 'up'; t.heat = 0; if (!gone && t.y < -0.2) t.y = t.want = 0; } }
    if (now) { this.lava.setLevel(this.lavaY, 0); for (const c of this.pillars) this.rebuild(c); } else this.lava.setLevel(this.lavaY, 4);
  }
  sink(t: Tile, warn: number, back = 8): void { t.state = 'warn'; t.t = warn; t.want = back; }
  raise(t: Tile): void { if (t.state === 'up') return; t.state = 'up'; t.t = 0; }
  private rebuild(p: Pillar): void { p.alive = p.tile.state === 'up'; p.heat = p.fall = p.melt = 0; p.k = 1; p.mesh.visible = p.alive; for (const c of p.mover.colliders) c.setEnabled(p.alive); }
  breakPillar(p: Pillar, dx: number, dz: number): void {
    if (!p.alive) return; p.alive = false; p.fall = 0.001; p.dx = dx; p.dz = dz; for (const c of p.mover.colliders) c.setEnabled(false);
    _p.set(p.x, p.mover.pos.y + 2, p.z); this.ctx.fx.burst('debris', _p, { scale: 2 }); this.ctx.fx.burst('explosion', _p, { scale: 0.5 }); this.ctx.audio.sfx('break_block', { at: _p, volume: 1, pitch: 0.6 }); this.ctx.audio.sfx('crumble', { at: _p, volume: 1, pitch: 0.7 });
  }
  /** Dragon fire on a pillar. It glows, then runs down like wax. */
  heatPillar(p: Pillar, dt: number): void { if (!p.alive) return; p.heat += dt; if (p.heat > 2.1) { p.alive = false; p.melt = 0.001; for (const c of p.mover.colliders) c.setEnabled(false); this.ctx.audio.sfx('lava_bubble', { at: p.mesh.position, volume: 1, pitch: 0.6 }); } }
  setShards(on: boolean): void { this.shards.forEach((s, i) => { s.on = on && s.tile.state === 'up'; s.wait = on ? i * 0.4 : 1e9; }); }

  /** Before the characters move. */
  step(dt: number): void {
    this.t += dt;
    for (const t of this.tiles) {
      let shake = 0;
      if (t.state === 'warn') { t.t -= dt; t.heat = damp(t.heat, 1, 3, dt); shake = 0.05 + 0.05 * t.heat; if (t.t <= 0) { t.state = 'down'; t.t = t.want; this.onSink?.(t); } }
      else if (t.state === 'down') { const was = t.y; t.y = damp(t.y, DOWN_Y, 1.5, dt); if (was > this.lavaY && t.y <= this.lavaY) this.onSplash?.(t); if (t.y < this.lavaY - 1) t.heat = 0.35; if (t.t !== Infinity && (t.t -= dt) <= 0) { t.state = 'up'; } }
      else { const home = t.ring ? ((t.i * 37) % 13) / 90 - 0.09 : 0; if (Math.abs(t.y - home) > 0.002) t.y = damp(t.y, home, 2.4, dt); t.heat = damp(t.heat, 0, 0.8, dt); }
      _p.set(t.x + Math.sin(this.t * 61 + t.i) * shake, t.y + Math.sin(this.t * 53 + t.i * 2) * shake * 0.5, t.z + Math.cos(this.t * 57) * shake);
      t.mover.moveTo(_p);
    }
    for (const p of this.pillars) { const y = p.tile.mover.pos.y; p.mover.moveTo(_p.set(p.x, y, p.z)); if (p.alive && p.tile.state === 'down') { p.alive = false; } if (p.fall > 0) p.fall += dt; if (p.melt > 0) p.melt += dt; if (p.alive) p.heat = Math.max(0, p.heat - dt * 0.12); }
    for (const b of this.ballistas) b.ready = Math.min(1, b.ready + dt / 3.4);
    for (const s of this.shards) { s.y = s.tile.mover.pos.y; if (!s.on && s.wait < 1e8 && (s.wait -= dt) <= 0 && s.tile.state === 'up' && s.y > -0.5) { s.on = true; this.ctx.fx.burst('ice', _p.set(s.x, s.y + 1, s.z), { count: 8 }); } if (s.on && s.tile.state === 'down') { s.on = false; s.wait = 4; } }
  }
  private tex!: ReturnType<typeof floorTextures>;
  dispose(): void { this.tex.map.dispose(); this.tex.normal.dispose(); this.tex.glow.dispose(); }
  draw(dt: number, eyes: readonly { cam: { camera: THREE.Camera }; pos: THREE.Vector3 }[] | null): void {
    for (const t of this.tiles) { const pulse = t.state === 'warn' ? 0.8 + 0.4 * Math.sin(this.t * 14) : 1; t.mat.emissiveIntensity = t.heat * 4.5 * pulse; t.side.emissiveIntensity = t.heat * 0.5 * pulse; t.mover.object!.visible = t.y > this.lavaY - 4; }
    for (const p of this.pillars) {
      const m = p.mesh, y = p.mover.pos.y; m.position.set(p.x, y, p.z); m.rotation.x = m.rotation.z = 0; m.scale.set(1, 1, 1); m.visible = p.alive || p.fall > 0 || p.melt > 0;
      if (p.fall > 0) { const k = Math.min(1, p.fall / 0.7), a = k * k * 1.5; m.rotation.set(p.dz * a, m.rotation.y, -p.dx * a, 'XYZ'); m.position.y = y - smooth((p.fall - 1.2) / 1.5) * 2.6; if (p.fall > 2.8) m.visible = false; }
      if (p.melt > 0) { const k = smooth(p.melt / 1.8); m.scale.set(1 + k * 0.35, 1 - k * 0.93, 1 + k * 0.35); if (p.melt > 4) { m.position.y = y - (p.melt - 4) * 0.3; if (p.melt > 6) m.visible = false; } }
      p.mat.emissiveIntensity = damp(p.mat.emissiveIntensity, p.melt > 0 ? Math.max(0, 1.5 - p.melt * 0.2) : clamp(p.heat / 2.1) * 1.3, 8, dt);
      // A pillar between the camera and the hero steps aside: it turns to glass.
      let see = 1; if (eyes && p.alive) for (const e of eyes) { const view = e.cam.camera, hero = e.pos, cx = view.position.x, cz = view.position.z, dx = hero.x - cx, dz = hero.z - cz, l = Math.hypot(dx, dz) || 1, al = ((p.x - cx) * dx + (p.z - cz) * dz) / l, off = Math.abs((p.x - cx) * dz - (p.z - cz) * dx) / l; if (al > -1 && al < l - 0.8 && off < 2.2) see = 0.22; }
      p.k = damp(p.k, see, 10, dt); const tr = p.k < 0.97; if (tr !== p.mat.transparent) { p.mat.transparent = tr; p.mat.needsUpdate = true; } p.mat.opacity = tr ? p.k : 1;
    }
    for (const b of this.ballistas) { const y = b.tile.mover.pos.y; b.root.position.y = y; b.yaw = b.yaw + (b.aim - b.yaw) * Math.min(1, dt * 7); b.root.rotation.y = 0; b.head.rotation.set(b.tilt, b.yaw, 0, 'YXZ'); const k = smooth((b.ready - 0.55) / 0.45); b.bolt.visible = k > 0.02; b.bolt.scale.set(0.42 * k, 0.42 * k, 1.5 * k); }
    let n = 0; for (const s of this.shards) for (let j = 0; j < 3; j++) { const k = s.on ? 1 : 0, a = j * 2.1 + s.x; _m.compose(_p.set(s.x + Math.sin(a) * 0.28, s.y + 0.75 + Math.sin(this.t * 2 + s.z) * 0.12, s.z + Math.cos(a) * 0.28), _q.setFromEuler(_e.set(-Math.PI / 2 + Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45 + this.t * 0.7)), _s.setScalar(k * (j ? 0.5 : 0.8))); this.shardMesh.setMatrixAt(n++, _m); }
    this.shardMesh.instanceMatrix.needsUpdate = true;
  }
}
/** A long cut crystal along +z, about one unit. */
export function crystalGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.001, 0.42, 0.9, 6, 1).translate(0, 0.75, 0), b = new THREE.CylinderGeometry(0.42, 0.18, 0.6, 6, 1), pos: number[] = [];
  for (const s of [g, b]) { const n = s.toNonIndexed(), p = n.getAttribute('position'); for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getZ(i) * -1, p.getY(i)); s.dispose(); n.dispose(); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.computeVertexNormals(); return o;
}
