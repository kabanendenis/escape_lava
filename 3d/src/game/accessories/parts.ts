// The accessories of the catalogue, shaped on a standard hero: head centre (0, 1.72, 0) and about 0.52 wide, eyes at y 1.62 z 0.48,
// shoulders at (±0.3, 1.2), back at z -0.4. `Sculpt.fit` moves them to heroes of another build.
import type { AccessoryId, SkinLook } from '../../core/catalog';
import type { Motion } from './rig';
import { circle, curve, lerp3, seeded, shade, type Paint, type Sculpt, type V3 } from './sculpt';

export interface Kit { s: Sculpt; motion: Motion[]; look: SkinLook; skin: string; /** A bought hat sits on the head: leave the top free. */ hat: boolean }
const D = Math.PI / 180;
/** A point around the head or the waist: angle from the front in degrees, positive to the hero's left. */
export const around = (deg: number, y: number, rx: number, rz = rx, z = 0): V3 => [Math.sin(deg * D) * rx, y, Math.cos(deg * D) * rz + z];

/** Cloth on a chain of bones: capes, scarf tails, ribbons. Hangs down the back from `at`. */
export function cloth(k: Kit, o: { name: string; on?: string; at: V3; len: number; w0: number; w1: number; joints: number; paint: Paint; lining?: Paint; nu?: number; nv?: number; thick?: number; curl?: number; fold?: number; jag?: number; lift: number; flutter: number; rest?: number; min?: number; spread?: number; phase?: number; trim?: Paint; trimW?: number }): void {
  const { s } = k, n = o.joints, seg = o.len / n, names: string[] = [];
  for (let i = 0; i < n; i++) names.push(s.joint(`${o.name}${i}`, i ? `${o.name}${i - 1}` : o.on ?? 'chest', [o.at[0], o.at[1] - seg * i, o.at[2]]));
  const weigh = (_u: number, v: number): [string, number][] => { const q = Math.min(n - 1, Math.max(0, v * n - 0.35)), i = Math.floor(q), f = Math.min(1, (q - i)); return i + 1 < n && f > 0 ? [[names[i], 1 - f], [names[i + 1], f]] : [[names[i], 1]]; };
  const nu = o.nu ?? 6, nv = o.nv ?? n * 2 + 1, jag = o.jag ?? 0;
  const f = (grow: number, back: number) => (u: number, v: number): V3 => {
    const c = u * 2 - 1, w = (o.w0 + (o.w1 - o.w0) * Math.pow(v, 0.8)) * 0.5 + grow, tooth = v > 0.99 && jag ? (Math.round(u * nu) % 2 ? -jag : jag * 0.4) : 0;
    return [o.at[0] + c * w, o.at[1] - v * o.len - tooth, o.at[2] + c * c * (o.curl ?? 0) - back + Math.sin(u * Math.PI * (o.nu ? o.nu * 0.5 : 3)) * (o.fold ?? 0) * (0.25 + v)];
  };
  s.at().shell(f(0, 0), nu, nv, o.thick ?? 0.03, { by: 't', crease: 50, rough: 0.85, ...o.paint }, weigh);
  if (o.lining) s.at().shell((u, v) => { const p = f(-0.015, -(o.thick ?? 0.03) - 0.004)(1 - u, v * 0.985); return p; }, nu, nv, 0.012, { by: 't', crease: 50, rough: 0.7, ...o.lining }, (u, v) => weigh(u, v * 0.985));
  if (o.trim) { // a bright hem along the bottom edge
    const tw = o.trimW ?? 0.07; s.at().shell((u, v) => { const p = f(0.006, 0.012)(u, 1 - (1 - v) * tw / o.len); return v > 0.5 ? [p[0], p[1], p[2]] : p; }, nu, 1, (o.thick ?? 0.03) + 0.024, { by: 't', ...o.trim }, (u, v) => weigh(u, 1 - (1 - v) * tw / o.len));
  }
  k.motion.push({ k: 'hang', joints: names, lift: o.lift, flutter: o.flutter, rest: o.rest, min: o.min, spread: o.spread, phase: o.phase });
}

