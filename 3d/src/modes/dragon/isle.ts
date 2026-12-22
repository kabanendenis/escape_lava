// The island from the air, three times its size: the hub's own height function, a sea, rock arches, a sea cave, stacks, woods and clouds.
// The flight and the giant share it. Collisions are plain sums over a short list, no physics engine.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { clamp, lerp, Rng, smooth } from '../../core/math';
import { patchMaterial, rockMaterial } from '../../fx/materials';
import type { Lava } from '../../fx/lava';
import { GLSL_ENV, envRefs } from '../../fx/shared';
import { groundMaterial } from '../hub/ground';
import { buildSea, heightAt, noise, pathAt, snowAt, toLine } from '../hub/terrain';
import { RIVER, TREE, VOLCANO } from '../hub/layout';
import { crystalGeometry } from './arena';

/** How much bigger than the hub: sideways and up. */
export const K = 3, KY = 2.4;
export const PEAK = { x: VOLCANO.x * K, z: VOLCANO.z * K, r: VOLCANO.crater * K, floor: VOLCANO.floor * KY, lip: 118 };
const TAU = Math.PI * 2;
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z), C = (h: string): THREE.Color => new THREE.Color(h);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _n = new THREE.Vector3();

/** Places the course goes through. */
export const ARCH_A = { x: -272, z: 186, yaw: 0.25, half: 27, top: 40, r: 7.5 }, ARCH_B = { x: 178, z: -196, yaw: 1.15, half: 30, top: 46, r: 9 }, ARCH_C = { x: 262, z: 262, yaw: 0.5, half: 25, top: 66, r: 7 };
export const CAVE = [V(52, 17, 462), V(98, 15, 452), V(142, 16, 428), V(178, 19, 392), V(204, 22, 352)];
const STACKS: [number, number, number, number][] = [ // x, z, base radius, height
  [-232, 262, 13, 62], [-196, 300, 10, 44], [-252, 322, 15, 78], [-150, 372, 12, 52], [262, -104, 14, 66], [292, -62, 10, 42], [252, -14, 13, 58], [296, 30, 16, 84], [-120, -262, 12, 40], [96, -302, 15, 56], [-300, 60, 17, 70], [330, 190, 18, 92], [-60, 500, 14, 60], [230, 440, 15, 74], [-330, -90, 20, 60], [350, -220, 17, 50]];

export const groundAt = (x: number, z: number): number => heightAt(x / K, z / K) * KY;

function rough(g: THREE.BufferGeometry, amp: number, f: number, seed: number): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = (noise(x * f + seed, y * f * 0.7 + z * f) * 0.6 + noise(z * f * 2.1 + seed, y * f * 1.6 - x * f * 1.9) * 0.4) * amp; p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d * 0.5, z + n.getZ(i) * d); }
  g.computeVertexNormals(); return g;
}

export interface Pipe { pts: THREE.Vector3[]; r: number; inner: number }
export interface Push { hit: boolean; n: THREE.Vector3 }

export class Isle {
  /** Everything solid; a mode may add its own. */ readonly pipes: Pipe[] = []; private readonly clouds: THREE.Mesh; private readonly birds: THREE.InstancedMesh; private t = 0; readonly push: Push = { hit: false, n: new THREE.Vector3() };
  readonly root = new THREE.Group();

  constructor(private readonly ctx: Ctx, o: { night?: number; clouds?: number; lava?: boolean; /** Another height for the lake in the crater, and no smoke over it. */ lake?: number; /** Cloud colour, and how far they keep from the crater. */ cloud?: string; clear?: number; /** Fewer triangles, for two pictures at once. */ light?: boolean } = {}) {
    this.light = o.light === true || ctx.quality.tier === 'low';
    ctx.scene.add(this.root); this.terrain(); const sea = buildSea(ctx, o.night ?? 0), sm = this.sea = sea.material as THREE.ShaderMaterial;
    // The hub's sea looks up its depth by place: tell it the place is bigger.
    sm.fragmentShader = sm.fragmentShader.replace(/\(w\.xz-vec2\(0\.,([\d.]+)\)\)\/([\d.]+)\+\.5/, (_all, a: string, b: string) => `(w.xz-vec2(0.,${(Number(a) * K).toFixed(1)}))/${(Number(b) * K).toFixed(1)}+.5`); sm.needsUpdate = true;
    this.rocks(); this.woods(); this.village(); if (o.lava !== false) this.lava(o.lake); this.clouds = this.sky(o.clouds ?? 26, o.cloud ?? '#ffffff', o.clear ?? 70); this.birds = this.gulls();
  }

