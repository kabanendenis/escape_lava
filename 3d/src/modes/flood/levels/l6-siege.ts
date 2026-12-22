// 6. The siege. New Year's night: skeletons want the presents under the tree. Walls, lava ditches and a good weapon help;
// between the attacks the tide takes the low ground.
import { B } from '../../../voxel/blocks';
import { ICE, LAVA, slot } from '../items';
import { LOOKS, Land } from '../shape';
import { Level, mid, type Spec } from './level';

const C = 48, Y = 16, GIFTS: [number, number][] = [[-2, 1], [2, 1], [-1, -2], [1, -2], [-2, -1], [2, -1]];
const CAMPS: [number, number][] = [[48, 12], [48, 84], [12, 48], [84, 48]];
/** `n` at the middle difficulty: one skeleton fewer or more for each step. */
const WAVES = [{ n: 3, hp: 18, speed: 5, camps: 2 }, { n: 5, hp: 20, speed: 5.4, camps: 4 }, { n: 7, hp: 22, speed: 5.6, camps: 2 }];

function build(l: Land): void {
  l.terrain((x, z) => {
    const n = l.noise.fbm(x * 0.06, z * 0.06, 3), dx = x - C, dz = z - C, q = Math.max(Math.abs(dx), Math.abs(dz)), e = Math.hypot(dx, dz) / 46; let y = 12 + n * 2; y = Math.max(y, Y - Math.max(0, q - 14) * 0.6);
    if (Math.abs(dx) < 4) y = Math.max(y, 15); for (const [a, b] of CAMPS) y = Math.max(y, 17 - Math.max(0, Math.hypot(x - a, z - b) - 5) * 0.9); if (q < 13) y = Y; return y * Math.min(1, (1.04 - e) * 8) + Math.min(0, (1 - e) * 20);
  });
  l.path([[48, 12, 17], [48, 35, Y]], 3, [B.gravel, B.cobble]); l.path([[48, 84, 17], [48, 61, Y]], 3, [B.gravel, B.cobble]);
  // A fort that has seen better days: corners stand, the walls have gaps.
  for (let a = -10; a <= 10; a++) for (const [x, z] of [[C + a, C - 10], [C + a, C + 10], [C - 10, C + a], [C + 10, C + a]]) { const k = Math.abs(a) > 7 ? 5 : Math.abs(a) < 2 ? 0 : 1 + ((a * 13 + x * 7 + z * 3) & 1); if (k) l.fill(x, Y, z, x, Y + k - 1, z, (a + x) % 4 ? B.stone_bricks : B.mossy_bricks); }
  for (let q = -9; q <= 9; q++) for (let p = -9; p <= 9; p++) l.set(C + p, Y - 1, C + q, (p * 3 + q) % 7 === 0 ? B.cobble : B.snowy_dirt);
  for (const [a, b] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) { l.fill(C + a, Y + 5, C + b, C + a, Y + 6, C + b, B.stone_bricks); l.set(C + a, Y + 7, C + b, B.lantern); }
  l.newYearTree(C, Y, C); for (const [a, b] of GIFTS) l.set(C + a, Y, C + b, B.gift); l.garland(C - 10, Y + 8, C - 10, C + 10, Y + 8, C - 10); l.garland(C - 10, Y + 8, C + 10, C + 10, Y + 8, C + 10);
  for (const [a, b] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) l.set(C + a, Y, C + b, B.torch); l.mark(C, C, 13); for (const [a, b] of CAMPS) { l.set(a + 2, l.top(a + 2, b), b, B.torch); l.set(a - 2, l.top(a - 2, b), b, B.torch); l.mark(a, b, 4); }
  l.hut(30, 34, B.wool_blue); l.hut(68, 64, B.wool_yellow); l.dress(40, 0.3, 12);
}
class Siege extends Level {
  private wave = 0; private calm = 34; private alive = 0; private queue = 0; private spawnT = 0; private kos = 0; private t = 0; private carried = new Set<number>(); private lookT = 0;
  override begin(): void {
    const g = this.g; this.focus.set(C, Y + 4, C); this.view = 26; g.addRaiders(9); g.keep.push([C - 3, Y, C - 3, C + 3, Y + 12, C + 3]); g.clock = { key: 'l6calm', left: this.calm }; this.gaps(); g.bar = { key: 'l6gifts', value: 6, max: 6, icon: 'gift' }; this.lamp = 0.7;
    g.addFolk({ hero: 'mage', name: 'nMira', at: mid(C + 4, Y, C + 4), scale: 0.7 }); g.say(g.text('nMira'), g.text('l6mira'), 'mage');
    g.onRaid = (r) => { for (const [a, b] of GIFTS) if (g.world.get(C + a, Y, C + b) === B.gift && Math.hypot(r.motor.pos.x - C - a - 0.5, r.motor.pos.z - C - b - 0.5) < 3.6) { g.world.set(C + a, Y, C + b, 0); this.carried.add(r.index); g.sfx('ui_denied', r.motor.pos); g.say(g.text('nMira'), g.text('l6stolen'), 'mage'); this.show(); return true; } return false; };
    g.onEscape = (r) => { this.carried.delete(r.index); this.show(); };
  }
  /** The marker hangs over the nearest hole in the wall that is still open. */
  private gaps(): void {
    const g = this.g, w = g.world, m = g.miners[0].motor.pos; let best = -1, d = Infinity; this.lookT = 0.4;
    for (let k = 0; k < 4; k++) { const x = C + (k === 2 ? -10 : k === 3 ? 10 : 0), z = C + (k === 0 ? 10 : k === 1 ? -10 : 0); let open = false; for (let a = -1; a <= 1; a++) { const X = k < 2 ? x + a : x, Z = k < 2 ? z : z + a; if (!w.isSolid(X, Y, Z) || !w.isSolid(X, Y + 1, Z)) open = true; } const e = Math.hypot(m.x - x, m.z - z); if (open && e < d) { d = e; best = k; } }
    g.goal('l6build', best < 0 ? null : mid(C + (best === 2 ? -10 : best === 3 ? 10 : 0), Y + 1, C + (best === 0 ? 10 : best === 1 ? -10 : 0)));
  }
  private left(): number { let n = this.carried.size; for (const [a, b] of GIFTS) if (this.g.world.get(C + a, Y, C + b) === B.gift) n++; return n; }
  private show(): void { if (this.g.bar) this.g.bar.value = this.left(); this.g.hudDirty = true; }
  override update(dt: number): void {
    const g = this.g, w = g.world; if (g.over) return; this.t += dt;
    // A present falls out of the hands of whoever is knocked out, and flies back under the tree.
    for (const r of g.raiders) if (r.loot && !r.fighter.alive && this.carried.has(r.index)) { this.carried.delete(r.index); r.loot = false; for (const [a, b] of GIFTS) if (w.get(C + a, Y, C + b) !== B.gift) { w.set(C + a, Y, C + b, B.gift); g.ctx.fx.burst('confetti', mid(C + a, Y + 1, C + b)); break; } g.ctx.ui.toast(g.text('l6back'), { icon: 'gift', tone: 'good' }); this.show(); }
    let n = 0; for (const r of g.raiders) if (r.active) n++; if (n < this.alive) this.kos += this.alive - n; this.alive = n;
    if (this.left() === 0) { this.lose(g.text('l6lost')); return; }
    if (this.queue > 0 && (this.spawnT -= dt) <= 0) {
      const v = WAVES[this.wave], r = g.raiders.find((q) => !q.active); this.spawnT = 1.5; if (r) { const [x, z] = CAMPS[this.queue % v.camps], X = x + (this.queue % 3) - 1; r.spawn(mid(X, w.heightAt(X, z), z), mid(C + GIFTS[this.queue % 6][0], Y, C + GIFTS[this.queue % 6][1]), v.hp, v.speed); this.queue--; this.alive++; }
    }
    if (this.calm > 0) {
      this.calm -= dt; if (g.clock) g.clock.left = this.calm; if ((this.lookT -= dt) <= 0) this.gaps();
      if (this.calm <= 0) { const v = WAVES[this.wave]; this.queue = v.n + g.difficulty - 3; this.spawnT = 0; this.t = 0; g.clock = null; g.siren(2); g.sfx('giant_roar', null, 0.5, 1.5); g.ctx.ui.banner(g.text('l6wave', { n: this.wave + 1 }), { tone: 'ice', seconds: 2 }); g.goal('l6fight', mid(C, Y + 2, C)); }
    } else if (this.queue === 0 && (n === 0 || this.t > 75)) {
      if (++this.wave >= WAVES.length) { this.win(); return; } this.calm = 20; g.clock = { key: 'l6calm', left: 20 }; this.gaps(); g.sfx('checkpoint', null, 0.8); for (const m of g.miners) { m.heal(); m.give(LAVA, 1); m.give(ICE, 2); }
      g.tide.plan({ wait: 10, to: this.wave === 1 ? 11.6 : 13.6, speed: 0.4 });
    }
  }
  override haven(): ReturnType<typeof mid> { return mid(C, Y, C + 6); }
  override stars(): [boolean, boolean, boolean] { return [true, this.left() >= 5, this.g.miners.every((m) => m.falls === 0)]; }
  override rows(): { label: string; value: string }[] { return [{ label: this.g.text('rowGifts'), value: `${this.left()} / 6` }, { label: this.g.text('rowFoes'), value: String(this.kos) }]; }
}
export const L6: Spec = { id: 6, name: 'l6', line: 'l6line', seed: 66, dims: { w: 96, h: 64, d: 96 }, look: LOOKS.winter, env: 'night', sea: 8, par: 200, spawn: [48, 54], yaw: Math.PI, kit: () => [slot(B.cobble), slot(LAVA, 3), slot(ICE, 3), slot(B.ladder_px), slot(B.torch), slot(B.tnt, 4)], build, make: (g) => new Siege(g, L6) };
