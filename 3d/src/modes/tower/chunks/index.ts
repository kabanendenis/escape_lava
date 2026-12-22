// The library. A chunk = one idea on one side of the tower, from the corner landing E (0,0,0; it ends at z = 3) to the
// landing X (0,h,32; it begins at z = 29). Comfortable numbers: rise 2.2, gap 4 for one jump; rise 4.4, gap 8 for two.
import * as THREE from 'three';
import type { Builder, Node } from '../build';
import * as P from '../props';

export interface ChunkDef {
  id: string; h: number;
  /** 'across' flies through the inside of the tower to the opposite corner. */
  exit?: 'across';
  /** From which chapter on, and how hard it feels, 1..5. */
  from: number; hard: number;
  build(b: Builder, E: Node, X: Node): void;
}
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const frac = (x: number): number => x - Math.floor(x);
/** Phase of a swinging thing `d` further along, so that who starts at the right moment runs through all of them in one go. */
const wave = (d: number, period: number): number => frac(-d / 8.4 / period);
const defs: ChunkDef[] = [];
const chunk = (id: string, h: number, from: number, hard: number, build: ChunkDef['build'], exit?: 'across'): void => { defs.push({ id, h, from, hard, build, exit }); };

// ---- Warm-up pieces ---------------------------------------------------------------------------------------------
chunk('steps', 8, 1, 1, (b, E, X) => {
  const a = b.slab(0, 1.5, 6.5, 4, 4), c = b.slab(2.5, 3.1, 12, 4, 4), d = b.slab(0, 4.7, 17.5, 4, 4), e = b.slab(2.5, 6.4, 23, 4, 4);
  b.chain(E, a, c, d, e, X);
  b.coins(0, 1.5, 5, 0, 1.5, 8, 2); b.coins(2.5, 3.1, 9, 2.5, 3.1, 13, 3, 0.4); b.coins(2.5, 6.4, 25, 1, 8, 29, 3, 1.4);
  const s = b.wood(8, 3.6, 17.5, 2, 2); b.link(c, s, { brave: 2 }); b.link(s, d, { brave: 2 }); b.crystal(8, 3.6, 17.5); b.bonus(0, 4.7, 17.5);
});
chunk('movers', 10, 1, 2, (b, E, X) => {
  const T = 5.6 - b.d * 1.6, m = `platform_4x4x1_${b.theme.ride}`;
  const a = b.slab(0, 1.4, 6, 4, 4), m1 = b.ride(m, b.shuttle([V(-0.8, 2.9, 12), V(6, 2.9, 12)], T)), c = b.slab(1, 4.6, 17.4, 4, 2), m2 = b.ride(m, b.shuttle([V(1.5, 5, 22), V(1.5, 8.7, 22)], T * 0.9, 0.3, 0.16));
  b.chain(E, a, m1, c, m2, X); b.coins(-1, 2.9, 12, 5, 2.9, 12, 4); b.coins(1.5, 9, 24.5, 0.5, 10, 28, 3, 1.2);
  const s = b.wood(8, 5.6, 17.4, 2, 2); b.crystal(8, 5.6, 17.4); b.link(c, s, { brave: 2 }); b.link(s, c); b.bonus(1, 4.6, 17.4);
  b.deco('strut_horizontal', 2.6, 1.7, 12, { s: [5.4, 0.7, 0.7] }); for (const z of [20.2, 23.8]) b.deco('strut_vertical', -0.9, 3, z, { s: [0.7, 4, 0.7] });
});
chunk('crumble', 8, 1, 2, (b, E, X) => {
  const a = b.slab(0, 1.1, 6, 4, 4), p: Node[] = []; for (let i = 0; i < 4; i++) p.push(b.crumble('floor_wood_2x2', [0, 0.8, 0, -0.8][i], 1.5 + i * 0.45, 9.6 + i * 2.75, { delay: 0.8 - b.d * 0.3 }));
  const c = b.slab(1, 3.7, 21.7, 4, 4), e = b.wood(4.4, 5.9, 25.8, 4, 4); b.chain(E, a, ...p, c, e, X);
  b.coins(0, 1.5, 9.6, -0.8, 2.85, 17.9, 5); b.coins(4.4, 5.9, 25, 1, 8, 29, 3, 1); b.bonus(1, 3.7, 21.7);
  const s = b.wood(6.5, 2.2, 13, 2, 2); b.crystal(6.5, 2.2, 13); b.link(p[1], s, { brave: 2 }); b.link(s, p[2]);
  for (const z of [8.6, 19.4]) for (const x of [-1.5, 1.5]) b.deco('pillar_1x1x2', x, 1, z, { s: [0.7, 0.8 + (z > 10 ? 0.7 : 0), 0.7] });
});
chunk('hammers', 9, 1, 2, (b, E, X) => {
  const L = b.slab(0, 1, 12, 2, 14), T = 3 - b.d * 0.8, hz = [b.hammer(0, 1, 9, { period: T }), b.hammer(0, 1, 15, { period: T, phase: wave(6, T) })];
  if (b.d > 0.6) hz.splice(1, 0, b.hammer(0, 1, 12, { period: T, phase: wave(3, T) }));
  const c = b.slab(1, 3, 22, 4, 4), e = b.slab(4.6, 5, 26, 4, 4), f = b.slab(8, 7, 30, 4, 4); b.link(E, L); b.link(L, c, { hazards: hz }); b.chain(c, e, f, X);
  b.coins(0, 1, 7, 0, 1, 17, 5); b.coins(4.6, 5, 26, 8, 7, 30, 3, 1); b.crystal(8, 7.2, 33.6); const s = b.wood(8, 7, 34, 2, 2); b.link(f, s, { brave: 2 }); b.link(s, X); b.bonus(1, 3, 22);
});
chunk('rollers', 8, 1, 2, (b, E, X) => {
  const sp = 1.5 + b.d * 0.9, A = b.slab(1, 1, 8.6, 8, 8), r1 = b.roller(1, 1, 8.6, { speed: sp, length: 8 }), m = b.slab(0, 3, 14.9, 4, 2), B = b.slab(1, 4.6, 21, 8, 8), r2 = b.roller(1, 4.6, 21, { speed: -sp * 1.1, length: 8 }), s = b.wood(6, 6.5, 26.5, 4, 2);
  b.link(E, A, { hazards: [r1] }); b.link(A, m, { hazards: [r1] }); b.link(m, B, { hazards: [r2] }); b.link(B, s, { hazards: [r2] }); b.link(s, X); b.link(B, X, { hazards: [r2], brave: 0.7, cost: 1.2 });
  b.coins(4, 1, 5.6, 4, 1, 11.6, 3); b.coins(4, 4.6, 18, 4, 4.6, 24, 3); b.coins(6, 6.5, 26.5, 2.5, 8, 30, 3, 1); b.crystal(-2, 1.2, 15); const h = b.wood(8, 3, 15, 2, 2); b.crystals[0].copy(b.to(8, 4.2, 15)); b.link(m, h, { brave: 2 }); b.link(h, B, { hazards: [r2] }); b.bonus(0, 3, 14.9);
});
chunk('pads', 14, 1, 2, (b, E, X) => {
  const a = b.slab(0, 0.8, 7, 4, 4), p1 = b.pad(0, 0.8, 7.6, 25, b.theme.pad), c = b.slab(1.5, 7.2, 13.6, 4, 4), p2 = b.pad(1.5, 7.2, 14.2, 23, b.theme.pad), e = b.slab(0, 12.4, 21.4, 6, 4);
  b.link(E, a); b.link(a, c, { kind: 'pad', via: p1, cost: 1.4 }); b.link(c, e, { kind: 'pad', via: p2, cost: 1.4 }); b.link(e, X);
  b.ring(0.2, 5.4, 8.6, 6, 1.3); b.ring(1.4, 11.4, 15.6, 6, 1.3); b.coins(0, 12.4, 22, 0, 14, 28, 3, 1.6); const s = b.wood(7.6, 9.6, 17, 2, 2); b.crystal(7.6, 9.6, 17); b.link(s, e); b.bonus(-1.6, 12.4, 21.4);
  if (b.theme.id === 3) for (const [x, y, z] of [[-1.4, 0.8, 5.6], [2.9, 7.2, 12.2]] as const) { const m = P.mushroom(); m.scale.setScalar(0.55); b.mesh(m, x, y + 0.6, z); }
});
chunk('ledges', 12, 1, 2, (b, E, X) => {
  const a = b.slab(-0.5, 3.4, 7.5, 4, 4, { thick: 2 }), c = b.slab(-0.5, 6.6, 14, 4, 4, { thick: 2 }), e = b.slab(0.5, 9.7, 21, 6, 4, { thick: 2 });
  const s1 = b.wood(3.4, 1.7, 6.5, 2, 2), s2 = b.wood(3.4, 5, 12.5, 2, 2), s3 = b.wood(3.6, 8.1, 17.6, 2, 2);
  b.link(E, a, { brave: 0.3, cost: 0.9 }); b.link(E, s1); b.link(s1, a); b.link(a, c, { brave: 0.3, cost: 0.95 }); b.link(a, s2); b.link(s2, c); b.link(c, e, { brave: 0.3, cost: 1 }); b.link(c, s3); b.link(s3, e); b.link(e, X);
  b.coins(-0.5, 3.4, 6.5, -0.5, 3.4, 8.5, 2); b.coins(-0.5, 6.6, 13, -0.5, 6.6, 15, 2); b.coins(0.5, 9.7, 23, 0, 12, 28.5, 4, 2); const h = b.wood(7.5, 9.4, 21, 2, 2); b.crystal(7.5, 9.4, 21); b.link(e, h, { brave: 2 }); b.link(h, e); b.bonus(-0.5, 6.6, 14);
});
chunk('scaffold', 12, 1, 1, (b, E, X) => {
  const n = [b.wood(0, 2, 6.5, 4, 4), b.wood(5.4, 4, 8.5, 4, 4), b.wood(5.4, 6, 15, 4, 4), b.wood(0.4, 8, 17.5, 4, 4), b.wood(5, 10, 21.5, 4, 4)]; const last = b.wood(1, 11.2, 26, 4, 2); b.chain(E, ...n, last, X); b.link(n[4], X, { brave: 0.5, cost: 1.1 }); b.link(n[1], n[3], { brave: 0.75, gap: 8.5, cost: 1.6 });
  for (const m of n) for (const sx of [-1.7, 1.7]) for (const sz of [-1.7, 1.7]) b.deco('pillar_1x1x4', m.lx + sx, m.ly - 0.5 - 4.5, m.lz + sz, { s: [0.55, 1.1, 0.55] });
  for (const m of n.slice(0, 4)) b.deco('floor_wood_1x1', m.lx + 1.4, m.ly, m.lz - 1.4, { s: [0.8, 2, 0.8] });
  b.coins(1, 2, 7, 4.5, 4, 8.5, 3, 1.2); b.coins(5.4, 6, 14, 1.5, 8, 17, 4, 1); b.crystal(5.4, 1.2, 15); b.solid(5.4, 0.7, 1.2, 15, 2, 2, { surface: 'wood' }); b.topped('floor_wood_2x2', 5.4, 1.2, 15); b.link(b.node(5.4, 1.2, 15, 2, 2, { safe: true }), n[1]); b.bonus(5, 10, 21.5);
});

