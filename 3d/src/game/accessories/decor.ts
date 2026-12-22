// Things bought to wear over any skin: hats, garlands of lamps, and the part of an aura that belongs to the hero. What is left behind
// in the world (trails, drifting snow and sparks) goes through Fx, see `Wake`.
import * as THREE from 'three';
import type { DecorDef } from '../../core/catalog';
import type { Emitter, Fx, Trail } from '../../fx/fx';
import { around, band, bead, hotRock, type Kit } from './parts';
import { circle, curve, shade, star, type Paint, type Sculpt, type V3 } from './sculpt';

const wool = (c: string, d?: string): Paint => ({ c, d, rough: 0.95, crease: 48 });

export const HATS: Record<string, (k: Kit, d: DecorDef) => void> = {
  ember_beanie(k, d) {
    const { s } = k; s.on('head').at(0, 0, -0.02, -0.10);
    s.lathe([[0.585, 1.98], [0.60, 2.12], [0.53, 2.32], [0.36, 2.47], [0.15, 2.53], [0.001, 2.54]], wool(d.primary, '#a8260a'), { seg: 24, wobble: (a, t) => 1 + 0.030 * Math.cos(a * 12) * (1 - t * 0.6) });
    band(s, 1.97, 0.20, 0.565, 0.565, 0.085, wool('#8a3414', '#4a1608'), { seg: 36, tilt: -0.10, z: -0.02 });
    for (let i = 0; i < 18; i++) { const p = around(i * 20, 1.97 + Math.cos(i * 20 * Math.PI / 180) * 0.065, 0.655, 0.655, -0.02); s.at(p[0], p[1], p[2], -0.1, i * 20 * Math.PI / 180).box(0.055, 0.055, 0.03, { c: d.accent, glow: i % 3 ? 0 : 1.6, beat: 'breathe', phase: i / 18, rough: 0.9 }, 0.014); }
    s.at(0, 2.63, 0.17 * -1.2, 0, 0.4); hotRock(s, 0.17, 0.165, 0.17, 91, '#4a3a36', '#ff8a1a', 2.6, 8); s.at().flame([0, 2.70, -0.20], [0, 1, -0.1], 0.26, 0.40, { phase: 0.2, cards: 2 });
    for (let i = 0; i < 4; i++) s.mote('mote', [0, 2.7, -0.2], [Math.sin(i * 2) * 0.25, 0.8, -0.2], 0.04, '#ff8a2a', 0.5 + i * 0.09, i / 4);
  },
  frost_hat(k, d) {
    const { s } = k; s.on('head').at(0, 0, -0.02, -0.10); const fur: Paint = { c: '#ffffff', d: '#e3f0ff', rough: 1, crease: 180, glow: 0.16 };
    s.lathe([[0.575, 1.98], [0.60, 2.14], [0.55, 2.34], [0.40, 2.52], [0.18, 2.62], [0.001, 2.64]], wool('#3f9be8', '#0a4f9c'), { seg: 18 });
    for (let r = 0; r < 2; r++) for (let i = 0; i < 9; i++) { const a = i * 40 + r * 20, p = around(a, 2.215 + r * 0.17 + Math.cos(a * Math.PI / 180) * 0.055, 0.60 - r * 0.07, 0.60 - r * 0.07, -0.03); s.at(p[0], p[1], p[2], -0.35 - r * 0.25, a * Math.PI / 180, Math.PI / 4).box(0.072, 0.072, 0.03, wool('#ffffff', '#cfe6fb'), 0.012); }
    for (let i = 0; i < 16; i++) { const a = i * 22.5, p = around(a, 1.99 + Math.cos(a * Math.PI / 180) * 0.055, 0.615, 0.615, -0.02); s.at(p[0], p[1], p[2], i, i * 1.3, i * 2.1).rock(0.135, 0.115, 0.125, 11 + i, fur, 14); }
    s.at(0, 2.73, -0.27); for (let i = 0; i < 9; i++) { const y = 1 - ((i + 0.5) / 9) * 2, a = i * 2.4, q = Math.sqrt(1 - y * y); s.at(Math.cos(a) * q * 0.085, 2.73 + y * 0.085, -0.27 + Math.sin(a) * q * 0.085, i, i * 2).rock(0.115, 0.115, 0.115, 31 + i, fur, 13); }
    s.both(() => { s.at(0.545, 1.70, -0.02, 0, 0, 0.06).box(0.12, 0.42, 0.34, wool('#3f9be8', '#0a4f9c'), 0.05, 1.05); for (let i = 0; i < 4; i++) s.at(0.55, 1.49 + (i % 2) * 0.02, -0.17 + i * 0.10, i, i).rock(0.095, 0.085, 0.09, 51 + i, fur, 12); const j = s.joint('braidl', 'head', [0.56, 1.47, -0.02]); s.on(j); for (let i = 0; i < 4; i++) bead(s, [0.56, 1.40 - i * 0.085, -0.02], 0.055 - i * 0.004, wool(i % 2 ? '#ffffff' : '#3f9be8'), 6); s.at(0.56, 1.03, -0.02).gem(0.055, 0.10, { ...fur, glow: 0 }, 6, 0.4, 0.5); s.on('head'); });
    k.motion.push({ k: 'swing', joint: 'braidl', amount: 1 }, { k: 'swing', joint: 'braidr', amount: 1, phase: 2 });
    snowflake(k, [0, 2.12, 0.71], 0.20, d.glow, -0.12); for (let i = 0; i < 5; i++) s.mote('flake', around(i * 72, 2.75, 0.45), [Math.sin(i * 2) * 0.2, -0.9, Math.cos(i * 2) * 0.2], 0.06, '#ffffff', 0.22 + i * 0.03, i / 5);
  },
  pumpkin_hat(k, d) {
    const { s } = k; s.on('head').at(0, 0, -0.02, -0.06);
    const R = (a: number): number => 1 - 0.085 * Math.pow(Math.abs(Math.cos(a * 4 + 0.0)), 5), prof: [number, number][] = [[0.52, 1.93], [0.655, 2.02], [0.715, 2.20], [0.665, 2.39], [0.50, 2.52], [0.26, 2.555], [0.001, 2.50]];
    s.lathe(prof, { c: '#ff9a26', d: '#c8430a', rough: 0.55, crease: 60 }, { seg: 48, wobble: (a, t) => 1 + (R(a + Math.PI / 8) - 1) * Math.sin(Math.min(1, t * 1.15 + 0.08) * Math.PI) ** 0.5 });
    s.at().loft(curve([[0, 2.50, -0.05], [0.02, 2.64, -0.07], [0.12, 2.76, -0.12], [0.22, 2.79, -0.10]], 7), (t) => 0.085 - 0.03 * t, { c: '#4f9a4a', d: '#1c5a2c', rough: 0.8, crease: 20 }, { sides: 6, twist: 1 });
    s.loft(curve([[0.04, 2.56, -0.05], [-0.22, 2.70, 0.02], [-0.36, 2.60, 0.10], [-0.30, 2.50, 0.18], [-0.40, 2.44, 0.22]], 13), (t) => 0.022 * (1 - t * 0.5), { c: '#4f9a4a', d: '#2f7a3a' }, { sides: 5 }); s.at(0.18, 2.60, 0.10, 1.2, 0.6, 0.2).plate([[0, -0.16], [0.13, -0.05], [0.10, 0.10], [0, 0.17], [-0.10, 0.10], [-0.13, -0.05]], 0.03, { c: '#5fb04f', d: '#1c6a30', rough: 0.8 }, { bevel: 0.01, warp: (p) => { p.z -= p.x * p.x * 3; } });
    const warp = (p: THREE.Vector3): void => { const a = p.x / 0.70, r = 0.70 - 0.55 * Math.max(0, Math.abs(p.y) - 0.10) ** 2 * 3; p.set(Math.sin(a) * (r + p.z), p.y, Math.cos(a) * (r + p.z)); }, hot: Paint = { c: '#fff0a0', d: '#ffa014', glow: 2.6, beat: 'flicker', rough: 1 }, cut: Paint = { c: '#7a2a06', d: '#4a1604', rough: 0.9 };
    for (const [paint, k2, z] of [[cut, 1.18, 0.0], [hot, 1, 0.022]] as const) {
      s.at(0, 2.22, -0.02, -0.06); s.both(() => s.at(0, 2.235, -0.02, -0.06).plate([[0.11, -0.05], [0.30, -0.02], [0.27, 0.10], [0.13, 0.035]].map(([x, y]): [number, number] => [0.20 + (x - 0.20) * k2, 0.02 + (y - 0.02) * k2]), 0.05, paint, { bevel: 0.008, warp: (p) => { p.z += z; warp(p); } }));
      s.at(0, 2.10, -0.02, -0.06).plate([[-0.34, 0.03], [-0.20, -0.055], [-0.13, -0.02], [-0.07, -0.085], [0, -0.045], [0.07, -0.085], [0.13, -0.02], [0.20, -0.055], [0.34, 0.03], [0.20, 0.005], [0.14, 0.045], [0.07, -0.01], [0, 0.03], [-0.07, -0.01], [-0.14, 0.045], [-0.20, 0.005]].map(([x, y]): [number, number] => [x * (k2 > 1 ? 1.06 : 1), y * k2]), 0.05, paint, { bevel: 0.006, warp: (p) => { p.z += z; warp(p); } });
    }
  },
  beach_hat(k, d) {
    const { s } = k; s.on('head').at(0, 0, 0, -0.10); const straw: Paint = { c: '#ffe9a6', d: '#d9a04a', rough: 0.9, crease: 26 };
    s.at(0, 1.99, 0, -0.10).shell((u, v) => { const a = u * Math.PI * 2, r = 0.50 + v * 0.52, w = 0.055 * Math.sin(a * 3 + 0.5) * v * v; return [Math.sin(a) * r, 0.05 - v * v * 0.13 + w, Math.cos(a) * r]; }, 28, 5, -0.04, { ...straw, by: 't', c: '#e9bd62', d: '#fff0b8' });
    s.loft(circle(1.02, 28).map(([x, , z], i): V3 => [x, -0.08 + 0.055 * Math.sin((i / 28) * Math.PI * 6 + 0.5) - 0.0, z]), () => 0.032, { c: '#f0c46a', d: '#b8762a', rough: 0.9 }, { sides: 5, closed: true });
    s.at(0, 0, 0, -0.10).lathe([[0.555, 1.98], [0.565, 2.12], [0.53, 2.28], [0.44, 2.40], [0.24, 2.455], [0.001, 2.44]], straw, { seg: 20 }); for (let i = 0; i < 4; i++) band(s, 2.30 + i * 0.045, 0.02, 0.51 - i * i * 0.017 - i * 0.015, 0.51 - i * i * 0.017 - i * 0.015, 0.012, { c: '#c98f3a', rough: 0.95 }, { seg: 20, tilt: -0.10 });
    band(s, 2.09, 0.13, 0.555, 0.555, 0.035, { c: '#ff6a2a', d: '#c22a10', rough: 0.85 }, { seg: 24, tilt: -0.10 });
    // hibiscus
    const at: V3 = [0.42, 2.12, 0.46]; for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; s.at(at[0], at[1], at[2], 0.12, 0.72, a).plate([[-0.035, 0.02], [0.035, 0.02], [0.105, 0.15], [0.07, 0.24], [0, 0.215], [-0.07, 0.24], [-0.105, 0.15]], 0.035, { c: '#ff8ab0', d: '#ff2f6e', rough: 0.7 }, { bevel: 0.012, warp: (p) => { p.z += p.y * p.y * 1.4 - 0.01; } }); }
    s.at(at[0], at[1], at[2], 0.12, 0.72).loft([[0, 0, 0.02], [0.01, 0.02, 0.17]], () => 0.02, { c: '#ffe23a', d: '#ffb01a', glow: 0.6 }, { sides: 5 }); for (const r of [2.0, 4.1]) s.at(at[0], at[1], at[2] - 0.03, 0.12, 0.72, r).plate([[0, 0.02], [0.08, 0.16], [0, 0.34], [-0.08, 0.16]], 0.025, { c: '#4fb060', d: '#1c6a3a', rough: 0.8 }, { bevel: 0.008 });
    if (d.glow) for (let i = 0; i < 3; i++) s.at().mote('spark', around(i * 100, 2.3, 0.7), [0, 0.5, 0], 0.08, '#ffe08a', 0.3, i / 3);
  },
};

