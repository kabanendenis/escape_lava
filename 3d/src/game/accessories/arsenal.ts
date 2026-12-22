// Every weapon and shield of the island, modelled for the hand: the grip is at the origin, the blade runs up +Y with its flat side to
// ±Z, an axe bites towards -X, a shield looks along +Z. The price of a weapon must be visible from across the arena: copper is a toy,
// obsidian drinks the light, fire and ice are alive, and the three champion axes are things out of a legend.
import { bead, hotRock } from './parts';
import { circle, curve, star, type Paint, type Sculpt, type V3 } from './sculpt';

type Pt = [number, number];
const leather = (c = '#8a5230', d = '#3d1f14'): Paint => ({ c, d, rough: 0.9, crease: 60 });
const metal = (c: string, d: string, rough = 0.3, m = 0.32): Paint => ({ c, d, rough, metal: m });
const lit = (c: string, glow: number, beat: Paint['beat'] = 'breathe', d = c): Paint => ({ c, d, glow, beat, rough: 0.35 });

/** The right half of an outline, bottom to top, mirrored to a whole one. */
const mirrored = (half: readonly Pt[]): Pt[] => [...half, ...[...half].reverse().filter(([x]) => Math.abs(x) > 1e-4).map(([x, y]): Pt => [-x, y])];
const scaled = (o: readonly Pt[], sx: number, sy: number, cx = 0, cy = 0): Pt[] => o.map(([x, y]) => [cx + (x - cx) * sx, cy + (y - cy) * sy]);
const moved = (o: readonly Pt[], dx: number, dy: number): Pt[] => o.map(([x, y]) => [x + dx, y + dy]);
const flip = (o: readonly Pt[]): Pt[] => o.map(([x, y]): Pt => [-x, y]).reverse();

/** A wrapped handle with rolls of leather. */
function grip(s: Sculpt, y0: number, y1: number, r: number, paint: Paint, rolls = 5): void {
  const p: Pt[] = []; for (let i = 0; i <= rolls * 2; i++) p.push([r * (i % 2 ? 1.12 : 0.92), y0 + ((y1 - y0) * i) / (rolls * 2)]);
  s.at().lathe([[0.001, y0], ...p, [0.001, y1]], paint, { seg: 8 });
}
/** The long shaft of an axe, hammer or spear, a little uneven, like cut wood. */
function shaft(s: Sculpt, y0: number, y1: number, r: number, paint: Paint, bend = 0): void {
  s.at().loft(Array.from({ length: 9 }, (_, i): V3 => { const t = i / 8; return [Math.sin(t * Math.PI) * bend, y0 + (y1 - y0) * t, 0]; }), (t) => r * (1.06 - 0.12 * Math.sin(t * Math.PI)), paint, { sides: 8 });
}
const ring = (s: Sculpt, y: number, r: number, h: number, paint: Paint, seg = 10): void => { s.at().lathe([[r * 0.8, y - h * 0.5], [r, y - h * 0.32], [r, y + h * 0.32], [r * 0.8, y + h * 0.5]], paint, { seg }); };
/** Blade: broad edge, thicker spine, light or dark groove. */
function blade(s: Sculpt, half: readonly Pt[], thick: number, edge: Paint, core: Paint | null, k = 0.52, bevel = 0.045): void {
  const o = mirrored(half); s.at().plate(o, thick, edge, { bevel }); if (!core) return;
  const y0 = half[0][1], y1 = half[half.length - 1][1]; s.plate(scaled(o, k, 0.86, 0, y0 + (y1 - y0) * 0.02), thick * 1.5, core, { bevel: 0.022 });
}
/** Cross guard: a bent bar with thick ends. */
function guard(s: Sculpt, y: number, w: number, r: number, bend: number, paint: Paint, end = 1.5): void {
  s.at().loft(Array.from({ length: 9 }, (_, i): V3 => { const q = i / 4 - 1; return [q * w, y + bend * q * q, 0]; }), (t) => { const q = Math.abs(t * 2 - 1); return [r * (1 + (end - 1) * q * q * q), r * 1.25 * (1 + (end - 1) * 0.6 * q * q)]; }, paint, { sides: 6 });
  s.at(0, y, 0).box(r * 3.6, r * 3.2, r * 3.8, paint, r * 0.6);
}
/** Marks that glow on both flat sides of a blade. */
function runes(s: Sculpt, y0: number, y1: number, n: number, size: number, z: number, paint: Paint, x = 0): void {
  for (let i = 0; i < n; i++) for (const f of [1, -1]) { const y = y0 + ((y1 - y0) * i) / Math.max(1, n - 1); s.at(x, y, z * f, 0, f > 0 ? 0 : Math.PI, i % 2 ? 0.0 : Math.PI / 4).plate(i % 2 ? [[-0.5 * size, -0.9 * size], [0.1 * size, -0.2 * size], [0.5 * size, -0.35 * size], [0.45 * size, 0.9 * size], [-0.1 * size, 0.25 * size], [-0.5 * size, 0.4 * size]] : [[-0.5 * size, -0.5 * size], [0.5 * size, -0.5 * size], [0.5 * size, 0.5 * size], [-0.5 * size, 0.5 * size]], 0.02, { ...paint, phase: i / n }, { bevel: 0.006 }); }
}
/** Bit of an axe towards -X: `r` = how far, `h` = how tall the edge, `hook` = how deep the beard. */
function bit(s: Sculpt, y: number, r: number, h: number, hook: number, thick: number, edge: Paint, core: Paint, side: 1 | -1 = 1): void {
  const arc: Pt[] = Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * 2 - 1; return [-r + 0.30 * r * a * a, y + h * a - hook * Math.max(0, -a) * 0.35]; });
  let o: Pt[] = [[-0.05, y - 0.13], [-0.05, y + 0.13], [-r * 0.45, y + 0.17], ...arc.reverse().map((p): Pt => p), [-r * 0.45, y - 0.15]]; o = o.reverse(); if (side < 0) o = flip(o);
  s.at().plate(o, thick, edge, { bevel: 0.05 }); s.plate(scaled(o, 0.66, 0.60, side * -0.02, y), thick * 1.7, core, { bevel: 0.03 });
}
/** The round badge of the championship with one, two or three stars' worth of gems below. */
function medal(s: Sculpt, y: number, r: number, gold: Paint, gem: Paint, rank: number): void {
  for (const f of [1, -1]) {
    const turn = f > 0 ? 0 : Math.PI; s.at(0, y, 0.10 * f, 0, turn).plate(Array.from({ length: 14 }, (_, i): Pt => [Math.cos((i / 14) * Math.PI * 2) * r, Math.sin((i / 14) * Math.PI * 2) * r]), 0.09, gold, { bevel: 0.03 });
    s.at(0, y, 0.155 * f, 0, turn).plate(star(5, r * 0.78, r * 0.36), 0.05, gem, { bevel: 0.018 });
    for (let i = 0; i < rank; i++) s.at((i - (rank - 1) / 2) * 0.088, y - r - 0.10, 0.075 * f, 0, turn, Math.PI / 4).box(0.062, 0.062, 0.05, { ...gem, phase: i / 3 }, 0.012);
  }
}
/** Flames that lick outwards from an edge. */
function burn(s: Sculpt, edge: readonly V3[], out: (p: V3, i: number) => V3, c: string, d: string, power: number, tongues: number, phase = 0): void { s.at().sheet('flame', edge, edge.map(out), { c, d, power, wide: tongues, phase, rows: 4, edge: false }); }

