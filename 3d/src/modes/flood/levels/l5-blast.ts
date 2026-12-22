// 5. The blaster. A lava lake fills up above the castle. TNT in the old gallery tears the wall open and the lake runs off
// into the gorge. Badly placed TNT opens the other wall.
import { B, SOLID } from '../../../voxel/blocks';
import { BOOM, slot } from '../items';
import { LOOKS, Land, along } from '../shape';
import type { Folk } from '../folk';
import { Level, facing, mid, type Spec } from './level';

const LAKE = { x: 68, z: 40, r: 14, y: 25, top: 32 }, YARD = { x: 68, z: 92, y: 14 }, GORGE: [number, number][] = [[41, 40], [36, 56], [22, 66], [-4, 70]];
function build(l: Land): void {
  const v = { d: 0, t: 0 };
  l.terrain((x, z) => {
    const n = l.noise.fbm(x * 0.045, z * 0.045, 3), e = Math.hypot((x - 64) / 61, (z - 64) / 61), q = Math.hypot(x - LAKE.x, z - LAKE.z), c = Math.max(Math.abs(x - YARD.x), Math.abs(z - YARD.z));
    let y = 17 + n * 5; y = Math.max(y, 33 - Math.max(0, q - 22) * 1.5 + n * 2); y = Math.max(y, 46 - Math.hypot(x - 72, z - 4) * 0.7 + n * 3);
    if (q < 23) y = Math.max(y, LAKE.top + 1); y = Math.min(y, LAKE.y + Math.max(0, q - LAKE.r) * 6);
    // The lip on the castle side is the lowest place of the rim.
    if (Math.abs(x - LAKE.x) < 4 && z > LAKE.z && z < 72) y = Math.min(y, Math.max(LAKE.y + Math.max(0, q - LAKE.r) * 6 > LAKE.top ? LAKE.top - 2 : y, 0) - Math.max(0, z - 60) * 1.3);
    if (c < 20) y = Math.min(Math.max(y * 0, YARD.y), YARD.y) + Math.max(0, c - 15) * 0.3;
    y = y * Math.min(1, (1.03 - e) * 7) + Math.min(0, (0.99 - e) * 20); along(GORGE, x, z, v); return Math.min(y, 10 - v.t * 8 + Math.max(0, v.d - 3.5) * 6);
  });
  for (let z = LAKE.z - 18; z <= LAKE.z + 18; z++) for (let x = LAKE.x - 18; x <= LAKE.x + 18; x++) for (let y = LAKE.y; y < LAKE.y + 5; y++) if (!SOLID[l.get(x, y, z)] && Math.hypot(x - LAKE.x, z - LAKE.z) < 17) l.pour(x, y, z);
  // From the ridge down along the gorge to the gallery that ends right behind the lake.
  l.path([[60, 62, 31], [50, 62, 30], [48, 54, 27], [48, 44, 25]], 3, [B.gravel, B.cobble, B.dirt]); l.pad(62, 62, 4, 31, B.planks); l.fill(48, LAKE.y, 38, 50, LAKE.y + 3, 45, 0); l.fill(48, LAKE.y - 1, 38, 50, LAKE.y - 1, 45, B.planks_dark); l.fill(50, LAKE.y, 38, 51, LAKE.y + 2, 42, 0); l.fill(50, LAKE.y - 1, 38, 51, LAKE.y - 1, 42, B.planks_dark);
  for (const z of [38, 40, 42]) l.set(52, LAKE.y, z, B.target); for (const z of [37, 43]) l.fill(51, LAKE.y, z, 51, LAKE.y + 3, z, B.log); l.fill(51, LAKE.y + 3, 38, 51, LAKE.y + 3, 42, B.log); l.set(50, LAKE.y + 3, 40, B.lantern); l.set(48, LAKE.y, 45, B.torch);
  // The castle: a yard with four towers, a gate, a keep and a New Year tree.
  const { x: X, z: Z, y } = YARD; l.path([[X, 72, YARD.y], [X, 78, YARD.y]], 5, [B.gravel, B.cobble]);
  for (let a = -13; a <= 13; a++) for (const [x, z] of [[X + a, Z - 13], [X + a, Z + 13], [X - 13, Z + a], [X + 13, Z + a]]) { l.fill(x, y - 3, z, x, y + 4, z, (a & 3) === 1 ? B.mossy_bricks : B.stone_bricks); if (a & 1) l.set(x, y + 5, z, B.stone_bricks); }
  for (const [a, b] of [[-13, -13], [13, -13], [-13, 13], [13, 13]]) { for (let k = y - 3; k < y + 9; k++) for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) if (Math.max(Math.abs(p), Math.abs(q)) === 2 && Math.abs(p) + Math.abs(q) < 4) l.set(X + a + p, k, Z + b + q, B.stone_bricks); for (let k = 0; k < 4; k++) { const r = 3 - k; for (let q = -r; q <= r; q++) for (let p = -r; p <= r; p++) l.set(X + a + p, y + 9 + k, Z + b + q, B.wool_red); } l.set(X + a, y + 13, Z + b, B.gold_block); }
  l.fill(X - 1, y, Z - 13, X + 1, y + 2, Z - 13, 0); for (let q = -12; q <= 12; q++) for (let p = -12; p <= 12; p++) l.set(X + p, y - 1, Z + q, (p + q) % 5 === 0 ? B.cobble : B.stone_bricks);
  l.fill(X - 5, y, Z + 3, X + 5, y + 7, Z + 11, B.plaster); l.fill(X - 4, y, Z + 4, X + 4, y + 6, Z + 10, 0); l.fill(X, y, Z + 3, X, y + 2, Z + 3, 0); for (let k = 0; k < 5; k++) l.fill(X - 6 + k, y + 8 + k, Z + 2, X + 6 - k, y + 8 + k, Z + 12, B.roof); for (const p of [-3, 3]) { l.fill(X + p, y + 2, Z + 3, X + p, y + 3, Z + 3, B.glass); l.set(X + p, y + 5, Z + 3, B.lantern); }
  l.newYearTree(X - 7, y, Z - 5); l.fill(X + 6, y, Z - 6, X + 9, y, Z - 3, B.gold_block); l.garland(X - 11, y + 5, Z - 11, X + 11, y + 5, Z - 11); l.mark(X, Z, 21);
  l.fill(57, 31, 63, 57, 31, 64, B.tnt); l.set(65, 31, 63, B.gift); l.dress(44, 0.3, 12); l.ore(B.gold_ore, 26, 5, 8, 26);
}
class Blast extends Level {
  private full = 1; private lake = 1; private look = 0; private yard = 0; private walls = 0; private n0 = 0; private boom = 0; private since = 0; private king!: Folk; private hint = 0; private dead = 0; private fed = true;
  private count(): number { const { x: X, z: Z, y } = YARD, b = this.g.world.grid; let n = 0; for (let k = y; k < y + 14; k++) for (let z = Z - 16; z <= Z + 16; z++) for (let x = X - 16; x <= X + 16; x++) if (SOLID[b.get(x, k, z)]) n++; return n; }
  private volume(): number { const w = this.g.world, L = w.lava, G = w.grid; let s = 0; for (let y = LAKE.y - 4; y < LAKE.top + 3; y++) for (let z = LAKE.z - 18; z <= LAKE.z + 18; z++) for (let x = LAKE.x - 17; x <= LAKE.x + 18; x++) s += L[G.index(x, y, z)]; return s / 240; }
  override begin(): void {
    const g = this.g; g.world.simRate = 20; this.focus.set(YARD.x, YARD.y + 7, YARD.z); this.view = 40; this.n0 = this.count(); this.full = this.volume(); for (const [x, z] of [[72, 29], [66, 28], [76, 32]]) g.world.pour(x, LAKE.y + 6, z, 7);
    this.king = g.addFolk({ hero: 'knight', name: 'nKing', at: mid(64, 31, 60), yaw: -Math.PI / 2, scale: 1.05 }); this.king.say('l5king', true); g.addFolk({ hero: 'mage', name: 'nMira', at: mid(YARD.x + 2, YARD.y, YARD.z - 4), yaw: Math.PI, scale: 0.7 }); g.addFolk({ hero: 'ranger', name: 'nTikhon', at: mid(YARD.x - 2, YARD.y, YARD.z - 2), yaw: Math.PI });
    g.goal('l5place', mid(51, LAKE.y, 40)); g.clock = { key: 'l5full', left: 95 }; g.bar = { key: 'l5lake', value: 100, max: 100, icon: 'lava', tone: 'lava' };
    const boom = g.world.on.onExplode; g.world.on.onExplode = (...a) => { this.boom++; this.since = 0; boom?.(...a); };
  }
  override update(dt: number): void {
    const g = this.g, c = g.clock!; if (g.over) return; c.left = Math.max(0, c.left - dt); if (c.left <= 0) g.clock = c;
    if ((this.look -= dt) > 0) return; this.look = 0.5; const w = g.world, v = this.volume(); this.full = Math.max(this.full, v); this.lake = v / this.full; if (this.boom && this.fed && this.runs()) { this.fed = false; w.stopSources(); w.simRate = 30; g.siren(1); } if (g.bar) g.bar.value = Math.min(100, Math.max(0, Math.round((this.lake - 0.74) / 0.0026)));
    let hot = 0; for (let z = YARD.z - 12; z <= YARD.z + 12; z++) for (let x = YARD.x - 12; x <= YARD.x + 12; x++) if (w.lavaAt(x, YARD.y, z)) hot++; this.yard = Math.max(this.yard, hot); if (hot > 4 && this.hint === 0) { this.hint = 1; this.king.say('l5hot', true); g.siren(2); }
    let tnt = false; for (let y = LAKE.y - 2; y < LAKE.y + 8 && !tnt; y++) for (let z = 30; z <= 52 && !tnt; z++) for (let x = 42; x <= 56; x++) if (w.get(x, y, z) === B.tnt) { tnt = true; break; }
    if (!this.fed) g.goal('l5drain', this.lake < 0.97 ? null : mid(52, LAKE.y + 1, 40)); else if (tnt) g.goal('l5fire', mid(52, LAKE.y + 1, 40)); else if (this.boom && (this.since += 0.5) < 5) g.goal('l5drain', null); else g.goal(this.boom ? 'l5more' : 'l5place', mid(51, LAKE.y, 40));
    if (this.lake < 0.74) { this.dead += 0.5; if (this.dead > 1) { this.walls = this.count() / this.n0; this.win(); } } else if (hot > 40) this.lose(g.text('l5lost'));
  }
  /** Lava has found the way into the gorge: the springs above dry up. */
  private runs(): boolean { const w = this.g.world; for (let z = 34; z <= 48; z++) for (let y = 12; y < LAKE.y; y++) for (let x = 40; x <= 47; x++) if (w.lavaAt(x, y, z)) return true; return false; }
  private used(): number { let n = 0; for (const m of this.g.miners) n += 12 - Math.min(12, m.slots.find((q) => q.id === B.tnt)?.n ?? 0); return n; }
  override haven(): ReturnType<typeof mid> { return mid(62, 31, 62); }
  override stars(): [boolean, boolean, boolean] { return [true, this.walls > 0.985 && this.yard < 5, this.used() <= 6]; }
  override rows(): { label: string; value: string }[] { return [{ label: this.g.text('rowTnt'), value: String(this.used()) }]; }
}
export const L5: Spec = { id: 5, name: 'l5', line: 'l5line', seed: 55, dims: { w: 128, h: 64, d: 128 }, look: LOOKS.meadow, env: 'volcano', sea: 4, par: 90, spawn: [59, 62], yaw: facing(59, 62, 48, 52), kit: () => [slot(B.tnt, 12), slot(BOOM), slot(B.cobble), slot(B.planks), slot(B.ladder_px)], build, make: (g) => new Blast(g, L5) };
