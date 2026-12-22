import { B } from '../../../voxel';
import { BOOM, ICE } from '../items';
import { climbLane } from '../levels/l7-stairs';
import type { Pilot, Script } from '../pilot';

const sea = (p: Pilot): number => p.g.world.seaLevel;
/** Throw bombs ahead and run over the stone. */
function* floe(p: Pilot, x: number, z: number, max = 60): Generator<void, void, void> {
  const w = p.g.world, m = p.m; let t = max, last = 0; while (t > 0) {
    t -= p.dt; last -= p.dt; const q = m.motor.pos, dx = x + 0.5 - q.x, dz = z + 0.5 - q.z, d = Math.hypot(dx, dz); if (d < 1.4) return; const ux = dx / d, uz = dz / d; let wet = 0; for (let k = 0.6; k < 5 && !wet; k += 0.5) { const X = Math.floor(q.x + ux * k), Z = Math.floor(q.z + uz * k), y = w.heightAt(X, Z, q.y + 3); if (w.lavaAt(X, y, Z)) wet = k; }
    if (!wet || wet > 2.6) { m.intent.x = ux; m.intent.z = uz; const ahead = w.heightAt(q.x + ux * 1.1, q.z + uz * 1.1, q.y + 4); if (ahead > q.y + 1.2 && m.motor.grounded) m.intent.jump = m.intent.jumpHeld = true; if (!m.motor.grounded) m.intent.jumpHeld = true; }
    if (wet && last <= 0 && m.motor.grounded) { const k = wet + 1.9; p.select(ICE); p.look(q.x + ux * k, sea(p) - 0.2, q.z + uz * k); if ((m.slot?.n ?? 0) > 0) { m.intent.block = true; last = 0.75; } } yield;
  }
}
/** One way through every level. */
export const WINS: Record<number, Script> = {
  *1(p) {
    yield* p.go(64, 13, 99, 0); yield* p.dig(64, 14, 96); yield* p.dig(64, 13, 96); yield* p.dig(64, 14, 95); yield* p.dig(64, 13, 95);
    yield* p.go(64, 13, 92, 0); for (const z of [90, 89]) for (const x of [63, 64, 65]) for (const y of [11, 12]) yield* p.put(x, y, z, B.cobble);
    yield* p.go(64, 13, 86, 1); yield* p.wait(0.4);
    // Mira: steps into the wall of the cellar.
    yield* p.go(44, 13, 82, 0); for (const [x, y] of [[43, 12], [44, 12], [43, 11]]) yield* p.dig(x, y, 82); yield* p.wait(1.2);
    yield* p.go(84, 13, 72, 2); yield* p.bridge(92, 72, B.planks); yield* p.wait(0.6);
    yield* p.go(66, 34, 27, 2, 60); yield* p.wait(40);
  },
  *2(p) {
    const f = 19; yield* p.go(63, f, 50, 1, 6); for (let x = 60; x >= 55; x--) { for (const z of [50, 49, 51]) for (const y of [f + 1, f, f + 2]) yield* p.dig(x, y, z); if (x > 57) yield* p.go(x, f, 50, 0, 2); }
    yield* p.go(64, 18, 58, 1, 10); for (let y = 17; y < 22; y++) for (let x = 57; x <= 71; x++) yield* p.put(x, y, 56, B.cobble, 0.8);
    yield* p.go(78, 24, 51, 1, 14); yield* p.wait(() => p.g.goalKey === 'l2plug', 90); yield* p.go(74, 13, 87, 1, 14); for (let k = 0; k < 4; k++) yield* p.put(79, 14, 86, B.cobble, 1); yield* p.wait(80);
  },
  *3(p) { yield* p.wait(0.5); yield* floe(p, 34, 86); yield* floe(p, 62, 55); yield* floe(p, 95, 83); yield* p.wait(3); yield* floe(p, 80, 68); yield* floe(p, 62, 55); yield* floe(p, 64, 30); yield* p.go(64, 21, 22, 1); yield* p.wait(30); },
  *4(p) {
    const y = [8, 20, 32, 44, 56, 70], w = [[63, 48], [62, 23], [31, 24], [32, 53], [57, 52]]; const m = p.m;
    for (let k = 0; k < 5; k++) { const [x, z] = w[k]; yield* p.go(x, y[k], z, 0, 14); for (let j = 0; j < 40 && m.motor.pos.y < y[k + 1] - 0.4; j++) { const a = Math.floor(m.motor.pos.x), b = Math.floor(m.motor.pos.z), h = Math.floor(m.motor.pos.y + 0.05); for (const q of [2, 3]) yield* p.dig(a, h + q, b, 2); yield* p.pillar(h + 1, B.cobble, 1.4); } }
    yield* p.wait(3);
  },
  *5(p) {
    yield* p.go(50, 25, 40, 1, 20); for (const z of [39, 40, 41]) for (const y of [25, 26]) yield* p.dig(52, y, z, 3); for (const z of [39, 40, 41]) yield* p.put(52, 25, z, B.tnt, 1.5); yield* p.put(52, 26, 40, B.tnt, 1.5);
    yield* p.go(50, 30, 61, 1, 10); p.select(BOOM); p.m.intent.block = true; yield; yield* p.wait(40);
  },
  *6(p) {
    const g = p.g, m = p.m; for (const [x, z] of [[47, 38], [48, 38], [49, 38], [47, 58], [48, 58], [49, 58]]) for (let y = 16; y < 19; y++) yield* p.put(x, y, z, B.cobble, 0.6);
    for (;;) { let foe = null, d = 1e9; for (const r of g.raiders) if (r.active && r.fighter.alive) { const q = r.motor.pos.distanceTo(m.motor.pos) - (r.loot ? 30 : 0), c = Math.hypot(r.motor.pos.x - 48.5, r.motor.pos.z - 48.5); if (q < d && (c < 15 || r.loot)) { d = q; foe = r; } } if (!foe) { yield* p.go(48, 16, 53, 1, 1); yield; continue; }
      const f = foe.motor.pos, e = f.distanceTo(m.motor.pos); if (e > 2.4) { p.walker.seek(f.x, f.y, f.z, 1); for (let k = 0; k < 14; k++) { p.walker.drive(p.dt, m.intent); yield; } } else { m.motor.yaw = Math.atan2(f.x - m.motor.pos.x, f.z - m.motor.pos.z); p.look(f.x, f.y + 1, f.z); m.intent.attack = m.intent.attackHeld = Math.floor(g.time * 6) % 2 === 0; yield; } }
  },
  *7(p) { yield* climbLane(0, 5)(p); },
  *8(p) {
    const g = p.g, up = function* (): Generator<void, void, void> { yield* p.go(56, 16, 91, 0, 9); for (let k = 0; k < 320 && !(p.m.motor.pos.y > 23.95 && p.m.motor.grounded); k++) { p.m.intent.jumpHeld = true; p.m.intent.z = -0.4; yield; } };
    const roof = function* (until: () => boolean): Generator<void, void, void> { let skip = -1; while (!until()) { let b: [number, number] | null = null, d = 1e9; for (let z = 80; z <= 88; z++) for (let x = 57; x <= 71; x++) if (!g.world.isSolid(x, 23, z) && x + z * 200 !== skip) { const q = Math.hypot(x + 0.5 - p.m.motor.pos.x, z + 0.5 - p.m.motor.pos.z); if (q < d) { d = q; b = [x, z]; } } if (!b) return; if (p.m.motor.pos.y < 23.8) yield* up(); if (d > 5) yield* p.go(b[0], 24, b[1], 3, 2); skip = (yield* p.put(b[0], 23, b[1], B.stone_bricks, 0.5)) ? -1 : b[0] + b[1] * 200; if (skip >= 0) yield* p.go(b[0] > 64 ? 61 : 67, 24, 84, 1, 1.5); yield; } };
    for (const f of [...g.folk].reverse()) { for (let k = 0; k < 4 && f.state === 'wait'; k++) yield* p.go(Math.floor(f.motor.pos.x), 16, Math.floor(f.motor.pos.z), 3, 9); yield* p.go(64, 16, 93, 2, 14); }
    yield* roof(() => g.time > 44); while (p.m.motor.pos.y > 18) { p.m.intent.z = -1; yield; } yield* p.go(64, 16, 74, 1, 9);  for (const y of [17, 18, 19]) for (let x = 60; x <= 69; x++) yield* p.put(x, y, 69, B.stone_bricks, 0.5);
    for (;;) { yield* roof(() => false); yield; }
  },
  /** Endless: gather blocks in the calm, climb when the lava is coming, never stand still. */
  *100(p) {
    const g = p.g, m = p.m, w = g.world, at = m.motor.pos, n = (): number => m.slots[0].n; for (;;) {
      const need = g.tide.next + 3, soon = g.tide.rising || g.tide.left < 9;
      if (at.y < need) { const h = g.highest(at, 22), y = h?.y ?? 0; if (h && y > at.y + 1.5) { const x = Math.floor(h.x), z = Math.floor(h.z); yield* p.go(x, Math.round(y), z, 2, 7); } else if (n() > 4) yield* p.pillar(Math.min(94, Math.ceil(need)), B.cobble, 9); }
      const fx = Math.floor(at.x), fy = Math.floor(at.y + 0.05), fz = Math.floor(at.z);
      if (n() < 70 && !soon) { let did = false; for (const [x, y, z] of [[1, 1, 0], [1, 0, 0], [-1, 1, 0], [-1, 0, 0], [0, 1, 1], [0, 0, 1], [0, 1, -1], [0, 0, -1], [2, 0, 0], [0, 0, 2], [1, -1, 0], [-1, -1, 0], [0, -1, 1], [0, -1, -1]]) if (w.isSolid(fx + x, fy + y, fz + z)) { yield* p.dig(fx + x, fy + y, fz + z, 2); did = true; break; } if (!did) yield* p.go(fx + g.rng.int(-6, 6), fy, fz + g.rng.int(-6, 6), 2, 2); }
      else yield* p.go(fx + g.rng.int(-4, 4), fy, fz + g.rng.int(-4, 4), 1, 1.2); yield;
    }
  },
};