export const ARSENAL: Record<string, (s: Sculpt) => void> = {
  // -------------------------------------------------------------------------------------------------------------- swords
  copper(s) {
    blade(s, [[0.115, 0.18], [0.135, 0.45], [0.175, 0.95], [0.15, 1.18], [0, 1.42]], 0.085, metal('#ffbd85', '#ee7434', 0.34), metal('#f08a48', '#c04a20', 0.42)); guard(s, 0.15, 0.24, 0.045, 0.0, metal('#c9824a', '#7a3a1c'));
    grip(s, -0.24, 0.10, 0.052, leather()); bead(s, [0, -0.31, 0], 0.085, metal('#ffab6b', '#b5481e', 0.35), 9);
  },
  iron(s) {
    blade(s, [[0.115, 0.18], [0.12, 0.7], [0.115, 1.22], [0, 1.52]], 0.08, metal('#f2f7fc', '#a9b8c8', 0.22), metal('#8fa2b6', '#55667a', 0.35), 0.40); guard(s, 0.15, 0.30, 0.045, 0.09, metal('#8fa2b6', '#46566a'));
    grip(s, -0.26, 0.10, 0.052, leather('#5b6f9a', '#25304d')); bead(s, [0, -0.34, 0], 0.08, metal('#e2e8f0', '#7f8fa3', 0.25), 6); for (const f of [1, -1]) s.at(0, 0.15, 0.09 * f, 0, 0, Math.PI / 4).box(0.07, 0.07, 0.03, { c: '#4d9bff', d: '#1f56c8', rough: 0.15 }, 0.01);
  },
  mithril(s) {
    const o: Pt[] = [[0.085, 0.16], [0.075, 0.55], [0.135, 0.98], [0.16, 1.22], [0.10, 1.48], [-0.04, 1.74], [0.0, 1.45], [0.02, 1.15], [-0.045, 0.8], [-0.095, 0.5], [-0.09, 0.16]]; // a curved elven blade
    s.at().plate(o, 0.075, metal('#dff6ff', '#58c4f5', 0.16), { bevel: 0.04 }); s.plate(scaled(o, 0.42, 0.80, 0.01, 0.24), 0.105, metal('#38a9ee', '#1767b8', 0.25), { bevel: 0.02 }); runes(s, 0.42, 1.16, 5, 0.042, 0.054, lit('#c8fbff', 1.9), 0.012);
    s.both(() => { s.at().loft(curve([[0.02, 0.13, 0], [0.16, 0.10, 0], [0.27, 0.20, 0], [0.26, 0.36, 0]], 8), (t) => [0.052 * (1 - t * 0.75), 0.062 * (1 - t * 0.7)], metal('#eaf8ff', '#6fb4dc', 0.2), { sides: 6 }); }); s.at(0, 0.12, 0).box(0.16, 0.13, 0.15, metal('#eaf8ff', '#6fb4dc', 0.2), 0.03);
    grip(s, -0.28, 0.06, 0.048, leather('#2b5f9e', '#12284f'), 6); s.at(0, -0.29, 0, Math.PI).gem(0.065, 0.17, lit('#8ff0ff', 1.3), 6, 0.35);
  },
  obsidian(s) {
    const o: Pt[] = [[0.13, 0.18], [0.11, 0.42], [0.20, 0.55], [0.155, 0.80], [0.215, 0.98], [0.165, 1.20], [0.19, 1.38], [0.02, 1.80], [-0.10, 1.52], [-0.195, 1.36], [-0.15, 1.12], [-0.21, 0.90], [-0.145, 0.70], [-0.19, 0.50], [-0.11, 0.38], [-0.13, 0.18]];
    s.at().plate(o, 0.085, { c: '#d79bff', d: '#7a35d8', glow: 0.7, beat: 'breathe', rough: 0.2 }, { bevel: 0.042 }); s.plate(scaled(o, 0.80, 0.93, 0, 0.24), 0.115, metal('#5a4a86', '#1b1430', 0.10, 0.45), { bevel: 0.05 }); runes(s, 0.40, 1.34, 5, 0.05, 0.062, lit('#e3b5ff', 2.0));
    s.both(() => { for (const [x, y, a, h] of [[0.09, 0.14, -1.15, 0.30], [0.05, 0.10, -1.75, 0.22]] as const) s.at(x, y, 0, 0, 0, a).gem(0.062, h, metal('#6a5a9a', '#1b1430', 0.12, 0.4), 5, 0.3); }); s.at(0, 0.13, 0).box(0.20, 0.15, 0.17, metal('#6a5a9a', '#231a3e', 0.2), 0.04);
    grip(s, -0.28, 0.06, 0.052, leather('#4a3a6e', '#1c1432'), 6); s.at(0, -0.27, 0, Math.PI).gem(0.085, 0.20, lit('#c98aff', 1.5), 5, 0.4);
  },
  sword_flame(s) {
    const wave = (k: number): Pt[] => { const r: Pt[] = [], l: Pt[] = []; for (let i = 0; i <= 16; i++) { const t = i / 16, y = 0.22 + t * 1.52, w = (0.175 - 0.05 * t) * k, q = Math.sin(t * Math.PI * 5) * 0.035; r.push([w + q, y]); l.push([-w + q, y]); } return [...r, [0.02, 2.02], ...l.reverse()]; }; // a flamberge
    s.at().plate(wave(1), 0.09, { c: '#ffe27a', d: '#ff6a14', glow: 1.9, glowTo: 1.25, beat: 'flicker', rough: 0.5, phase: 0 }, { bevel: 0.045 }); s.plate(scaled(wave(1), 0.50, 0.84, 0, 0.24), 0.125, metal('#6b3326', '#2a1110', 0.4, 0.5), { bevel: 0.03 });
    for (const f of [1, -1]) s.at(0, 0, 0.066 * f).loft([[0.0, 0.34, 0], [0.028, 0.62, 0], [-0.022, 0.86, 0], [0.028, 1.10, 0], [-0.012, 1.34, 0], [0.01, 1.52, 0]], (t) => 0.021 * (1.1 - t * 0.6), lit('#ffc04a', 2.8, 'cracks', '#ff6a14'), { sides: 4 });
    const horn = metal('#ffc24d', '#b5541a', 0.28); s.both(() => { s.at().loft(curve([[0.03, 0.14, 0], [0.22, 0.10, 0], [0.36, 0.20, 0], [0.36, 0.38, 0], [0.28, 0.45, 0]], 10), (t) => [0.066 * (1.05 - t * 0.85), 0.076 * (1.05 - t * 0.8)], horn, { sides: 7 }); }); s.at(0, 0.14, 0).box(0.24, 0.18, 0.20, horn, 0.05);
    for (const f of [1, -1]) s.at(0, 0.145, 0.105 * f, 0, f > 0 ? 0 : Math.PI, Math.PI / 4).box(0.10, 0.10, 0.05, lit('#ff4a1a', 2.6), 0.02);
    grip(s, -0.32, 0.06, 0.054, leather('#7a2f22', '#33100f'), 6); bead(s, [0, -0.40, 0], 0.095, horn, 8); s.at(0, -0.44, 0, Math.PI).gem(0.05, 0.11, lit('#ff7a1a', 2.2, 'flicker'), 6);
    s.both((k) => burn(s, Array.from({ length: 9 }, (_, i): V3 => { const t = i / 8; return [0.10 - 0.02 * t, 0.36 + t * 1.42, 0]; }), (p, i) => [p[0] + 0.20 + 0.05 * Math.sin(i * 2.3 + k), p[1] + 0.34, 0], '#ffc23a', '#ff3a08', 1.15, 3.2, k * 0.31 + 0.4));
    s.at().flame([0, 1.80, 0], [0, 1, 0], 0.26, 0.52, { power: 1.3 }); for (let i = 0; i < 7; i++) s.mote('mote', [(i % 2 ? 1 : -1) * 0.12, 0.5 + i * 0.2, 0], [0.12 * Math.sin(i * 2), 0.9, 0.12 * Math.cos(i * 3)], 0.028, '#ff9a2a', 0.7 + (i % 3) * 0.12, i / 7);
  },
  sword_ice(s) {
    const ice: Paint = { c: '#a6ecff', d: '#1f93e0', rough: 0.08, metal: 0.1, glow: 0.30, glowTo: 0.12, crease: 8 }, deep: Paint = { c: '#4fc0f5', d: '#1450b0', rough: 0.1, metal: 0.1, glow: 0.25, crease: 8 };
    s.at(0, 0.16, 0, 0, 0, 0, [1, 1, 0.42]).gem(0.215, 1.82, ice, 6, 0.42, 0.02); s.at(0, 0.16, 0, 0, 0, 0, [1, 1, 0.6]).gem(0.11, 1.42, { ...lit('#d6fbff', 1.7), crease: 8 }, 6, 0.42, 0.05);
    s.both((k) => { for (const [x, y, a, h, r] of [[0.10, 0.30, -0.42, 0.52, 0.085], [0.13, 0.66, -0.36, 0.44, 0.072], [0.13, 1.00, -0.30, 0.34, 0.058]] as const) s.at(x, y + (k < 0 ? 0.12 : 0), 0, 0, 0, a, [1, 1, 0.55]).gem(r, h, k > 0 ? deep : ice, 5, 0.35); });
    s.both(() => { for (const [a, h, r] of [[-1.25, 0.40, 0.075], [-1.75, 0.30, 0.062], [-0.85, 0.28, 0.055]] as const) s.at(0.05, 0.12, 0, 0, 0, a, [1, 1, 0.8]).gem(r, h, deep, 6, 0.35); }); s.at(0, 0.12, 0).rock(0.14, 0.11, 0.12, 7, metal('#dff4ff', '#6fa8d8', 0.25), 14); for (const f of [1, -1]) s.at(0, 0.12, 0.10 * f, 0, f > 0 ? 0 : Math.PI).plate(star(6, 0.115, 0.045), 0.04, lit('#ffffff', 1.8), { bevel: 0.012 });
    grip(s, -0.30, 0.04, 0.052, leather('#3a6ea8', '#152c55'), 6); s.at(0, -0.29, 0, Math.PI).gem(0.08, 0.22, deep, 6, 0.35);
    s.both((k) => { s.at().sheet('mist', [[0.02, 1.62, 0.02], [0.10, 1.10, 0.02], [0.14, 0.50, 0.02]], [[0.34, 1.34, 0.05 * k], [0.46, 0.78, 0.05 * k], [0.44, 0.16, 0.05 * k]], { c: '#dff8ff', d: '#9fdcff', power: 0.75, wide: 2, phase: k * 0.3 + 0.5, rows: 3 }); });
    for (let i = 0; i < 9; i++) s.at().mote('flake', [(i % 2 ? 1 : -1) * (0.12 + 0.03 * (i % 3)), 0.4 + i * 0.16, 0.06 * ((i % 3) - 1)], [0.14 * Math.sin(i * 2.1), -0.65, 0.14 * Math.cos(i * 1.7)], 0.05 + 0.012 * (i % 3), '#e6fbff', 0.42 + (i % 4) * 0.05, i / 9);
  },
  // ---------------------------------------------------------------------------------------------------------------- axes
  axe_copper(s) {
    shaft(s, -0.40, 0.98, 0.052, leather('#b57a45', '#6a3a1f'), 0.015); bit(s, 0.74, 0.44, 0.27, 0.35, 0.095, metal('#ffbd85', '#ee7434', 0.34), metal('#e87c40', '#b0441e', 0.42));
    ring(s, 0.74, 0.098, 0.30, metal('#c9824a', '#7a3a1c')); grip(s, -0.22, 0.10, 0.062, leather('#7a4426', '#3a1c12')); bead(s, [0, -0.44, 0], 0.075, metal('#c9824a', '#7a3a1c'), 7);
  },
  axe_iron(s) {
    shaft(s, -0.44, 1.08, 0.054, leather('#7d5a44', '#3a241b'), 0.015); bit(s, 0.80, 0.55, 0.36, 0.5, 0.095, metal('#f4f8fc', '#a3b2c2', 0.2), metal('#8496aa', '#4a5a6e', 0.35));
    s.at(0.05, 0.80, 0, 0, 0, -Math.PI / 2).gem(0.10, 0.34, metal('#cfd9e4', '#74859a', 0.25), 4, 0.15); ring(s, 0.80, 0.105, 0.34, metal('#a9b8c8', '#52637a')); ring(s, 1.08, 0.075, 0.08, metal('#a9b8c8', '#52637a'));
    grip(s, -0.24, 0.12, 0.064, leather('#5b6f9a', '#25304d')); bead(s, [0, -0.48, 0], 0.08, metal('#cfd9e4', '#74859a'), 6);
  },
  axe_mithril(s) {
    const e = metal('#e4f8ff', '#58c4f5', 0.15), c = metal('#38a9ee', '#1767b8', 0.25); shaft(s, -0.46, 1.14, 0.050, metal('#dbeaf4', '#7d9db8', 0.3, 0.4)); bit(s, 0.84, 0.60, 0.42, 0.25, 0.085, e, c); bit(s, 0.84, 0.36, 0.26, 0.1, 0.080, e, c, -1);
    ring(s, 0.84, 0.10, 0.30, metal('#eaf8ff', '#6fb4dc', 0.2)); runes(s, 0.70, 0.98, 3, 0.05, 0.078, lit('#c8fbff', 2.0), -0.26); s.at(0, 1.12, 0).gem(0.075, 0.26, lit('#8ff0ff', 1.3), 6, 0.3);
    grip(s, -0.26, 0.12, 0.060, leather('#2b5f9e', '#12284f'), 6); s.at(0, -0.44, 0, Math.PI).gem(0.07, 0.16, lit('#8ff0ff', 1.2), 6);
  },
  axe_obsidian(s) {
    shaft(s, -0.50, 1.20, 0.056, metal('#5a4a78', '#1f1733', 0.45, 0.3)); glassBit(s, 0.88, 1, '#d79bff', '#7a35d8', 0.8, 1); glassBit(s, 0.88, 0.62, '#d79bff', '#7a35d8', 0.8, -1);
    ring(s, 0.88, 0.115, 0.36, metal('#6a5a9a', '#231a3e', 0.2)); for (const f of [1, -1]) s.at(0, 0.88, 0.125 * f, 0, f > 0 ? 0 : Math.PI, Math.PI / 4).box(0.11, 0.11, 0.05, lit('#c98aff', 2.0), 0.02);
    s.at(0, 1.16, 0).gem(0.085, 0.32, metal('#5a4a86', '#1b1430', 0.1, 0.4), 5, 0.3); grip(s, -0.28, 0.12, 0.066, leather('#4a3a6e', '#1c1432'), 6); s.at(0, -0.48, 0, Math.PI).gem(0.08, 0.19, lit('#c98aff', 1.4), 5);
  },
  // ------------------------------------------------------------------------------------------------- spears and the hammer
  spear_scout(s) {
    shaft(s, -1.02, 1.62, 0.046, leather('#c08a55', '#74472a'), 0.02); blade(s, [[0.05, 1.52], [0.075, 1.60], [0.155, 1.74], [0.12, 1.92], [0, 2.20]], 0.085, metal('#eafff4', '#8fcfae', 0.2), metal('#5fae88', '#2f6b52', 0.35), 0.45);
    ring(s, 1.52, 0.082, 0.14, metal('#d8b45a', '#8a5a22')); ring(s, -0.98, 0.072, 0.14, metal('#d8b45a', '#8a5a22')); grip(s, -0.16, 0.18, 0.058, leather('#3f7a5e', '#1c3d30'));
    for (const [x, z, a] of [[0.075, 0.03, -2.72], [0.09, -0.04, -2.45], [-0.075, 0.02, 2.75]] as const) s.at(x, 1.42, z, 0, 0, a).plate(mirrored([[0.02, 0], [0.058, 0.10], [0.050, 0.26], [0, 0.38]]), 0.022, { c: '#ff7a4a', d: '#fff0d0', rough: 0.85 }, { bevel: 0.008 });
  },
  hammer_basalt(s) {
    shaft(s, -0.50, 0.80, 0.066, leather('#8a5a3a', '#3f241a')); s.at(0, 0.98, 0, 0, 0, Math.PI / 2);
    s.lathe([[0.001, -0.60], [0.27, -0.60], [0.34, -0.53], [0.34, -0.30], [0.26, -0.24]], { c: '#8f8882', d: '#4a4541', rough: 0.9, crease: 12 }, { seg: 6 }); s.lathe([[0.26, 0.24], [0.34, 0.30], [0.34, 0.53], [0.27, 0.60], [0.001, 0.60]], { c: '#a39c95', d: '#565049', rough: 0.9, crease: 12 }, { seg: 6 });
    s.lathe([[0.245, -0.27], [0.265, 0], [0.245, 0.27]], { ...lit('#ff8a24', 2.6, 'cracks', '#e83a0c') }, { seg: 12 }); for (let i = 0; i < 6; i++) { const a = (i + 0.5) * Math.PI / 3; s.at(0, 0.98 + Math.sin(a) * 0.245, Math.cos(a) * 0.245, -a, 0, 0).box(0.40, 0.17, 0.10, { c: '#847d77', d: '#443f3b', rough: 0.9 }, 0.03); }
    for (const x of [-0.42, 0.42]) s.at(x, 0.98, 0, 0, 0, Math.PI / 2).lathe([[0.345, -0.045], [0.37, -0.025], [0.37, 0.025], [0.345, 0.045]], metal('#c98a4a', '#6e3a1c', 0.4), { seg: 6 });
    ring(s, 0.66, 0.11, 0.12, metal('#c98a4a', '#6e3a1c', 0.4)); grip(s, -0.26, 0.16, 0.078, leather('#5f5854', '#2a2522'), 6); bead(s, [0, -0.54, 0], 0.10, metal('#c98a4a', '#6e3a1c', 0.4), 6);
    for (let i = 0; i < 5; i++) s.at().mote('mote', [(i - 2) * 0.07, 1.18, 0], [0.1 * Math.sin(i * 2), 0.7, 0.1 * Math.cos(i * 3)], 0.026, '#ff8a2a', 0.45 + i * 0.05, i / 5);
  },
  trident_deep(s) {
    const teal = metal('#9ff5e6', '#16a08e', 0.2, 0.5), gold = metal('#ffe08a', '#c98a2a', 0.25), tide = lit('#7dffe9', 1.6); shaft(s, -1.10, 1.52, 0.048, metal('#2f8f86', '#10474c', 0.35, 0.4));
    for (let k = 0; k < 2; k++) s.at().loft(Array.from({ length: 25 }, (_, i): V3 => { const t = i / 24, a = t * Math.PI * 5 + k * Math.PI; return [Math.cos(a) * 0.058, 0.32 + t * 1.10, Math.sin(a) * 0.058]; }), () => 0.016, k ? gold : tide, { sides: 4 }); // waves wound round the shaft
    const barb = mirrored([[0.035, 0], [0.045, 0.30], [0.12, 0.26], [0.06, 0.48], [0, 0.66]]); s.at(0, 1.62, 0).plate(moved(scaled(barb, 1.1, 1.16), 0, 0), 0.09, teal, { bevel: 0.03 });
    s.both(() => { s.at().loft(curve([[0.0, 1.55, 0], [0.18, 1.56, 0], [0.31, 1.68, 0], [0.31, 1.86, 0]], 9), (t) => [0.060 * (1 - t * 0.3), 0.055], teal, { sides: 6 }); s.at(0.31, 1.80, 0, 0, 0, -0.06).plate(barb, 0.085, teal, { bevel: 0.03 }); s.at().loft(curve([[0.30, 1.72, 0], [0.42, 1.66, 0], [0.45, 1.54, 0], [0.38, 1.50, 0]], 7), (t) => 0.034 * (1 - t * 0.7), gold, { sides: 5 }); });
    bead(s, [0, 1.56, 0], 0.125, lit('#dffff8', 1.7, 'breathe', '#4fe6d0'), 12); for (const y of [1.40, 0.30, -0.22]) ring(s, y, 0.088, 0.09, gold); grip(s, -0.16, 0.24, 0.060, leather('#1f6a6a', '#0c2f38')); s.at(0, -1.08, 0, Math.PI).gem(0.07, 0.22, gold, 6, 0.2);
    for (let i = 0; i < 7; i++) s.at().mote('mote', [0.30 * Math.sin(i * 2.4), 1.5 + (i % 3) * 0.12, 0.10 * Math.cos(i * 2.4)], [0.06, 0.75, 0.05], 0.022 + 0.008 * (i % 3), '#a8fff0', 0.40 + (i % 3) * 0.08, i / 7);
  },
  // ------------------------------------------------------------------------------------------ the three championship trophies
  axe_obsidian_kb1(s) { champion(s, 1); },
  axe_obsidian_kb2(s) { champion(s, 2); },
  axe_obsidian_kb3(s) { champion(s, 3); },
};

