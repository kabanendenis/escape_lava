// 4. The mine. Lava climbs up the old shafts from below. Up through five galleries, with ore on both sides to tempt you.
import { B, SOLID } from '../../../voxel/blocks';
import { slot } from '../items';
import { LOOKS, Land } from '../shape';
import { Level, mid, type Spec } from './level';

/** Floors of the galleries; each runs along x or z and the way up is at alternating ends. */
const Y = [8, 20, 32, 44, 56], TOP = 69;
interface Way { x0: number; z0: number; x1: number; z1: number }
const WAYS: Way[] = [{ x0: 30, z0: 48, x1: 62, z1: 48 }, { x0: 62, z0: 48, x1: 62, z1: 24 }, { x0: 62, z0: 24, x1: 32, z1: 24 }, { x0: 32, z0: 24, x1: 32, z1: 52 }, { x0: 32, z0: 52, x1: 56, z1: 52 }];

function build(l: Land): void {
  l.terrain((x, z) => { const n = l.noise.fbm(x * 0.05, z * 0.05, 3), e = Math.max(Math.abs(x - 47.5), Math.abs(z - 47.5)) / 47.5; return (TOP + n * 5 - Math.max(0, Math.hypot(x - 56, z - 52) < 9 ? n * 5 : 0)) * Math.min(1, (1.02 - e) * 9); });
  // Lava has its own way in, right at the bottom.
  l.tunnel([[-3, 4, 60, 2.4], [20, 4, 58, 2.2], [36, 5, 50, 2.4], [58, 4.5, 46, 2.2]]); l.ball(46, 5, 49, 5, 0, 0.4);
  WAYS.forEach((w, k) => {
    const y = Y[k], ax = w.x0 !== w.x1, a0 = Math.min(ax ? w.x0 : w.z0, ax ? w.x1 : w.z1), a1 = Math.max(ax ? w.x0 : w.z0, ax ? w.x1 : w.z1);
    for (let a = a0 - 1; a <= a1 + 1; a++) for (let s = -1; s <= 1; s++) { const x = ax ? a : w.x0 + s, z = ax ? w.z0 + s : a; for (let q = 0; q < 4; q++) l.set(x, y + q, z, 0); l.set(x, y - 1, z, (a * 7 + s * 3) % 5 === 0 ? B.gravel : B.planks_dark); if (!SOLID[l.get(x, y - 2, z)]) l.set(x, y - 2, z, B.stone); }
    // Frames of timber with lamps.
    for (let a = a0 + 2; a < a1; a += 6) for (const s of [-2, 2]) { const x = ax ? a : w.x0 + s, z = ax ? w.z0 + s : a; l.fill(x, y, z, x, y + 3, z, B.log); for (let t = -1; t <= 1; t++) l.set(ax ? a : w.x0 + t, y + 4, ax ? w.z0 + t : a, B.log); if (s === 2) l.set(ax ? a : w.x0, y + 3, ax ? w.z0 : a, a % 12 < 6 ? B.lantern : 0); }
    // The shaft to the next gallery: a ladder with rungs missing and a plug of rubble.
    const x = w.x1, z = w.z1, up = k < 4 ? Y[k + 1] : TOP + 6, lx = x + (ax ? Math.sign(w.x1 - w.x0) : 0), lz = z + (ax ? 0 : Math.sign(w.z1 - w.z0));
    l.fill(lx - 1, y, lz - 1, lx + 1, y + 3, lz + 1, 0); l.fill(lx, y, lz, lx, up + 2, lz + 1, 0); l.fill(lx + 1, y, lz - 1, lx + 1, up + 2, lz + 2, B.stone); for (let q = y; q < up; q++) if (q - y < 3 || (q * 5 + k) % 7 > 1) l.set(lx, q, lz, B.ladder_px); const r = y + 6; l.fill(lx, r, lz, lx, r + 1, lz + 1, B.dirt); if (k > 1) l.fill(lx, r + 2, lz, lx, r + 2, lz + 1, B.cobble);
    // A narrow chimney beside it lets the lava up, whatever the player does with the shaft.
    if (k < 4) { const cx = x + (ax ? 0 : 6), cz = z + (ax ? 6 : 0); l.tunnel([[x, y + 1, z, 1.1], [cx, y + 1, cz, 1.1], [cx, up + 1, cz, 1.1], [x, up + 1, z, 1.1]]); }
    // Pockets of crystal and gold behind thin walls.
    for (let j = 0; j < 4; j++) { const a = a0 + 4 + Math.round((a1 - a0 - 8) * (j / 3)), s = j % 2 ? 3 : -3, cx = ax ? a : w.x0 + s, cz = ax ? w.z0 + s : a; for (let q = 0; q < 5; q++) { const px = cx + (ax ? (q % 3) - 1 : Math.sign(s) * (q > 2 ? 1 : 0)), pz = cz + (ax ? Math.sign(s) * (q > 2 ? 1 : 0) : (q % 3) - 1); l.set(px, y + 1 + (q % 2), pz, j % 4 === 3 ? B.gold_ore : B.crystal_ore); } if (j === 1) l.set(ax ? a : w.x0 - 1, y, ax ? w.z0 - 1 : a, B.gift); }
  });
  // Way out: a hut, a fire, a tree.
  l.pad(58, 52, 6, TOP, B.grass); l.fill(57, TOP - 14, 52, 57, TOP + 3, 53, 0); for (let q = 62; q < TOP; q++) l.set(57, q, 52, B.ladder_px); l.fill(58, 60, 51, 58, TOP - 1, 54, B.stone); l.fill(57, 62, 52, 57, 63, 53, B.dirt);
  l.hut(66, 58, B.wool_red, l.top(66, 58)); l.newYearTree(54, l.top(54, 60), 60); l.ore(B.gold_ore, 40, 5, 6, 60); l.ore(B.crystal_ore, 24, 4, 6, 60); l.dress(16, 0.3, 60);
  // Nobody starts in lava.
  l.fill(28, 7, 47, 34, 7, 49, B.planks_dark);
}
class Mine extends Level {
  private floor = 0; private talk = 3; override readonly deep = true;
  override begin(): void {
    const g = this.g; this.focus.set(58, TOP + 2, 54); this.view = 26; g.world.carryLight(g.miners[0].motor.pos, 13); const w: { wait: number; to: number; speed: number }[] = [{ wait: 26, to: 11, speed: 0.4 }];
    for (let y = 19; y < TOP + 9; y += 8) w.push({ wait: y < 30 ? 9 : 6, to: y, speed: 0.42 + y * 0.002 }); g.tide.warn = 4; g.tide.plan(...w); g.siren(2);
  }
  override update(dt: number): void {
    const g = this.g; if (g.over) return; let up = 0; for (const m of g.miners) up = Math.max(up, m.motor.pos.y); while (this.floor < 4 && up > Y[this.floor + 1] - 0.5) { this.floor++; g.sfx('checkpoint', null, 0.7); }
    if (this.talk > 0 && (this.talk -= dt) <= 0) g.say(g.text('nKuzma'), g.text('l4kuzma'), 'barbarian');
    const w = WAYS[this.floor]; g.goal(this.floor === 4 && up > 60 ? 'l4out' : 'l4up', mid(w.x1, Y[this.floor] + 5, w.z1), { n: g.gems });
    for (const m of g.miners) { const p = m.motor.pos; if (p.y > TOP - 3 && m.motor.grounded && g.world.heightAt(p.x, p.z) <= p.y + 0.6) { this.win(); return; } }
  }
  override drowned(): void { this.lose(this.g.text('l4lost')); }
  override haven(m: { motor: { pos: { y: number } } }): ReturnType<typeof mid> | null { const g = this.g; if (g.respawns > 2) return null; const lv = g.tide.rising ? g.tide.next : g.world.seaLevel; for (let k = 0; k < 5; k++) if (Y[k] > lv + 0.5 && Y[k] < m.motor.pos.y + 13) return mid(WAYS[k].x1, Y[k], WAYS[k].z1); return null; }
  override stars(): [boolean, boolean, boolean] { return [true, this.g.gems >= 10, this.fast() && this.tidy]; }
  override rows(): { label: string; value: string }[] { return [{ label: this.g.text('rowGems'), value: `${this.g.gems} / 10` }]; }
}
export const L4: Spec = { id: 4, name: 'l4', line: 'l4line', seed: 44, dims: { w: 96, h: 96, d: 96 }, look: LOOKS.winter, env: 'snow', sea: 5, par: 150, spawn: [31, 48, 9], yaw: Math.PI / 2, kit: () => [slot(B.cobble), slot(B.ladder_px), slot(B.torch), slot(B.dirt)], build, make: (g) => new Mine(g, L4) };