/** A six-armed snowflake standing on its edge. */
function snowflake(k: Kit, at: V3, r: number, glow: string, tilt = 0): void {
  const p: Paint = { c: '#ffffff', d: glow, glow: 1.7, beat: 'breathe', rough: 0.3 };
  for (let i = 0; i < 6; i++) { k.s.at(at[0], at[1], at[2], tilt, 0, (i / 6) * Math.PI * 2).plate([[-0.10 * r, 0], [0.10 * r, 0], [0.10 * r, 0.42 * r], [0.36 * r, 0.66 * r], [0.26 * r, 0.76 * r], [0.10 * r, 0.62 * r], [0.10 * r, r], [-0.10 * r, r], [-0.10 * r, 0.62 * r], [-0.26 * r, 0.76 * r], [-0.36 * r, 0.66 * r], [-0.10 * r, 0.42 * r]], 0.035, p, { bevel: 0.008 }); }
}

// ------------------------------------------------------------------------------------------------------------ garlands

/** The way a garland runs: over the left shoulder, round the back, round the waist, down to the hip. */
const WRAP: V3[] = [[0.16, 1.27, 0.30], [-0.10, 1.13, 0.40], [-0.36, 0.98, 0.27], [-0.46, 0.92, -0.02], [-0.30, 0.90, -0.36], [0.02, 0.86, -0.46], [0.33, 0.82, -0.34], [0.47, 0.77, -0.02], [0.35, 0.71, 0.30], [0.02, 0.63, 0.45], [-0.33, 0.57, 0.32], [-0.47, 0.54, 0.0], [-0.32, 0.53, -0.34], [0, 0.54, -0.46], [0.34, 0.56, -0.33], [0.46, 0.62, 0.0]];
const BACK: V3[] = [[0.16, 1.27, 0.30], [0.30, 1.32, 0.05], [0.30, 1.24, -0.26], [0.10, 1.08, -0.42], [-0.20, 0.96, -0.42]];
export const GARLANDS: Record<string, (k: Kit, d: DecorDef) => void> = {
  new_year_garland(k) {
    wire(k, '#1f6a3a', '#0c3a20'); const c = ['#ff3b30', '#ffc62a', '#2ee56b', '#3ab8ff', '#ff7ac8'];
    lamps(k, 19, (at, i, out) => { const q = c[i % 5]; k.s.at(at[0] + out[0] * 0.035, at[1] - 0.03, at[2] + out[2] * 0.035).lathe([[0.001, -0.10], [0.040, -0.07], [0.052, -0.02], [0.038, 0.03], [0.024, 0.045]], { c: shade(q, 0.25), d: q, glow: 2.3, beat: 'lamp', phase: (i * 0.4) % 1, rough: 0.25, crease: 60 }, { seg: 7 }); k.s.lathe([[0.030, 0.035], [0.030, 0.075], [0.001, 0.08]], { c: '#ffd95a', d: '#b87a1a', rough: 0.3, metal: 0.7 }, { seg: 6 }); });
    // pine twigs between the lamps and a star on the chest
    const p = curve(WRAP, 60); for (let i = 1; i < 59; i += 1) { const q = p[i], r = Math.hypot(q[0], q[2]) || 1; hang(k, q); k.s.at(q[0] + (q[0] / r) * 0.02, q[1], q[2] + (q[2] / r) * 0.02, i * 2.1, Math.atan2(q[0], q[2]), i * 1.3).box(0.018, 0.14, 0.018, { c: '#3f9a50', d: '#15532c', rough: 0.9 }, 0.004, 0.3); }
    k.s.on('chest').at(0.14, 1.17, 0.42, -0.1, 0.2).plate(star(5, 0.12, 0.055), 0.05, { c: '#fff0a0', d: '#ffb01a', glow: 1.8, beat: 'breathe', rough: 0.3 }, { bevel: 0.016 });
  },
  witch_garland(k) {
    wire(k, '#4a3a66', '#181026');
    lamps(k, 15, (at, i, out) => {
      const { s } = k, yaw = Math.atan2(out[0], out[2]), x = at[0] + out[0] * 0.05, z = at[2] + out[2] * 0.05;
      if (i % 3 === 1) { s.at(x, at[1] - 0.02, z, 0, yaw).plate([[0, -0.045], [0.03, 0.0], [0.07, -0.035], [0.10, 0.0], [0.15, -0.03], [0.13, 0.06], [0.05, 0.05], [0.025, 0.075], [0.0, 0.05], [-0.025, 0.075], [-0.05, 0.05], [-0.13, 0.06], [-0.15, -0.03], [-0.10, 0.0], [-0.07, -0.035], [-0.03, 0.0]], 0.03, { c: '#5a3f8f', d: '#1c1033', rough: 0.7 }, { bevel: 0.006, warp: (p) => { p.z += p.x * p.x * 3; } }); s.at(x, at[1] - 0.02, z, 0, yaw); for (const e of [-0.013, 0.013]) bead(s, [x + out[2] * e + out[0] * 0.022, at[1] + 0.022, z - out[0] * e + out[2] * 0.022], 0.009, { c: '#ffe23a', glow: 2.5 }, 5); }
      else { const q = i % 3 ? '#ff8a1e' : '#b65cff'; s.at(x, at[1] - 0.04, z).lathe([[0.001, -0.062], [0.05, -0.04], [0.062, 0], [0.05, 0.04], [0.02, 0.055]], { c: shade(q, 0.3), d: q, glow: 2.0, beat: 'lamp', phase: (i * 0.37) % 1, rough: 0.3, crease: 60 }, { seg: 8 }); s.lathe([[0.022, 0.05], [0.018, 0.09]], { c: '#4f9a4a', d: '#1c5a2c' }, { seg: 5 }); }
    });
    web(k, [0.0, 1.0, -0.475], 0.40, Math.PI); web(k, [0.20, 0.99, 0.40], 0.22, 0.35);
  },
  sun_garland(k) {
    wire(k, '#c8863a', '#6a3a14');
    lamps(k, 15, (at, i, out) => { const { s } = k, q = ['#ffb03a', '#ff6a3a', '#ffe06a'][i % 3], x = at[0] + out[0] * 0.05, z = at[2] + out[2] * 0.05; // paper lanterns
      s.at(x, at[1] - 0.065, z).lathe([[0.022, -0.07], [0.058, -0.045], [0.072, 0], [0.058, 0.045], [0.022, 0.07]], { c: shade(q, 0.3), d: q, glow: 1.7, beat: 'breathe', phase: (i * 0.31) % 1, rough: 0.8, crease: 20 }, { seg: 9 }); s.lathe([[0.028, 0.065], [0.028, 0.085], [0.001, 0.09]], { c: '#7a4418' }, { seg: 6 }); s.lathe([[0.001, -0.10], [0.028, -0.085], [0.028, -0.065]], { c: '#7a4418' }, { seg: 6 }); });
    const c = ['#ff5f8f', '#ffffff', '#ffd23a', '#ff8a3a']; for (let i = 0; i < 16; i++) { const a = i * 22.5, p = around(a, 1.20 + 0.07 * -Math.cos(a * Math.PI / 180), 0.40, 0.385, 0.01); k.s.on('chest').at(p[0], p[1], p[2], 0.5, a * Math.PI / 180); for (let j = 0; j < 5; j++) k.s.at(p[0], p[1], p[2], -0.35, a * Math.PI / 180, (j / 5) * Math.PI * 2).plate([[-0.018, 0.01], [0.018, 0.01], [0.046, 0.065], [0, 0.10], [-0.046, 0.065]], 0.025, { c: c[i % 4], d: shade(c[i % 4], -0.2), rough: 0.7 }, { bevel: 0.007 }); k.s.at(p[0], p[1], p[2], -0.35, a * Math.PI / 180); bead(k.s, [p[0] * 1.06, p[1] + 0.005, p[2] * 1.06], 0.024, { c: '#ffe23a', glow: 0.8 }, 6); }
  },
};
/** Height decides which bones carry a bit of the garland, so it bends with the body. */
function hang(k: Kit, p: V3): void { const t = Math.min(1, Math.max(0, (p[1] - 0.58) / 0.42)); k.s.on('hips', 'chest', t); }
function wire(k: Kit, c: string, d: string): void { for (const path of [curve(WRAP, 46), curve(BACK, 14)]) for (let i = 0; i < path.length - 1; i++) { hang(k, path[i]); k.s.at().loft([path[i], path[i + 1]], () => 0.018, { c, d, rough: 0.8, crease: 60 }, { sides: 5 }); } }
function lamps(k: Kit, n: number, f: (at: V3, i: number, out: V3) => void): void { curve([...BACK].reverse().concat(WRAP.slice(1)), n + 2).slice(1, -1).forEach((p, i) => { hang(k, p); const r = Math.hypot(p[0], p[2]) || 1; f(p, i, [p[0] / r, 0, p[2] / r]); }); }
function web(k: Kit, at: V3, r: number, yaw: number): void {
  const p: Paint = { c: '#f4ecff', d: '#c9b0ee', rough: 0.6, glow: 0.35 }, { s } = k; s.on('chest').at(at[0], at[1], at[2], 0, yaw); const tip = (i: number, q: number): V3 => { const a = (i / 8) * Math.PI * 2 + 0.2, w = r * q * (1 + 0.12 * Math.sin(i * 5)); return [Math.cos(a) * w, Math.sin(a) * w, -0.18 * (Math.cos(a) * q) ** 2 * r * 2]; };
  for (let i = 0; i < 8; i++) { s.loft([[0, 0, 0], tip(i, 1)], () => 0.008, p, { sides: 4 }); for (const q of [0.34, 0.62, 0.90]) { const a = tip(i, q), b = tip((i + 1) % 8, q); s.loft([a, [(a[0] + b[0]) * 0.46, (a[1] + b[1]) * 0.46, (a[2] + b[2]) * 0.5], b], () => 0.0065, p, { sides: 4 }); } }
}

