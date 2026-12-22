// 2. The dam. Lava is about to come down a dry river bed. Dig through the wall into the ravine, dam the bed below the hole,
// and five wooden houses stay dry. Later a second crack opens right behind the houses.
import { B, SOLID } from '../../../voxel/blocks';
import { slot } from '../items';
import { LOOKS, Land, along, ramp } from '../shape';
import type { Folk } from '../folk';
import { Level, facing, mid, type Spec } from './level';

const RIVER: [number, number][] = [[64, 6], [60, 22], [66, 38], [64, 50], [63, 58], [65, 70], [64, 82]];
const RAVINE: [number, number][] = [[53, 50], [36, 53], [18, 46], [-4, 44]];
const HUTS: [number, number, number][] = [[54, 93, B.wool_red], [74, 93, B.wool_teal], [52, 104, B.wool_yellow], [64, 108, B.wool_orange], [76, 104, B.wool_blue]];
const FLOOR = 13, CRACK = { x: 79, y: 14, z: 86 };
const floor = (z: number): number => (z < 90 ? FLOOR : z < 99 ? FLOOR - 1 : FLOOR - 2);
const bed = (z: number): number => Math.round(ramp(z, 4, 80, 27, FLOOR));

function build(l: Land): void {
  const r = { d: 0, t: 0 }, v = { d: 0, t: 0 };
  l.terrain((x, z) => {
    const n = l.noise.fbm(x * 0.04, z * 0.04, 3), e = Math.hypot((x - 64) / 61, (z - 64) / 61);
    let y = 24 + Math.round(n * 3) * 2; y = Math.max(y, 41 - Math.hypot(x - 64, (z + 2) * 1.2) * 0.55 + n * 3); y = Math.min(y, 40); if (z > 70) y = Math.min(y, ramp(z, 70, 84, 24, 19) + n * 3);
    along(RIVER, x, z, r); if (z < 62) y = Math.max(y, bed(z) + 5 + n * 3); if (z < 86) y = Math.min(y, bed(z) + Math.max(0, r.d - 2.9) * 4);
    const q = Math.hypot((x - 64) / 1.1, z - 98); y = Math.min(y, floor(z) + Math.max(0, q - 16) * 1.6); if (z > 112) y = Math.max(y, 16 + n);
    y = y * Math.min(1, (1.03 - e) * 7) + Math.min(0, (0.99 - e) * 20);
    along(RAVINE, x, z, v); if (v.d < 9 && z < 62) y = Math.max(y, Math.min(e < 0.85 ? 22 : 0, 24)); y = Math.min(y, 9 - v.t * 7 + Math.max(0, v.d - 2.8) * 7); return y;
  });
  // The wall that has to go: soft earth with three targets on it.
  l.fill(56, 14, 46, 60, 24, 54, B.dirt); for (let z = 46; z <= 54; z++) for (let x = 56; x <= 60; x++) if (l.top(x, z) > 24) l.fill(x, 24, z, x, 24, z, B.grass);
  const f = bed(50); for (let z = 47; z <= 53; z++) for (let x = 61; x <= 63; x++) l.fill(x, bed(z), z, x, bed(z) + 6, z, 0);
  for (const z of [49, 50, 51]) { l.set(60, f, z, B.target); l.set(60, f + 1, z, B.target); } l.set(60, f + 3, 48, B.lantern); l.set(60, f + 3, 52, B.lantern);
  // Bed of gravel, steps to the top of the east bank, the look-out.
  l.path([[64, 24, bed(24)], [66, 38, bed(38)], [64, 50, bed(50)], [63, 58, bed(58)], [65, 70, bed(70)], [64, 84, FLOOR]], 4.4, [B.gravel, B.stone, B.gravel, B.cobble]);
  l.path([[66, 62, bed(62)], [74, 62, 20], [77, 54, 24]], 2.8, [B.planks, B.cobble]); l.pad(78, 51, 4, 24, B.planks); l.garland(74, 28, 48, 82, 28, 54); l.fill(74, 24, 48, 74, 28, 48, B.log); l.fill(82, 24, 54, 82, 28, 54, B.log);
  // The village.
  l.path([[64, 82, FLOOR], [64, 89, FLOOR], [64, 90, FLOOR - 1], [64, 98, FLOOR - 1], [64, 99, FLOOR - 2], [64, 103, FLOOR - 2]], 3.4, [B.gravel, B.cobble]); l.path([[54, 98, FLOOR - 1], [74, 98, FLOOR - 1]], 2, [B.gravel, B.cobble]);
  for (const [x, z, c] of HUTS) l.hut(x, z, c, floor(z)); l.newYearTree(64, floor(100), 100);
  l.garland(54, 18, 84, 74, 18, 84); l.fill(54, FLOOR, 84, 54, 18, 84, B.log); l.fill(74, FLOOR, 84, 74, 18, 84, B.log);
  // Where the second crack will be: a hole one block wide in a dark rock. One block closes it.
  l.ball(CRACK.x + 3.4, 15, CRACK.z, 3, B.basalt, 0.3); for (let x = CRACK.x - 2; x < CRACK.x; x++) l.fill(x, FLOOR, CRACK.z - 1, x, FLOOR + 5, CRACK.z + 1, 0); l.fill(CRACK.x, 13, CRACK.z - 1, CRACK.x + 4, 16, CRACK.z + 1, B.basalt); l.fill(CRACK.x, CRACK.y, CRACK.z, CRACK.x + 3, CRACK.y, CRACK.z, 0); l.mark(CRACK.x, CRACK.z, 5);
  l.set(66, bed(40) + 0, 41, 0); l.set(70, floor(100), 101, B.gift); l.set(80, 24, 51, B.gift);
  l.dress(46, 0.32, 12); l.ore(B.gold_ore, 20, 5, 9, 26); l.ore(B.crystal_ore, 10, 4, 6, 22);
}