/** A bit struck from volcanic glass: a hot rim, dark facets, a jagged edge. */
function glassBit(s: Sculpt, y: number, k: number, rim: string, rim2: string, glow: number, side: 1 | -1): void {
  let o: Pt[] = [[-0.05, -0.15], [-0.26, -0.17], [-0.42, -0.40], [-0.54, -0.44], [-0.60, -0.24], [-0.70, -0.12], [-0.665, 0.06], [-0.72, 0.22], [-0.60, 0.34], [-0.56, 0.50], [-0.40, 0.36], [-0.24, 0.17], [-0.05, 0.15]]; o = o.reverse().map(([a, b]): Pt => [a * k, y + b * k]); if (side < 0) o = flip(o);
  s.at().plate(o, 0.10, { c: rim, d: rim2, glow, beat: 'breathe', rough: 0.2 }, { bevel: 0.045 }); s.plate(scaled(o, 0.83, 0.82, 0, y), 0.145, metal('#5a4a86', '#1b1430', 0.10, 0.45), { bevel: 0.06 });
}

/** The champion's axe grows with every cup: I a violet crystal, II with wings and lightning, III a small sun on a handle. */
function champion(s: Sculpt, rank: 1 | 2 | 3): void {
  const T = ([{ rim: '#dcb0ff', rim2: '#8a3df0', heart: '#c98aff', dark: ['#66519e', '#22173f'], hot: ['#e0b0ff', '#8a3df0'] }, { rim: '#ffc2fb', rim2: '#e23bd8', heart: '#ff9af5', dark: ['#7d3f86', '#2c1038'], hot: ['#ffc0fa', '#d92fd0'] }, { rim: '#fff0a8', rim2: '#ff9a14', heart: '#ffe27a', dark: ['#8a4a1e', '#35140c'], hot: ['#ffd84a', '#ff4a08'] }] as const)[rank - 1];
  const gold = metal('#ffe08a', '#c4761c', 0.22, 0.65), rim: Paint = { c: T.rim, d: T.rim2, glow: 1.0 + rank * 0.25, beat: rank === 3 ? 'flicker' : 'breathe', rough: 0.2, phase: 0 }, dark = metal(T.dark[0], T.dark[1], 0.14, 0.5), k = 0.93 + rank * 0.055, y = 0.98 + rank * 0.02, top = y + 0.36;
  shaft(s, -0.62, top, 0.058, metal(T.dark[0], T.dark[1], 0.4, 0.35)); for (let j = 0; j < 2; j++) s.at().loft(Array.from({ length: 21 }, (_, i): V3 => { const t = i / 20, a = t * Math.PI * 4 + j * Math.PI; return [Math.cos(a) * 0.066, 0.20 + t * (y - 0.44), Math.sin(a) * 0.066]; }), () => 0.017, j ? gold : lit(T.heart, 1.8), { sides: 4 });
  // two crescent wings of glass
  const wing: Pt[] = rank === 1 ? [[0.06, -0.14], [0.24, -0.17], [0.40, -0.42], [0.55, -0.50], [0.64, -0.24], [0.68, 0.0], [0.64, 0.26], [0.56, 0.54], [0.40, 0.40], [0.24, 0.17], [0.06, 0.15]]
    : rank === 2 ? [[0.06, -0.14], [0.22, -0.18], [0.34, -0.44], [0.46, -0.62], [0.56, -0.36], [0.69, -0.26], [0.66, -0.06], [0.76, 0.10], [0.67, 0.26], [0.70, 0.50], [0.56, 0.68], [0.42, 0.40], [0.24, 0.18], [0.06, 0.15]]
      : [[0.06, -0.15], [0.22, -0.19], [0.30, -0.42], [0.42, -0.68], [0.53, -0.44], [0.67, -0.44], [0.66, -0.20], [0.80, -0.04], [0.69, 0.14], [0.80, 0.34], [0.67, 0.46], [0.66, 0.78], [0.48, 0.58], [0.36, 0.34], [0.22, 0.19], [0.06, 0.16]];
  const o = wing.map(([a, b]): Pt => [a * k, y + b * k]);
  s.both(() => { s.at().plate(o, 0.10, rim, { bevel: 0.045 }); s.plate(scaled(o, 0.84, 0.82, 0, y), 0.15, dark, { bevel: 0.06 }); for (const f of [1, -1]) s.at(0, 0, 0.082 * f).loft([[0.20 * k, y, 0], [0.34 * k, y + 0.09, 0], [0.40 * k, y - 0.04, 0], [0.53 * k, y + 0.06, 0]], () => 0.017, lit(T.heart, 2.6, 'cracks'), { sides: 4 }); });
  s.at(0, y, 0).box(0.26, 0.40, 0.22, gold, 0.06); medal(s, y, 0.165, gold, lit(T.heart, 2.0), rank);
  // crown on top: a crystal, then three, then a burning sun
  if (rank < 3) { s.at(0, top - 0.06, 0).gem(0.10, 0.42 + rank * 0.05, lit(T.heart, 1.4, 'breathe', T.rim2), 6, 0.35); if (rank === 2) s.both(() => { s.at(0.05, top - 0.04, 0, 0, 0, -0.55).gem(0.065, 0.32, lit(T.heart, 1.2, 'breathe', T.rim2), 6, 0.35); }); }
  else { bead(s, [0, top + 0.16, 0], 0.16, lit('#fff2b0', 2.4, 'flicker', '#ffb02a'), 14); for (const f of [0]) s.at(0, top + 0.16, f).loft(circle(0.235, 24).map(([a, , b]): V3 => [a, b, 0]), () => 0.028, gold, { sides: 6, closed: true, up: [0, 0, 1] }); for (let i = 0; i < 8; i++) s.at(0, top + 0.16, 0, 0, 0, (i / 8) * Math.PI * 2).plate([[-0.05, 0.255], [0.05, 0.255], [0, i % 2 ? 0.36 : 0.44]], 0.05, gold, { bevel: 0.014 }); }
  ring(s, y - 0.32, 0.105, 0.12, gold); grip(s, -0.32, 0.14, 0.070, leather(T.dark[0], T.dark[1]), 7); ring(s, -0.38, 0.095, 0.10, gold); s.at(0, -0.58, 0, Math.PI).gem(0.085, 0.24, lit(T.heart, 1.7, 'breathe', T.rim2), 6);
  // what lives round it
  if (rank > 1) s.both((q) => burn(s, o.slice(4, -4).map(([a, b]): V3 => [a * 0.93, b, 0]), (p) => [p[0] + 0.20 * k, p[1] + 0.26, 0], T.hot[0], T.hot[1], rank === 3 ? 1.25 : 0.9, rank === 3 ? 3.4 : 2.6, q * 0.27 + 0.5));
  if (rank === 3) s.at().flame([0, top + 0.24, 0], [0, 1, 0], 0.34, 0.55, { power: 1.2 });
  for (let i = 0; i < 5 + rank * 3; i++) s.at().mote(rank === 3 && i % 2 ? 'mote' : 'spark', [Math.sin(i * 2.4) * 0.62 * k, y - 0.30 + (i % 4) * 0.2, Math.cos(i * 2.4) * 0.16], [0.10 * Math.sin(i), 0.55, 0.10 * Math.cos(i * 2)], (rank === 3 && i % 2 ? 0.032 : 0.085), i % 2 ? T.rim : T.heart, 0.40 + (i % 4) * 0.07, (i * 0.618) % 1);
}