// --------------------------------------------------------------------------------------------------------------- auras

export const AURAS: Record<string, (k: Kit, d: DecorDef) => void> = {
  guardian_aura(k, d) {
    halo(k, d.glow, 1.0, 1.4, 6); const { s } = k, j = s.joint('aurastones', 'root', [0, 0, 0]); s.on(j); k.motion.push({ k: 'orbit', joint: 'aurastones', speed: 0.7, bob: 0 });
    for (let i = 0; i < 6; i++) { const p = around(i * 60, 0.35 + (i % 2) * 0.30, 0.95); s.at(p[0], p[1], p[2], 0, i, 0.12).gem(0.08, 0.36, i % 2 ? { c: '#e0b8ff', d: d.glow, glow: 1.6, beat: 'breathe', phase: i / 6 } : { c: '#4a3a78', d: '#0d0a19', rough: 0.08, metal: 0.55 }, 5, 0.5, 0.08); }
  },
  winter_aura(k, d) {
    halo(k, d.glow, 0.8, 1.2, 12); const { s } = k, j = s.joint('auraflakes', 'root', [0, 0, 0]); s.on(j); k.motion.push({ k: 'orbit', joint: 'auraflakes', speed: 0.45, bob: 0 });
    for (let i = 0; i < 3; i++) { const p = around(i * 120, 0.9 + i * 0.35, 0.98); snowflake(k, p, 0.15, d.glow); }
    for (let i = 0; i < 18; i++) { const p = around(i * 137.5, 2.75, 0.35 + (i % 5) * 0.16); s.mote('flake', p, [0, -2.5, 0], 0.055 + (i % 3) * 0.018, '#ffffff', 0.17 + (i % 4) * 0.02, (i * 0.618) % 1); }
  },
  phantom_aura(k, d) {
    halo(k, d.glow, 0.85, 1.2, 3); const { s } = k, j = s.joint('aurawisps', 'root', [0, 0, 0]); s.on(j); k.motion.push({ k: 'orbit', joint: 'aurawisps', speed: 1.1, bob: 0.06 });
    for (let i = 0; i < 3; i++) { // little ghosts chasing each other round the hero
      const a0 = i * 120, y = 0.75 + i * 0.42, R = 0.98, p = around(a0, y, R); s.at(p[0], p[1], p[2], 0, (a0 + 90) * Math.PI / 180); s.lathe([[0.001, -0.13], [0.075, -0.09], [0.10, 0.0], [0.085, 0.075], [0.001, 0.12]], { c: '#fff0ff', d: '#d88aff', glow: 0.9, rough: 0.6, crease: 60 }, { seg: 9 }); for (const x of [-0.035, 0.035]) s.at(p[0], p[1], p[2], 0, (a0 + 90) * Math.PI / 180).box(0.001, 0.001, 0.001, { c: '#1a0a2a' }).hull([[x - 0.018, 0.01, 0.085], [x + 0.018, 0.01, 0.085], [x + 0.018, 0.055, 0.085], [x - 0.018, 0.055, 0.085], [x, 0.03, 0.105]], { c: '#2a0f44', d: '#12061f' });
      s.at(); for (let q = 0; q < 2; q++) { const foot: V3[] = [], tip: V3[] = [], top = q ? 0.02 : 0.10; for (const e of [-1, 0, 1]) { foot.push([p[0], y + e * 0.10, p[2]]); tip.push([...around(a0 - 62, y + e * 0.03 + top - 0.1, R)]); } const mid = around(a0 - 30, y, R * 1.10); s.sheet('flame', foot, foot.map((f, n): V3 => [mid[0], f[1] * 0.98 + 0.01 + (tip[n][1] - f[1]) * 0.4, mid[2]]), { c: '#e6a8ff', d: '#b05cff', power: 0.8, phase: i * 0.3 + q * 0.2, rows: 3 }); }
    }
    for (let i = 0; i < 8; i++) s.on('root').mote('mote', around(i * 45, 0.1, 0.7), [Math.sin(i) * 0.2, 1.9, Math.cos(i) * 0.2], 0.05, '#e08aff', 0.28 + (i % 3) * 0.05, i / 8);
  },
  solar_aura(k, d) {
    halo(k, d.glow, 1.0, 1.4, 8); const { s } = k, j = s.joint('sunwheel', 'chest', [0, 1.72, -0.72]); s.on('chest', j, 1); // a wheel of sunlight behind the head
    const c: Paint = { c: '#fff3c0', d: '#ffa51a', glow: 1.7, beat: 'breathe', rough: 0.4 };
    s.at(0, 1.72, -0.72).loft(Array.from({ length: 28 }, (_, i): V3 => { const a = (i / 28) * Math.PI * 2; return [Math.cos(a) * 0.74, Math.sin(a) * 0.74, 0]; }), () => [0.028, 0.020], c, { sides: 6, closed: true, up: [0, 0, 1] });
    for (let i = 0; i < 16; i++) { const big = i % 2 === 0; s.at(0, 1.72, -0.72, 0, 0, (i / 16) * Math.PI * 2).plate([[-0.055, 0.82], [0.055, 0.82], [0.0, big ? 1.12 : 0.98]], 0.035, { ...c, phase: i / 16 }, { bevel: 0.010 }); }
    for (let i = 0; i < 10; i++) s.on('root').at().mote('spark', around(i * 36, 0.2 + (i % 3) * 0.4, 0.85), [0, 1.2, 0], 0.10, '#ffd86a', 0.26 + (i % 4) * 0.04, i / 10);
  },
};
/** Rings of light on the ground around the feet. */
function halo(k: Kit, c: string, r0: number, r1: number, beats: number): void {
  const { s } = k, n = 40, arc = (r: number, y: number): V3[] => Array.from({ length: n + 1 }, (_, i) => around((i / n) * 360, y, r)); s.on('root').at();
  s.sheet('ring', arc(r0 * 0.86, 0.07), arc(r0, 0.07), { c, d: c, power: 1.7, wide: beats * 0.91, rows: 2, edge: false }); s.sheet('ring', arc(r1 * 0.80, 0.06), arc(r1 * 0.86, 0.06), { c, d: c, power: 1.1, wide: beats * 1.82, phase: 0.5, rows: 2, edge: false }); s.sheet('ring', arc(r0 * 0.93, 0.02), arc(r0 * 0.99, 0.55), { c, d: c, power: 0.35, wide: beats * 0.91, phase: 0.2, rows: 3, edge: false });
}

