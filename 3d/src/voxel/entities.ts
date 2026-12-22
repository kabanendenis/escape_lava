// Everything that is a flying cube: crumbs of broken blocks, falling sand, primed TNT, dropped blocks to pick up. One draw call.
import * as THREE from 'three';
import { DEFS, FACE_LAYER, B } from './blocks';
import type { Grid } from './grid';
import { solidAt } from './physics';
import type { VoxelMaterials } from './material';

export const enum CubeKind { Crumb, Falling, Tnt, Drop }
const MAX = 1400, STRIDE = 8;

export interface CubeEvents {
  /** A falling block came to rest in (or is swallowed at) this cell. */
  land(id: number, x: number, y: number, z: number): void;
  tnt(x: number, y: number, z: number, power: number): void;
  picked(id: number, x: number, y: number, z: number): void;
  lavaAt(x: number, y: number, z: number): number;
  sizzle(x: number, y: number, z: number): void;
}

export class Cubes {
  readonly mesh: THREE.Mesh;
  count = 0;
  private geo = new THREE.InstancedBufferGeometry();
  private pos: THREE.InstancedBufferAttribute; private quat: THREE.InstancedBufferAttribute; private tex: THREE.InstancedBufferAttribute; private fx: THREE.InstancedBufferAttribute;
  // Structure of arrays; index = entity.
  private p = new Float32Array(MAX * 3); private q = new Float32Array(MAX * 3); private v = new Float32Array(MAX * 3);
  private rot = new Float32Array(MAX * 4); private spin = new Float32Array(MAX * 3); private size = new Float32Array(MAX); private life = new Float32Array(MAX); private age = new Float32Array(MAX); private seed = new Float32Array(MAX); private power = new Float32Array(MAX);
  private kind = new Uint8Array(MAX); private id = new Uint8Array(MAX); private rest = new Uint8Array(MAX);
  /** Drops fly to this point when it is close; set y to -999 for nobody. */
  readonly magnet = new THREE.Vector3(0, -999, 0);
  private s = 1;