// ---------------------------------------------------------------------------------------------------------------- shields

/** A domed round board: planks or plates between a rim and a boss. */
function disc(s: Sculpt, r: number, depth: number, face: Paint, rim: Paint, boss: Paint | null, seg = 18): void {
  s.at(0, 0, 0.02, Math.PI / 2).lathe([[0.001, depth], [r * 0.5, depth * 0.82], [r, 0], [r * 0.96, -0.045], [r * 0.5, depth * 0.82 - 0.06], [0.001, depth - 0.06]].reverse() as Pt[], face, { seg }); s.at(0, 0, 0.02).loft(circle(r, seg).map(([a, , b]): V3 => [a, b, 0]), () => 0.045, rim, { sides: 6, closed: true, up: [0, 0, 1] });
  if (boss) { s.at(0, 0, depth, Math.PI / 2).lathe([[r * 0.30, 0], [r * 0.27, 0.05], [r * 0.16, 0.10], [0.001, 0.115]], boss, { seg: 12 }); }
  s.at(0, 0, -0.06).box(0.09, 0.42, 0.07, leather(), 0.02);
}
const HEATER: Pt[] = mirrored([[0, -0.68], [0.22, -0.50], [0.39, -0.20], [0.45, 0.16], [0.44, 0.46], [0.20, 0.42], [0, 0.50]]);
/** A knight's shield, bent round the arm. */
function heater(s: Sculpt, rim: Paint, face: Paint, k = 1): void {
  const warp = (z: number) => (p: { x: number; y: number; z: number }): void => { p.z += z + 0.16 - p.x * p.x * 0.75 - p.y * p.y * 0.08; }, wide = (o: Pt[]): Pt[] => scaled(o, k, k); s.at().plate(wide(HEATER), 0.085, rim, { bevel: 0.03, warp: warp(0) }); s.plate(wide(scaled(HEATER, 0.80, 0.82, 0, -0.03)), 0.085, face, { bevel: 0.025, warp: warp(0.035) }); s.at(0, 0, 0.02).box(0.09, 0.42, 0.12, leather(), 0.02);
}
export const SHIELD_ART: Record<string, (s: Sculpt) => void> = {
  shield_oak(s) { disc(s, 0.46, 0.13, { c: '#c98a52', d: '#7a4526', rough: 0.9 }, metal('#b5c0cc', '#5f6e80', 0.35), metal('#cfd9e4', '#6f8096', 0.3), 14); for (const x of [-0.24, 0, 0.24]) s.at(x, 0, 0.115 - Math.abs(x) * 0.16).box(0.018, 0.78 - Math.abs(x) * 0.7, 0.03, { c: '#6a3a20', rough: 0.95 }, 0.005); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; bead(s, [Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0.06], 0.034, metal('#e8eef5', '#8f9fb2'), 6); } },
  shield_iron(s) { heater(s, metal('#eef4fa', '#8a9bb0', 0.25), metal('#4d86d8', '#1f4691', 0.4, 0.3)); s.at(0, 0.02, 0.265).plate(star(4, 0.26, 0.07), 0.05, metal('#ffe08a', '#c4761c', 0.25), { bevel: 0.016 }); },
  shield_ember(s) { s.at(0, 0, 0.05, 0, 0, 0, [1, 1, 0.42]); hotRock(s, 0.52, 0.56, 0.42, 21, '#a39890', '#ff7a1a', 2.2, 24); s.at(0, 0, -0.10).box(0.09, 0.42, 0.10, leather(), 0.02); for (let i = 0; i < 5; i++) s.at().mote('mote', [(i - 2) * 0.16, 0.2, 0.18], [0.06 * Math.sin(i * 2), 0.6, 0.08], 0.026, '#ff8a2a', 0.4 + i * 0.05, i / 5); },
  shield_frost(s) { const ice: Paint = { c: '#8fe4ff', d: '#1c84d6', rough: 0.08, metal: 0.1, glow: 0.22, crease: 8 }; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; s.at(0, 0, 0.06 + (i % 2) * 0.03, 0, 0, a, [1, 1, 0.45]).gem(0.17, i % 2 ? 0.52 : 0.64, i % 2 ? { ...ice, c: '#3fb4f0', d: '#1246a0' } : ice, 5, 0.55, 0.04); } for (let i = 0; i < 6; i++) s.at(0, 0, 0.19, 0, 0, (i / 6) * Math.PI * 2).plate([[-0.025, 0], [0.025, 0], [0.025, 0.15], [0.075, 0.21], [0.05, 0.235], [0.025, 0.21], [0, 0.31], [-0.025, 0.21], [-0.05, 0.235], [-0.075, 0.21], [-0.025, 0.15]], 0.045, lit('#ffffff', 1.6), { bevel: 0.01 }); s.at(0, 0, -0.04).box(0.09, 0.42, 0.08, leather('#3a6ea8', '#152c55'), 0.02); for (let i = 0; i < 5; i++) s.at().mote('flake', [(i - 2) * 0.2, 0.3, 0.22], [0.05, -0.6, 0.05], 0.05, '#e6fbff', 0.35 + i * 0.04, i / 5); },
  shield_champion(s) { heater(s, metal('#ffe08a', '#c4761c', 0.22, 0.65), metal('#5b3f96', '#22153f', 0.2, 0.4), 1.12); s.at(0, 0.04, 0.275).plate(star(5, 0.27, 0.12), 0.06, lit('#ffe27a', 1.8, 'breathe', '#ff9a14'), { bevel: 0.02 }); s.both(() => { s.at().loft(curve([[0.44, 0.44, 0.02], [0.60, 0.56, 0], [0.66, 0.74, -0.02]], 6), (t) => 0.062 * (1.05 - t), metal('#ffe08a', '#c4761c', 0.22, 0.65), { sides: 6 }); }); s.at(0, 0.58, 0.14).gem(0.075, 0.20, lit('#c98aff', 1.8), 6, 0.35); for (let i = 0; i < 5; i++) s.at().mote('spark', [Math.sin(i * 2.4) * 0.4, Math.cos(i * 2.4) * 0.4, 0.26], [0, 0.3, 0.05], 0.08, '#ffe9a0', 0.4 + i * 0.05, i / 5); },
};