/** The shop has no wind and no world to leave a trail in: this shows the same thing streaming back from a hero who runs on the spot. */
export const TRAIL_SHOW: Record<string, (s: Sculpt) => void> = {
  ember_trail(s) { stream(s, 'flame', '#ffb01a', '#ff2a04', 1.2, 0.72, 0.42, 2.6); specks(s, 'mote', 16, 0.40, ['#ffb03a', '#ff6a1a'], 0.035, 0.6, 0.5); },
  snow_trail(s) { stream(s, 'mist', '#ffffff', '#5fbcff', 1.3, 0.85, 0.45, 2.6); specks(s, 'flake', 20, 0.45, ['#ffffff', '#bfe6ff'], 0.085, 0.5, -0.1); },
  ghost_trail(s) { stream(s, 'mist', '#f2f5ff', '#8f9dff', 1.5, 1.7, 0.95, 3.0); specks(s, 'spark', 12, 0.9, ['#ffffff', '#c3ccff'], 0.13, 0.4, 0.2); },
  solar_trail(s) { stream(s, 'flame', '#ffe27a', '#ff9a10', 1.15, 0.95, 0.62, 3.0); specks(s, 'spark', 18, 0.62, ['#ffe9a0', '#ffc23a'], 0.12, 0.5, 0.25); },
};
/** Crossed sheets blowing away behind the back. */
function stream(s: Sculpt, kind: 'flame' | 'mist', c: string, d: string, power: number, w: number, y: number, len: number): void {
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI + 0.35, x = Math.cos(a) * w * 0.5, h = Math.sin(a) * w * 0.5, k = 0.45; s.at().sheet(kind, [[-x, y - h, -0.22], [0, y, -0.22], [x, y + h, -0.22]], [[-x * k, y - h * k + 0.12, -len], [0, y + 0.12, -len - 0.2], [x * k, y + h * k + 0.12, -len]], { c, d, power: power * (kind === 'mist' ? 0.8 : 1), wide: kind === 'mist' ? 2 : 1.3, phase: i * 0.29, rows: 6 }); }
}
function specks(s: Sculpt, kind: 'mote' | 'flake' | 'spark', n: number, y: number, colours: readonly string[], size: number, speed: number, rise: number): void {
  for (let i = 0; i < n; i++) s.mote(kind, [Math.sin(i * 2.4) * 0.28, y + Math.cos(i * 1.7) * 0.32, -0.25], [Math.sin(i * 1.3) * 0.5, rise + Math.cos(i * 2.9) * 0.3, -2.6 - (i % 3) * 0.4], size * (0.75 + (i % 4) * 0.18), colours[i % colours.length], speed + (i % 5) * 0.07, (i * 0.618) % 1);
}