  private readonly light: boolean; private sea: THREE.ShaderMaterial; lake: Lava | null = null; readonly cloudTint = { value: new THREE.Color('#ffffff') };

  // ---- Land ----
  private terrain(): void {
    const S = 640, N = this.light ? 150 : 210, g = new THREE.PlaneGeometry(S, S, N, N).rotateX(-Math.PI / 2).translate(0, 0, 66), p = g.getAttribute('position') as THREE.BufferAttribute, n = p.count, col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) p.setY(i, groundAt(p.getX(i), p.getZ(i))); g.computeVertexNormals(); const nor = g.getAttribute('normal') as THREE.BufferAttribute;
    const SAND = C('#f0d8a0'), WET = C('#bfa271'), GRASS = C('#74b43c'), GRASS2 = C('#3f7f2c'), DRY = C('#b7b54c'), EARTH = C('#a8794c'), DARK = C('#40353a'), ASH = C('#2c2629'), ROCK = C('#7a6d66'), SNOW = C('#f3f8ff'), HOT = C('#a2401a');
    for (let i = 0; i < n; i++) {
      const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), x = X / K, z = Z / K, y = Y / KY, up = nor.getY(i), v = noise(x * 0.09, z * 0.09), w = noise(x * 0.5 + 4, z * 0.5), d = Math.hypot(x - VOLCANO.x, z - VOLCANO.z), burnt = smooth(clamp((VOLCANO.r * 0.8 - d + v * 9) / 12));
      c.copy(GRASS).lerp(GRASS2, clamp(0.45 + v * 1.1)).lerp(DRY, clamp(w * 0.5)); c.lerp(DARK, burnt).lerp(ASH, smooth(clamp((y - 24) / 12))); if (d < VOLCANO.crater + 5) c.lerp(HOT, smooth(clamp((VOLCANO.floor + 4 - y) / 5)));
      c.lerp(burnt > 0.4 ? DARK : ROCK, smooth(clamp((0.8 - up) / 0.18))); c.lerp(SAND, 1 - smooth(clamp((y - 1.0 - v * 0.35) / 0.5))).lerp(WET, 1 - smooth(clamp((y - 0.1) / 0.35)));
      const path = pathAt(x, z); if (path > 0) c.lerp(EARTH, path * 0.7); const s = snowAt(x, z, y); if (s > 0) c.lerp(SNOW, s * smooth(clamp((up - 0.5) / 0.2))); const river = toLine(x, z, RIVER).d; if (river < 6) c.lerp(ASH, 1 - smooth(clamp((river - 2.4) / 3)));
      const k = 0.93 + w * 0.1; col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const m = new THREE.Mesh(g, groundMaterial()); m.receiveShadow = true; this.root.add(m);
  }

  // ---- Rocks in the sea ----
  private rocks(): void {
    const mat = rockMaterial({ dark: '#3a3338', light: '#a3927e', scale: 0.22, cracks: 0, relief: 1.1, vertexColors: true }), add = (g: THREE.BufferGeometry, shadow = true): THREE.Mesh => { const m = new THREE.Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = true; this.root.add(m); return m; };
    const paint = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number, up: number, out: THREE.Color) => void): void => { const p = g.getAttribute('position'), n = g.getAttribute('normal'), a = new Float32Array(p.count * 3), c = new THREE.Color(); for (let i = 0; i < p.count; i++) { f(p.getX(i), p.getY(i), p.getZ(i), n.getY(i), c); a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); };
    const GREEN = C('#79b545'), WHITE = C('#ffffff'), WETR = C('#6a625e'), moss = (_x: number, y: number, _z: number, up: number, c: THREE.Color): void => { c.copy(WHITE).lerp(GREEN, smooth(clamp((up - 0.55) / 0.25)) * smooth(clamp((y - 12) / 8))).lerp(WETR, 1 - smooth(clamp((y - 1) / 3))); };
    for (const [x, z, r, h] of STACKS) {
      const prof: [number, number][] = [[1.25, -8], [1.12, 0], [0.86, 4], [0.92, h * 0.22], [0.8, h * 0.45], [0.86, h * 0.68], [0.78, h * 0.86], [0.62, h * 0.96], [0.3, h], [0, h + 0.5]], g = rough(new THREE.LatheGeometry(prof.map(([k, y]) => new THREE.Vector2(k * r, y)), 18), r * 0.42, 1.6 / r, x), top = g; paint(top, moss); add(top).position.set(x, 0, z);
      this.pipes.push({ pts: [V(x, -8, z), V(x, h - r * 0.7, z)], r: r * 0.95, inner: 0 });
    }
    for (const a of [ARCH_A, ARCH_B, ARCH_C]) {
      const c = Math.cos(a.yaw), sn = Math.sin(a.yaw), at = (u: number, y: number): THREE.Vector3 => V(a.x + c * u, y, a.z - sn * u), pts = [at(-a.half * 1.12, -10), at(-a.half * 1.02, 8), at(-a.half * 0.82, a.top * 0.62), at(-a.half * 0.3, a.top * 0.98), at(a.half * 0.3, a.top * 1.02), at(a.half * 0.86, a.top * 0.6), at(a.half * 1.05, 8), at(a.half * 1.2, -10)];
      const curve = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(curve, 46, a.r, 12, false), p = g.getAttribute('position'); // thicker at the feet
      for (let i = 0; i <= 46; i++) { const q = curve.getPointAt(i / 46), k = 1 + 0.75 * Math.pow(Math.abs(i / 23 - 1), 3); for (let j = 0; j <= 12; j++) { const n = i * 13 + j; p.setXYZ(n, q.x + (p.getX(n) - q.x) * k, q.y + (p.getY(n) - q.y) * k * 0.9, q.z + (p.getZ(n) - q.z) * k); } }
      g.computeVertexNormals(); rough(g, a.r * 0.6, 0.11, a.x); paint(g, moss); add(g); this.pipes.push({ pts: curve.getSpacedPoints(12), r: a.r + 0.8, inner: 0 });
    }
    // The cave: one closed skin that runs in through the middle and back over the outside.
    const line = new THREE.CatmullRomCurve3(CAVE), rows = 30, seg = 20, pos: number[] = [], idx: number[] = [], X = new THREE.Vector3(), T = new THREE.Vector3(), up = V(0, 1, 0), IN = 13.5, OUT = 25;
    for (let j = 0; j <= rows * 2 + 1; j++) { const inside = j <= rows, k = inside ? j / rows : 1 - (j - rows - 1) / rows; line.getPointAt(clamp(k), _p); line.getTangentAt(clamp(k), T); X.crossVectors(up, T).normalize(); const open = Math.pow(Math.abs(k * 2 - 1), 4); for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, r = inside ? IN + open * 3.5 + noise(i * 0.9, k * 9) * 1.6 : lerp(OUT, 19, open) + noise(i * 0.55 + 7, k * 8) * 5.5, y = Math.sin(a) * r * (inside ? 1 : 1.12); pos.push(_p.x + X.x * Math.cos(a) * r, _p.y + (inside ? y : Math.min(y, OUT * 1.1)), _p.z + X.z * Math.cos(a) * r); } }
    const R = rows * 2 + 2; for (let j = 0; j < R; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + ((i + 1) % seg), c = ((j + 1) % R) * seg + i, d = ((j + 1) % R) * seg + ((i + 1) % seg); idx.push(a, b, c, b, d, c); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setIndex(idx); cg.computeVertexNormals(); const n0 = cg.getAttribute('normal'); line.getPointAt(0.5, _p); let toward = 0; for (let i = 0; i < seg; i++) { const q = 15 * seg + i; toward += n0.getX(q) * (_p.x - pos[q * 3]) + n0.getY(q) * (_p.y - pos[q * 3 + 1]) + n0.getZ(q) * (_p.z - pos[q * 3 + 2]); } if (toward < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } cg.setIndex(idx); cg.computeVertexNormals(); }
    paint(cg, moss); const cc = cg.getAttribute('color') as THREE.BufferAttribute; for (let j = 0; j <= rows; j++) { const dark = 0.5 + 0.5 * Math.pow(Math.abs((j / rows) * 2 - 1), 5); for (let i = 0; i < seg; i++) { const q = j * seg + i; cc.setXYZ(q, 0.55 * dark, 0.62 * dark, 0.8 * dark); } } add(cg);
    this.pipes.push({ pts: line.getSpacedPoints(10), r: 24, inner: IN - 2.2 });
    // Crystals light the way through it.
    const cr = new THREE.InstancedMesh(crystalGeometry(), new THREE.MeshStandardMaterial({ color: '#9ff0ff', emissive: '#1590c4', emissiveIntensity: 0.55, roughness: 0.2, flatShading: true }), 44), rng = new Rng(8), glow: THREE.Vector3[] = [];
    for (let i = 0; i < 44; i++) { const k = 0.08 + 0.84 * (i / 43), a = rng.range(-0.5, Math.PI + 0.5); line.getPointAt(k, _p); line.getTangentAt(k, T); X.crossVectors(up, T).normalize(); const r = IN + 0.6; _n.copy(X).multiplyScalar(-Math.cos(a)).addScaledVector(up, -Math.sin(a)).normalize(); _p.addScaledVector(_n, -r); _q.setFromUnitVectors(V(0, 0, 1), _n); const s = rng.range(1.6, 4.4); cr.setMatrixAt(i, _m.compose(_p, _q, _s.set(s, s, s * 1.2))); if (i % 3 === 0) glow.push(_p.clone().addScaledVector(_n, 2.6)); }
    cr.computeBoundingSphere(); this.root.add(cr); this.ctx.fx.glows(glow, '#58d8ff', 7);
  }

  // ---- Woods ----
  private woods(): void {
    const cone = (r: number, h: number, y: number, c: string): THREE.BufferGeometry => tint(new THREE.ConeGeometry(r, h, 7, 1).translate(0, y, 0), c), trunk = tint(new THREE.CylinderGeometry(0.28, 0.4, 2, 5).translate(0, 0.8, 0), '#6b4a30');
    const pine = join([trunk.clone(), cone(2.1, 3.2, 3.0, '#2f7440'), cone(1.65, 2.8, 4.9, '#38884a'), cone(1.1, 2.4, 6.7, '#46a056')]), leaf = join([trunk, tint(new THREE.IcosahedronGeometry(2.0, 1).scale(1, 0.9, 1).translate(0, 3.7, 0), '#5fae3a'), tint(new THREE.IcosahedronGeometry(1.35, 1).translate(1.0, 5.0, 0.5), '#7cc64c')]);
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }), { snow: false }), rng = new Rng(12), a: THREE.Matrix4[] = [], b: THREE.Matrix4[] = [], want = this.light ? 420 : 900;
    for (let i = 0; i < 9000 && a.length + b.length < want; i++) {
      const x = rng.range(-58, 58), z = rng.range(-56, 128), h = heightAt(x, z); if (h < 1.5 || h > 24) continue; const grove = noise(x * 0.075 + 9, z * 0.075); if (grove < 0.02 && !rng.chance(0.08)) continue; if (Math.hypot(x, z) < 12 || pathAt(x, z) > 0.1 || toLine(x, z, RIVER).d < 5) continue; if (Math.abs(heightAt(x + 1, z) - h) + Math.abs(heightAt(x, z + 1) - h) > 1.7) continue;
      const s = rng.range(1.1, 1.9), high = snowAt(x, z, h) > 0.3 || h > 12 || noise(x * 0.05, z * 0.05 + 5) > 0; (high ? a : b).push(new THREE.Matrix4().compose(V(x * K, h * KY - 0.4, z * K), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rng.next() * TAU), V(s, s * rng.range(0.9, 1.25), s)));
    }
    for (const [g, list] of [[pine, a], [leaf, b]] as const) { const m = new THREE.InstancedMesh(g, mat, Math.max(1, list.length)); list.forEach((q, i) => m.setMatrixAt(i, q)); m.count = list.length; m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); this.root.add(m); }
  }
  /** The New Year tree on the plaza and a few houses round it, so that the place is alive from above. */
  private village(): void {
    const { assets } = this.ctx, put = (name: string, x: number, z: number, h: number, yaw: number): void => { const m = assets.model(name), p = assets.part(name), k = h / p.size.y; m.scale.setScalar(k); m.position.set(x, groundAt(x, z) - p.min.y * k - 0.3, z); m.rotation.y = yaw; m.traverse((o) => { o.castShadow = o.receiveShadow = true; }); this.root.add(m); };
    put('christmas_tree_decorated', TREE.x * K, TREE.z * K, 30, 0); for (const [x, z, y] of [[-34, 20, 0.6], [36, 14, -0.8], [-42, -20, 1.2], [40, -26, -1.4], [-6, -46, 3.0]] as const) put('gingerbread_house_decorated', x, z, 13, y);
    const lamps: THREE.Vector3[] = []; for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, x = Math.sin(a) * 26, z = 24 + Math.cos(a) * 26; lamps.push(V(x, groundAt(x, z) + 3, z)); } this.ctx.fx.glows(lamps, ['#ffb45a', '#ff6a5a', '#7fe0ff'], 2.4);
  }
  private lava(lake?: number): void {
    const { fx } = this.ctx; this.lake = fx.createLava({ shape: 'circle', size: lake ? 84 : PEAK.r * 2 + 5, center: [PEAK.x, PEAK.z], level: lake ?? PEAK.floor, open: 0.6, light: false, bubbles: 8 });
    const bed: THREE.Vector3[] = []; for (let i = 0; i + 1 < RIVER.length; i++) for (let k = 0; k < 9; k++) { const x = lerp(RIVER[i].x, RIVER[i + 1].x, k / 9), z = lerp(RIVER[i].z, RIVER[i + 1].z, k / 9); bed.push(V(x * K, i === 0 ? Math.max(PEAK.floor, groundAt(x * K, z * K) + 1.6) : groundAt(x * K, z * K) + 1.9, z * K)); } const wet = bed.findIndex((p) => p.y < 2.0), run = wet > 0 ? bed.slice(0, wet + 1) : bed; run[run.length - 1].y = -0.4; for (let i = 1; i < run.length; i++) run[i].y = Math.min(run[i].y, run[i - 1].y - 0.05);
    fx.createLavafall({ points: run, width: 12, widthEnd: 20, speed: 9, open: 0.6, thickness: 0.04 }); fx.emitter('steam', { position: run[run.length - 1], scale: 6, area: 10 });
    // Two curtains hang from the second arch.
    const b = ARCH_B, c = Math.cos(b.yaw), sn = Math.sin(b.yaw); for (const u of [-0.5, 0.55]) { const x = b.x + c * b.half * u, z = b.z - sn * b.half * u, ox = sn * 8, oz = c * 8; for (const k of [1, -1]) if (k > 0 || u > 0) fx.createLavafall({ points: [V(x, b.top * 0.93 + 7, z), V(x + ox * 0.8 * k, b.top * 0.93 + 4, z + oz * 0.8 * k), V(x + ox * 1.2 * k, b.top * 0.5, z + oz * 1.2 * k), V(x + ox * 1.25 * k, -0.6, z + oz * 1.25 * k)], width: 6.5, widthEnd: 9, speed: 12, open: 0.7, thickness: 0.1 }); }
    if (lake) return; const s = fx.emitter('smoke_column', { position: V(PEAK.x, PEAK.floor + 12, PEAK.z), scale: 5, color: '#5c4f52' }); s.active = true;
  }

  // ---- Clouds: soft discs that always face you, bright on the side of the sun ----
  private sky(n: number, color: string, clear: number): THREE.Mesh {
    this.cloudTint.value.set(color); const rng = new Rng(5), g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.setIndex(q.getIndex()); g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv')); const at: number[] = [], look: number[] = [];
    for (let c = 0; c < n; c++) { const a = rng.next() * TAU, r = rng.range(90, 560), low = c % 5 === 0, x = Math.sin(a) * r, z = 90 + Math.cos(a) * r, y = low ? rng.range(70, 95) : rng.range(140, 215), w = rng.range(24, 52); if (clear > 70 ? Math.hypot(x - PEAK.x, z - PEAK.z) < clear : c > 3 && !low && Math.hypot(x - PEAK.x, z - PEAK.z) < clear) continue; for (let i = 0; i < 15; i++) { const u = rng.range(-1, 1), v = rng.range(-0.6, 0.6), k = 1 - Math.hypot(u, v) * 0.55; at.push(x + u * w, y + rng.range(-0.1, 0.5) * w * 0.3 * k, z + v * w); look.push(w * rng.range(0.75, 1.15) * k, rng.next(), rng.range(0.55, 0.9)); } }
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 3)); g.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(look), 3)); g.instanceCount = at.length / 3;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'clouds', transparent: true, depthWrite: false, fog: false, uniforms: { ...envRefs(), uTint: this.cloudTint },
      vertexShader: `${GLSL_ENV}
        attribute vec3 aAt; attribute vec3 aLook; varying vec2 vU; varying vec3 vW; varying float vA; varying float vSeed;
        void main(){ vec3 c = aAt; c.x += sin(elTime * .02 + aLook.y * 2.) * 3.; vec4 v = viewMatrix * vec4(c, 1.); float d = -v.z; v.xy += position.xy * aLook.x * 1.5; vU = uv * 2. - 1.; vSeed = aLook.y; vW = (vec4(v.xyz - viewMatrix[3].xyz, 0.) * viewMatrix).xyz; vA = aLook.z * smoothstep(3., aLook.x * .9, d); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `${GLSL_ENV}
        varying vec2 vU; varying vec3 vW; varying float vA; varying float vSeed; uniform vec3 uTint;
        void main(){ float r = length(vU); float n = elSoft(vU * .16 + vSeed * 7. + vec2(elTime * .003, 0.)).r; float a = smoothstep(1., .25, r + (n - .5) * .9) * vA; if (a < .01) discard;
          vec3 s = normalize((viewMatrix * vec4(elSunDir, 0.)).xyz); float lit = clamp(.62 + dot(vec3(vU, sqrt(max(0., 1. - r * r))), s) * .45 + vU.y * .25 + (n - .5) * .5, 0., 1.);
          vec3 v = vW - cameraPosition; vec3 fog = elFogAt(normalize(v)); vec3 c = mix(mix(fog, elSkyColor, .45) * .92, vec3(1.02, 1., .97) * (elSunColor * .22 + .72) * uTint, lit); c = mix(c, fog, 1. - exp(-dot(v, v) * 1.6e-6)); gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); m.frustumCulled = false; m.renderOrder = 6; this.root.add(m); return m;
  }
  private gulls(): THREE.InstancedMesh {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.6, 0, 0, -0.5, 1.7, 0.25, 0, 0, 0, 0.6, -1.7, 0.25, 0, 0, 0, -0.5], 3)); g.computeVertexNormals();
    const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: '#f4f6fa', side: THREE.DoubleSide }), 26); m.frustumCulled = false; this.root.add(m); return m;
  }
  update(dt: number): void {
    this.t += dt; for (let i = 0; i < 26; i++) { const f = i % 3, a = this.t * (0.16 + f * 0.03) + f * 2.2 + (i / 26) * 0.9, r = 150 + f * 60 + (i % 5) * 4, y = 34 + f * 14 + Math.sin(this.t * 0.7 + i) * 3; _p.set([0, -40, 120][f] + Math.sin(a) * r, y, [-20, 260, 90][f] + Math.cos(a) * r); _e.set(0, a + Math.PI / 2, Math.sin(this.t * 7 + i * 1.7) * 0.25); this.birds.setMatrixAt(i, _m.compose(_p, _q.setFromEuler(_e), _s.set(1.3, 1.1 + Math.sin(this.t * 9 + i) * 1.4, 1.3))); } this.birds.instanceMatrix.needsUpdate = true;
  }

  // ---- Flying into things: softly ----
  ground(x: number, z: number): number { return groundAt(x, z); }
  /** Pushes `p` out of the rock when a body of radius r is inside; `push.n` is the way out. */
  solve(p: THREE.Vector3, r: number): Push {
    const o = this.push; o.hit = false;
    for (const q of this.pipes) {
      let best = 1e18, bx = 0, by = 0, bz = 0, end = false; for (let i = 0; i + 1 < q.pts.length; i++) { const a = q.pts[i], b = q.pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, raw = ((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz), k = clamp(raw), cx = a.x + dx * k, cy = a.y + dy * k, cz = a.z + dz * k, d = (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2; if (d < best) { best = d; bx = cx; by = cy; bz = cz; end = (i === 0 && raw < 0) || (i + 2 === q.pts.length && raw > 1); } }
      const d = Math.sqrt(best); if (d > q.r + r || d < 0.01) continue; _n.set(p.x - bx, p.y - by, p.z - bz).divideScalar(d);
      if (q.inner) { if (end) continue; const mid = q.inner + 5; if (d < mid) { const lim = q.inner - r * 0.55; if (d > lim) { p.addScaledVector(_n, lim - d); o.n.copy(_n).negate(); o.hit = true; } } else { p.addScaledVector(_n, q.r + r - d); o.n.copy(_n); o.hit = true; } } else { p.addScaledVector(_n, q.r + r - d); o.n.copy(_n); o.hit = true; }
    }
    return o;
  }
  dispose(): void { void this.clouds; (this.sea.uniforms.dep?.value as THREE.Texture | undefined)?.dispose(); }
}

export function tint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry { const f = g.index ? g.toNonIndexed() : g, c = C(color), n = f.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } f.setAttribute('color', new THREE.BufferAttribute(a, 3)); f.deleteAttribute('uv'); if (f !== g) g.dispose(); return f; }
export function join(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = []; for (const g of list) { const p = g.getAttribute('position'), c = g.getAttribute('color'); for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(c.getX(i), c.getY(i), c.getZ(i)); } g.dispose(); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); o.computeVertexNormals(); return o;
}
