// What grows, lies and shines beside the road: trees, stones, crystals, lamps, arrow boards. Each stretch of 64 m gets its
// own list from its own seed, so an endless mountain can be planted while you ride and every race looks the same.
import * as THREE from 'three';
import { paintMaterial } from '../../game/boards';
import type { Assets } from '../../core/assets';
import { Rng, clamp } from '../../core/math';
import { AROUND, BRIDGE, HOLE, STICKY, Spot, cross, lipL, lipR, plane, type Cross, type Track } from './track';
import { CHUNK, ZONES, groundAt } from './ribbon';
import { prop, type PropName } from './props';
import { Swarm, axes, frame, v3 } from './swarm';

interface Kind { geo: () => THREE.BufferGeometry; mat: () => THREE.Material | THREE.Material[]; far: number; cap: number; cast: boolean; tint?: boolean }
type KindName = 'palm' | 'fern' | 'bloom' | 'cactus' | 'basalt' | 'char' | 'crystal' | 'gold' | 'ice' | 'spike' | 'umbrella' | 'timber' | 'mesa' | 'post' | 'orb' | 'chevronL' | 'chevronR' | 'snowman' | 'magma' | 'barrels' | 'ore'
  | 'leafy' | 'round' | 'firA' | 'firB' | 'bareA' | 'bush' | 'bushB' | 'grass' | 'rockA' | 'rockB' | 'rockC' | 'cane' | 'lantern';
const KINDS: KindName[] = ['palm', 'fern', 'bloom', 'cactus', 'basalt', 'char', 'crystal', 'gold', 'ice', 'spike', 'umbrella', 'timber', 'mesa', 'post', 'orb', 'chevronL', 'chevronR', 'snowman', 'magma', 'barrels', 'ore', 'leafy', 'round', 'firA', 'firB', 'bareA', 'bush', 'bushB', 'grass', 'rockA', 'rockB', 'rockC', 'cane', 'lantern'];

/** Per 64 m: [what, how many, metres from the lip from..to, size from..to, how deep in the ground, tint] */
type Row = [KindName, number, number, number, number, number, number?, number?];
const PLANTS: Row[][] = [
  /* ash    */ [['basalt', 5, 5, 40, 0.8, 2.1, 0.6], ['char', 7, 2.5, 30, 1, 1.9, 0.3], ['rockA', 5, 1, 26, 0.9, 2.4, 0.5, 0xb09a94], ['rockB', 7, 0.8, 12, 0.7, 1.6, 0.4, 0x9c8a86], ['magma', 5, 0.9, 22, 0.9, 2.3, 0.35], ['crystal', 0.6, 2, 10, 0.7, 1, 0.3]],
  /* jungle */ [['palm', 8, 2, 30, 1.1, 1.9, 0.3], ['leafy', 6, 5, 46, 1.6, 2.8, 0.3], ['round', 5, 6, 46, 1.7, 2.8, 0.3], ['fern', 22, 0.5, 14, 0.9, 1.9, 0.05], ['bush', 9, 0.8, 22, 1.2, 2.2, 0.1], ['bloom', 9, 0.5, 9, 1, 1.7, 0.05], ['grass', 46, 0.4, 10, 1.3, 2.4, 0.05], ['rockB', 4, 1, 20, 0.8, 1.8, 0.4, 0xa39a88]],
  /* beach  */ [['palm', 11, 1.6, 34, 1.1, 2, 0.3], ['umbrella', 2.2, 2, 14, 1.1, 1.3], ['fern', 7, 2, 20, 1, 1.7, 0.05], ['rockA', 1.8, 4, 30, 1, 2, 0.6, 0xd9c4a0], ['bush', 4, 3, 26, 1.2, 2, 0.1], ['bloom', 3, 1, 12, 1.1, 1.6, 0.05], ['grass', 12, 1, 16, 1.3, 2, 0.05]],
  /* snow   */ [['firA', 9, 3, 44, 1.1, 2.1, 0.4, 0x9fc4c0], ['firB', 9, 2.4, 50, 1, 2, 0.4, 0x9fc4c0], ['bareA', 2, 3, 24, 1.2, 1.9, 0.3, 0x8f8a94], ['rockA', 3.4, 2, 36, 1, 2.6, 0.7, 0xc3d0e0], ['rockB', 3, 1, 14, 0.8, 1.6, 0.5, 0xc3d0e0], ['cane', 1, 1, 5, 1.2, 1.7, 0.1], ['snowman', 0.5, 2.5, 7, 1, 1.3], ['bushB', 4, 0.8, 14, 1, 1.8, 0.1, 0x9fc4c0]],
  /* ice    */ [['ice', 9, 1.4, 34, 0.7, 2.1, 0.3], ['rockA', 4, 2, 30, 1, 2.6, 0.7, 0xa8cfe8], ['firB', 3, 6, 40, 1, 1.8, 0.4, 0x9fc4c0]],
  /* mine   */ [['spike', 3, 4, 30, 0.8, 1.9, 0.3], ['ore', 4, 1.2, 24, 0.8, 1.7, 0.3], ['barrels', 2.4, 0.9, 7, 0.9, 1.2, 0.02], ['gold', 2, 1, 14, 0.9, 1.5, 0.2], ['crystal', 4, 1.5, 24, 0.9, 1.9, 0.2], ['cactus', 2, 3, 30, 0.9, 1.6, 0.2], ['rockA', 4, 2, 30, 1, 2.4, 0.6, 0xb08e6c]],
  /* canyon */ [['cactus', 5, 2, 30, 0.9, 1.7, 0.2], ['mesa', 1.6, 18, 52, 1.1, 2.4, 1], ['rockA', 6, 1.5, 36, 0.9, 2.8, 0.7, 0xe0a870], ['rockB', 5, 0.8, 14, 0.7, 1.6, 0.4, 0xe0a870], ['bareA', 2, 3, 24, 1.1, 1.8, 0.3, 0xc4a486], ['grass', 12, 0.6, 12, 1.2, 2, 0.05, 0xe8c860], ['bushB', 3, 1, 18, 1, 1.7, 0.1, 0xd8c068], ['gold', 0.7, 1.5, 10, 0.8, 1.3, 0.2]],
];
/** On the walls and the roof of a cave. */
const VAULT: Row[][] = [[['spike', 5, 0, 0, 0.6, 1.2]], [['spike', 5, 0, 0, 0.6, 1.2]], [['spike', 5, 0, 0, 0.6, 1.2]], [['ice', 8, 0, 0, 0.5, 1.1]], [['ice', 15, 0, 0, 0.5, 1.2]], [['spike', 6, 0, 0, 0.6, 1.2], ['crystal', 4, 0, 0, 0.6, 1.2], ['gold', 3, 0, 0, 0.8, 1.2]], [['spike', 5, 0, 0, 0.6, 1.2], ['gold', 3, 0, 0, 0.8, 1.2]]];

