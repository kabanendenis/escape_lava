// 7. The stairs to heaven. Four neighbours race from one floating island to the next: dig blocks, build up, get there before
// the lava and before the others. Whoever digs away the foot of a tower brings it down.
import * as THREE from 'three';
import { B, SOLID } from '../../../voxel/blocks';
import { SNOWBALL, slot } from '../items';
import { LOOKS, Land } from '../shape';
import type { Miner } from '../miner';
import type { Pilot, Script } from '../pilot';
import type { VoxelWorld } from '../../../voxel';
import { Towers } from '../tower';
import { Level, mid, type Spec } from './level';

const C = 48, H = [14, 28, 42, 56, 70], RIVALS = [{ skin: 'hero_mage', name: 'nYana' }, { skin: 'hero_barbarian', name: 'nFoma' }, { skin: 'hero_ranger', name: 'nTikhon' }] as const;
/** Island k of lane i: [x, z]. Lanes go round the middle, islands sway from side to side. */
export function isle(i: number, k: number): [number, number] { const a = (i / 4) * Math.PI * 2, r = 25, s = k % 2 ? 5.5 : -5.5; return [Math.round(C + Math.sin(a) * r + Math.cos(a) * s), Math.round(C + Math.cos(a) * r - Math.sin(a) * s)]; }
const RAD = [7, 5, 5, 5, 6];
function build(l: Land): void {
  l.terrain((x, z) => { let y = 2; for (let i = 0; i < 4; i++) { const [a, b] = isle(i, 0), d = Math.hypot(x - a, z - b) + l.noise.n2(x * 0.2, z * 0.2) * 0.8; y = Math.max(y, Math.min(H[0], H[0] - (d - RAD[0]) * 2.4)); } return y; });
  for (let i = 0; i < 4; i++) for (let k = 1; k < 5; k++) {
    const [a, b] = isle(i, k), r = RAD[k]; for (let y = 0; y < 5; y++) for (let z = -r - 1; z <= r + 1; z++) for (let x = -r - 1; x <= r + 1; x++) { const d = Math.hypot(x, z) + l.noise.n3((a + x) * 0.3, y, (b + z) * 0.3) * 0.5; if (d < r + 0.4 - y * y * 0.24) l.set(a + x, H[k] - 1 - y, b + z, y === 0 ? B.grass : y < 3 ? B.dirt : B.stone); }
    l.mark(a, b, 2); if (k < 4) l.set(a + (k % 2 ? 2 : -2), H[k], b + 2, B.gift);
  }
  for (let i = 0; i < 4; i++) { const [a, b] = isle(i, 4); l.pad(a, b, 2, H[4], B.gold_block); for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { l.fill(a + x, H[4], b + z, a + x, H[4] + 3, b + z, B.stone_bricks); l.set(a + x, H[4] + 4, b + z, B.lantern); } const [p, q] = isle(i, 0), c = [B.wool_red, B.wool_blue, B.wool_yellow, B.wool_green][i]; for (const s of [-1, 1]) { l.set(p + s * 5, H[0], q, B.log); l.set(p + s * 5, H[0] + 1, q, B.log); l.set(p + s * 5, H[0] + 2, q, c); } }
  l.dress(18, 0.35, 12);
}
/** A rival: digs enough for the next tower, builds it, now and then throws a snowball at whoever is in front. */
const climb = (lane: number, d: number, race: Stairs | null): Script => function* (p: Pilot) {
  const g = p.g, w = g.world, m = p.m, at = m.motor.pos, count = (): number => m.slots[0].n, rnd = g.rng, rest = [2.4, 1.8, 1.2, 0.3, 0][d - 1], pause = [40, 33, 26, 9, 0][d - 1]; let paid = -1, miss = 0; const bad: number[] = [];
  yield* p.wait(0.6 + lane * 0.25 + rest);
  for (;;) {
    let k = 0; for (let j = 0; j < 5; j++) { const [x, z] = isle(lane, j); if (at.y > H[j] - 2.6 && Math.hypot(at.x - x - 0.5, at.z - z - 0.5) < RAD[j] + 2.6) k = j; }
    const [ax, az] = isle(lane, k); if (k === 4) { yield* p.go(ax, H[4], az, 0, 5); yield; continue; }
    // The tower goes up at the edge that is nearest to the next island.
    const [bx, bz] = isle(lane, k + 1), n = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / n, uz = (bz - az) / n; let ex = ax, ez = az; for (let r = RAD[k] + 1 - (miss % 4); r > 0; r -= 0.5) { ex = Math.round(ax + ux * r); ez = Math.round(az + uz * r); if (w.isSolid(ex, H[k] - 1, ez) && !under(w, ex, H[k], ez, H[k + 1] + 2)) break; }
    if (at.y > H[k] + 1.6) { // already up on a tower
      const lack = H[k + 1] - at.y; if (lack < 0.6) { yield* p.bridge(Math.round(bx - ux * 2), Math.round(bz - uz * 2), B.cobble, 4); yield* p.go(bx, H[k + 1], bz, 2, 2); } else if (count() > lack && !w.isSolid(at.x, at.y + 2.4, at.z)) yield* p.pillar(H[k + 1], B.cobble, 3 + lack * (0.6 + rest * 0.4)); else { const t0 = g.time; while (g.time - t0 < 1.6) { const x = ax + 0.5 - at.x, z = az + 0.5 - at.z, l = Math.hypot(x, z) || 1; m.intent.x = x / l; m.intent.z = z / l; yield; } }
      yield; continue;
    }
    const need = H[k + 1] - H[k] + 5;
    if (count() < need) {
      if (paid < k) { paid = k; bad.length = 0; yield* p.wait(pause * (0.8 + rnd.next() * 0.4)); }
      const q = spot(w, ax, H[k], az, RAD[k], ex, ez, at, bad); if (!q) { bad.length = 0; yield* p.wait(0.5); continue; } if (Math.hypot(q[0] + 0.5 - at.x, q[2] + 0.5 - at.z) > 4.6) yield* p.go(q[0], q[1] + 1, q[2], 2, 2.5);
      if (!(yield* p.dig(q[0], q[1], q[2], 1.6))) bad.push(w.grid.index(q[0], q[1], q[2])); if (rest) yield* p.wait(rest * 0.3 * rnd.next()); yield; continue;
    }
    if (race && d >= 3 && rnd.next() < 0.25 + d * 0.12) yield* race.snowball(p);
    if (yield* p.go(ex, H[k], ez, 0, 5)) { if (rest) yield* p.wait(rest); yield* p.pillar(H[k + 1], B.cobble, 12 + rest * 14); if (at.y < H[k] + 3) miss++; } else miss++; yield;
  }
};
export const climbLane = (lane: number, d: number): Script => climb(lane, d, null);
function under(w: { isSolid(x: number, y: number, z: number): boolean }, x: number, y0: number, z: number, y1: number): boolean { for (let y = y0; y < y1; y++) if (w.isSolid(x, y, z)) return true; return false; }
/** The next good block to dig: near, on the island, not where the tower will stand. */
function spot(w: VoxelWorld, ax: number, top: number, az: number, r: number, ex: number, ez: number, at: THREE.Vector3, bad: readonly number[]): [number, number, number] | null {
  let best: [number, number, number] | null = null, s = 1e9; for (let y = top - 1; y >= top - 3; y--) for (let z = az - r; z <= az + r; z++) for (let x = ax - r; x <= ax + r; x++) { if (Math.abs(x - ex) < 2 && Math.abs(z - ez) < 2) continue; const id = w.get(x, y, z); if (!SOLID[id] || SOLID[w.get(x, y + 1, z)] || bad.includes(w.grid.index(x, y, z))) continue; const d = Math.hypot(x + 0.5 - at.x, z + 0.5 - at.z); if (d < 0.9) continue; const q = d + (top - y) * 3 + ((Math.hypot(x - ax, z - az) < 1.5) ? 3 : 0); if (q < s) { s = q; best = [x, y, z]; } } return best;
}