/** One solid lick of fire: fat at the foot, bent, pointed. Sways by itself. */
export function lick(s: Sculpt, at: V3, tip: V3, bend: V3, w: number, c: string, d: string, glow = 2, flat = 0.55): void {
  const mid = lerp3(at, tip, 0.45), p = curve([at, [mid[0] + bend[0], mid[1] + bend[1], mid[2] + bend[2]], tip], 7);
  s.at().loft(p, (t) => { const r = w * (t < 0.3 ? 0.62 + t * 1.27 : Math.pow(1 - (t - 0.3) / 0.7, 0.8)); return [r + 0.004, r * flat + 0.004]; }, { c, d, by: 't', glow, glowTo: glow * 0.75, beat: 'flicker', rough: 0.9, crease: 25 }, { sides: 6 });
}
/** A flat feather or blade along a curve. */
export function feather(s: Sculpt, path: V3[], w: number, thick: number, paint: Paint, up: V3): void {
  s.at().loft(path, (t) => { const r = t < 0.55 ? 0.42 + 0.58 * Math.sin((t / 0.55) * Math.PI * 0.5) : Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2)); return [w * r + 0.003, thick * (1 - t * 0.55)]; }, { by: 't', crease: 30, ...paint }, { up, profile: [[1, 0], [0.25, 1], [-0.25, 1], [-1, 0], [-0.25, -1], [0.25, -1]] });
}
/** A small round stud, bulb or bead. */
export const bead = (s: Sculpt, at: V3, r: number, paint: Paint, seg = 7): void => { s.at(...at).lathe([[0.001, -r], [r * 0.72, -r * 0.7], [r, 0], [r * 0.72, r * 0.7], [0.001, r]], { crease: 60, ...paint }, { seg }); };
/** A band around the head or the body with bevelled edges. */
export function band(s: Sculpt, y: number, h: number, rx: number, rz: number, thick: number, paint: Paint, o: { tilt?: number; z?: number; seg?: number; from?: number; to?: number } = {}): void {
  s.at(0, y, o.z ?? 0, o.tilt ?? 0); const seg = o.seg ?? 18, b = Math.min(h, thick) * 0.3, prof = [[rx, -h / 2], [rx + thick - b, -h / 2], [rx + thick, -h / 2 + b], [rx + thick, h / 2 - b], [rx + thick - b, h / 2], [rx, h / 2]] as const;
  s.lathe(prof, { crease: 40, ...paint }, { seg, flat: rz / rx, arc: o.from !== undefined ? [o.from * D, o.to! * D] : undefined });
}
/** Basalt broken open: glowing rock inside, dark chunks around it with gaps. */
export function hotRock(s: Sculpt, rx: number, ry: number, rz: number, seed: number, stone: string, hot: string, glow = 2.4, chunks = 9): void {
  s.rock(rx * 0.86, ry * 0.86, rz * 0.86, seed, { c: hot, d: shade(hot, -0.25), glow, beat: 'cracks', phase: (seed * 0.37) % 1 });
  shards(s, rx, ry, rz, seed + 5, stone, chunks);
}
/** The dark chunks alone. */
function shards(s: Sculpt, rx: number, ry: number, rz: number, seed: number, stone: string, n: number): void {
  const r = seeded(seed), dirs: V3[] = []; for (let i = 0; i < n; i++) { const y = 1 - ((i + 0.5) / n) * 1.75, a = i * 2.39996 + seed, q = Math.sqrt(Math.max(0, 1 - y * y)); dirs.push([Math.cos(a) * q, y, Math.sin(a) * q]); }
  dirs.forEach((d, i) => {
    // every chunk is the slab of a ball that lies nearest to its own direction, shrunk a little: the gaps are the cracks
    const pts: V3[] = [], m = 26; for (let j = 0; j < m; j++) { const y = 1 - ((j + 0.5) / m) * 2, a = j * 2.39996, q = Math.sqrt(1 - y * y), p: V3 = [Math.cos(a) * q, y, Math.sin(a) * q]; let best = -1, own = p[0] * d[0] + p[1] * d[1] + p[2] * d[2]; dirs.forEach((e, z) => { if (z !== i) best = Math.max(best, p[0] * e[0] + p[1] * e[1] + p[2] * e[2]); }); if (own > best - 0.10) { const c = lerp3(p, d, 0.24), out = 0.97 + r() * 0.12; pts.push([c[0] * rx * out, c[1] * ry * out, c[2] * rz * out], [c[0] * rx * 0.8, c[1] * ry * 0.8, c[2] * rz * 0.8]); } }
    if (pts.length > 7) s.hull(pts, { c: shade(stone, 0.08 + r() * 0.10), d: shade(stone, -0.35), rough: 0.88, metal: 0.05, crease: 14 });
  });
}

// ------------------------------------------------------------------------------------------------------- the catalogue

