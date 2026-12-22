// 1. The village under the volcano. Dig through the landslide, put a block into the lava, bring three neighbours up to
// the airship before the tide. The first yard teaches digging, placing and "lava obeys walls" in fifteen seconds.
import { B } from '../../../voxel/blocks';
import { slot } from '../items';
import { LOOKS, Land, along, ramp } from '../shape';
import type { Folk } from '../folk';
import { Airship } from '../props';
import { Level, facing, mid, type Spec } from './level';

const ROAD: [number, number, number][] = [[64, 84, 13], [64, 66, 13], [58, 58, 14], [50, 50, 19], [60, 42, 25], [74, 38, 30], [68, 28, 34]];
const RIVER: [number, number][] = [[100, 30], [86, 50], [80, 68], [90, 88], [112, 100]];
const PAD = { x: 66, y: 34, z: 25 };

function build(l: Land): void {
  const r = { d: 0, t: 0 };
  l.terrain((x, z) => {
    const e = Math.hypot((x - 64) / 58, (z - 62) / 58), n = l.noise.fbm(x * 0.035, z * 0.035, 3);
    let y = 13 + Math.round(n * 2.2) * 0.5; y = Math.max(y, ramp(z, 62, 24, 13, 34) + n * 5 * (z < 60 ? 1 : 0)); if (z < 34 && Math.abs(x - 64) < 20) y = Math.min(y, 35);
    // The yard at the start and the gorge that leads out of it.
    if (z > 80) { const wall = Math.min(Math.hypot(x - 64, (z - 104) * 1.1) - 9, Math.max(Math.abs(x - 64) - 3.4, 82 - z)); y = 13 + Math.max(0, Math.min(9, wall * 2.4)) * Math.min(1, (z - 80) / 3) + (wall > 1 ? n * 5 : 0); }
    along(RIVER, x, z, r); if (r.d < 7) y = Math.min(y, 5 + Math.max(0, r.d - 2.6) * 2.6);
    return y * Math.min(1, (1.02 - e) * 5.5) + Math.min(0, (0.98 - e) * 18);
  });
  // Yard floor and the landslide.
  for (let z = 78; z < 114; z++) for (let x = 50; x < 78; x++) if (l.top(x, z) <= 15 && l.top(x, z) >= 11) l.path([[x, z, 13], [x, z, 13]], 0.5, [z < 96 ? B.gravel : B.grass, B.grass]);
  l.fill(60, 13, 95, 68, 16, 96, B.dirt); l.set(62, 17, 95, B.dirt); l.set(66, 17, 96, B.gravel); l.fill(59, 13, 97, 60, 13, 98, B.dirt); l.set(67, 13, 97, B.dirt);
  // A gutter across the gorge: lava runs from left to right and falls into the cellar of the world.
  l.fill(56, 11, 89, 73, 12, 90, 0); l.fill(56, 10, 89, 73, 10, 90, B.basalt); l.tunnel([[52, 13, 89.5, 1.6], [57, 12, 89.5, 1.2]]); l.fill(50, 10, 87, 53, 10, 92, B.basalt); l.fill(73, 3, 89, 75, 12, 90, 0); l.tunnel([[74, 3, 89.5, 1.8], [90, 2.5, 89, 2]]);
  l.path(ROAD.map((p) => [p[0], p[1], p[2]] as const), 3.6, [B.gravel, B.gravel, B.cobble, B.dirt]);
  l.pad(PAD.x, PAD.z, 9, PAD.y, B.stone_bricks); l.pad(PAD.x, PAD.z, 6, PAD.y, B.planks);
  l.house(50, 74, 3); l.house(46, 62, 5); l.hut(72, 58, B.wool_teal); l.stamp('well', 58, l.top(58, 70), 70); l.mark(58, 70, 3);
  l.newYearTree(70, 13, 74); l.garland(55, 17, 78, 70, 18, 74); l.stamp('tower', 90, l.top(96, 62), 62); l.mark(96, 62, 5);
  // Second neighbour: an old cellar. Third: across the river.
  l.pad(42, 81, 6, 13); l.fill(39, 9, 80, 42, 13, 83, 0); l.fill(39, 8, 80, 42, 8, 83, B.cobble); l.set(39, 9, 80, B.lantern); l.mark(40, 81, 3);
  l.pad(94, 72, 4, 14); l.set(96, 14, 74, B.gift); l.set(40, 13, 77, B.gift); l.set(74, 13, 104, B.gift); l.path([[66, 72, 13], [76, 72, 13]], 2.4, [B.gravel, B.dirt]); l.path([[56, 74, 13], [44, 80, 13]], 2.4, [B.gravel, B.dirt]);
  l.dress(34, 0.34, 12); l.ore(B.gold_ore, 26, 5, 9, 26); l.ore(B.crystal_ore, 12, 4, 6, 20);
}

