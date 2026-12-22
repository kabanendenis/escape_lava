// 3. Ice bombs. A lava sea with a few islands: a bomb turns lava into black stone one can walk on, until the tide takes it.
import * as THREE from 'three';
import { B } from '../../../voxel/blocks';
import { ICE, slot } from '../items';
import { LOOKS, Land } from '../shape';
import type { Folk } from '../folk';
import type { Miner } from '../miner';
import { Level, facing, mid, type Spec } from './level';

const START = [64, 108, 10, 15], A = [34, 86, 8.5, 16], BB = [95, 83, 9, 16], C = [62, 55, 8.5, 17], END = [64, 20, 13, 21], ROCKS = [[50, 97, 3, 12], [79, 95, 3, 12], [47, 70, 3, 13], [80, 68, 3.4, 13], [63, 38, 3, 13]];
const SHRINE = { x: 64, y: 21, z: 18 };

function build(l: Land): void {
  l.terrain((x, z) => {
    const n = l.noise.fbm(x * 0.07, z * 0.07, 3); let y = 3 + n * 2; for (const [cx, cz, r, h] of [START, A, BB, C, END, ...ROCKS]) { const d = Math.hypot(x - cx, z - cz) + n * 3; y = Math.max(y, Math.min(h + Math.max(0, n * 2), h - (d - r) * (r > 5 ? 1.7 : 3))); }
    return y;
  });
  for (const [x, z] of ROCKS) l.mark(x, z, 5); l.pad(START[0], START[1], 4, 15); l.pad(A[0], A[1], 3, 16, B.stone_bricks); l.pad(BB[0], BB[1], 4, 16, B.stone_bricks); l.pad(C[0], C[1], 3, 17, B.stone_bricks); l.pad(SHRINE.x, SHRINE.z, 7, SHRINE.y, B.stone_bricks);
  l.stamp('shrine', SHRINE.x, SHRINE.y, SHRINE.z - 1); for (const [a, b] of [[-6, 4], [6, 4], [-6, -5], [6, -5]]) { l.fill(SHRINE.x + a, SHRINE.y, SHRINE.z + b, SHRINE.x + a, SHRINE.y + 4, SHRINE.z + b, B.stone_bricks); l.set(SHRINE.x + a, SHRINE.y + 5, SHRINE.z + b, B.lantern); } l.garland(58, 26, 22, 70, 26, 22);
  l.newYearTree(START[0] - 6, l.top(START[0] - 6, START[1] + 2), START[1] + 2); l.stamp('ruins', BB[0] + 1, 16, BB[1] - 5); l.stamp('arch', C[0], 17, C[1] - 5);
  for (const [x, z] of [[A[0], A[1]], [BB[0], BB[1]], [C[0], C[1]]]) for (const [a, b] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) l.set(x + a, l.top(x + a, z + b), z + b, B.torch);
  l.set(67, l.top(67, 109), 109, B.gift); l.set(60, l.top(60, 57), 57, B.gift); l.dress(26, 0.3, 12);
}
class Ice extends Level {
  private got = 0; private foma!: Folk; private grow = 0; private here = 0; private told = false;
  override begin(): void {
    const g = this.g; this.focus.set(SHRINE.x, SHRINE.y + 2, SHRINE.z); this.view = 30;
    for (const [x, , z] of [[A[0], 0, A[1]], [BB[0], 0, BB[1]], [C[0], 0, C[1]]]) g.gemsAt.push({ p: new THREE.Vector3(x + 0.5, g.world.heightAt(x, z) + 1.5, z + 0.5), on: true, kind: 'crystal' });
    g.onPick = () => { this.got++; g.coins += 6; this.aim(); if (this.got === 3) g.ctx.ui.banner(g.text('l3all'), { tone: 'ice', seconds: 2 }); };
    this.foma = g.addFolk({ hero: 'druid', name: 'nFoma', at: mid(BB[0] + 2, 16, BB[1] + 2), home: mid(SHRINE.x + 3, SHRINE.y, SHRINE.z + 3), hello: 'l3foma' });
    g.tide.plan({ wait: 62, to: 11.4, speed: 0.12 }, { wait: 40, to: 12.8, speed: 0.12 }, { wait: 40, to: 14.2, speed: 0.12 }, { wait: 34, to: 15.8, speed: 0.12 }, { wait: 30, to: 17.8, speed: 0.15 }, { wait: 26, to: 20.6, speed: 0.2 }, { wait: 18, to: 24, speed: 0.3 }); this.aim();
  }
  private aim(): void { const g = this.g, m = g.miners[0].motor.pos; let k = -1, d = Infinity; g.gemsAt.forEach((q, i) => { const e = q.p.distanceTo(m); if (q.on && e < d) { d = e; k = i; } }); if (k >= 0) g.goal(this.got ? 'l3next' : 'l3throw', g.gemsAt[k].p, { n: this.got }); else g.goal('l3end', mid(SHRINE.x, SHRINE.y, SHRINE.z + 3)); }
  override update(dt: number): void {
    const g = this.g; if (g.over) return;
    if ((this.grow += dt) > 1.7) { this.grow = 0; for (const m of g.miners) { const q = m.slots.find((e) => e.id === ICE); if (q && q.n < 12) { q.n++; g.hudDirty = true; } } }
    const f = this.foma; if (f.state === 'wait') for (const m of g.miners) if (f.motor.pos.distanceTo(m.motor.pos) < 6) f.follow(m);
    if (f.state === 'follow' && f.motor.pos.y > SHRINE.y - 2 && Math.hypot(f.motor.pos.x - SHRINE.x, f.motor.pos.z - SHRINE.z) < 11) f.goTo(f.home);
    const near = g.miners.some((m) => m.motor.pos.y > SHRINE.y - 1 && Math.hypot(m.motor.pos.x - SHRINE.x, m.motor.pos.z - SHRINE.z) < 7);
    if (near && this.got < 3 && !this.told) { this.told = true; g.ctx.ui.toast(g.text('l3early', { n: 3 - this.got }), { icon: 'crystal', tone: 'info' }); }
    // Standing at the shrine ends the level; Foma may still be on the way, so it takes a moment.
    if (near) { this.here += dt; if (this.here > (f.state === 'follow' || f.state === 'go' ? 14 : this.got < 3 ? 7 : 1.2)) this.win(); } else this.here = 0;
    if (g.world.seaLevel > SHRINE.y + 1.5) this.lose();
  }
  override haven(m: Miner): THREE.Vector3 | null { const w = this.g.world; let b: number[] | null = null, d = Infinity; for (const i of [START, A, BB, C]) { const e = Math.hypot(i[0] - m.motor.pos.x, i[1] - m.motor.pos.z); if (i[3] > w.seaLevel + 0.9 && e < d) { d = e; b = i; } } return b && mid(b[0], w.heightAt(b[0], b[1] + 2), b[1] + 2); }
  override stars(): [boolean, boolean, boolean] { return [true, this.got === 3, this.foma.saved]; }
  override rows(): { label: string; value: string }[] { return [{ label: this.g.text('rowCrystals'), value: `${this.got} / 3` }, { label: this.g.text('rowSaved'), value: `${this.foma.saved ? 1 : 0} / 1` }]; }
}
export const L3: Spec = { id: 3, name: 'l3', line: 'l3line', seed: 33, dims: { w: 128, h: 64, d: 128 }, look: LOOKS.winter, env: 'snow', sea: 10, par: 170, spawn: [64, 104], yaw: facing(64, 104, 34, 86), kit: () => [slot(ICE, 10), slot(B.cobble, 24), slot(B.snow, 12)], build, make: (g) => new Ice(g, L3) };