export const ACCESSORIES: Record<AccessoryId, (k: Kit) => void> = {
  visor(k) {
    const { s, look } = k, c = look.emissive?.color ?? look.accent, bass = k.skin === 'basslava', z = bass ? 0.06 : 0.09, beat = bass ? 'bass' as const : 'breathe' as const;
    s.on('head');
    // glowing pane between two dark rails, swept back to the temples
    const h = (u: number) => (bass ? 0.115 : 0.12) * (1 - 0.42 * Math.abs(u) ** 2.2), pane = (off: number, y0: number, y1: number, wide = 82) => (u: number, v: number): V3 => { const q = u * 2 - 1, a = q * wide, y = 1.645 + Math.abs(q) ** 1.6 * 0.05 + (y0 + (y1 - y0) * v) * h(q); return around(a, y, 0.515 + off, 0.52 + off, z - 0.02 * Math.abs(q)); };
    s.at().shell(pane(0.045, -1, 1), 14, 2, 0.05, { c, d: shade(c, -0.18), glow: bass ? 1.5 : 1.7, glowTo: 1.1, beat, rough: 0.2, crease: 60 });
    const dark: Paint = { c: '#2a3346', d: '#0d111c', rough: 0.35, metal: 0.6, crease: 50 };
    s.shell(pane(0.075, 0.9, 1.42, 86), 14, 1, 0.10, dark); s.shell(pane(0.075, -1.36, -0.86, 86), 14, 1, 0.10, dark);
    s.both(() => { s.at(0.545, 1.70, 0.07, 0, 0.1, 0).box(0.10, 0.24, 0.20, dark, 0.03); s.at(0.60, 1.70, 0.08, 0, 0.1, 0).box(0.03, 0.12, 0.09, { c, glow: 1.8, beat }, 0.012); });
    if (bass) for (let i = 0; i < 9; i++) { const q = (i - 4) / 4, y = 0.35 + 0.5 * Math.abs(Math.sin(i * 1.9)); s.at().shell((u, v) => around(q * 62 + (u - 0.5) * 9, 1.645 + Math.abs(q) ** 1.6 * 0.04 + (-0.8 + v * (0.8 + y)) * h(q), 0.575, 0.58, z), 1, 1, 0.012, { c: '#f8f0ff', d: '#ff4fd8', glow: 1.6, beat: 'bass', phase: i / 9 }); }
    else s.at().sheet('ring', Array.from({ length: 13 }, (_, i) => pane(0.055, -1, 1)(i / 12, 0)), Array.from({ length: 13 }, (_, i) => pane(0.055, -1, 1)(i / 12, 1)), { c: '#ffffff', d: '#ffffff', power: 0.8, wide: 0.5, rows: 1, edge: false });
  },
  scarf(k) {
    const { s, look } = k, surf = k.skin === 'lava_surfer', c = surf ? '#ff6a2a' : look.primary, d = surf ? '#c22a10' : '#0a7f8c', glow = surf ? 0 : 0.55;
    s.on('chest', 'head', 0.25);
    const wrap = (y: number, r: number, t: number, ph: number) => s.at(0, y, 0.01, 0.10, 0, 0.03 * ph).loft(circle(r, 16, 0, r * 0.95), (q) => [t * (0.92 + 0.14 * Math.sin(q * 25 + ph)), t * 0.92], { c, d, glow, glowTo: glow * 0.4, rough: 0.85, crease: 50 }, { sides: 7, closed: true });
    wrap(1.27, 0.36, 0.105, 1); wrap(1.19, 0.395, 0.095, 2.4);
    s.on('chest').at(-0.20, 1.20, -0.36, 0.2, 0, 0.4).box(0.20, 0.17, 0.15, { c, d, glow, rough: 0.85 }, 0.05);
    const trim: Paint = { c: surf ? '#ffe2a0' : '#7dfff0', d: surf ? '#ffc04a' : look.primary, glow: surf ? 0 : 1.1, rough: 0.8 };
    cloth(k, { name: 'scarfa', at: [-0.14, 1.20, -0.42], len: 1.12, w0: 0.19, w1: 0.30, joints: 4, nu: 2, nv: 9, thick: 0.035, paint: { c, d, glow, glowTo: glow * 1.6 }, trim, trimW: 0.12, lift: 1.25, flutter: 1.1, rest: 0.12, spread: -0.10 });
    cloth(k, { name: 'scarfb', at: [-0.24, 1.19, -0.40], len: 0.84, w0: 0.17, w1: 0.26, joints: 3, nu: 2, nv: 7, thick: 0.035, paint: { c: shade(c, -0.12), d, glow, glowTo: glow }, trim, trimW: 0.10, lift: 1.1, flutter: 1.2, rest: 0.2, spread: -0.32, phase: 1.7 });
  },
  flame_plume(k) {
    const { s } = k; if (k.hat) return;
    const wild = k.skin === 'crater_phoenix', y0 = wild ? 2.02 : 2.22, z0 = wild ? 0.10 : 0.0, n = wild ? 7 : 6; s.on('head');
    if (!wild) s.at().loft(curve([[0, 2.36, 0.08], [0, 2.44, -0.16], [0, 2.26, -0.42], [0, 1.92, -0.57]], 9), (t) => [0.075 * (1 - 0.3 * t), 0.085], { c: '#4a3230', d: '#1a0f10', rough: 0.4, metal: 0.5 }, { sides: 6, up: [0, 1, 0] });
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), a = (wild ? 0.25 : 0.15) + t * 1.95, foot: V3 = [0, y0 + Math.cos(a) * 0.30 - 0.05, z0 - Math.sin(a) * 0.50], h = (wild ? 0.74 : 0.70) * (1 - 0.32 * Math.abs(t - 0.3)), tip: V3 = [0, foot[1] + Math.cos(a * 0.62) * h, foot[2] - Math.sin(a * 0.62) * h - 0.10];
      lick(s, foot, tip, [0, 0.10, 0.06], 0.17, '#ffd83a', '#ff3408', 2.1, 0.5);
      s.both((q) => lick(s, [0.07, foot[1] - 0.05, foot[2] + 0.04], lerp3([0.20, foot[1], foot[2]], [0.24 + 0.04 * q, tip[1], tip[2] - 0.05], 0.70), [0.10, 0.02, 0], 0.115, '#ffae22', '#e02004', 1.7, 0.5));
      s.at().flame([0, foot[1] + 0.05, foot[2]], [0, Math.cos(a * 0.62), -Math.sin(a * 0.62)], 0.55, h * 1.45, { phase: t * 1.7, power: 0.85, cards: 2 });
    }
    for (let i = 0; i < 9; i++) s.mote('mote', [Math.sin(i * 2.4) * 0.25, 2.35, -0.25 - (i % 3) * 0.12], [Math.sin(i * 1.7) * 0.25, 1.0, -0.5], 0.035 + (i % 3) * 0.012, '#ff8a2a', 0.55 + (i % 4) * 0.12, i / 9);
  },
  headband(k) {
    const { s, look } = k, c = look.accent, d = shade(c, -0.45); s.on('head');
    band(s, 1.90, 0.16, 0.555, 0.56, 0.05, { c, d, rough: 0.8 }, { tilt: 0.10, seg: 20, z: -0.01 });
    s.at(0, 1.965, 0.60, -0.16).box(0.36, 0.17, 0.05, { c: '#8d97b0', d: '#3c4460', rough: 0.3, metal: 0.8 }, 0.025);
    s.at(0, 1.965, 0.632, -0.16).plate([[-0.10, -0.035], [0.02, -0.035], [0.10, 0.035], [-0.02, 0.035]], 0.02, { c: '#ff4f86', glow: 2.2, beat: 'breathe' }, { bevel: 0.006 });
    s.at(0, 1.86, -0.60, 0, 0, 0.2).box(0.17, 0.15, 0.12, { c, d }, 0.045);
    cloth(k, { name: 'knota', on: 'head', at: [0.05, 1.86, -0.63], len: 1.0, w0: 0.12, w1: 0.20, joints: 4, nu: 2, nv: 9, thick: 0.028, paint: { c, d, glow: 0.25, glowTo: 0.5 }, lift: 1.35, flutter: 1.25, rest: 0.42, spread: 0.24, jag: 0.03 });
    cloth(k, { name: 'knotb', on: 'head', at: [-0.05, 1.86, -0.63], len: 0.78, w0: 0.12, w1: 0.19, joints: 3, nu: 2, nv: 7, thick: 0.028, paint: { c: shade(c, -0.1), d, glow: 0.2, glowTo: 0.4 }, lift: 1.2, flutter: 1.35, rest: 0.5, spread: -0.30, phase: 2, jag: 0.03 });
  },
  cat_ears(k) {
    const { s } = k; if (k.hat) return; s.on('head');
    s.both(() => { // on the dome: fat shells with a pink heart
      s.at(0.43, 2.27, 0.02, -0.10, 0.22, -0.46);
      s.plate([[-0.22, -0.12], [0.22, -0.12], [0.205, 0.10], [0.05, 0.40], [-0.05, 0.40], [-0.205, 0.10]], 0.17, { c: '#ffffff', d: '#c3cedd', rough: 0.35 }, { bevel: 0.05, warp: (p) => { p.z -= p.x * p.x * 1.6; } });
      s.plate([[-0.125, -0.04], [0.125, -0.04], [0.11, 0.08], [0.0, 0.29], [-0.11, 0.08]], 0.05, { c: '#ff9ab8', d: '#ff5c8c', glow: 0.45 }, { bevel: 0.015, warp: (p) => { p.z += 0.085 - p.x * p.x * 1.6; } });
      s.at(0.43, 2.20, 0.0, -0.10, 0.22, -0.46).box(0.46, 0.08, 0.25, { c: '#ffd166', d: '#e08a1c', rough: 0.4, metal: 0.3 }, 0.03);
    });
  },
  space_helmet(k) {
    const { s } = k, R = 0.76, y0 = 1.70; s.on('head');
    band(s, 1.27, 0.17, 0.52, 0.52, 0.11, { c: '#ffffff', d: '#b7c3d4', rough: 0.32, metal: 0.15 }, { seg: 22 }); band(s, 1.37, 0.06, 0.55, 0.55, 0.10, { c: '#ffd166', d: '#e08a1c', rough: 0.35, metal: 0.35 }, { seg: 22 });
    for (const a of [-52, 52, 180]) s.at(...around(a, 1.27, 0.64), 0, a * D).box(0.14, 0.11, 0.06, { c: '#38bdf8', glow: 1.3, beat: 'breathe', phase: a / 360 + 0.5 }, 0.02);
    s.at().glass((u, v) => { const a = u * Math.PI * 2, e = -0.47 + v * (Math.PI / 2 + 0.47); return [Math.sin(a) * Math.cos(e) * R, y0 + Math.sin(e) * R, Math.cos(a) * Math.cos(e) * R]; }, 28, 12, '#bfe6ff', 1);
    s.both(() => { s.at(0.755, 1.68, 0, 0, 0, 0).box(0.13, 0.30, 0.30, { c: '#ffffff', d: '#aab7ca', rough: 0.35 }, 0.05); s.at(0.835, 1.68, 0).box(0.05, 0.16, 0.16, { c: '#ffd166', d: '#e08a1c', rough: 0.4, metal: 0.3 }, 0.02); });
    if (k.hat) return;
    s.at().loft([[0, 2.42, -0.05], [0, 2.62, -0.09]], () => 0.022, { c: '#dfe6f0', metal: 0.6, rough: 0.3 }, { sides: 6 });
    bead(s, [0, 2.67, -0.10], 0.07, { c: '#ff5a4a', glow: 2.2, beat: 'lamp' }, 8);
  },
  glow_eyes(k) {
    const { s, look } = k, c = look.emissive?.color ?? look.accent, bone = k.skin === 'skeleton', z = bone ? 0.33 : 0.52, x = bone ? 0.165 : 0.185; s.on('head');
    s.both((q) => { for (let i = 0; i < 2; i++) s.at().flame([x + 0.02 * i, 1.62, z], [0.55, 0.9, -0.25], bone ? 0.20 : 0.12, bone ? 0.52 - i * 0.14 : 0.30 - i * 0.08, { c, d: shade(c, -0.2), phase: i * 0.4 + (q > 0 ? 0 : 0.2), power: bone ? 1.15 : 1.0, cards: 2, bend: [0.08, 0.02, -0.18] }); });
  },
  wings_fire(k) { wings(k); },
  headphones(k) {
    const { s, look } = k, c = look.accent, body: Paint = { c: '#3b2a78', d: '#150f33', rough: 0.3, metal: 0.45 }; s.on('head');
    s.at().loft(curve([[0.66, 1.72, -0.03], [0.665, 2.10, -0.04], [0.46, 2.47, -0.04], [0, 2.60, -0.04], [-0.46, 2.47, -0.04], [-0.665, 2.10, -0.04], [-0.66, 1.72, -0.03]], 17), () => [0.045, 0.105], body, { sides: 6, up: [0, 0, 1] });
    s.loft(curve([[0.60, 2.20, -0.04], [0.42, 2.44, -0.04], [0, 2.545, -0.04], [-0.42, 2.44, -0.04], [-0.60, 2.20, -0.04]], 11), () => [0.05, 0.085], { c: '#ff4fd8', d: '#a01a9a', rough: 0.7 }, { sides: 6, up: [0, 0, 1] });
    s.both(() => {
      s.at(0.60, 1.66, -0.02, 0, 0, -Math.PI / 2); // turned on their side: the axis points out of the ear
      s.lathe([[0.20, -0.06], [0.25, -0.02], [0.25, 0.05], [0.21, 0.09]], { c: '#1a1530', d: '#0b0918', rough: 0.9 }, { seg: 14 });
      s.lathe([[0.22, 0.05], [0.27, 0.09], [0.27, 0.17], [0.22, 0.215], [0.001, 0.215]], body, { seg: 14 });
      s.lathe([[0.155, 0.205], [0.165, 0.24], [0.205, 0.24], [0.215, 0.205]], { c, glow: 2.6, beat: 'bass' }, { seg: 18 });
      s.lathe([[0.10, 0.21], [0.09, 0.245], [0.001, 0.26]], { c: '#ff4fd8', glow: 1.8, beat: 'bass', phase: 0.4 }, { seg: 10 });
    });
  },
  basalt_shoulders(k) {
    const { s } = k, crater = k.skin === 'crater_keeper', stone = crater ? '#5a4a42' : '#5e5a5a', hot = crater ? '#ffb020' : '#ff6a1a', big = crater ? 0.82 : 1;
    s.both((q) => {
      s.on('upperarml', 'chest', 0.55); s.at(0.42, 1.25, 0, 0, 0, -0.12); hotRock(s, 0.30 * big, 0.25 * big, 0.33 * big, q > 0 ? 3 : 8, stone, hot, 2.2, 10);
      // basalt columns, the way it really grows
      const cols: [number, number, number, number, number][] = [[0.30, 1.34, 0.02, 0.105, 0.40], [0.44, 1.32, 0.13, 0.095, 0.32], [0.46, 1.31, -0.13, 0.095, 0.30], [0.58, 1.24, 0.0, 0.085, 0.27]];
      cols.forEach(([x, y, z, r, h], i) => { s.at(x, y, z, z * 1.0, 0, -(x - 0.22) * 1.55).lathe([[r, 0], [r, (h - 0.03) * big], [r * 0.72, h * big], [0.001, h * big]], { c: shade(stone, 0.14 - i * 0.03), d: shade(stone, -0.4), rough: 0.85, crease: 14 }, { seg: 6 }); s.lathe([[r * 0.45, h * big + 0.004], [0.001, h * big + 0.012]], { c: hot, glow: i % 2 ? 0 : 2.4, beat: 'cracks', phase: i * 0.27 }, { seg: 6 }); });
    });
  },
  surf_goggles(k) {
    const { s } = k; s.on('head'); const f = (off: number, y0: number, y1: number, wide: number) => (u: number, v: number): V3 => { const q = u * 2 - 1, nose = 0.09 * Math.exp(-q * q * 34) * (1 - v), n = Math.pow(Math.abs(q), 5) * 0.35; return around(q * wide, 1.655 + nose + (y0 + (y1 - y0) * v) * (1 - n), 0.505 + off, 0.52 + off, 0.05); };
    s.at().shell(f(0.05, -0.17, 0.17, 66), 18, 4, 0.10, { c: '#ffffff', d: '#b8efe6', rough: 0.4, crease: 50 });
    s.shell(f(0.075, -0.125, 0.125, 60), 18, 6, 0.03, { c: '#ffd23a', d: '#ff2f6a', rough: 0.06, metal: 0.85, glow: 0.42, glowTo: 0.55, crease: 70 });
    s.shell((u, v) => f(0.080, -0.10, 0.10, 60)(0.13 + u * 0.10 + v * 0.05, v), 2, 3, 0.008, { c: '#fff7e0', glow: 0.9 });
    band(s, 1.665, 0.13, 0.545, 0.53, 0.035, { c: '#ff6a2a', d: '#b8300c', rough: 0.85 }, { seg: 20, from: 52, to: 308, z: -0.01 });
  },
  obsidian_crown(k) {
    const { s, look } = k; if (k.hat) return; const c = look.accent, glass: Paint = { c: '#3a2f5c', d: '#07060d', rough: 0.08, metal: 0.55 }; s.on('head');
    band(s, 2.02, 0.15, 0.555, 0.555, 0.06, glass, { seg: 16, tilt: -0.10 }); band(s, 2.02, 0.045, 0.60, 0.60, 0.025, { c, glow: 2.2, beat: 'breathe' }, { seg: 16, tilt: -0.10 });
    for (let i = 0; i < 9; i++) { const a = i * 40, h = i === 0 ? 0.66 : i === 1 || i === 8 ? 0.50 : i % 2 ? 0.44 : 0.30, p = around(a, 2.05 + Math.cos(a * D) * 0.055, 0.585), out = 0.20; s.at(p[0], p[1], p[2], Math.cos(a * D) * out, 0, -Math.sin(a * D) * out).gem(i === 0 ? 0.125 : 0.10, h, { ...glass, c: i % 2 ? '#4a3a78' : '#30264e' }, 5, 0.34); }
    s.at(0, 2.13, 0.645, 0.20).plate([[0, -0.12], [0.08, 0], [0, 0.14], [-0.08, 0]], 0.07, { c: '#e9c8ff', d: c, glow: 2.6, beat: 'breathe' }, { bevel: 0.028 });
    // splinters that circle over the crown
    const j = s.joint('crownorbit', 'head', [0, 2.72, 0]); s.on(j); k.motion.push({ k: 'orbit', joint: 'crownorbit', speed: 0.9, bob: 0.05 });
    for (let i = 0; i < 4; i++) { const p = around(i * 90 + 20, 2.72 + (i % 2) * 0.10, 0.42); s.at(p[0], p[1] - 0.12, p[2], 0.2, i, 0.25).gem(0.058, 0.26, i % 2 ? { c: '#d9a8ff', d: c, glow: 1.9, beat: 'breathe', phase: i / 4 } : glass, 5, 0.5, 0.1); }
  },
  cape(k) {
    const { s, look } = k, ice = k.skin === 'abyss_champion'; s.on('chest');
    cloth(k, { name: 'cape', at: [0, 1.20, -0.40], len: 1.10, w0: 0.66, w1: 1.16, joints: 5, nu: 10, nv: 10, thick: 0.03, curl: 0.15, fold: 0.035, jag: ice ? 0.05 : 0.07,
      paint: ice ? { c: '#2f6fd8', d: '#0a1b52', rough: 0.8 } : { c: '#231c40', d: '#08070f', rough: 0.45, metal: 0.25 }, lining: ice ? { c: '#8fd8ff', d: '#1f5cc0', rough: 0.7 } : { c: '#8b3fd6', d: '#3a1370', glow: 0.35, glowTo: 0.8 },
      trim: { c: ice ? '#dff6ff' : '#d49bff', d: look.accent, glow: ice ? 0.9 : 1.5, beat: 'breathe' }, trimW: 0.06, lift: 0.95, flutter: 0.75, rest: 0.06 });
    if (ice) { // a thick white fur collar
      for (let i = 0; i < 13; i++) { const a = -150 + i * 25, p = around(a + 180, 1.245 + Math.cos(a * D) * 0.05, 0.42, 0.36, -0.02); s.on('chest').at(p[0], p[1], p[2], 0.3, a, i * 0.7).rock(0.135, 0.105, 0.125, i + 2, { c: '#ffffff', d: '#a9c8ea', rough: 0.95, crease: 40 }, 12); }
    } else { // a tall split collar, violet inside
      s.on('chest').at().shell((u, v) => { const q = u * 2 - 1, a = 180 + q * 108; return around(a, 1.12 + v * (0.50 + 0.14 * Math.abs(q) - 0.10 * Math.cos(q * 9)), 0.40 + v * 0.24, 0.40 + v * 0.22, 0.0); }, 14, 3, 0.04, { c: '#2c2350', d: '#0b0915', rough: 0.35, metal: 0.35, crease: 30 });
      s.shell((u, v) => { const q = 1 - u * 2, a = 180 + q * 104; return around(a, 1.14 + v * (0.45 + 0.14 * Math.abs(q) - 0.10 * Math.cos(q * 9)), 0.355 + v * 0.24, 0.355 + v * 0.22, 0.0); }, 14, 3, 0.012, { c: '#a855f7', d: '#4a1690', glow: 0.7, glowTo: 0.3 });
      s.both(() => { s.at(0.24, 1.17, 0.31, 0.2, 0.5).gem(0.075, 0.12, { c: '#e9c8ff', d: look.accent, glow: 2, beat: 'breathe' }, 6, 0.5, 0.4); });
    }
  },
  crater_horns(k) {
    const { s } = k; s.on('head');
    s.both((q) => {
      const path = curve([[0.30, 2.02, 0.10], [0.62, 2.16, 0.02], [0.93, 2.30, 0.06], [1.05, 2.62, 0.16], [0.88, 2.92, 0.30]], 15), r = (t: number) => 0.185 * Math.pow(1 - t, 0.75) + 0.012;
      s.at().loft(path, (t) => r(t) * (1 + 0.10 * Math.sin(t * 44)), { c: '#4a3730', d: '#ffb42a', by: 't', glow: 0, glowTo: 1.9, beat: 'breathe', rough: 0.7, crease: 24 }, { sides: 7 });
      for (const i of [2, 4, 6, 8]) { const t = i / 14, p = path[i], n = path[i + 1]; s.loft([lerp3(p, n, -0.18), lerp3(p, n, 0.18)], () => r(t) * 1.13, { c: '#ff8a1e', glow: 2.3, beat: 'cracks', phase: t }, { sides: 7 }); }
      const tip = path[14]; s.flame([tip[0], tip[1] - 0.12, tip[2] - 0.03], [-0.2, 1, 0.1], 0.30, 0.52, { phase: q > 0 ? 0.1 : 0.6 });
      for (let i = 0; i < 3; i++) s.mote('mote', [tip[0], tip[1], tip[2]], [Math.sin(i * 2) * 0.2, 0.9, 0], 0.04, '#ffa02a', 0.6 + i * 0.1, i / 3 + 0.1 * q);
    });
    if (k.hat) return; // a little crater of its own, always about to erupt
    s.at(0, 2.16, -0.10, -0.16).lathe([[0.40, -0.10], [0.33, 0.06], [0.22, 0.24], [0.17, 0.27], [0.13, 0.20]], { c: '#6a5148', d: '#33211c', rough: 0.9, crease: 16 }, { seg: 9, wobble: (a, t) => 1 + 0.10 * Math.sin(a * 3 + 1) * (1 - t) + 0.05 * Math.sin(a * 5) });
    s.lathe([[0.15, 0.20], [0.001, 0.215]], { c: '#ffd23a', d: '#ff7a10', glow: 2.6, beat: 'cracks' }, { seg: 9 });
    for (let i = 0; i < 4; i++) { const a = i * 90 + 25; s.at(0, 2.16, -0.10, -0.16).loft([around(a, 0.262, 0.17), around(a + 5, 0.15, 0.30), around(a - 6, 0.02, 0.37), around(a + 4, -0.10, 0.42)], (t) => [0.024 + 0.022 * t, 0.035], { c: '#ffc62a', d: '#ff4a0a', by: 't', glow: 2.3, glowTo: 1.5, beat: 'cracks', phase: i * 0.23 }, { sides: 5 }); }
    s.at().flame([0, 2.36, -0.12], [0, 1, -0.1], 0.36, 0.62, { phase: 0.3, cards: 3 }); for (let i = 0; i < 6; i++) s.mote('mote', [0, 2.4, -0.12], [Math.sin(i * 2.1) * 0.5, 1.1, Math.cos(i * 2.1) * 0.5], 0.045, '#ff8a1e', 0.5 + 0.09 * i, i / 6);
  },
  frost_crown(k) {
    const { s } = k; s.on('head'); const ice: Paint = { c: '#f2fdff', d: '#4fb4f2', rough: 0.10, metal: 0.1, glow: 0.55, glowTo: 0.35 };
    if (!k.hat) {
      band(s, 2.00, 0.17, 0.535, 0.535, 0.07, { c: '#bfeaff', d: '#2f7fd6', rough: 0.15, metal: 0.3, glow: 0.3 }, { seg: 14, tilt: -0.10 });
      for (let i = 0; i < 11; i++) { const a = i * (360 / 11), h = i === 0 ? 0.72 : i % 2 ? 0.36 : 0.54, p = around(a, 2.02 + Math.cos(a * D) * 0.05, 0.56); s.at(p[0], p[1], p[2], Math.cos(a * D) * 0.30, a, -Math.sin(a * D) * 0.30).gem(i === 0 ? 0.13 : 0.10, h, ice, 5, 0.26); if (i % 2 === 0) s.at(p[0] * 1.05, p[1] - 0.02, p[2] * 1.05, Math.cos(a * D) * 0.75, a, -Math.sin(a * D) * 0.75).gem(0.055, 0.22, ice, 5, 0.3); }
      s.at(0, 2.08, 0.62, 0.10).plate([[0, -0.11], [0.085, 0], [0, 0.12], [-0.085, 0]], 0.07, { c: '#ffffff', d: '#38bdf8', glow: 2.4, beat: 'breathe' }, { bevel: 0.028 });
      for (let i = 0; i < 6; i++) { const a = i * 60 + 30, w = 26; s.at().sheet('mist', [around(a - w, 2.02, 0.62), around(a, 2.02, 0.64), around(a + w, 2.02, 0.62)], [around(a - w, 1.55, 0.86), around(a, 1.50, 0.90), around(a + w, 1.55, 0.86)], { c: '#dff6ff', d: '#8fd0ff', power: 0.55, wide: 2, phase: i / 6 }); }
    }
    // frost breath
    for (let i = 0; i < 2; i++) s.at().sheet('mist', [[-0.05, 1.46 + i * 0.02, 0.56], [0, 1.44, 0.58], [0.05, 1.46 - i * 0.02, 0.56]], [[-0.24, 1.36 + i * 0.30, 1.16], [0, 1.44, 1.24], [0.24, 1.52 - i * 0.30, 1.16]], { c: '#f4fcff', d: '#9fdcff', power: 0.95, phase: 0.08 * i });
  },
};

