// 8. The wrath of Magnus. The giant stands in the lava sea and throws rocks at the ark while its balloon fills with hot air.
// A roof, a dam and quick feet; three neighbours still have to get aboard.
import * as THREE from 'three';
import { createMagnus, loadMagnus, type Magnus } from '../../../creatures/magnus';
import { B } from '../../../voxel/blocks';
import { HEADLESS } from '../body';
import { ICE, METEOR, slot } from '../items';
import { LOOKS, Land } from '../shape';
import { Airship } from '../props';
import type { Folk } from '../folk';
import { Level, facing, mid, type Spec } from './level';

const PAD = { x: 64, y: 16, z: 84 }, LONG = 145, GULLY = { y: 23, z: 38 }, GIANT = { x: 64, z: -40, scale: 1.35 };
function build(l: Land): void {
  l.terrain((x, z) => {
    const n = l.noise.fbm(x * 0.045, z * 0.045, 3), e = Math.hypot((x - 64) / 61, (z - 66) / 60); let y = 16 + n * 3; y = Math.max(y, Math.min(26, 16 + Math.max(0, 66 - z) * 0.25) + n * 4); const g = Math.abs(x - 64 - Math.sin(z * 0.09) * 3); if (z < 76 && z > 34) { const f = 16 + Math.max(0, 73 - z) * 0.2; if (g < 8 && z < 71) y = Math.max(y, f + 3); y = Math.min(y, f + Math.max(0, g - 2.6) * 3); }
    const q = Math.hypot(x - PAD.x, z - PAD.z); if (q < 17) y = Math.min(Math.max(y, q < 12 ? 16 : y), 16); return y * Math.min(1, (1.03 - e) * 7) + Math.min(0, (0.99 - e) * 20);
  });
  l.pad(PAD.x, PAD.z, 12, PAD.y, B.stone_bricks); const { x: X, y, z: Z } = PAD; for (let q = -5; q <= 5; q++) for (let p = -9; p <= 9; p++) l.set(X + p, y - 1, Z + q, B.planks_dark);
  // Scaffold around the ark: four posts and a ring of beams. The roof is up to the player.
  for (const a of [-8, 0, 8]) for (const b of [-5, 5]) l.fill(X + a, y, Z + b, X + a, y + 7, Z + b, B.log); for (const b of [-5, 5]) l.fill(X - 8, y + 7, Z + b, X + 8, y + 7, Z + b, B.planks); for (const a of [-8, 8]) l.fill(X + a, y + 7, Z - 5, X + a, y + 7, Z + 5, B.planks);
  for (const [a, b, d] of [[-8, 6, B.ladder_nz], [8, 6, B.ladder_nz]] as const) for (let k = 0; k < 8; k++) l.set(X + a, y + k, Z + b, d); for (let b = -4; b <= 4; b++) for (let a = -7; a <= 7; a++) if ((a + b * 2 + 42) % 3 === 0 || b === 0) l.set(X + a, y + 7, Z + b, B.planks); // a third of a roof is there
  l.path([[64, 97, 16], [64, 112, 16]], 3, [B.gravel, B.cobble]); l.path([[54, 84, 16], [38, 78, 16]], 3, [B.gravel, B.cobble]); l.path([[74, 84, 16], [90, 76, 16]], 3, [B.gravel, B.cobble]);
  l.hut(36, 76, B.wool_red); l.hut(92, 74, B.wool_yellow); l.hut(64, 114, B.wool_blue); l.newYearTree(50, l.top(50, 98), 98); l.stamp('well', 78, l.top(78, 99), 99); l.mark(78, 99, 3); for (const a of [-8, 8]) l.fill(X + a, y + 8, Z - 5, X + a, y + 12, Z - 5, B.log); l.garland(X - 8, y + 13, Z - 5, X + 8, y + 13, Z - 5);
  l.set(56, l.top(56, 101), 101, B.gift); l.set(81, l.top(81, 70), 70, B.gift); l.dress(30, 0.28, 13); l.ore(B.gold_ore, 16, 5, 9, 20);
}
class Wrath extends Level {
  private hp = 100; private ark!: Airship; private folk: Folk[] = []; private t = 0; private next = 18; private stream = 0; private wet = 0; private giant: Magnus | null = null; private told = 0; private rockAt = new THREE.Vector3(); private armed = false; private open = false; private burnt = 0;
  override async load(): Promise<void> { if (!HEADLESS) await loadMagnus(); }
  override begin(): void {
    const g = this.g, w = g.world, { x: X, y, z: Z } = PAD; w.simRate = 20; this.focus.set(X, y + 9, Z); this.view = 38; this.ark = new Airship(g.ctx, mid(X, y, Z), 1, true); this.ark.inflate = 0;
    const seat = (k: number): THREE.Vector3 => mid(X - 3 + k * 3, y, Z + 4);
    this.folk = [g.addFolk({ hero: 'engineer', name: 'nKuzma', at: mid(38, 16, 82), home: seat(0), hello: 'l8run' }), g.addFolk({ hero: 'mage', name: 'nMira', at: mid(90, 16, 80), home: seat(1), hello: 'l8run', scale: 0.7 }), g.addFolk({ hero: 'ranger', name: 'nTikhon', at: mid(64, 16, 110), home: seat(2), hello: 'l8run' })];
    g.bar = { key: 'l8ark', value: 100, max: 100, icon: 'flag' }; g.clock = { key: 'l8fly', left: LONG }; g.goal('l8roof', mid(X, y + 7, Z + 2)); g.onMeteor = (p) => { g.ctx.engine.shake(Math.max(0, 0.7 - g.distToMiner(p) / 40)); if (Math.abs(p.x - X - 0.5) < 9 && Math.abs(p.z - Z - 0.5) < 6 && p.y > y + 5.5) { w.explode(p.x, p.y, p.z, 1.5, { crumbs: 24 }); return true; } return false; };
    g.onHome = (f) => { g.sfx('win', null, 0.5); f.board(this.ark); };
    if (!HEADLESS) {
      const m = (this.giant = createMagnus({ mood: 0.9, onEvent: (e, at) => { if (e === 'throw') { this.rockAt.copy(at); this.armed = true; } else if (e === 'roar') g.sfx('giant_roar', null, 1); else if (e === 'slam') { g.sfx('giant_slam', null, 1); g.ctx.engine.shake(0.9); } else if (e === 'laugh') g.sfx('giant_roar', null, 0.8, 1.35); } }));
      m.root.position.set(GIANT.x, g.world.seaLevel - 0.5, GIANT.z); m.root.scale.setScalar(GIANT.scale); g.ctx.scene.add(m.root); m.play('rise');
    }
  }
  /** Rocks land on the ark, near the heroes, or anywhere in the village. */
  private throwRock(): void {
    const g = this.g, r = g.rng, k = r.next(), { x: X, y, z: Z } = PAD, w = g.world; let x: number, z: number, h: number;
    if (k < 0.5) { x = X + (r.next() - 0.5) * 11; z = Z + (r.next() - 0.5) * 5; h = Math.max(y + 4, w.heightAt(x, z)); } else if (k < 0.66) { const m = g.miners[r.int(0, g.miners.length - 1)].motor; x = m.pos.x + m.vel.x * 1.2 + (r.next() - 0.5) * 5; z = m.pos.z + m.vel.z * 1.2 + (r.next() - 0.5) * 5; h = w.heightAt(x, z); } else { const a = r.next() * 6.3, d = 9 + r.next() * 18; x = X + Math.cos(a) * d; z = Z + Math.sin(a) * d; h = w.heightAt(x, z); }
    const from = this.armed && this.t % 2 < 1 ? this.rockAt : { x: GIANT.x + (r.next() - 0.5) * 30, y: 52, z: GIANT.z + 24 }; this.armed = false; g.meteor(from, { x, y: h, z }, 2.9);
  }
  override update(dt: number): void {
    const g = this.g, w = g.world, { x: X, y, z: Z } = PAD; if (g.over) return; this.t += dt; const t = this.t; if (g.clock) g.clock.left = LONG - t; if (t > LONG - 5 && !this.open) { this.open = true; this.burstRoof(); } this.ark.inflate = t < LONG - 5 ? 0.04 + 0.22 * Math.min(1, t / (LONG - 5)) : 0.26 + 0.74 * Math.min(1, (t - LONG + 5) / 4);
    // What hits the hull hurts the hull, not the ground.
    for (const b of g.shots) if (b.on && b.kind === METEOR && Math.abs(b.p.x - X - 0.5) < 6.4 && Math.abs(b.p.z - Z - 0.5) < 3.2 && b.p.y < y + 5.2 && b.p.y > y - 1) { b.on = false; this.hurt(9); g.ctx.fx.burst('explosion', b.p, { scale: 0.6 }); g.sfx('explosion', b.p, 0.8); g.ctx.engine.shake(0.4); }
    if ((this.next -= dt) <= 0) { const slow = t < 60 ? 3.2 : t < 100 ? 2.7 : 2.1; this.next = slow * (0.75 + g.rng.next() * 0.5); this.throwRock(); if (this.giant && !this.giant.action) this.giant.play('throw', { side: g.rng.next() < 0.5 ? 1 : -1, at: g.miners[0].motor.pos }); }
    if (this.stream === 0 && t > 60) { this.stream = 1; for (let k = 0; k < 6; k++) w.pour(63 + Math.sin(GULLY.z * 0.09) * 3 + (k % 3), GULLY.y + 1, GULLY.z + (k > 2 ? 1 : 0), 6, 130); g.siren(2); g.ctx.ui.banner(g.text('l8stream'), { tone: 'lava', seconds: 2.2 }); if (this.giant) this.giant.play('slam'); }
    if (this.stream === 1 && t > 96) { this.stream = 2; g.tide.warn = 5; g.tide.plan({ wait: 5, to: 15.4, speed: 0.5 }); if (this.giant) this.giant.play('roar'); }
    if ((this.wet += dt) > 0.5) { this.wet = 0; let hot = 0; for (let b = -4; b <= 4; b += 2) for (let a = -7; a <= 7; a += 2) if (w.lavaAt(X + a, y, Z + b)) hot++; if (hot > 2 && this.burnt < 48) { this.burnt += 1.5; this.hurt(1.5); if (this.told < 1) { this.told = 1; g.ctx.ui.toast(g.text('l8wet'), { icon: 'lava', tone: 'bad' }); } } }
    for (const f of this.folk) { if (f.state === 'wait') for (const m of g.miners) if (f.motor.pos.distanceTo(m.motor.pos) < 6) f.follow(m); if (f.state === 'follow' && Math.hypot(f.motor.pos.x - X, f.motor.pos.z - Z) < 11) f.goTo(f.home); }
    const lead = g.miners[0].motor.pos; let near: Folk | null = null, d = 1e9; for (const f of this.folk) if (f.state === 'wait') { const q = f.motor.pos.distanceTo(lead); if (q < d) { d = q; near = f; } }
    if (this.stream === 1 && t < 84) g.goal('l8dam', mid(64, 16, 70)); else if (t > 26 && near) g.goal('l8folk', near.motor.pos); else g.goal('l8roof', mid(X, y + 7, Z + 2));
    if (this.hp <= 0) { this.lose(g.text('l8lost')); if (this.giant) this.giant.play('laugh'); return; }
    if (t >= LONG) this.win();
  }
  private hurt(n: number): void { const g = this.g; this.hp = Math.max(0, this.hp - n); if (g.bar) g.bar.value = this.hp; }
  /** The roof bursts open and the balloon fills in a few seconds. */
  private burstRoof(): void { const w = this.g.world, { x: X, y, z: Z } = PAD; for (let k = y + 5; k < y + 14; k++) for (let b = -4; b <= 4; b++) for (let a = -7; a <= 7; a++) if (w.get(X + a, k, Z + b)) w.break(X + a, k, Z + b, 3); this.giant?.play('surprised'); this.g.sfx('explosion', this.focus, 0.7); this.g.ctx.engine.shake(0.4); }
  override haven(): ReturnType<typeof mid> { return mid(PAD.x, PAD.y, PAD.z + 8); }
  override stars(): [boolean, boolean, boolean] { return [true, this.hp >= 60, this.folk.every((f) => f.saved)]; }
  override rows(): { label: string; value: string }[] { return [{ label: this.g.text('rowArk'), value: `${Math.round(this.hp)} %` }, { label: this.g.text('rowSaved'), value: `${this.folk.filter((f) => f.saved).length} / 3` }]; }
  override draw(dt: number): void { this.ark.draw(dt, !!this.g.over?.won); const m = this.giant; if (m) { m.lookAt(this.g.miners[0].motor.pos); m.setLevel(this.g.world.seaLevel - 0.5); m.update(dt); } }
  override dispose(): void { this.ark?.dispose(); this.giant?.root.removeFromParent(); this.giant?.dispose(); }
}
export const L8: Spec = { id: 8, name: 'l8', line: 'l8line', seed: 88, dims: { w: 128, h: 64, d: 128 }, look: LOOKS.winter, env: 'volcano', sea: 8, par: 150, spawn: [64, 94], yaw: facing(64, 94, 64, 20), kit: () => [slot(B.stone_bricks), slot(B.planks), slot(ICE, 5), slot(B.ladder_px), slot(B.sponge, 6)], build, make: (g) => new Wrath(g, L8) };
