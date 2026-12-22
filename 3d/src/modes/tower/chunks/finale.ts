// The wild endings: the giant's hand, the stairs that fall behind you, the roof with the way out.
import * as THREE from 'three';
import type { Node } from '../build';
import * as P from '../props';
import type { ChunkDef } from './index';
import { basis, giantHand } from '../giant';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v), ease = (v: number): number => { const k = clamp01(v); return k * k * (3 - 2 * k); };

export const HAND: ChunkDef = {
  id: 'hand', h: 13, from: 1, hard: 3,
  build(b, E, X) {
    // Each floor is struck in turn; a struck floor is back three seconds later, so the way is never shut for good.
    const spots: [number, number, number][] = [[0.6, 1.8, 6.8], [1.2, 4, 12], [0.4, 6.2, 17], [1.2, 8.4, 22], [0.4, 10.8, 26.4]], gap = 2.3 - b.d * 0.4, turn = gap * spots.length, first = 2.6, gone = 3.1;
    const name = 'platform_4x4x1_yellow', n: Node[] = [];
    /** seconds since the last blow on floor i (negative = until the next one) */
    const since = (i: number, t: number): number => { if (b.t0 < 0) return -99; const s = t - b.t0 - first - i * gap; if (s < 0) return s; const u = s % turn; return u > turn - 1.5 ? u - turn : u; };
    spots.forEach(([x, y, z], i) => {
      n.push(b.ride(name, (t, o) => { const s = since(i, t); const dy = s <= 0 || s >= gone ? 0 : s < gone - 0.7 ? -26 * s * s - 2 * s : -5 * (1 - ease((s - gone + 0.7) / 0.7)); return o.set(x + (s > -1.2 && s < 0 ? Math.sin(t * 50) * 0.05 : 0), y + dy, z); }, { there: (t) => { const s = since(i, t); return s < -0.55 || s > gone - 0.05; } }));
      const ring = P.mesh(P.cylGeo(2.1, 2.1, 0.06, 28), 'glow'); b.mesh(ring, x, y + 0.05, z); b.deco('rubble_large', -3.2, y + 2.4, z, { rot: Math.PI / 2, s: 0.8 }); b.deco('wall_open_scaffold', -2.8, y + 1.6, z, { rot: Math.PI / 2, s: 1.3 });
      let was = -99; b.kit.tick((t) => { const s = since(i, t); ring.visible = s > -1.3 && s < 0; ring.scale.setScalar(1.1 + Math.sin(t * 24) * 0.1);
        if (was < -1.3 && s >= -1.3) { b.ctx.fx.burst('debris', b.to(-2.4, y + 4, z, _w)); b.ctx.audio.sfx('crumble', { at: _w }); } if (was < 0 && s >= 0 && s < 1) { b.ctx.fx.burst('explosion', b.to(x, y, z, _w), { scale: 0.8 }); b.ctx.fx.ring(_w, { to: 7 }); b.ctx.audio.sfx('giant_slam', { at: _w }); b.ctx.engine.shake(0.75, 0.5); } was = s; });
    });
    // The fist comes out of the wall above the floor, hangs there while the ring glows, comes down, and is pulled back.
    const hand = giantHand(); if (hand) {
      const S = 0.66, arm = b.dir(1, 0, V(0, 0, 0)).normalize(), palm = V(0, -1, 0); let busy = -1, last = 0, down = false; b.group.add(hand.root); hand.root.scale.setScalar(S); hand.root.visible = false; b.onDrop(() => hand.dispose());
      b.kit.tick((t) => {
        const dt = t - last; last = t; let k = -1, s = 0; for (let i = 0; i < n.length; i++) { const q = since(i, t); if (q > -1.35 && q < 1.3) { k = i; s = q; if (q < 0) break; } }
        if (k < 0) { if (busy >= 0) { busy = -1; hand.play('hidden'); hand.root.visible = false; } return; }
        if (k !== busy) { busy = k; down = false; hand.play('hidden'); hand.play('rise', { blend: 0.001 }); hand.root.visible = true; basis(hand.root, arm, palm); }
        if (s > 0.35 && !down) { down = true; hand.play('sink'); }
        const [x, y, z] = spots[k], lift = s < -0.16 ? 5.2 + Math.sin(t * 9) * 0.08 : s < 0 ? 5.2 * (1 - ((s + 0.16) / 0.16) ** 2) : 0; b.to(x - 5.4, y + 1.5 + lift, z, hand.root.position); if (dt > 0) hand.update(dt);
      });
    }
    b.danger('hammer', 17, 0.75, (t, m, dir) => { for (let i = 0; i < n.length; i++) { const s = since(i, t); if (s < -0.06 || s > 0.3) continue; const [x, y, z] = spots[i]; b.local(m.pos, _l); if (Math.abs(_l.x - x) < 2.7 && Math.abs(_l.z - z) < 2.7 && _l.y > y - 1.5 && _l.y < y + 2) { b.dir(0.75, -0.66, dir); return true; } } return false; });
    b.link(E, n[0], { gap: 4.6 }); for (let i = 0; i + 1 < n.length; i++) { b.link(n[i], n[i + 1]); b.link(n[i + 1], n[i]); } b.link(n[4], X); b.link(n[3], X, { brave: 0.8, gap: 8, cost: 1.7 });
    for (let i = 0; i < 5; i++) b.coins(spots[i][0], spots[i][1], spots[i][2], 0, 0, 0, 1); const s = b.wood(7.4, 7, 19.4, 2, 2); b.crystal(7.4, 7, 19.4); b.link(n[2], s, { brave: 2 }); b.link(s, n[3]); b.bonus(7.4, 7, 19.4);
    b.onEnter.push(() => { b.outer.audio.sfx('giant_roar', { volume: 1 }); b.outer.engine.shake(0.6, 1.2); });
  },
};
const _w = V(0, 0, 0), _l = V(0, 0, 0);