interface Patch { key: number; n: number; kind: Uint8Array; m: Float32Array; c: Float32Array; used: boolean }
const MAX = 260, q = new Spot(), c: Cross = { X: 0, Y: 0, a: 0 }, v = v3(), w = v3(), ax = axes(), one = new THREE.Color(), mm = new THREE.Matrix4();
const LAMP = ZONES.map((z) => new THREE.Color(z.lamp));

export class Scatter {
  readonly group = new THREE.Group(); private readonly near: Swarm[] = []; private readonly rest: Swarm[] = []; private readonly kinds: Kind[]; private readonly patches: Patch[] = []; private readonly at = new Map<number, Patch>(); private stamp = '';
  constructor(private readonly track: Track, assets: Assets, private readonly detail: number, zones: ReadonlySet<number>, slots: number, private readonly glowMat: THREE.Material) {
    const own = (n: PropName, far: number, cap: number, cast = true): Kind => ({ geo: () => prop(n), mat: () => paintMaterial(true), far, cap, cast }), pack = (n: string, far: number, cap: number, cast = true): Kind => ({ geo: () => assets.part(n).geometry, mat: () => assets.part(n).material, far, cap, cast, tint: true });
    const map: Record<KindName, Kind> = {
      palm: own('palm', 420, 130), fern: own('fern', 150, 130, false), bloom: own('bloom', 130, 60, false), cactus: own('cactus', 300, 60), basalt: own('basalt', 420, 60), char: own('char', 300, 70), crystal: own('crystal', 300, 60), gold: own('gold', 200, 50), ice: own('ice', 360, 130), spike: own('spike', 280, 80),
      umbrella: own('umbrella', 260, 20), timber: own('timber', 260, 26), mesa: own('mesa', 560, 26), post: own('post', 260, 60), orb: { geo: () => prop('orb'), mat: () => glowMat, far: 460, cap: 160, cast: false, tint: true }, chevronL: own('chevronL', 420, 60, false), chevronR: own('chevronR', 420, 60, false), snowman: own('snowman', 200, 12), magma: own('magma', 360, 60), barrels: own('barrels', 220, 40), ore: own('ore', 320, 60),
      leafy: pack('Tree_1_B', 420, 70), round: pack('Tree_3_A', 420, 60), firA: pack('Tree_4_B', 440, 100), firB: pack('Tree_5_C', 440, 100), bareA: pack('Tree_Bare_1_B', 260, 30), bush: pack('Bush_4_C', 180, 60), bushB: pack('Bush_2_C', 160, 40), grass: pack('Grass_1_B_Singlesided', 110, 260, false),
      rockA: pack('Rock_3_M', 420, 80), rockB: pack('Rock_3_H', 200, 60), rockC: pack('Rock_1_G', 200, 40), cane: pack('candycane_large', 200, 16), lantern: pack('lantern', 200, 16),
    };
    this.kinds = KINDS.map((k) => map[k]);
    const wanted = new Set<KindName>(['orb', 'post', 'chevronL', 'chevronR', 'timber']); for (const z of zones) for (const r of [...PLANTS[z], ...VAULT[z]]) wanted.add(r[0]);
    KINDS.forEach((k, i) => { const d = this.kinds[i]; if (!wanted.has(k)) return; const g = d.geo(), m = d.mat(); if (d.cast) this.near[i] = new Swarm(this.group, g, m, 60, { colors: d.tint }); this.rest[i] = new Swarm(this.group, g, m, d.cap, { cast: false, colors: d.tint }); });
    for (let i = 0; i < slots; i++) this.patches.push({ key: -1, n: 0, kind: new Uint8Array(MAX), m: new Float32Array(MAX * 16), c: new Float32Array(MAX * 3), used: false });
  }