class Stairs extends Level {
  private towers = new Towers(this.g); private top = 0; private place = 1; private widget: { set(p: number): void; remove?(): void } | null = null;
  override begin(): void {
    const g = this.g; g.collect = B.cobble; g.onPlaced = (_m, x, y, z) => this.towers.placed(x, y, z); g.onBroken = () => this.towers.touch(); const [x, z] = isle(0, 4); this.focus.set(x, H[4], z); this.view = 30;
    RIVALS.forEach((r, i) => { const [a, b] = isle(i + 1, 0); g.addRival({ skin: r.skin, name: g.text(r.name), at: mid(a, H[0], b), slots: [slot(B.cobble, 6), slot(SNOWBALL, 30)] }, climb(i + 1, g.difficulty, this)); });
    if (g.miners[1]) g.miners[1].motor.teleport(mid(isle(0, 0)[0] + 2, H[0], isle(0, 0)[1])); g.onGift = (m) => { for (const q of m.slots) if (q.id === B.cobble) q.n += 14; g.ctx.ui.toast(g.text('giftItems', { what: g.text('l7blocks'), n: 14 }), { icon: 'gift', tone: 'good' }); };
    g.tide.warn = 6; const v = [0.75, 0.88, 1, 1.15, 1.3][g.difficulty - 1]; g.tide.plan({ wait: 44, to: 26, speed: 0.22 * v }, { wait: 6, to: 40, speed: 0.32 * v }, { wait: 5, to: 54, speed: 0.4 * v }, { wait: 5, to: 73, speed: 0.46 * v }); g.goal('l7dig', null, { n: 6 }); this.widget = g.ctx.ui.hud.place({ ...(this.g.miners.length > 1 ? { zone: 'tl' as const } : {}), total: 4 });
  }
  /** Straight at whoever is ahead, if near enough. */
  *snowball(p: Pilot): Generator<void, void, void> { const g = this.g; let best: Miner | null = null; for (const m of [...g.miners, ...g.rivals.filter((r) => !r.out).map((r) => r.m)]) if (m !== p.m && m.motor.pos.y > p.m.motor.pos.y - 3 && m.motor.pos.distanceTo(p.m.motor.pos) < 44 && (!best || m.motor.pos.y > best.motor.pos.y)) best = m; if (!best) return; p.look(best.motor.pos.x, best.motor.pos.y + 1, best.motor.pos.z); yield* p.wait(0.3); g.toss(p.m, SNOWBALL, best.motor.pos); yield* p.wait(0.5); }
  override update(dt: number): void {
    const g = this.g; if (g.over) return; this.towers.step(dt); let up = 0, best = g.miners[0]; for (const m of g.miners) if (m.motor.pos.y > up) { up = m.motor.pos.y; best = m; } this.top = Math.max(this.top, Math.floor(up));
    let place = 1; for (const r of g.rivals) if (!r.out && r.m.motor.pos.y > up + 0.4) place++; this.place = place; this.widget?.set(place);
    let k = 0; for (let j = 0; j < 5; j++) if (up > H[j] - 1.5) k = j; const n = best.slots.find((q) => q.id === B.cobble)?.n ?? 0, [x, z] = isle(0, Math.min(4, k + 1)); g.goal(k === 4 ? 'l7star' : n < 12 && up < H[k] + 3 ? 'l7dig' : 'l7up', mid(x, H[Math.min(4, k + 1)], z), { n });
    for (const m of g.miners) if (this.there(m)) { this.win(); return; } for (const r of g.rivals) if (!r.out && this.there(r.m)) { this.lose(g.text('l7lost', { who: r.m.name })); return; }
    if (g.rivals.every((r) => r.out) && up > g.world.seaLevel + 1) this.win();
  }
  private there(m: Miner): boolean { const p = m.motor.pos; if (p.y < H[4] - 0.2 || !m.motor.grounded) return false; for (let i = 0; i < 4; i++) { const [x, z] = isle(i, 4); if (Math.hypot(p.x - x - 0.5, p.z - z - 0.5) < 3) return true; } return false; }
  override haven(m: Miner): THREE.Vector3 | null { const w = this.g.world, lv = Math.max(w.seaLevel, this.g.tide.rising ? 0 : 0); for (let k = 0; k < 4; k++) if (H[k] > lv + 1.5) { const [x, z] = isle(0, k); if (H[k] > this.top + 2 && k > 0 && this.top < H[k - 1] - 1) return null; void m; return mid(x, w.heightAt(x, z, H[k] + 2), z); } return null; }
  override stars(): [boolean, boolean, boolean] { return [true, this.g.miners.every((m) => m.burns === 0), this.fast()]; }
  override rows(): { label: string; value: string }[] { return [{ label: this.g.text('rowPlace'), value: `${this.g.over || !this.widget ? 1 : this.place} / 4` }, { label: this.g.text('rowHeight'), value: String(this.top) }]; }
  override dispose(): void { this.widget?.remove?.(); }
}
export const L7: Spec = { id: 7, name: 'l7', line: 'l7line', seed: 77, dims: { w: 96, h: 96, d: 96 }, look: LOOKS.meadow, env: 'islandDay', sea: 9, par: 130, spawn: [isle(0, 0)[0], isle(0, 0)[1], 15], yaw: Math.PI, kit: () => [slot(B.cobble, 6), slot(SNOWBALL, 12)], build, make: (g) => new Stairs(g, L7) };