export const FALLING: ChunkDef = {
  id: 'falling', h: 13, from: 2, hard: 3,
  build(b, E, X) {
    // The floors go one after another from below. Whoever is too slow waits for the next ones at a ledge.
    const N = 7, step = 0.95 - b.d * 0.16, lead = 2.4, back = 4.2, turn = Math.max(9.5, N * step + back + 0.6), n: Node[] = [];
    const since = (i: number, t: number): number => { if (b.t0 < 0) return -99; const s = t - b.t0 - lead - i * step; if (s < 0) return s; const u = s % turn; return u > turn - 1 ? u - turn : u; };
    for (let i = 0; i < N; i++) {
      const x = [0, 1.2, 0.2, 1.4, 0.4, 1.2, 0.2][i], y = 1.6 + i * 1.7, z = 5.8 + i * 3.45; if (i === 3) { n.push(b.slab(x, y, z, 4, 4)); continue; }
      n.push(b.ride('floor_wood_4x4', (t, o) => { const s = since(i, t); return o.set(x + (s > -0.8 && s < 0 ? Math.sin(t * 60) * 0.07 : 0), y + (s <= 0 || s >= back ? 0 : s < back - 0.8 ? -20 * s * s : -6 * (1 - ease((s - back + 0.8) / 0.8))), z); }, { surface: 'wood', there: (t) => { const s = since(i, t); return s < -0.35 || s > back - 0.05; } }));
      let was = -99; b.kit.tick((t) => { const s = since(i, t); if (was < -0.8 && s >= -0.8) b.ctx.audio.sfx('crumble', { at: b.to(x, y, z, _w), jitter: 0.1 }); if (was < 0 && s >= 0 && s < 1) { b.ctx.fx.burst('debris', b.to(x, y, z, _w)); b.ctx.engine.shake(0.3, 0.3); } was = s; });
    }
    b.link(E, n[0]); for (let i = 0; i + 1 < N; i++) { b.link(n[i], n[i + 1]); b.link(n[i + 1], n[i]); } b.link(n[N - 1], X);
    for (let i = 0; i < N; i++) b.coins(n[i].lx, n[i].ly, n[i].lz, 0, 0, 0, 1); const s = b.wood(7.4, 8.2, 18, 2, 2); b.crystal(7.4, 8.2, 18); b.link(n[3], s, { brave: 2 }); b.link(s, n[4]); b.bonus(n[3].lx, n[3].ly, n[3].lz);
    b.onEnter.push(() => { b.outer.audio.sfx('giant_roar', { volume: 0.8 }); b.outer.engine.shake(0.5, 1.4); });
  },
};
/** Steps up to the roof. Its goal is the ring on the tail of whatever flies the hero away. */
export const ROOF: ChunkDef = {
  id: 'roof', h: 5, from: 1, hard: 1,
  build(b, E) {
    const a = b.slab(0, 1.7, 7, 4, 4), c = b.slab(0, 3.4, 13, 4, 4), S = LANE_IN * 2;
    b.solid(-16, 4, 5, 16, S, S); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) b.topped('floor_tile_large', -16 - S / 2 + (S / 6) * (i + 0.5), 5, 16 - S / 2 + (S / 6) * (j + 0.5), { s: [S / 24, 1, S / 24], rot: ((i * 7 + j * 3) % 4) * (Math.PI / 2) });
    const R = b.node(-16, 5, 16, S - 0.6, S - 0.6, { safe: true }), G = b.node(-16, 5, 16, 1.6, 1.6, { safe: true }); b.chain(E, a, c, R); b.link(R, G, { kind: 'walk', cost: 1.6 });
    for (const [x, z, r] of [[-16, S / 2 + 16 - 0.6, 0], [-16, 16 - S / 2 + 0.6, 0], [-16 - S / 2 + 0.6, 16, Math.PI / 2]] as const) for (let i = -3; i <= 3; i++) b.deco('barrier_column', x + (r ? 0 : i * 3.7), 5, z + (r ? i * 3.7 : 0), { rot: r, s: [0.95, 1.2, 1.2] });
    for (const z of [16 - S / 2 + 1.6, 16 + S / 2 - 1.6]) for (const x of [-16 - S / 2 + 1.6, -4.6]) { b.deco('pillar_decorated', x, 5, z, { s: 1.1 }); b.torches.push(b.to(x, 9.8, z)); b.deco('torch_lit', x, 9.6, z, { s: 1.6 }); }
    b.deco('signage_finish_wide', -4.6, 5, 16, { rot: Math.PI / 2, s: 1.9 }); b.coins(-5, 5, 13, -13.5, 5, 15.6, 5);
    for (let i = 0; i < 12; i++) { const q = (i / 12) * Math.PI * 2; b.deco('plaque', -16 + Math.sin(q) * 3.4, 5, 16 + Math.cos(q) * 3.4, { rot: q, s: [0.9, 0.7, 0.6] }); }
  },
};
const LANE_IN = 13;
export const roofGoal = (nodes: Node[]): Node => nodes[nodes.length - 1];