// ------------------------------------------------------------------------------------------- what stays behind in the world

interface WakeRecipe { ribbon: { color: string; glow: number; life: number; width: number; y?: number; solid?: boolean }[]; emit: { name: 'embers' | 'snow' | 'magic_swirl' | 'fireflies' | 'ice_trail' | 'torch' | 'ash'; rate: number; area?: number; scale?: number; color?: string; up?: number }[] }
/** Rates are for a running hero; standing still a trail goes quiet, an aura does not. */
const WAKES: Record<string, WakeRecipe> = {
  ember_trail: { ribbon: [{ color: '#ff3a08', glow: 1.5, life: 0.62, width: 0.74, y: 0.42, solid: true }, { color: '#ffb01a', glow: 2.2, life: 0.42, width: 0.34, y: 0.36, solid: true }], emit: [{ name: 'embers', rate: 3.2, area: 0.22, scale: 1.5, up: 0.35 }] },
  snow_trail: { ribbon: [{ color: '#6fc4ff', glow: 1.1, life: 0.70, width: 0.80, y: 0.45, solid: true }, { color: '#ffffff', glow: 1.3, life: 0.50, width: 0.36, y: 0.40, solid: true }], emit: [{ name: 'ice_trail', rate: 2.4, area: 0.7, scale: 1.1, up: 0.5 }] },
  ghost_trail: { ribbon: [{ color: '#8f9dff', glow: 1.0, life: 1.1, width: 1.7, y: 0.95, solid: true }, { color: '#e9f0ff', glow: 1.2, life: 0.75, width: 0.7, y: 1.0, solid: true }], emit: [{ name: 'magic_swirl', rate: 0.7, area: 0.5, color: '#dfe6ff', up: 0.9 }] },
  solar_trail: { ribbon: [{ color: '#ff9a10', glow: 1.5, life: 0.85, width: 0.95, y: 0.62, solid: true }, { color: '#fff0a0', glow: 2.0, life: 0.55, width: 0.36, y: 0.62, solid: true }], emit: [{ name: 'magic_swirl', rate: 1.2, area: 0.45, color: '#ffd86a', up: 0.5 }] },
  guardian_aura: { ribbon: [], emit: [{ name: 'magic_swirl', rate: 0.30, area: 0.9, color: '#b56aff', up: 0.4 }] },
  winter_aura: { ribbon: [], emit: [{ name: 'ice_trail', rate: 0.45, area: 2.0, up: 1.7 }] },
  phantom_aura: { ribbon: [], emit: [{ name: 'magic_swirl', rate: 0.30, area: 0.9, color: '#e08aff', up: 0.6 }] },
  solar_aura: { ribbon: [], emit: [{ name: 'fireflies', rate: 0.9, area: 0.15, up: -0.4 }, { name: 'magic_swirl', rate: 0.20, area: 0.9, color: '#ffc84a', up: 0.4 }] },
};
export const hasWake = (id: string): boolean => id in WAKES;