  constructor(private g: Grid, mats: VoxelMaterials, private ev: CubeEvents) {
    const box = new THREE.BoxGeometry(1, 1, 1); this.geo.index = box.index; this.geo.setAttribute('position', box.getAttribute('position')); this.geo.setAttribute('normal', box.getAttribute('normal'));
    const at = (n: string, k: number): THREE.InstancedBufferAttribute => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * k), k); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(n, a); return a; };
    this.pos = at('iPos', 4); this.quat = at('iQuat', 4); this.tex = at('iTex', 4); this.fx = at('iFx', 2); this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, mats.cubes); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.customDepthMaterial = mats.depthCubes; this.mesh.name = 'voxel-cubes'; void STRIDE;
  }
  private rnd(): number { this.s = (Math.imul(this.s, 1664525) + 1013904223) | 0; return (this.s >>> 0) / 4294967296; }

  private add(kind: CubeKind, id: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number): number {
    let i = this.count;
    if (i >= MAX) { if (kind === CubeKind.Crumb) return -1; i = 0; while (i < MAX && this.kind[i] !== CubeKind.Crumb) i++; if (i >= MAX) return -1; } else this.count++;
    const a = i * 3; this.p[a] = this.q[a] = x; this.p[a + 1] = this.q[a + 1] = y; this.p[a + 2] = this.q[a + 2] = z; this.v[a] = vx; this.v[a + 1] = vy; this.v[a + 2] = vz;
    this.rot[i * 4] = this.rot[i * 4 + 1] = this.rot[i * 4 + 2] = 0; this.rot[i * 4 + 3] = 1; this.spin[a] = this.spin[a + 1] = this.spin[a + 2] = 0;
    this.kind[i] = kind; this.id[i] = id; this.size[i] = size; this.life[i] = life; this.age[i] = 0; this.seed[i] = this.rnd(); this.rest[i] = 0; this.power[i] = 0; return i;
  }
  private tumble(i: number, k: number): void { const a = i * 3; this.spin[a] = (this.rnd() - 0.5) * k; this.spin[a + 1] = (this.rnd() - 0.5) * k; this.spin[a + 2] = (this.rnd() - 0.5) * k; }

  /** Crumbs of a block flying out of its cell; dir pushes them. */
  crumbs(id: number, x: number, y: number, z: number, n: number, speed: number, dx = 0, dy = 0, dz = 0, big = 1): void {
    for (let k = 0; k < n; k++) {
      const ox = this.rnd() - 0.5, oy = this.rnd() - 0.5, oz = this.rnd() - 0.5, i = this.add(CubeKind.Crumb, id, x + 0.5 + ox * 0.8, y + 0.5 + oy * 0.8, z + 0.5 + oz * 0.8, dx + ox * speed, dy + (oy + 0.55) * speed, dz + oz * speed, (0.09 + this.rnd() * 0.13) * big, 0.7 + this.rnd() * 1.1);
      if (i >= 0) this.tumble(i, 16);
    }
  }
  /** A small grain where the tool hits. */
  chip(id: number, px: number, py: number, pz: number, nx: number, ny: number, nz: number): void {
    const i = this.add(CubeKind.Crumb, id, px + nx * 0.08, py + ny * 0.08, pz + nz * 0.08, nx * 2 + (this.rnd() - 0.5) * 3, ny * 2 + this.rnd() * 3, nz * 2 + (this.rnd() - 0.5) * 3, 0.06 + this.rnd() * 0.08, 0.5 + this.rnd() * 0.4); if (i >= 0) this.tumble(i, 18);
  }
  falling(id: number, x: number, y: number, z: number): void { this.add(CubeKind.Falling, id, x + 0.5, y + 0.5, z + 0.5, 0, 0, 0, 0.998, 1e9); }
  primeTnt(x: number, y: number, z: number, fuse: number, power: number, hop = 2.6): void { const i = this.add(CubeKind.Tnt, B.tnt, x + 0.5, y + 0.5, z + 0.5, (this.rnd() - 0.5) * 0.8, hop, (this.rnd() - 0.5) * 0.8, 0.98, fuse); if (i >= 0) this.power[i] = power; }
  drop(id: number, x: number, y: number, z: number, vx = 0, vy = 3, vz = 0): void { this.add(CubeKind.Drop, id, x + 0.5, y + 0.5, z + 0.5, vx + (this.rnd() - 0.5) * 1.6, vy, vz + (this.rnd() - 0.5) * 1.6, 0.34, 90); }
  /** Push everything away from an explosion. */
  blast(x: number, y: number, z: number, r: number): void {
    for (let i = 0; i < this.count; i++) { const a = i * 3, dx = this.p[a] - x, dy = this.p[a + 1] - y, dz = this.p[a + 2] - z, d = Math.hypot(dx, dy, dz) || 1; if (d < r * 2) { const f = (1 - d / (r * 2)) * 13 / d; this.v[a] += dx * f; this.v[a + 1] += dy * f + 3; this.v[a + 2] += dz * f; this.rest[i] = 0; } }
  }

  /** Fixed 60 Hz step. */
  fixedUpdate(dt: number): void {
    const { p, q, v, g } = this;
    for (let i = this.count - 1; i >= 0; i--) {
      const a = i * 3, k = this.kind[i]; this.age[i] += dt; q[a] = p[a]; q[a + 1] = p[a + 1]; q[a + 2] = p[a + 2];
      if ((this.life[i] -= dt) <= 0) { if (k === CubeKind.Tnt) { const x = p[a], y = p[a + 1], z = p[a + 2], w = this.power[i]; this.remove(i); this.ev.tnt(x, y, z, w); } else this.remove(i); continue; }
      if (this.rest[i] && k === CubeKind.Crumb) continue;
      v[a + 1] -= (k === CubeKind.Falling ? 26 : 22) * dt; if (v[a + 1] < -30) v[a + 1] = -30;
      if (k === CubeKind.Drop && this.age[i] > 0.45) {
        const m = this.magnet, dx = m.x - p[a], dy = m.y - p[a + 1], dz = m.z - p[a + 2], d = Math.hypot(dx, dy, dz);
        if (d < 0.8) { const id = this.id[i], x = p[a], y = p[a + 1], z = p[a + 2]; this.remove(i); this.ev.picked(id, x, y, z); continue; }
        if (d < 3.4) { const f = 13 / d; v[a] = dx * f; v[a + 1] = dy * f; v[a + 2] = dz * f; }
      }
      const h = this.size[i] * 0.5, lv = this.ev.lavaAt(p[a], p[a + 1] - h, p[a + 2]);
      if (lv > 0) { // Lava: crumbs and drops burn up, blocks sink slowly.
        v[a] *= 0.8; v[a + 2] *= 0.8; if (v[a + 1] < -2.5) v[a + 1] = -2.5;
        if (k === CubeKind.Crumb || k === CubeKind.Drop) { if (this.life[i] > 0.35) { this.life[i] = 0.35; if (k === CubeKind.Drop) this.ev.sizzle(p[a], p[a + 1], p[a + 2]); } }
      }
      const fy = Math.floor(p[a + 1] + v[a + 1] * dt - h);
      if (k === CubeKind.Falling) {
        const x = Math.floor(p[a]), z = Math.floor(p[a + 2]); p[a + 1] += v[a + 1] * dt;
        if (solidAt(g, x, fy, z)) { const id = this.id[i]; this.remove(i); this.ev.land(id, x, fy + 1, z); }
        continue;
      }
      const nx = p[a] + v[a] * dt; if (v[a] !== 0 && solidAt(g, Math.floor(nx + Math.sign(v[a]) * h), Math.floor(p[a + 1]), Math.floor(p[a + 2]))) v[a] *= -0.35; else p[a] = nx;
      const nz = p[a + 2] + v[a + 2] * dt; if (v[a + 2] !== 0 && solidAt(g, Math.floor(p[a]), Math.floor(p[a + 1]), Math.floor(nz + Math.sign(v[a + 2]) * h))) v[a + 2] *= -0.35; else p[a + 2] = nz;
      if (v[a + 1] < 0 && solidAt(g, Math.floor(p[a]), fy, Math.floor(p[a + 2]))) {
        p[a + 1] = fy + 1 + h; const f = k === CubeKind.Tnt ? 0.8 : 0.72; v[a + 1] = v[a + 1] < -4 ? v[a + 1] * -0.32 : 0; v[a] *= f; v[a + 2] *= f;
        this.spin[a] *= 0.6; this.spin[a + 1] *= 0.6; this.spin[a + 2] *= 0.6; if (k === CubeKind.Crumb && v[a + 1] === 0 && Math.abs(v[a]) + Math.abs(v[a + 2]) < 0.15) this.rest[i] = 1;
      } else if (v[a + 1] > 0 && solidAt(g, Math.floor(p[a]), Math.floor(p[a + 1] + v[a + 1] * dt + h), Math.floor(p[a + 2]))) v[a + 1] = 0; else p[a + 1] += v[a + 1] * dt;
      if (this.spin[a] !== 0 || this.spin[a + 1] !== 0) this.turn(i, dt);
    }
  }
  private turn(i: number, dt: number): void {
    const a = i * 3, r = this.rot, o = i * 4, x = this.spin[a] * dt * 0.5, y = this.spin[a + 1] * dt * 0.5, z = this.spin[a + 2] * dt * 0.5, X = r[o], Y = r[o + 1], Z = r[o + 2], W = r[o + 3];
    r[o] = X + x * W + y * Z - z * Y; r[o + 1] = Y + y * W + z * X - x * Z; r[o + 2] = Z + z * W + x * Y - y * X; r[o + 3] = W - x * X - y * Y - z * Z;
    const l = 1 / Math.hypot(r[o], r[o + 1], r[o + 2], r[o + 3]); r[o] *= l; r[o + 1] *= l; r[o + 2] *= l; r[o + 3] *= l;
  }
  private remove(i: number): void {
    const l = --this.count; if (i === l) return;
    for (let k = 0; k < 3; k++) { this.p[i * 3 + k] = this.p[l * 3 + k]; this.q[i * 3 + k] = this.q[l * 3 + k]; this.v[i * 3 + k] = this.v[l * 3 + k]; this.spin[i * 3 + k] = this.spin[l * 3 + k]; } for (let k = 0; k < 4; k++) this.rot[i * 4 + k] = this.rot[l * 4 + k];
    this.size[i] = this.size[l]; this.life[i] = this.life[l]; this.age[i] = this.age[l]; this.seed[i] = this.seed[l]; this.power[i] = this.power[l]; this.kind[i] = this.kind[l]; this.id[i] = this.id[l]; this.rest[i] = this.rest[l];
  }
  /** Frames to draw even when empty, so that the shaders compile while loading and not at the first explosion. */
  private warm = 3;
  clear(): void { this.count = 0; }

  update(alpha: number): void {
    const n = this.count, P = this.pos.array as Float32Array, Q = this.quat.array as Float32Array, T = this.tex.array as Float32Array, F = this.fx.array as Float32Array, { p, q } = this;
    this.geo.instanceCount = n; this.mesh.visible = n > 0 || this.warm-- > 0; if (!n) return;
    for (let i = 0; i < n; i++) {
      const a = i * 3, o = i * 4, k = this.kind[i], id = this.id[i]; let s = this.size[i], y = q[a + 1] + (p[a + 1] - q[a + 1]) * alpha;
      if (k === CubeKind.Drop) { const t = this.age[i] * 2.2 + this.seed[i] * 6; y += 0.12 + Math.sin(t) * 0.07; Q[o] = 0; Q[o + 1] = Math.sin(t * 0.4); Q[o + 2] = 0; Q[o + 3] = Math.cos(t * 0.4); } else { Q[o] = this.rot[o]; Q[o + 1] = this.rot[o + 1]; Q[o + 2] = this.rot[o + 2]; Q[o + 3] = this.rot[o + 3]; }
      if (k === CubeKind.Crumb || k === CubeKind.Drop) s *= Math.min(1, this.life[i] * 4);
      let flash = 0; if (k === CubeKind.Tnt) { const l = this.life[i]; flash = Math.sin(this.age[i] * (l < 0.6 ? 34 : 16)) > 0.2 ? 0.75 : 0; s *= 1 + Math.max(0, 0.3 - l) * 0.7 + flash * 0.02; }
      P[o] = q[a] + (p[a] - q[a]) * alpha; P[o + 1] = y; P[o + 2] = q[a + 2] + (p[a + 2] - q[a + 2]) * alpha; P[o + 3] = s;
      T[o] = FACE_LAYER[id * 6 + 2]; T[o + 1] = FACE_LAYER[id * 6]; T[o + 2] = FACE_LAYER[id * 6 + 3]; T[o + 3] = k === CubeKind.Crumb ? 0.28 : 1; F[i * 2] = flash; F[i * 2 + 1] = this.seed[i];
    }
    for (const b of [this.pos, this.quat, this.tex, this.fx]) { b.clearUpdateRanges(); b.addUpdateRange(0, n * b.itemSize); b.needsUpdate = true; }
  }
  /** Number of primed TNT blocks. */
  get primed(): number { let c = 0; for (let i = 0; i < this.count; i++) if (this.kind[i] === CubeKind.Tnt) c++; return c; }
  dispose(): void { this.geo.dispose(); }
}
export const crumbColor = (id: number, second = false): number => DEFS[id].colors[second ? 1 : 0];