// ---- Riders -----------------------------------------------------------------------------------------------------
chunk('carousel', 9, 1, 2, (b, E, X) => {
  const m = `platform_6x6x1_${b.theme.ride}`, k = 0.7 + b.d * 0.7, A = b.spin(m, 0.6, 1.4, 8.4, k), B = b.spin(m, 2.4, 3.3, 15.8, -k), C = b.spin(m, 0.6, 5.2, 23, k * 1.2), e = b.slab(5.8, 7.1, 27.4, 4, 4);
  b.chain(E, A, B, C, e, X); b.link(C, X, { brave: 0.8, gap: 7, cost: 1.4 });
  for (const n of [A, B, C]) { b.deco('pillar_2x2x4', n.lx, n.ly - 5, n.lz, { s: [1.1, 1, 1.1] }); b.hold(n.lx, n.ly - 1.6, n.lz, 4, 1); b.ring(n.lx, n.ly + 1.5, n.lz, 4, 1.3); }
  const s = b.wood(8.5, 4.2, 19.5, 2, 2); b.crystal(8.5, 4.2, 19.5); b.link(B, s, { brave: 2 }); b.link(s, C); b.bonus(5.8, 7.1, 27.4);
});
chunk('elevator', 14, 1, 2, (b, E, X) => {
  const m = `platform_4x4x1_${b.theme.ride}`, T = 7.6 - b.d * 1.4, a = b.slab(1.4, 0.8, 7.2, 8, 6), y0 = 1, y1 = 12;
  const L = b.ride(m, b.shuttle([V(-0.4, y0, 13), V(-0.4, y1, 13)], T, 0.5, 0.14)), R = b.ride(m, b.shuttle([V(5, y0, 13), V(5, y1, 13)], T, 0, 0.14)), e = b.slab(1.4, 12.4, 20.4, 8, 6);
  b.link(E, a); b.link(a, L, { cost: 2 }); b.link(a, R, { cost: 2 }); b.link(L, e, { cost: 2.4 }); b.link(R, e, { cost: 2.4 }); b.link(e, X);
  for (const x of [-0.4, 5]) for (const s of [-1.7, 1.7]) b.deco('strut_vertical', x + s, -1, 15.2, { s: [0.7, 8.4, 0.7] }); b.deco('strut_horizontal', 2.3, 15.6, 15.2, { s: [5.3, 1.3, 1.3] });
  const c1 = b.wood(9.4, 3.4, 9.6, 2, 2), c2 = b.wood(9.4, 6.6, 13.2, 2, 2), c3 = b.wood(9.2, 9.8, 17, 2, 2); b.link(a, c1, { brave: 0.5, cost: 0.9 }); b.link(c1, c2, { brave: 0.5, cost: 1 }); b.link(c2, c3, { brave: 0.5, cost: 1 }); b.link(c3, e, { cost: 0.8 }); b.link(c1, a); b.link(c2, R);
  b.coins(9.4, 3.4, 9.6, 9.4, 6.6, 13.2, 3, 1.4); b.coins(9.2, 9.8, 17, 4.5, 12.4, 19, 3, 1.6); b.coins(1, 12.4, 23, 0, 14, 28, 3, 1.4); b.crystal(9.4, 6.8, 13.2); b.bonus(4, 12.4, 20.4);
});
chunk('ship', 10, 1, 3, (b, E, X) => {
  const a = b.slab(0.5, 1.4, 5.8, 4, 4), L = 11, py = 15.4, pz = 16, T = 5 - b.d * 0.8, ang = (t: number): number => Math.sin((t / T) * Math.PI * 2) * 0.37;
  const S = b.ride(P.ship(), (t, o) => { const q = ang(t); return o.set(0.5, py - Math.cos(q) * L, pz + Math.sin(q) * L); }, { size: { w: 4, h: 0.6, l: 6 }, surface: 'wood' }), e = b.slab(1, 5.8, 26, 4, 4), f = b.wood(6, 7.9, 29.6, 4, 4);
  b.chain(E, a, S, e, f, X); b.link(e, X, { brave: 0.6, cost: 0.9 });
  const piv = new THREE.Group(); for (const x of [-1.6, 1.6]) for (const z of [-2.2, 2.2]) { const r = P.rod(Math.hypot(L - 0.4, z), 0.1); r.position.set(x, -(L - 0.4) / 2, z / 2); r.rotation.x = Math.atan2(-z, L - 0.4); piv.add(r); } b.mesh(piv, 0.5, py, pz); b.kit.tick((t) => { piv.rotation.set(-ang(t), b.rot(), 0, 'YXZ'); });
  b.gallows(0.5, py, pz, 2.4); b.coins(0.5, 4.6, 14, 0.5, 4.6, 18, 3); b.coins(1, 5.8, 26, 6, 7.9, 29.6, 3, 1.2); const s = b.wood(6.5, 4.2, 20, 2, 2); b.crystal(6.5, 4.2, 20); b.link(S, s, { brave: 2 }); b.link(s, e); b.bonus(1, 5.8, 26);
});
chunk('wheel', 12, 2, 3, (b, E, X) => {
  const cx = 1, cy = 7, cz = 15.8, r = 6.2, T = 13 - b.d * 3, n = 6, a = b.slab(1, 1, 5.6, 4, 4), e = b.slab(1, 11, 26, 4, 4); b.link(E, a); b.link(e, X);
  for (let i = 0; i < n; i++) { const p = b.ride(`platform_4x2x1_${b.theme.ride}`, b.circle(cx, cy, cz, r, T, i / n)); b.link(a, p, { cost: 2.6, gap: 3.6 }); b.link(p, e, { cost: 4, gap: 5 }); }
  const w = new THREE.Group(); for (const x of [-2.3, 2.3]) { for (let i = 0; i < 3; i++) { const q = P.rod(r * 2, 0.13); q.position.x = x; q.rotation.x = (i / 3) * Math.PI; w.add(q); } const g = P.gear(2, 0.5, 'brass'); g.rotation.z = Math.PI / 2; g.position.x = x + 0.25; w.add(g); }
  b.mesh(w, cx, cy - 0.5, cz); b.kit.tick((t) => w.rotation.set((t / T) * Math.PI * 2, b.rot(), 0, 'YXZ')); b.gallows(cx, cy - 0.5, cz, 2.6);
  b.ring(cx, cy - 0.5, cz - 7.4, 5, 1.2); b.coins(1, 11, 26, 0, 12, 29, 3, 1); b.crystal(cx, cy + 9.4, cz); b.bonus(1, 11, 26);
});
chunk('clock', 12, 2, 3, (b, E, X) => {
  const cx = 0.6, cy = 6.6, cz = 16, T = 11 - b.d * 2.6, m = `platform_4x4x1_${b.theme.ride}`, a = b.slab(0.6, 1.8, 6, 4, 4), e = b.slab(1, 11, 25.6, 4, 4), hub = b.slab(cx, cy + 0.5, cz, 4, 2);
  const big = [0, 0.5].map((k) => b.ride(m, b.circle(cx, cy, cz, 6.2, T, k))); b.link(E, a); b.link(e, X);
  for (const p of big) { b.link(a, p, { cost: 3, gap: 4 }); b.link(p, e, { cost: 4.4, gap: 5.2 }); } b.link(hub, e, { cost: 3, gap: 8 });
  const step = b.wood(4.6, 4.4, 10.6, 2, 2); b.link(a, step, { brave: 0.5, cost: 1 }); b.link(step, hub, { brave: 0.5, cost: 1 }); const st2 = b.wood(5, 8.8, 20.2, 2, 2); b.link(hub, st2, { brave: 0.5, cost: 0.9 }); b.link(st2, e, { cost: 0.9 }); b.link(step, a);
  const f = P.clockFace(8.4); f.rotation.order = 'YXZ'; b.mesh(f, -2.9, cy, cz); f.rotation.set(0, b.rot(Math.PI / 2), 0); f.rotateX(Math.PI / 2);
  const hand = new THREE.Group(), h1 = P.mesh(P.boxGeo(0.3, 12.4, 0.8), 'ink'); hand.add(h1); b.mesh(hand, -1.9, cy - 0.4, cz); b.kit.tick((t) => hand.rotation.set((t / T) * Math.PI * 2, b.rot(), 0, 'YXZ'));
  b.coins(4.6, 4.4, 10.6, 1.5, 7.1, 15, 3, 1); b.coins(1, 7.1, 16, 5, 8.8, 20, 3, 1); b.ring(cx, cy + 7.6, cz + 1, 5, 1.2); b.crystal(5, 9, 20.2); b.bonus(cx, cy + 0.5, cz);
});
chunk('gears', 9, 2, 3, (b, E, X) => {
  const r = 3.3, w = 0.65 + b.d * 0.5, g = (x: number, y: number, z: number, s: number, rr = r): Node => b.ride(P.gear(rr, 0.8, s > 0 ? 'brass' : 'iron'), (_t, o) => o.set(x, y, z), { size: { w: rr * 2, l: rr * 2, h: 0.8, r: rr * 1.08 }, spin: s, margin: 0.72, round: true });
  const A = g(1, 1.4, 8.2, w), B = g(3.6, 3.2, 14.6, -w), C = g(1, 5, 21, w), e = b.slab(5.8, 6.9, 26.2, 4, 4); b.chain(E, A, B, C, e, X);
  for (const n of [A, B, C]) b.deco('pillar_1x1x8', n.lx, n.ly - 8.6, n.lz, { s: [1.2, 1, 1.2] });
  for (const [y, z, rr] of [[4, 10, 2.6], [7.4, 14.6, 3.4], [9.6, 21, 2.4]] as const) { const o = P.gear(rr, 0.5, 'dark'); b.mesh(o, -2.6, y, z); const s = rr > 3 ? -1 : 1; o.rotation.order = 'YXZ'; b.kit.tick((t) => { o.rotation.set(t * s * 1.4 / rr, b.rot(), 0, 'YXZ'); o.rotateZ(Math.PI / 2); }); }
  b.ring(1, 3, 8.2, 4, 1.4); b.ring(3.6, 4.8, 14.6, 4, 1.4); b.ring(1, 6.6, 21, 4, 1.4); const s = b.wood(9, 4.2, 18.4, 2, 2); b.crystal(9, 4.2, 18.4); b.link(B, s, { brave: 2 }); b.link(s, C); b.bonus(5.8, 6.9, 26.2);
});