  /** Windows: [path, s] of every camera. Refills only when somebody enters another 32 m. */
  update(eyes: readonly { path: number; s: number }[]): void {
    let st = ''; for (const e of eyes) st += `${e.path}:${Math.floor(e.s / 32)};`; if (st === this.stamp) return; this.stamp = st;
    for (const p of this.patches) p.used = false; for (const l of [this.near, this.rest]) for (const s of l) s?.begin();
    const seen = new Set<number>();
    for (const e of eyes) {
      const prog = this.track.progress(e.path, e.s);
      this.window(0, prog, seen); for (const b of this.track.branches) if (prog > b.s0 - 480 && prog < b.s1 + 60) this.window(b.path.index, prog < b.s0 ? prog - b.s0 : ((prog - b.s0) / (b.s1 - b.s0)) * b.path.len, seen);
    }
    for (const l of [this.near, this.rest]) for (const s of l) s?.end();
  }
  /** `off`: how far along this path the eye is; negative before a side road begins. */
  private window(path: number, off: number, seen: Set<number>): void {
    const len = this.track.paths[path].len, a = Math.max(0, Math.floor((off - 45) / CHUNK)), b = Math.min(Math.ceil(len / CHUNK) - 1, Math.floor((off + 560) / CHUNK));
    for (let k = a; k <= b; k++) {
      const key = path * 100000 + k; if (seen.has(key)) continue; seen.add(key); const p = this.need(path, k, key); if (!p) continue; p.used = true; const d = k * CHUNK - off, close = d < 70;
      for (let i = 0; i < p.n; i++) {
        const kd = p.kind[i], o = this.kinds[kd]; if (d > o.far * (0.35 + this.detail * 0.65)) continue; const sw = close && o.cast && this.near[kd].n < 60 ? this.near[kd] : this.rest[kd]; const j = sw.matrix(mm.fromArray(p.m, i * 16)); if (o.tint) sw.color(j, p.c[i * 3], p.c[i * 3 + 1], p.c[i * 3 + 2]);
      }
    }
  }
  private need(path: number, k: number, key: number): Patch | null {
    const had = this.at.get(key); if (had) return had; const f = this.patches.find((p) => p.key < 0) ?? this.patches.find((p) => !p.used); if (!f) return null;
    if (f.key >= 0) this.at.delete(f.key); f.key = key; this.at.set(key, f); this.plant(f, path, k); return f;
  }