// ------------------------------------------------------------------------------------------------------- big pieces

/** Two wings on two joints each: an arm of plate, long feathers behind it, short ones over their roots, fire along the edge. */
function wings(k: Kit): void {
  const { s } = k, dark = k.skin === 'crater_phoenix', z = -0.42, big = dark ? 1.10 : 1.0;
  const core = dark ? '#ffcf3a' : '#fff3b0', mid = dark ? '#d61f0a' : '#ffb01a', tip = dark ? '#4a0608' : '#ff2f5e', arm: Paint = dark ? { c: '#5a1a16', d: '#1c0808', rough: 0.35, metal: 0.5 } : { c: '#ffe9a0', d: '#e08a10', rough: 0.28, metal: 0.6 };
  s.on('chest').at(0, 1.10, z + 0.02).box(0.36, 0.30, 0.12, arm, 0.05); s.at(0, 1.10, z - 0.06).gem(0.10, 0.001, arm, 6); s.at(0, 1.12, z - 0.05, 0).plate([[0, -0.13], [0.10, 0], [0, 0.15], [-0.10, 0]], 0.07, { c: '#fff2c0', d: dark ? '#ff5a1a' : '#ff9a10', glow: 2.4, beat: 'breathe' }, { bevel: 0.03 });
  s.both((q) => {
    const inner = s.joint('wingl', 'chest', [0.14, 1.16, z]), outer = s.joint('wingoutl', 'wingl', [0.74 * big, 1.62, z - 0.12]);
    const E: V3 = [0.74 * big, 1.62, z - 0.12], T: V3 = [1.34 * big, 1.98, z - 0.10], R: V3 = [0.14, 1.16, z];
    s.on(inner).at().loft(curve([R, [0.42, 1.48, z - 0.08], E], 6), (t) => [0.085 - 0.02 * t, 0.065], arm, { sides: 6 }); s.on(outer).loft(curve([E, [1.08 * big, 1.86, z - 0.12], T], 6), (t) => [0.07 - 0.045 * t, 0.055 - 0.03 * t], arm, { sides: 6 });
    bead(s.on(inner, outer), E, 0.10, { ...arm, c: shade(arm.c, 0.15) });
    const n = 9;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), onOuter = t > 0.42, root = onOuter ? lerp3(E, T, (t - 0.42) / 0.58) : lerp3(R, E, 0.18 + t / 0.42 * 0.82), ang = (-78 + t * 112) * D, len = (0.62 + 0.62 * Math.sin(Math.min(1, t * 1.12) * Math.PI * 0.62)) * big, dir: V3 = [Math.cos(ang), Math.sin(ang), -0.10];
      const end: V3 = [root[0] + dir[0] * len, root[1] + dir[1] * len, root[2] + dir[2] * len - 0.02 * i], sag: V3 = [root[0] + dir[0] * len * 0.5 + 0.05, root[1] + dir[1] * len * 0.5 + 0.05, root[2] - 0.05 - 0.012 * i];
      s.on(onOuter ? outer : inner); const path = curve([[root[0], root[1], root[2] - 0.004 * i], sag, end], 8);
      feather(s, path, 0.125 * big, 0.022, { c: mid, d: tip, glow: dark ? 0.95 : 0.85, glowTo: dark ? 0.35 : 1.0, beat: 'breathe', phase: t, rough: 0.6 }, [-dir[1], dir[0], 0]);
      const half = path.slice(0, 6).map((p): V3 => [p[0], p[1], p[2] + 0.022]); feather(s, half, 0.055 * big, 0.018, { c: core, d: mid, glow: 2.0, glowTo: 1.0, beat: 'breathe', phase: t }, [-dir[1], dir[0], 0]);
      if (i % 2 === 0 || dark) s.at().flame(lerp3(root, end, 0.72), [dir[0], dir[1] + 0.35, dir[2] - 0.35], 0.30, len * (dark ? 0.85 : 0.62), { c: dark ? '#ffb52a' : '#ffe06a', d: dark ? '#e01c04' : '#ff5a1a', phase: t * 2.3 + (q > 0 ? 0 : 0.5), power: dark ? 0.95 : 0.7, cards: 2 });
    }
    for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6, onOuter = t > 0.5, root = onOuter ? lerp3(E, T, (t - 0.5) * 1.8) : lerp3(R, E, 0.25 + t * 1.5), ang = (-70 + t * 95) * D, l = 0.34 * big; s.on(onOuter ? outer : inner); feather(s, curve([[root[0], root[1] + 0.02, root[2] + 0.045], [root[0] + Math.cos(ang) * l * 0.5, root[1] + Math.sin(ang) * l * 0.5 + 0.02, root[2] + 0.07], [root[0] + Math.cos(ang) * l, root[1] + Math.sin(ang) * l, root[2] + 0.045]], 6), 0.105, 0.022, dark ? { c: '#7a1812', d: '#2a0808', rough: 0.4, metal: 0.4 } : { c: '#fff6d8', d: '#ffc23a', glow: 0.35, rough: 0.5 }, [-Math.sin(ang), Math.cos(ang), 0]); }
    for (let i = 0; i < 5; i++) s.on(outer).mote(dark ? 'mote' : 'spark', [0.8 + i * 0.16, 1.5 + (i % 2) * 0.2, z - 0.15], [0.15, 0.7, -0.4], dark ? 0.05 : 0.085, dark ? '#ff6a1a' : '#ffd86a', 0.4 + i * 0.07, i / 5 + 0.1 * q);
    k.motion.push({ k: 'wing', inner: q > 0 ? 'wingl' : 'wingr', outer: q > 0 ? 'wingoutl' : 'wingoutr', side: q });
  });
}