// ---- Danger -----------------------------------------------------------------------------------------------------
chunk('saws', 9, 1, 3, (b, E, X) => {
  const T = 4 - b.d * 1.1, F = b.slab(0, 1.2, 11.5, 6, 14), hz = [0, 1, 2].map((i) => b.saw(V(-4.6, 1.2, 7.6 + i * 3.9), V(5, 1.2, 7.6 + i * 3.9), T, wave(i * 3.9, T)));
  const c = b.slab(1, 3.2, 21.6, 4, 4), e = b.slab(4.8, 5.2, 25.6, 4, 4), f = b.slab(8, 7.1, 30, 4, 4); b.link(E, F); b.link(F, c, { hazards: hz }); b.chain(c, e, f, X); b.link(e, X, { brave: 0.6, cost: 1 });
  for (let i = 0; i < 3; i++) b.coins(-1.5, 1.2, 9.5 + i * 3.9, 1.5, 1.2, 9.5 + i * 3.9, 2); b.coins(4.8, 5.2, 26, 8, 7.1, 30, 3, 1); b.crystal(6.6, 1.4, 13.4); const s = b.wood(6.6, 1.2, 13.4, 2, 2); b.link(s, F); b.bonus(1, 3.2, 21.6);
});
chunk('spikes', 8, 1, 2, (b, E, X) => {
  const T = 2.9 - b.d * 0.6, F = b.slab(0.6, 1, 10.9, 4, 14), hz = [6.4, 10.4, 14.4].map((z, i) => b.spikes(0.6, 1, z, { size: 4, period: T, phase: -i * 0.36, up: 0.42 }));
  const c = b.slab(3.6, 3, 20.6, 4, 4), e = b.wood(0, 5.4, 24.4, 4, 2); b.link(E, F); b.link(F, c, { hazards: hz }); b.chain(c, e, X); b.link(E, F);
  b.coins(0.6, 1, 6, 0.6, 1, 16, 5); b.coins(0, 5.4, 25, 0, 8, 29.5, 3, 1.6); b.crystal(7.4, 2, 12.4); const s = b.wood(7.4, 2, 12.4, 2, 2); b.link(s, F); b.bonus(3.6, 3, 20.6);
});
chunk('pistons', 10, 2, 3, (b, E, X) => {
  const T = 4 - b.d * 0.8, n: Node[] = [];
  for (let i = 0; i < 4; i++) {
    const ph = i * 0.21, out = (t: number): number => { const u = frac(t / T - ph); return u < 0.12 ? u / 0.12 : u < 0.66 ? 1 : u < 0.8 ? 1 - (u - 0.66) / 0.14 : 0; }, y = 1.9 + i * 1.9, z = 6.4 + i * 4.8;
    if (i === 2) { n.push(b.slab(1.5, y, z, 4, 4)); continue; }
    n.push(b.ride(`platform_4x4x2_${b.theme.hot}`, (t, o) => o.set(-5.2 + out(t) * 6.2, y, z), { there: (t) => out(t) > 0.97 && out(t + 0.85) > 0.97 })); b.deco('wall_open_scaffold', -2.9, y - 3, z, { rot: Math.PI / 2, s: [1.1, 0.9, 1] });
  }
  const e = b.slab(4.4, 9, 26.6, 4, 4); b.chain(E, ...n, e, X); b.link(n[3], X, { brave: 0.7, cost: 1 }); for (let i = 1; i < 4; i++) b.link(n[i], n[i - 1]);
  b.coins(1, 1.9, 6.4, 1.5, 3.8, 11.2, 3, 1.4); b.coins(1.5, 5.7, 16, 1, 7.6, 20.8, 3, 1.4); b.crystal(7.4, 5.9, 16); const s = b.wood(7.4, 5.7, 16, 2, 2); b.link(n[2], s, { brave: 2 }); b.link(s, n[2]); b.bonus(1.5, 5.7, 16);
});
chunk('pillars', 10, 2, 3, (b, E, X) => {
  const n: Node[] = []; for (let i = 0; i < 6; i++) n.push(b.slab(i & 1 ? 3 : 0.2, 1.4 + i * 1.35, 5.8 + i * 3.7, 2, 2, { thick: 3.4, support: false })); for (const m of n) { b.deco('pillar', m.lx, m.ly - 3.4 - 5.8, m.lz, { s: [0.9, 1.5, 0.9] }); b.hold(m.lx, m.ly - 5, m.lz, 1, 1); }
  const T = 3 - b.d * 0.6, hz = [1, 3].map((i) => { const y = 2.2 + i * 1.35 + 0.7, z = 7.65 + i * 3.7, L = 7, sw = (t: number): number => Math.sin((t / T + i * 0.2) * Math.PI * 2) * 0.75, o = new THREE.Group(), m = b.ctx.assets.model('spikeball_hanger'), rod = P.rod(L - 1.2, 0.09); m.scale.setScalar(0.85); m.position.y = -L; rod.position.y = -(L - 1.2) / 2; o.add(m, rod);
    b.mesh(o, 1.6, y + L, z); b.kit.tick((t) => o.rotation.set(0, b.rot(), sw(t) * b.frame.m, 'YXZ')); b.gallows(1.6, y + L, z); b.dangerBall('ball', (t, q) => { const s = sw(t); return q.set(1.6 + Math.sin(s) * L, y + L - Math.cos(s) * L, z); }, 1.1, 12, 0.6);
    return { p: b.to(1.6, y, z), r: 1, clear: (t: number) => Math.abs(Math.sin(sw(t)) * L) > 2.4 }; });
  b.link(E, n[0]); for (let i = 0; i < 5; i++) b.link(n[i], n[i + 1], { hazards: i === 1 ? [hz[0]] : i === 3 ? [hz[1]] : [] }); b.link(n[5], X); for (let i = 1; i < 6; i++) b.link(n[i], n[i - 1]);
  for (let i = 0; i < 5; i++) b.coins((n[i].lx + n[i + 1].lx) / 2, n[i].ly + 2, (n[i].lz + n[i + 1].lz) / 2, 0, 0, 0, 1); b.crystal(7.5, 5.4, 16.9); const s = b.wood(7.5, 5.4, 16.9, 2, 2); b.link(n[3], s, { brave: 2 }); b.link(s, n[4]); b.bonus(n[2].lx, n[2].ly, n[2].lz);
});
chunk('boulders', 10, 1, 3, (b, E, X) => {
  const a = b.slab(0, 0.8, 5, 6, 2), R = b.ramp(0, 0.8, 6, 6.6, 22, 6, 'floor_wood_2x2'), top = b.slab(0, 6.6, 24, 6, 4), T = 3.3 - b.d * 0.6, tracks = [-1.9, 0, 1.9], sl = R.slope!;
  const at = (i: number, t: number, o: THREE.Vector3): THREE.Vector3 => { const k = Math.floor(t / T + i * 0.5), u = frac(t / T + i * 0.5), z = 26.6 - u * 24; return o.set(tracks[(((k * 2 + i) % 3) + 3) % 3], z > 22 ? 7.7 + Math.max(0, z - 24.5) * 3 : z < 6 ? 0.8 + 1.05 - (6 - z) * (z < 4 ? 3 : 0) : 0.8 + (z - 6) * sl + 1.1, z); };
  const l = V(0, 0, 0), me = V(0, 0, 0);
  for (let i = 0; i < 2; i++) { const o = P.boulder(), p = V(0, 0, 0); b.group.add(o); b.kit.tick((t) => { at(i, t, p); b.to(p.x, p.y, p.z, o.position); o.rotation.set(-t * 7, b.rot(), 0, 'YXZ'); o.visible = p.z < 26.3; }); b.dangerBall('ball', (t, q) => at(i, t, q), 0.95, 12, 0.7); }
  const arm = (t: number, x: number, z: number): number => { b.local(me.set(x, 0, z), me); let best = 99; for (let i = 0; i < 2; i++) { at(i, t, l); const dz = l.z - me.z; if (Math.abs(l.x - me.x) < 1.75 && dz > -0.4) best = Math.min(best, Math.max(0, dz - 1.2) / (24 / T + 5)); } return best; };
  const hz = { p: b.to(0, 3.7, 14), r: 9, hop: true, clear: () => true, arm }; b.link(E, a); b.link(a, R, { kind: 'walk', hazards: [hz] }); b.link(R, top, { kind: 'walk', hazards: [hz] }); const s2 = b.wood(4.6, 8.2, 26.6, 2, 2); b.link(top, s2, { cost: 1 }); b.link(s2, X); b.link(top, X, { brave: 0.4, cost: 0.9, gap: 7 });
  b.coins(-1.9, 2.6, 10, -1.9, 5.4, 18, 3); b.coins(1.9, 2.6, 11, 1.9, 5.4, 19, 3); b.crystal(6.5, 3.4, 14); const s = b.wood(6.5, 3.4, 14, 2, 2); b.link(s, R, { kind: 'jump' }); b.bonus(0, 6.6, 24);
});
chunk('icicles', 9, 2, 3, (b, E, X) => {
  const ice = (x: number, y: number, z: number, w: number, l: number): Node => { const n = b.slab(x, y, z, w, l, { surface: 'ice', grip: 0.34, safe: true }); const m = P.mesh(P.boxGeo(w - 0.1, 0.12, l - 0.1), 'frost'); m.castShadow = false; b.mesh(m, x, y - 0.03, z); return n; };
  const T = 2.8 - b.d * 0.5, F = ice(0.4, 1.2, 10.4, 6, 10), spots: [number, number, number][] = [[0.4, 7.4, 0], [-0.6, 10.2, 0.34], [1.2, 13, 0.67]];
  const hz = spots.map(([x, z, ph]) => { const o = P.icicle(), y0 = 9.5, fall = (t: number): number => { const u = frac(t / T + ph); return u < 0.45 ? 0 : Math.min(1, ((u - 0.45) / 0.22) ** 2); }; b.mesh(o, x, y0, z); const ring = P.mesh(P.cylGeo(1.15, 1.15, 0.05, 24), 'warm'); b.mesh(ring, x, 1.26, z);
    b.kit.tick((t) => { const u = frac(t / T + ph), k = fall(t); b.to(x, y0 + (1.2 - y0) * k, z, o.position); o.position.x += u > 0.25 && u < 0.45 ? Math.sin(t * 70) * 0.07 : 0; o.visible = u < 0.7; o.scale.setScalar(u < 0.14 ? u / 0.14 : 1); ring.visible = u > 0.25 && u < 0.67; });
    b.dangerBall('ball', (t, q) => q.set(x, y0 + (1.2 - y0) * fall(t) + 0.8, z), 1, 10, 0.7, (t) => { const u = frac(t / T + ph); return u > 0.45 && u < 0.7; }); return { p: b.to(x, 1.2, z), r: 1.3, clear: (t: number) => { const u = frac(t / T + ph); return u < 0.42 || u > 0.74; } }; });
  const c = b.slab(1, 3.2, 18.8, 4, 4), e = ice(4.4, 5.2, 23, 4, 4), f = b.slab(8, 7.1, 27.6, 4, 4); b.link(E, F); b.link(F, c, { hazards: hz }); b.chain(c, e, f, X); b.link(e, X, { brave: 0.7, cost: 1 });
  b.coins(0.4, 1.2, 6.5, 0.4, 1.2, 14.5, 4); b.coins(4.4, 5.2, 23, 8, 7.1, 27.6, 3, 1); b.crystal(8, 2.4, 13); const s = b.wood(8, 2.4, 13, 2, 2); b.link(F, s, { brave: 2 }); b.link(s, F); b.bonus(1, 3.2, 18.8);
});
/** Not drawn for a camera that has the curtain between itself and the hero who ran through. */
const clearNear = (m: THREE.Mesh): void => { m.onBeforeRender = (_r, _s, cam, g) => { const e = cam.matrixWorld.elements; g.setDrawRange(0, Math.hypot(e[12] - m.position.x, e[14] - m.position.z) < 8.4 ? 0 : Infinity); }; };
chunk('lavafall', 9, 3, 3, (b, E, X) => {
  const T = 3.6 - b.d * 0.7, B = b.slab(0, 1.4, 11.8, 4, 14), hz = [8.4, 14.6].map((z, i) => {
    const on = (t: number): boolean => frac(t / T + i * 0.5) < 0.44, fall = b.outer.fx.createLavafall({ points: [V(0, 0, 0), V(0, -4.6, 0), V(0, -9.3, 0)], width: 4.4, widthEnd: 5, facing: V(0, 0, -1), speed: 11, open: 0.75, glow: 1.15, thickness: 0.12, foot: false }), m = fall.mesh, rim = P.mesh(P.boxGeo(5, 0.7, 1.5), 'basalt'); b.mesh(m, 0, 10.6, z); m.castShadow = false; clearNear(m); b.onDrop(() => b.outer.fx.removeLavafall(fall)); b.mesh(rim, 0, 10.6, z); b.gallows(0, 10.9, z, 2.6); let k = 0;
    b.kit.tick((t, dt) => { const u = frac(t / T + i * 0.5), w = u < 0.44 ? 1 : 0; k += (w - k) * Math.min(1, dt * 14); m.visible = k > 0.03 || u > 0.86; m.scale.set(u > 0.86 ? 0.3 : 1, Math.max(u > 0.86 ? 0.5 * (u - 0.86) / 0.14 : 0.04, k), 1); });
    b.danger('fire', 12, 0.7, (t, r, dir) => { if (!on(t)) return false; b.local(r.pos, _l); if (Math.abs(_l.z - z) > 0.85 || Math.abs(_l.x) > 2.6 || _l.y < 0.8 || _l.y > 10) return false; b.dir(0, _l.z < z ? -1 : 1, dir); return true; });
    return { p: b.to(0, 1.4, z), r: 1, clear: (t: number) => !on(t) && !on(t + 0.16) && !on(t - 0.1) }; });
  const c = b.slab(3.4, 3.3, 21.4, 4, 4), e = b.slab(0, 5.2, 25.4, 4, 2), f = b.wood(4.6, 7, 27.8, 2, 2); b.link(E, B); b.link(B, c, { hazards: hz }); b.chain(c, e, f, X); b.link(e, X, { brave: 0.35, cost: 0.8 });
  b.coins(0, 1.4, 6, 0, 1.4, 17.5, 5); b.coins(0, 5.2, 25.4, 0, 9, 29.4, 3, 1); b.crystal(6.4, 2.2, 11.5); const s = b.wood(6.4, 2.2, 11.5, 2, 2); b.link(B, s, { brave: 2 }); b.link(s, B); b.bonus(3.4, 3.3, 21.4);
});
const _l = V(0, 0, 0);