  private plant(out: Patch, path: number, k: number): void {
    const p = this.track.paths[path], rng = new Rng((path + 1) * 7919 + k * 104729 + 5), from = k * CHUNK; out.n = 0;
    const put = (kind: KindName, tint: THREE.Color | null, sx: number, sy = sx, sz = sx): void => {
      if (out.n >= MAX) return; const i = out.n++, o = i * 16, m = out.m; out.kind[i] = KINDS.indexOf(kind); const { x, y, z } = ax;
      m[o] = x.x * sx; m[o + 1] = x.y * sx; m[o + 2] = x.z * sx; m[o + 3] = 0; m[o + 4] = y.x * sy; m[o + 5] = y.y * sy; m[o + 6] = y.z * sy; m[o + 7] = 0; m[o + 8] = z.x * sz; m[o + 9] = z.y * sz; m[o + 10] = z.z * sz; m[o + 11] = 0; m[o + 12] = v.x; m[o + 13] = v.y; m[o + 14] = v.z; m[o + 15] = 1;
      out.c[i * 3] = tint?.r ?? 1; out.c[i * 3 + 1] = tint?.g ?? 1; out.c[i * 3 + 2] = tint?.b ?? 1;
    };
    const upright = (yaw: number, lean: number): void => { const s = Math.sin(yaw), t = Math.cos(yaw), l = Math.sin(lean), h = Math.cos(lean); ax.x.x = t; ax.x.y = 0; ax.x.z = -s; ax.y.x = s * l; ax.y.y = h; ax.y.z = t * l; ax.z.x = s * h; ax.z.y = -l; ax.z.z = t * h; };
    // --- lamps, frames and arrows first: they show the way, so they never lack room
    for (let s = from; s < Math.min(p.len - 2, from + CHUNK); s += 2) {
      p.at(s, q); if (q.flag & (HOLE | BRIDGE)) continue; const zi = Math.round(p.zone[q.i]), cave = q.around === AROUND.cave, tube = q.ar > 1.7, step = s / 2;
      if (cave && zi !== 3 && zi !== 4 && step % 9 === 0) { cross(q, 0, c); plane(q, 0, 0, v); frame(q, 0, 0, ax); put('timber', null, (q.fr + q.rad * Math.sin(q.ar)) / 9.7, 1, 1); }
      if (step % 9 === 4 && !tube && !(q.flag & STICKY)) for (const side of [-1, 1]) {
        const lip = side > 0 ? lipR(q) : -lipL(q); cross(q, lip, c); plane(q, c.X - side * 0.6, c.Y + 3.4, v);
        if (cave) { upright(0, 0); put('orb', one.copy(LAMP[zi]).multiplyScalar(4.5), 1.5); }
        else { upright(Math.atan2(q.tx, q.tz), 0); plane(q, c.X + side * 0.35, c.Y - 0.05, v); put('post', null, 1); v.y += 2.6; put('orb', one.copy(LAMP[zi]).multiplyScalar(4.5), 1); }
      }
      if (Math.abs(q.kh) > 0.0085 && step % 6 === 0 && !tube && !(q.flag & STICKY)) {
        const side = q.kh > 0 ? -1 : 1; cross(q, side > 0 ? lipR(q) : -lipL(q), c); plane(q, c.X + side * (cave ? 0.3 : 0.5), c.Y - 0.1, v); if (!cave) { const low = v.y - 0.9; if (groundAt(p, s, side, 3.2, w)) { v.x = w.x; v.z = w.z; v.y = Math.max(low, w.y - 0.1); } } // far enough out that the camera never meets one const yaw = Math.atan2(q.tx, q.tz) + side * 0.35; upright(yaw, 0); put(side > 0 ? 'chevronL' : 'chevronR', null, 1.15);
      }
    }
    // --- the wild
    p.at(Math.min(p.len - 1, from + CHUNK / 2), q); const z0 = Math.floor(clamp(p.zone[q.i] + rng.next() * 0.999, 0, 6)), cave = q.around === AROUND.cave;
    for (const [kind, n, d0, d1, s0, s1, sink = 0, tint] of (cave ? VAULT : PLANTS)[z0]) {
      const many = n * (d1 < 16 && !cave ? this.detail : 1), count = Math.floor(many + rng.next());
      for (let i = 0; i < count; i++) {
        const s = from + rng.next() * CHUNK, side = rng.sign(), t = rng.next(), d = d0 + (d1 - d0) * t ** 1.5, size = rng.range(s0, s1), yaw = rng.next() * 6.28, lean = rng.range(-0.08, 0.08); if (s > p.len - 2) continue;
        if (cave) {
          p.at(s, q); if (q.around !== AROUND.cave) continue; const top = kind === 'ice' || kind === 'spike' ? rng.chance(0.55) : false;
          if (top) { const x = rng.range(-7, 7); plane(q, x, 10.9 - Math.abs(x) * 0.28, v); frame(q, Math.PI + x * -0.04, yaw, ax); put(kind, null, size); }
          else { const x = side * ((side > 0 ? lipR(q) : lipL(q)) + 0.4); cross(q, x, c); plane(q, c.X, c.Y - 0.2, v); frame(q, c.a * 1.1, yaw, ax); put(kind, null, size * 0.8); }
          continue;
        }
        if (!groundAt(p, s, side, d, v)) continue; const y = v.y; if (groundAt(p, s, side, d + 1.2, w) && Math.abs(w.y - y) > (kind.startsWith('rock') || kind === 'basalt' || kind === 'ice' ? 3 : 1.7)) continue;
        groundAt(p, s, side, d, v); v.y -= sink * size; upright(yaw, lean); const g = rng.range(0.86, 1.1); put(kind, tint === undefined ? one.setRGB(g, g, g) : one.set(tint).multiplyScalar(g), size, size * rng.range(0.9, 1.15), size);
      }
    }
  }
  dispose(): void { for (const l of [this.near, this.rest]) for (const s of l) s?.mesh.dispose(); }
}