/** Ribbons and sparks a trail or an aura leaves in the world. Fx draws them all in its own three calls. */
export class Wake {
  private readonly ribbons: { t: Trail; w: number; y: number }[] = []; private readonly emitters: { e: Emitter; rate: number; up: number }[] = [];
  private readonly trail: boolean; private readonly a = new THREE.Vector3(); private readonly b = new THREE.Vector3(); private readonly last = new THREE.Vector3(); private known = false; private made = false; private flow = 0;
  constructor(private readonly fx: Fx, private readonly id: string) { this.trail = id.endsWith('_trail'); }
  /** `at` = the feet. */
  update(dt: number, at: THREE.Vector3, visible: boolean, scale: number): void {
    if (!this.made) { // on the first drawn frame, so a hero that never appears costs nothing
      this.made = true; const r = WAKES[this.id]; for (const x of r.ribbon) this.ribbons.push({ t: this.fx.trail({ color: x.color, glow: x.glow, life: x.life, solid: x.solid }), w: x.width, y: x.y ?? 0.62 });
      for (const x of r.emit) { const e = this.fx.emitter(x.name, { rate: 0, area: x.area, scale: x.scale, color: x.color }); if (e?.position) this.emitters.push({ e, rate: x.rate, up: x.up ?? 0 }); }
    }
    const d = this.known ? this.last.distanceTo(at) : 0, jump = d > 4; this.known = true; this.last.copy(at);
    this.flow += ((dt > 0 && !jump ? Math.min(1, d / dt / 6) : 0) - this.flow) * Math.min(1, dt * 8);
    for (let i = 0; i < this.emitters.length; i++) { const x = this.emitters[i]; x.e.position.copy(at); x.e.position.y += x.up * scale; x.e.active = visible; x.e.rate = x.rate * (this.trail ? 0.12 + 0.88 * this.flow : 1); }
    for (let i = 0; i < this.ribbons.length; i++) { const x = this.ribbons[i]; if (!visible || jump || this.flow < 0.12) { x.t.clear(); continue; } const y = at.y + x.y * scale; this.a.set(at.x, y - x.w * 0.5 * scale, at.z); this.b.set(at.x, y + x.w * 0.5 * scale, at.z); x.t.push(this.a, this.b); }
  }
  dispose(): void { for (const x of this.emitters) x.e.stop?.(); for (const x of this.ribbons) x.t.clear(); this.emitters.length = this.ribbons.length = 0; }
}