// ---- Speed and flight -------------------------------------------------------------------------------------------
chunk('dash', 8, 1, 2, (b, E, X) => {
  const a = b.slab(0, 1.4, 6.4, 4, 4), c = b.slab(0, 3, 12, 4, 4), e = b.slab(0.6, 3.6, 24.4, 4, 4), f = b.slab(5, 5.8, 28.4, 4, 4); b.chain(E, a, c); b.link(c, e, { brave: 0.4, gap: 9.5, cost: 1.5 }); b.chain(e, f, X); b.link(e, X, { brave: 0.75, gap: 7, cost: 1 });
  const m = b.ride(`platform_2x2x1_${b.theme.ride}`, b.shuttle([V(5, 3.2, 14), V(5, 3.2, 21.6)], 5, 0, 0.14)), s = b.wood(5, 3, 10.6, 2, 2); b.link(c, s); b.link(s, m, { cost: 1.6 }); b.link(m, e, { cost: 2 });
  for (let i = 0; i < 6; i++) b.coins(0.3, 3.6 + Math.sin((i / 5) * Math.PI) * 2.6, 14.6 + i * 1.5, 0, 0, 0, 1); b.coins(5, 5.8, 28.4, 2, 8, 30.6, 3, 1);
  b.crystal(8.6, 2.2, 17.8); const h = b.wood(8.6, 2.2, 17.8, 2, 2); b.link(h, m, { cost: 2 }); b.bonus(0.6, 3.6, 24.4);
});
chunk('shortcut', 10, 1, 2, (b, E, X) => {
  const n = [b.slab(4, 1.8, 6.2, 4, 4), b.slab(8.4, 3.5, 10.4, 4, 4), b.slab(8.4, 5.2, 16, 4, 4), b.slab(8.4, 6.9, 21.6, 4, 4), b.slab(4.2, 8.5, 26, 4, 4)]; b.chain(E, ...n, X); for (let i = 1; i < 5; i++) b.link(n[i], n[i - 1]);
  const q = [b.wood(-1.6, 3, 7.4, 2, 2, { safe: true }), b.wood(-1.6, 5.6, 13, 2, 2), b.wood(-1.6, 7.8, 19, 2, 2)], sp = b.spikes(-1.6, 5.6, 13, { size: 2, period: 2.4, up: 0.4 }); b.link(E, q[0], { brave: 0.4, cost: 0.9 }); b.link(q[0], q[1], { brave: 0.4, cost: 0.9, wait: (t) => sp.clear(t + 0.7) && sp.clear(t + 1) }); b.link(q[1], q[2], { brave: 0.4, cost: 0.9 }); b.link(q[2], X, { brave: 0.4, gap: 9.4, cost: 1.3 }); b.link(q[0], n[0]); b.link(q[1], n[1], { gap: 8.5 }); b.link(q[2], n[4], { gap: 7 });
  b.coins(-1.6, 3, 7.4, -1.6, 7.8, 19, 6, 1.2); b.coins(8.4, 3.5, 10.4, 8.4, 6.9, 21.6, 5); b.crystal(-1.6, 7.8, 24.2); const s = b.wood(-1.6, 8, 24.2, 2, 2); b.link(q[2], s, { brave: 0.9, cost: 0.8 }); b.link(s, X, { cost: 0.8 }); b.bonus(8.4, 5.2, 16);
});
chunk('wind', 13, 3, 2, (b, E, X) => {
  const a = b.slab(0, 1, 6.6, 6, 4), r = 2.3, w = (x: number, z: number, y0: number, y1: number): THREE.Vector3 => { const f = P.fan(r - 0.3), c = P.airColumn(r - 0.25, y1 - y0), o = b.mesh(f.object, x, y0, z); void o; b.mesh(c, x, y0, z); b.hold(x, y0 - 0.4, z, r * 2, 3);
    b.kit.tick((t) => { f.blades.rotation.y = t * 16; c.children.forEach((k, i) => { k.position.y = (((i * 2.4 + t * 5) % (y1 - y0)) + (y1 - y0)) % (y1 - y0); }); }); return b.wind(x, z, y0, y1, r, 11); };
  const v1 = w(0.4, 11.6, -1, 8.6), c = b.slab(1, 7, 17.4, 4, 4), v2 = w(2.4, 22.6, 4.6, 14.6); b.link(E, a); b.link(a, c, { kind: 'wind', via: v1, cost: 2 }); b.link(c, X, { kind: 'wind', via: v2, cost: 2 });
  b.coins(0.4, 1.5, 11.6, 0.4, 6.5, 11.6, 4); b.coins(2.4, 7, 22.6, 2.4, 12.5, 22.6, 4); b.crystal(6.8, 11, 24.4); b.wood(6.8, 11, 24.4, 2, 2); b.link(b.nodes[b.nodes.length - 1], X); b.bonus(1, 7, 17.4);
});
chunk('conveyor', 8, 2, 2, (b, E, X) => {
  const v = 3.6 + b.d * 2, A = b.belt(0.4, 1, 8.4, -1, v), c = b.slab(3, 2.8, 15, 4, 4), B = b.belt(0.4, 4.4, 21.4, -1, v), e = b.slab(5, 6, 27, 4, 4); b.link(E, A); b.link(A, c); b.link(c, B); b.link(B, e); b.link(e, X); b.link(B, X, { brave: 0.6, cost: 0.9 });
  const T = 3.4, hz = b.hammer(0.4, 4.4, 21, { period: T, color: 'yellow' }); B.links.forEach((l) => l.hazards.push(hz)); if (b.d > 0.4) { const h2 = b.hammer(0.4, 1, 8.8, { period: T, phase: 0.3 }); A.links.forEach((l) => l.hazards.push(h2)); }
  b.coins(0.4, 1, 6, 0.4, 1, 11, 3); b.coins(0.4, 4.4, 18.6, 0.4, 4.4, 24, 3); b.coins(5, 6, 27, 2, 8, 30, 3, 1); b.crystal(7.8, 3.6, 19.4); const s = b.wood(7.8, 3.6, 19.4, 2, 2); b.link(c, s, { brave: 2 }); b.link(s, e); b.bonus(3, 2.8, 15);
});
chunk('logs', 8, 2, 3, (b, E, X) => {
  const n: Node[] = [], v = 2.4 + b.d * 2.4; for (let i = 0; i < 4; i++) { const y = 1.4 + i * 1.1, z = 6 + i * 3.5, s = i & 1 ? 1 : -1, r = 1.3, o = P.log(4.6, r); b.mesh(o, 0.4, y - r, z); b.kit.tick((t) => o.rotation.set((s * t * v) / r, b.rot(), 0, 'YXZ')); b.solid(0.4, y - 0.9, y, z, 4.6, 1.7, { surface: 'wood', belt: b.dir(0, s * v) }); b.hold(0.4, y - r, z, 5.4, 1); n.push(b.node(0.4, y, z, 4.6, 1.8)); }
  const c = b.slab(1, 6.2, 21.4, 4, 4), e = b.wood(4.6, 7.2, 26.4, 2, 2); b.chain(E, ...n, c, X); b.link(c, e, { cost: 1.5 }); b.link(e, X); for (let i = 1; i < 4; i++) b.link(n[i], n[i - 1]);
  for (let i = 0; i < 3; i++) b.coins(0.4, 2.6 + i * 1.1, 7.7 + i * 3.5, 0, 0, 0, 1); b.coins(1, 6.2, 23, 0.5, 8, 28.6, 4, 1.4); b.crystal(7.4, 4, 15); const s = b.wood(7.4, 4, 15, 2, 2); b.link(n[2], s, { brave: 2 }); b.link(s, c); b.bonus(1, 6.2, 21.4);
});
chunk('bouncers', 12, 2, 2, (b, E, X) => {
  const pts: [number, number, number][] = [[0, 0.9, 6.4], [2.6, 3.7, 11.6], [0, 6.5, 16.8], [2.6, 9.3, 22]], n: Node[] = [], vs: THREE.Vector3[] = [];
  for (const [x, y, z] of pts) { n.push(b.slab(x, y - 0.1, z, 2, 2, { thick: 1 })); if (b.theme.id === 3) { const m = P.mushroom(); m.scale.set(0.9, 0.7, 0.9); b.mesh(m, x, y - 0.35, z); const at = b.to(x, y + 0.25, z); b.ctx.physics.box({ x: at.x, y: at.y, z: at.z }, { x: 2.1, y: 0.7, z: 2.1 }, undefined, { surface: 'grass', bounce: 19.5, noGrab: true, onStand: () => { b.ctx.audio.sfx('pad', { at, jitter: 0.06 }); b.ctx.fx.ring(at, {}); m.userData.k = 1; } }); b.kit.tick((_t, dt) => { const k = (m.userData.k = Math.max(0, (m.userData.k ?? 0) - dt * 2.5)); m.scale.y = 0.7 * (1 - Math.sin(k * 12) * 0.35 * k); }); vs.push(b.to(x, y, z)); const top = n[n.length - 1]; top.p.y += 0.6; top.ly += 0.6; top.safe = false; } else vs.push(b.pad(x, y, z, 19.5, b.theme.pad)); }
  b.link(E, n[0], { cost: 0.6 }); for (let i = 0; i < 3; i++) b.link(n[i], n[i + 1], { kind: 'pad', via: vs[i], cost: 1 }); b.link(n[3], X, { kind: 'pad', via: vs[3], cost: 1.2 });
  for (let i = 0; i < 4; i++) { const p = pts[i], q = pts[i + 1] ?? [0, 12, 28]; b.coins((p[0] + q[0]) / 2, q[1] + 1.2, (p[2] + q[2]) / 2, 0, 0, 0, 1); b.kit.coin(b.to(p[0], p[1] + 4.4, p[2] + 0.8)); }
  const s = b.wood(7.6, 6.6, 16.4, 2, 2); b.crystal(7.6, 6.6, 16.4); b.link(s, n[3], { gap: 7 }); b.bonus(7.6, 6.6, 16.4);
});
chunk('collapse', 12, 1, 3, (b, E, X) => {
  const n: Node[] = []; for (let i = 0; i < 7; i++) n.push(i === 3 ? b.slab(0.4, 1.5 + i * 1.55, 5.6 + i * 3.4, 4, 2) : b.crumble('floor_wood_4x4', [0, 0.6, 1.2, 0, 1, 0.4, 0][i], 1.5 + i * 1.55, 5.6 + i * 3.4, { delay: 0.75 - b.d * 0.28, back: 2.8 }));
  b.chain(E, ...n, X); for (let i = 0; i < 6; i++) b.coins(n[i].lx, n[i].ly + 0.9, n[i].lz + 1.6, 0, 0, 0, 1); b.crystal(6.4, 5, 13); const s = b.wood(6.4, 4.6, 13, 2, 2); b.link(n[2], s, { brave: 2 }); b.link(s, n[3]); b.bonus(0.4, 6.15, 15.8);
  for (let i = 0; i < 7; i++) b.deco('strut_horizontal', -2, n[i].ly - 0.9, n[i].lz, { s: [1.2, 0.8, 0.8] });
});
chunk('gauntlet', 9, 4, 4, (b, E, X) => {
  const A = b.slab(0, 1, 10.6, 3, 12.6), T = 2.6 - b.d * 0.3, h1 = b.hammer(0, 1, 6.9, { period: T, spikes: true }), s1 = b.saw(V(-3.6, 1, 10.6), V(5.4, 1, 10.6), T, wave(3.2, T)), h2 = b.hammer(0, 1, 14.4, { period: T, phase: wave(7.5, T), spikes: true });
  const B = b.spin(`platform_4x4x1_${b.theme.ride}`, 1.4, 3, 19, 1.1), C = b.crumble('floor_wood_2x2', 3.6, 4.6, 23.2), D = b.slab(5.4, 6.8, 27, 4, 4); b.link(E, A); b.link(A, B, { hazards: [h1, s1, h2] }); b.chain(B, C, D, X); b.link(B, D, { brave: 0.6, gap: 7, cost: 1.4 }); b.link(E, A);
  b.coins(0, 1, 5.5, 0, 1, 15.5, 5); b.coins(5.4, 6.8, 27, 2, 9, 30, 3, 1); b.crystal(7.6, 3.8, 18.6); const s = b.wood(7.6, 3.6, 18.6, 2, 2); b.link(B, s, { brave: 2 }); b.link(s, C, { gap: 6 }); b.bonus(5.4, 6.8, 27);
});