class Dam extends Level {
  private cells: Int32Array[] = []; private left = 5; private phase: 'dig' | 'flow' = 'dig'; private t = 0; private look = 0; private open = false; private dam = false; private second = false; private yana!: Folk; private plugged = false; private dry = true;
  override begin(): void {
    const g = this.g, w = g.world; w.simRate = 20; this.focus.set(64, FLOOR + 3, 97); this.view = 36;
    for (const [x, z] of HUTS) { const c: number[] = []; for (let y = floor(z); y < floor(z) + 8; y++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (SOLID[w.get(x + dx, y, z + dz)]) c.push(w.grid.index(x + dx, y, z + dz)); this.cells.push(Int32Array.from(c)); }
    this.yana = g.addFolk({ hero: 'engineer', name: 'nYana', at: mid(66, bed(56), 56), yaw: Math.PI, home: mid(78, 24, 51), hello: 'l2yana' }); g.addFolk({ hero: 'barbarian', name: 'nKuzma', at: mid(62, floor(94), 94), yaw: Math.PI }); g.addFolk({ hero: 'mage', name: 'nMira', at: mid(67, floor(95), 95), yaw: Math.PI, scale: 0.68 });
    g.clock = { key: 'l2soon', left: 62 }; g.goal('l2dig', mid(60, bed(50), 50)); this.yana.say('l2yana', true);
  }
  override update(dt: number): void {
    const g = this.g, w = g.world, c = g.clock; if (g.over) return; if (c) c.left -= dt; this.t += dt;
    if ((this.look -= dt) <= 0) { this.look = 0.3; this.survey(); }
    if (this.phase === 'dig') {
      if (c && c.left < 9 && c.left + dt >= 9) { g.siren(3); g.ctx.ui.banner(g.text('tideSoon'), { sub: g.text('l2river'), tone: 'lava', seconds: 2.4 }); if (this.yana.state === 'wait') this.yana.goTo(this.yana.home); }
      if (c && c.left <= 0) { this.phase = 'flow'; this.t = 0; for (let k = 0; k < 10; k++) w.pour(60 + (k % 5), bed(26) + 1, 26 + (k >> 1) % 2, 7, 240); g.sfx('giant_slam', null, 0.7, 0.7); g.ctx.engine.shake(0.6); c.key = 'l2hold'; c.left = 74; }
    } else {
      if (!this.second && this.t > 17) { this.second = true; w.pour(CRACK.x + 3, CRACK.y, CRACK.z, 3.4, 170); g.sfx('explosion', mid(CRACK.x, CRACK.y, CRACK.z), 0.8, 0.7); g.ctx.fx.burst('lava_splash', mid(CRACK.x, CRACK.y, CRACK.z)); g.ctx.ui.banner(g.text('l2crack'), { tone: 'lava', seconds: 2.2 }); g.goal('l2plug', mid(CRACK.x, CRACK.y, CRACK.z)); }
      if (this.second && !this.plugged && this.shut()) { this.plugged = true; g.sfx('checkpoint', null, 0.8); g.ctx.ui.toast(g.text('l2plugged'), { icon: 'check', tone: 'good' }); }
      if (!this.second || this.plugged) g.goal('l2watch', this.open && this.dam ? null : mid(63, bed(56), 56), { n: this.left });
      if (this.left < 3) { this.lose(g.text('l2lost')); return; } if (c && (c.left <= 0 || (this.plugged && this.t > 40 && this.dry))) this.win();
    }
  }
  private shut(): boolean { for (let x = CRACK.x - 1; x < CRACK.x + 4; x++) if (this.g.world.isSolid(x, CRACK.y, CRACK.z)) return true; return false; }
  /** Is there a hole into the ravine, is the bed closed below it, how many houses stand? */
  private survey(): void {
    const g = this.g, w = g.world, b = w.grid.blocks; let n = 0; for (const c of this.cells) { let k = 0; for (let i = 0; i < c.length; i++) if (SOLID[b[c[i]]]) k++; if (k > c.length * 0.72) n++; }
    if (n < this.left) { g.sfx('ko', null, 0.7); g.ctx.ui.toast(g.text('l2burnt'), { icon: 'lava', tone: 'bad' }); } this.left = n;
    if (!this.open) { for (let z = 46; z <= 54 && !this.open; z++) { let free = true; for (let x = 56; x <= 61 && free; x++) { free = false; for (let y = bed(50) - 1; y <= bed(50) + 1; y++) if (!w.isSolid(x, y, z)) free = true; } if (free) this.open = true; } if (this.open && this.phase === 'dig') { g.sfx('checkpoint', null, 0.8); g.goal('l2dam', mid(63, bed(56), 56)); } }
    this.dry = true; for (let z = 68; z <= 70; z++) for (let x = 58; x <= 72; x++) if (w.lavaAt(x, bed(z), z)) this.dry = false;
    if (!this.dam) { for (let z = 52; z <= 78 && !this.dam; z++) { let shut = true; const y = bed(z); for (let x = 56; x <= 72 && shut; x++) if (!w.isSolid(x, y, z) || !w.isSolid(x, y + 1, z)) shut = false; if (shut) this.dam = true; } }
    if (this.phase === 'dig' && this.open && this.dam && g.goalKey !== 'l2ready') { g.goal('l2ready', mid(78, 24, 51)); g.sfx('checkpoint', null, 0.8); if (g.clock) g.clock.left = Math.min(g.clock.left, 14); }
  }
  override haven(): ReturnType<typeof mid> { return mid(78, 24, 51); }
  override stars(): [boolean, boolean, boolean] { return [true, this.left === 5, this.g.miners.every((m) => m.burns === 0)]; }
  override rows(): { label: string; value: string }[] { return [{ label: this.g.text('rowHouses'), value: `${this.left} / 5` }]; }
}
export const L2: Spec = { id: 2, name: 'l2', line: 'l2line', seed: 22, dims: { w: 128, h: 64, d: 128 }, look: LOOKS.cherry, env: 'sunset', sea: 4, par: 130, spawn: [64, 53], yaw: facing(64, 53, 60, 50), kit: () => [slot(B.cobble), slot(B.dirt), slot(B.planks), slot(B.sponge, 6), slot(B.ladder_px)], build, make: (g) => new Dam(g, L2) };