class Village extends Level {
  private step = 0; private folk: Folk[] = []; private ship: Airship | null = null; private told = 0;
  override begin(): void {
    const g = this.g; this.focus.set(PAD.x, PAD.y + 5, PAD.z); this.view = 30; this.ship = new Airship(g.ctx, mid(PAD.x, PAD.y, PAD.z - 4));
    const home = (k: number): { x: number; y: number; z: number } => mid(PAD.x - 3 + k * 3, PAD.y, PAD.z + 2);
    this.folk = [g.addFolk({ hero: 'engineer', name: 'nKuzma', at: mid(64, 13, 86), yaw: 0, home: home(0) }), g.addFolk({ hero: 'mage', name: 'nMira', at: mid(40, 9, 82), home: home(1), hello: 'l1mira', scale: 0.7 }), g.addFolk({ hero: 'ranger', name: 'nTikhon', at: mid(94, 14, 72), yaw: facing(94, 72, 64, 72), home: home(2), hello: 'l1tikhon' })];
    g.world.pour(51, 12, 89, 7); g.world.pour(51, 12, 90, 7);
    g.tide.plan({ wait: 140, to: 15.6, speed: 0.35 }, { wait: 60, to: 24.6, speed: 0.4 }, { wait: 45, to: 36.5, speed: 0.4 });
    g.goal('l1dig', mid(64, 14, 96)); g.onHome = (f) => { g.sfx('win', null, 0.5); f.board(this.ship!); };
  }
  override update(dt: number): void {
    const g = this.g, w = g.world; this.ship?.update(dt); if (g.over) return;
    const lead = g.miners[0].motor.pos, [kuzma] = this.folk;
    if (this.step === 0) { let open = false; for (let x = 60; x <= 68 && !open; x++) for (let y = 13; y < 16; y++) if (!w.isSolid(x, y, 95) && !w.isSolid(x, y + 1, 95) && !w.isSolid(x, y, 96) && !w.isSolid(x, y + 1, 96)) open = true; if (open || lead.z < 94) { this.step = 1; g.goal('l1place', mid(64, 12, 89.5)); kuzma.say('l1afraid', true); } }
    if (this.step === 1) { let dry = false; for (let x = 58; x <= 70 && !dry; x++) if ((w.isSolid(x, 12, 89) || w.isSolid(x, 11, 89)) && (w.isSolid(x, 12, 90) || w.isSolid(x, 11, 90)) && !w.lavaAt(x, 12, 89) && !w.lavaAt(x, 12, 90)) dry = true; if (dry || (lead.z < 88 && kuzma.state !== 'wait' && kuzma.motor.pos.z < 87)) { this.step = 2; if (dry) { if (kuzma.state === 'wait') kuzma.o.hello = 'l1kuzma'; else kuzma.say('l1kuzma', true); g.sfx('checkpoint', null, 0.8); g.ctx.ui.toast(this.g.text('l1stopped'), { icon: 'check', tone: 'good' }); } } }
    // Whoever is close enough to talk to comes along.
    for (const f of this.folk) if (f.state === 'wait') for (const m of g.miners) if (f.motor.pos.distanceTo(m.motor.pos) < 6.5 && (f !== kuzma || this.step >= 2 || (this.step === 1 && lead.z < 88))) { f.follow(m); if (this.step < 3 && f !== kuzma) this.step = 3; }
    for (const f of this.folk) if (f.state === 'follow' && Math.hypot(f.motor.pos.x - PAD.x, f.motor.pos.z - PAD.z) < 9 && f.motor.pos.y > PAD.y - 2) f.goTo(f.home);
    const wait = this.folk.filter((f) => f.state === 'wait'), away = this.folk.filter((f) => f.state === 'follow' || f.state === 'go'), home = this.folk.filter((f) => f.saved), lost = this.folk.filter((f) => f.state === 'lost');
    const pit = this.folk[1], inPit = pit.state === 'follow' && pit.motor.pos.y < 12.5, told = wait.length * 10 + away.length + (inPit ? 100 : 0); // she has been found, and still needs her steps
    if (this.step >= 2 && this.told !== told) { this.told = told; const n = inPit ? pit : wait.sort((a, b) => a.motor.pos.distanceToSquared(lead) - b.motor.pos.distanceToSquared(lead))[0]; if (n) g.goal(n.o.name === 'nMira' ? 'l1pit' : n.o.name === 'nTikhon' ? 'l1bridge' : 'l1fetch', n.motor.pos); else g.goal('l1up', mid(PAD.x, PAD.y + 1, PAD.z)); }
    if (lost.length === 3) this.lose(g.text('l1lost'));
    if (!wait.length && !away.length && home.length && g.miners.some((m) => m.motor.pos.distanceTo(mid(PAD.x, PAD.y, PAD.z)) < 12)) this.win();
    if (w.seaLevel > PAD.y + 0.8) { if (home.length) this.win(); else this.lose(); }
  }
  override haven(): ReturnType<typeof mid> | null { return this.g.world.seaLevel < PAD.y ? mid(PAD.x, PAD.y, PAD.z + 4) : null; }
  override stars(): [boolean, boolean, boolean] { return [true, this.folk.every((f) => f.saved), this.fast() && this.tidy]; }
  override rows(): { label: string; value: string }[] { return [{ label: this.g.text('rowSaved'), value: `${this.folk.filter((f) => f.saved).length} / 3` }]; }
  override draw(dt: number): void { this.ship?.draw(dt, !!this.g.over?.won); }
  override dispose(): void { this.ship?.dispose(); }
}
export const L1: Spec = { id: 1, name: 'l1', line: 'l1line', seed: 11, dims: { w: 128, h: 64, d: 128 }, look: LOOKS.meadow, env: 'islandDay', sea: 8, par: 170, spawn: [64, 106], yaw: Math.PI, kit: () => [slot(B.dirt), slot(B.cobble), slot(B.planks), slot(B.ladder_px), slot(B.torch)], build, make: (g) => new Village(g, L1) };