// ---- Through the inside of the tower ------------------------------------------------------------------------------
chunk('cannon', 13, 1, 1, (b, E, X) => {
  const a = b.slab(0.6, 1, 9, 6, 8), L = b.slab(-20, 11.6, 33.4, 8, 6, { support: false }); b.link(E, a);
  const g = b.ctx.assets.model(`cannon_base_${b.theme.ride}`); g.scale.setScalar(1.15); b.mesh(g, -0.2, 1, 9.6, -0.9); const v = b.cannon(-0.2, 1, 9.6, V(-20, 11.6, 33.4), 1.32, g); b.link(a, L, { kind: 'cannon', via: v, cost: 3 }); b.link(L, X);
  for (let i = 0; i < 6; i++) { const u = (i + 1) / 7; b.kit.coin(b.to(-0.2 - 19.8 * u, 3.6 + 8 * u + Math.sin(u * Math.PI) * 4, 9.6 + 23.8 * u)); } b.ring(-10, 13.4, 21.4, 8, 2.4);
  b.crystal(3, 1, 12.4); b.crystals[0].copy(b.to(-17.4, 15.2, 33.4)); b.deco('box_stacked', 2.6, 1, 11.4, { s: 0.8 }); b.deco('crates_stacked', -17.2, 11.6, 35.2, { s: 0.9 }); b.bonus(-21.6, 11.6, 34.6);
}, 'across');
chunk('chandeliers', 12, 2, 3, (b, E, X) => {
  const a = b.slab(0, 1.2, 9, 4, 4), L = b.slab(-21, 10.4, 33.2, 8, 6, { support: false }), n: Node[] = [], T = 4.6 - b.d;
  for (let i = 0; i < 4; i++) { const u = (i + 1) / 5, x = -21 * u, y = 1.6 + 8.4 * u, z = 9 + 23 * u, H = 9, ph = i * 0.27, r = 2.1, sw = (t: number): number => Math.sin((t / T + ph) * Math.PI * 2) * 0.17, k = 0.74;
    n.push(b.ride(P.chandelier(r), (t, o) => { const s = Math.sin(sw(t)) * H; return o.set(x + s * k, y + H - Math.cos(sw(t)) * H, z + s * (1 - k) * 2.4); }, { size: { w: r * 2, l: r * 2, h: 0.7, r }, margin: 0.76, round: true, surface: 'wood' }));
    const rod = P.rod(H, 0.08), piv = new THREE.Group(); rod.position.y = -H / 2; piv.add(rod); b.mesh(piv, x, y + H, z); b.kit.tick((t) => { const s = Math.sin(sw(t)); piv.rotation.set(-s * (1 - k) * 2.4, b.rot(), s * k * b.frame.m, 'YXZ'); }); b.ring(x, y + 1.5, z, 3, 0.9); }
  b.chain(E, a, ...n, L, X); b.coins(-21, 10.4, 33.2, -27, 12, 32.5, 3, 1.2); b.crystal(-10.5, 1, 21); b.crystals[0].copy(b.to(-8, 9.4, 13.4)); b.bonus(-22.6, 10.4, 34.6);
}, 'across');

export const CHUNKS: ReadonlyMap<string, ChunkDef> = new Map(defs.map((d) => [d.id, d]));
