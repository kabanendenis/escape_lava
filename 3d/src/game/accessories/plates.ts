// Endless armour worn over the skin. Every tier keeps the pieces of the ones before it in its own metal and adds something new:
// straps, a breast plate, shoulders, bracers, a gem, runes, spikes, embers, a star. Small enough that the skin stays the hero.
import type { ArmourTier } from '../../core/catalog';
import { around, bead, type Kit } from './parts';
import { circle, curve, shade, star, type Paint, type V3 } from './sculpt';

const LEVEL: Record<string, number> = { none: 0, paper: 1, copper: 2, iron: 3, mithril: 4, obsidian: 5, dragon: 6, magma: 7, star: 8 };
const GLOW: Record<string, string> = { mithril: '#7fe4ff', obsidian: '#d08aff', dragon: '#9affa0', magma: '#ff8a1e', star: '#fff0a0' };

export function armourPlates(k: Kit, tier: ArmourTier, o: { shoulders: boolean }): void {
  const n = LEVEL[tier.id] ?? 0; if (!n) return;
  const { s } = k, paper = n === 1, dark = tier.id === 'obsidian', metal: Paint = paper ? { c: tier.color, d: shade(tier.color, -0.25), rough: 0.95 } : { c: shade(tier.color, 0.12), d: shade(tier.color, -0.45), rough: dark ? 0.12 : 0.30, metal: dark ? 0.5 : 0.75 };
  const rim: Paint = { c: tier.trim, d: shade(tier.trim, -0.35), rough: paper ? 0.95 : 0.25, metal: paper ? 0 : 0.8 }, light: Paint = { c: shade(GLOW[tier.id] ?? tier.trim, 0.2), d: GLOW[tier.id] ?? tier.trim, glow: 1.9, beat: tier.id === 'magma' ? 'cracks' : 'breathe', rough: 0.3 }, strap: Paint = { c: paper ? '#c9a878' : '#6a4630', d: paper ? '#8f6f45' : '#2f1c12', rough: 0.9 };
  // 1. a strap over the shoulder and a small breast plate
  s.on('chest').at().loft(curve([[0.27, 1.24, 0.12], [0.20, 1.12, 0.33], [0.0, 0.95, 0.405], [-0.24, 0.79, 0.35], [-0.41, 0.72, 0.10], [-0.36, 0.78, -0.26], [0, 0.98, -0.42], [0.24, 1.18, -0.28]], 22, true), () => [0.052, 0.017], strap, { sides: 4, closed: true, up: [0, 0, 1] });
  const w = paper ? 0.17 : 0.155 + n * 0.006, chest = (x: number, y: number, z: number): V3 => around(x, 1.03 + y, 0.415 + z, 0.405 + z, 0.0);
  if (paper) { // a school-notebook page held by tape
    s.at().shell((u, v) => { const p = chest((u - 0.5) * 48, -0.15 + v * 0.28, 0.02 + 0.012 * Math.sin(u * 9 + v * 5)); return p; }, 6, 4, 0.014, { c: '#fffdf4', d: '#e6dfd0', rough: 0.95, crease: 12 }); for (let i = 0; i < 4; i++) s.shell((u, v) => chest((u - 0.5) * 40, -0.10 + i * 0.055 + v * 0.010, 0.036 + 0.012 * Math.sin(u * 9 + 1)), 5, 1, 0.004, { c: '#8fb6e0' });
    s.both(() => s.at(...chest(24, 0.12, 0.035), 0, 0.42, 0.7).box(0.10, 0.04, 0.012, { c: '#ffd86a', d: '#e8b04a' }, 0.004)); s.at(...chest(0, 0.0, 0.045)).plate(star(5, 0.055, 0.024), 0.012, { c: '#e0483a', d: '#b02a20' }, { bevel: 0.003 });
  } else {
    const shape: [number, number][] = [[-w, 0.13], [-w * 0.45, 0.17], [0, 0.145], [w * 0.45, 0.17], [w, 0.13], [w * 0.98, -0.03], [w * 0.55, -0.15], [0, -0.215], [-w * 0.55, -0.15], [-w * 0.98, -0.03]], wrap = (z: number) => (p: import('three').Vector3): void => { const a = p.x / 0.40, r = 0.405 + z + p.z + 0.02 * (1 - Math.abs(p.x) / w); p.set(Math.sin(a) * r, p.y, Math.cos(a) * r); };
    s.at(0, 1.02, 0).plate(shape.map(([x, y]): [number, number] => [x * 1.14, y * 1.13]), 0.05, rim, { bevel: 0.016, warp: wrap(0.018) }); s.plate(shape, 0.06, metal, { bevel: 0.020, warp: wrap(0.036) });
    s.both(() => { for (const y of [0.10, -0.05]) bead(s, chest(17 + n * 0.6, y - 0.01, 0.070), 0.018, rim, 6); });
  }
  // 2. shoulders, in more layers as the tiers go up
  if (n >= 2 && o.shoulders) s.both(() => {
    s.on('upperarml', 'chest', 0.48); const layers = n >= 6 ? 3 : n >= 3 ? 2 : 1;
    for (let i = 0; i < layers; i++) { const x = 0.30 + i * 0.085, r = 0.205 - i * 0.012; s.at(x, 1.15 - i * 0.018, 0, 0, 0, -0.30 - i * 0.16).shell((u, v) => { const a = (u - 0.5) * 2.5, q = -0.10 + v * 0.20; return [q, Math.cos(a) * r * (1 + 0.10 * (1 - v)), -Math.sin(a) * r * 1.08]; }, 8, 2, -0.035, i % 2 ? { ...metal, c: shade(tier.color, 0.25) } : metal); s.shell((u, v) => { const a = (u - 0.5) * 2.56, q = 0.085 + v * 0.035; return [q, Math.cos(a) * (r + 0.012), -Math.sin(a) * (r * 1.08 + 0.012)]; }, 8, 1, -0.045, rim); }
    if (n >= 6) for (let i = 0; i < 3; i++) s.at(0.31 + i * 0.085, 1.33 - i * 0.03, 0, 0, 0, -0.5 - i * 0.3).gem(0.045, 0.19 - i * 0.03, n === 7 ? { c: '#3a2420', d: '#ff7a1a', by: 'y', rough: 0.6 } : { c: tier.trim, d: shade(tier.color, -0.2), rough: 0.35, metal: 0.4 }, 5, 0.12);
    if (n >= 5) { s.at(0.33, 1.30, 0.115, 0.9, 0, -0.35).plate([[0, -0.05], [0.032, 0], [0, 0.05], [-0.032, 0]], 0.03, light, { bevel: 0.008 }); }
  });
  // 3. bracers and shin guards
  if (n >= 3) s.both(() => {
    s.on('lowerarml').at(0.565, 1.11, -0.005, 0, 0, -Math.PI / 2).lathe([[0.128, -0.095], [0.140, -0.075], [0.150, 0.07], [0.142, 0.095]], metal, { seg: 9 }); for (const y of [-0.085, 0.085]) s.loft(circle(0.147, 9, y), () => [0.020, 0.016], rim, { sides: 5, closed: true, up: [0, 1, 0] });
    if (n >= 5) for (let i = 0; i < 3; i++) s.at(0.52 + i * 0.045, 1.262, 0, Math.PI / 2).box(0.016, 0.10 - Math.abs(i - 1) * 0.03, 0.02, { ...light, phase: i / 3 }, 0.004);
    if (n >= 6) { s.on('lowerlegl').at(0.17, 0.215, 0.118, -0.05).plate([[-0.085, 0.10], [0, 0.145], [0.085, 0.10], [0.06, -0.09], [-0.06, -0.09]], 0.05, metal, { bevel: 0.018, warp: (p) => { p.z -= p.x * p.x * 5; } }); s.at(0.17, 0.235, 0.148, -0.05).plate([[-0.03, 0.02], [0, 0.06], [0.03, 0.02], [0, -0.05]], 0.03, rim, { bevel: 0.01 }); }
  });
  // 4. a gem in the breast plate, 5. runes around it
  if (n >= 4) { s.on('chest').at(...chest(0, 0.0, 0.085), -0.05).plate(n === 8 ? star(5, 0.115, 0.055) : [[0, -0.095], [0.068, -0.01], [0.045, 0.065], [-0.045, 0.065], [-0.068, -0.01]], 0.055, light, { bevel: 0.020 }); s.sheet('ring', [[-0.12, -0.12, 0.05], [0.12, -0.12, 0.05]], [[-0.12, 0.12, 0.05], [0.12, 0.12, 0.05]], { c: GLOW[tier.id] ?? tier.trim, d: GLOW[tier.id] ?? tier.trim, power: 0.35, wide: 0.2, rows: 2 }); }
  if (n >= 5) s.both(() => { for (let i = 0; i < 2; i++) s.at(...chest(12 + i * 7, 0.06 - i * 0.075, 0.072), 0, 0.3 + i * 0.12, -0.5).box(0.014, 0.065, 0.02, { ...light, phase: 0.2 + i * 0.3 }, 0.004); });
  // 6. dragon: a ridge of plates down the back
  if (n >= 6) for (let i = 0; i < 4; i++) s.on('chest', 'hips', i * 0.3).at(0, 1.20 - i * 0.15, -0.43 - Math.sin(i * 0.9) * 0.03, -0.6 - i * 0.12).plate([[-0.10 + i * 0.012, -0.06], [0.10 - i * 0.012, -0.06], [0.0, 0.20 - i * 0.025]], 0.045, i % 2 ? rim : metal, { bevel: 0.014 });
  // 7. magma: splinters that circle with their embers, 8. star: a ring of small stars
  if (n >= 7) {
    const j = s.joint('armourorbit', 'root', [0, 1.0, 0]); s.on(j); k.motion.push({ k: 'orbit', joint: 'armourorbit', speed: 1.3, bob: 0.05 }); const m = n === 8 ? 5 : 3;
    for (let i = 0; i < m; i++) { const a = i * (360 / m), p = around(a, 0.95 + (i % 2) * 0.22, 0.90); s.at(p[0], p[1], p[2], 0, a * Math.PI / 180); if (n === 8) s.plate(star(5, 0.095, 0.042), 0.045, { ...light, phase: i / m }, { bevel: 0.012 }); else s.gem(0.062, 0.26, { c: '#5a2a1c', d: '#ff7a1a', glow: 0, glowTo: 2.2, beat: 'cracks', phase: i / m }, 5, 0.5, 0.08); s.at().mote(n === 8 ? 'spark' : 'mote', p, [0, 0.45, 0], n === 8 ? 0.10 : 0.05, GLOW[tier.id], 0.7, i / m); }
  }
}
