// Without end. A new island every time; the lava comes in waves, each one higher, and each brings some new trouble.
// Between the waves there is a short calm: crates float down, chests wait on the slopes, and the tower grows.
import * as THREE from 'three';
import type { EnvPreset } from '../../../fx/sky';
import { B } from '../../../voxel/blocks';
import { Rng, clamp, smooth } from '../../../core/math';
import { BOOM, ICE, LAVA, slot } from '../items';
import { LOOKS, Land, type Look } from '../shape';
import type { Miner } from '../miner';
import { standable } from '../path';
import { Towers } from '../tower';
import type { Key } from '../strings';
import { Level, facing, mid, type Finish, type Spec } from './level';

const N = 128, CAP = 84, CRATES = 5, HEARTS = 3;
export const THREATS = ['rocks', 'spring', 'bones', 'tnt', 'quake'] as const; export type Threat = (typeof THREATS)[number];
const LINE: Record<Threat, Key> = { rocks: 'eRocks', spring: 'eSpring', bones: 'eBones', tnt: 'eTnt', quake: 'eQuake' };
const PLACES: { look: Look; env: EnvPreset }[] = [
  { look: LOOKS.meadow, env: 'islandDay' }, { look: LOOKS.winter, env: 'snow' }, { look: LOOKS.cherry, env: 'sunset' }, { look: LOOKS.desert, env: 'islandDay' }, { look: LOOKS.winter, env: 'night' }, { look: LOOKS.meadow, env: 'volcano' },
];

export function endlessSpec(seed: number): Spec {
  const r = new Rng(seed), place = PLACES[r.int(0, PLACES.length - 1)], a0 = r.next() * Math.PI * 2, mx = 64 + Math.cos(a0) * 14, mz = 64 + Math.sin(a0) * 14, top = r.range(46, 56), wide = r.range(25, 31);
  const hills = Array.from({ length: 4 }, (_, i) => { const a = a0 + 1.4 + i * 1.15 + r.next() * 0.4, d = r.range(26, 38); return { x: 64 + Math.cos(a) * d, z: 64 + Math.sin(a) * d, h: r.range(19, 32), r: r.range(9, 14) }; });
  const spec: Spec = {
    id: 0, name: 'e', line: 'eLine', seed, dims: { w: N, h: 96, d: N }, look: place.look, env: place.env, sea: 7, par: 0, spawn: [64, 64], yaw: 0,
    kit: () => [slot(B.cobble, 45), slot(ICE, 2), slot(B.tnt, 3), slot(BOOM), slot(B.ladder_px, 16)],
    build(l: Land): void {
      l.terrain((x, z) => {
        const n = l.noise.fbm(x * 0.035, z * 0.035, 4), e = Math.hypot((x - 64) / 60, (z - 64) / 60) + l.noise.n2(x * 0.05 + 9, z * 0.05) * 0.06; let y = 13 + n * 5;
        const up = (hx: number, hz: number, h: number, rad: number): void => { const d = Math.hypot(x - hx, z - hz) / rad; if (d < 1.6) y = Math.max(y, 12 + (h - 12) * smooth(1 - d / 1.6) + n * 4); };
        up(mx, mz, top, wide); for (const q of hills) up(q.x, q.z, q.h, q.r);
        // Terraces: flat steps to stand on with short slopes in between.
        const T = 4, q = y / T, f = q - Math.floor(q); y = (Math.floor(q) + smooth((f - 0.45) / 0.55)) * T; return y * clamp((1.05 - e) * 8, 0, 1);
      });
      // A road winds up to the summit.
      const turns: [number, number][] = [], way = a0 + Math.PI; for (let k = 0; k <= 16; k++) { const t = k / 16, a = way + t * Math.PI * 2.6, d = wide * 1.25 * (1 - t) + 2.5; turns.push([clamp(mx + Math.cos(a) * d, 8, 119), clamp(mz + Math.sin(a) * d, 8, 119)]); }
      l.path(turns, 3, [B.gravel, B.cobble, B.dirt]);
      const sx = Math.round(turns[0][0]), sz = Math.round(turns[0][1]); spec.spawn = [sx, sz]; spec.yaw = facing(sx, sz, mx, mz); l.mark(sx, sz, 4);
      const wool = [B.wool_red, B.wool_blue, B.wool_yellow, B.wool_teal, B.wool_green];
      for (let k = 0, put = 0; k < 60 && put < 5; k++) { const x = r.int(16, 111), z = r.int(16, 111), y = l.top(x, z); if (y < 11 || y > 34 || l.taken[x + z * N] || Math.abs(l.top(x + 3, z) - y) + Math.abs(l.top(x - 3, z) - y) + Math.abs(l.top(x, z + 3) - y) + Math.abs(l.top(x, z - 3) - y) > 4) continue; l.hut(x, z, wool[put++], y); }
      const tx = Math.round(mx), tz = Math.round(mz); l.pad(tx, tz, 5, l.top(tx, tz)); l.newYearTree(tx, l.top(tx + 4, tz), tz);
      for (let k = 0, put = 0; k < 200 && put < 9; k++) { const x = r.int(10, 117), z = r.int(10, 117), y = l.top(x, z); if (y < 12 || l.taken[x + z * N]) continue; l.set(x, y, z, B.gift); l.mark(x, z, 1); put++; }
      for (let k = 0; k < 3; k++) { const a = r.next() * 6.28, x = mx + Math.cos(a) * wide * 0.9, z = mz + Math.sin(a) * wide * 0.9, y = l.top(x, z) - 3; l.tunnel([[x, y, z, 2.2], [mx + Math.cos(a + 0.4) * wide * 0.4, y + 2, mz + Math.sin(a + 0.4) * wide * 0.4, 2.8], [mx, y + 5 + k * 3, mz, 3]]); l.ball(mx, y + 5 + k * 3, mz, 1.3, B.crystal_ore, 0.1); }
      l.dress(70, 0.26, 10); l.ore(B.gold_ore, 60, 5, 6, 44); l.ore(B.crystal_ore, 30, 4, 8, 44);
    },
    make: (g) => new Endless(g, spec),
  }; return spec;
}

const _p = new THREE.Vector3(), _q = new THREE.Vector3();
export class Endless extends Level {
  wave = 0; private now: Threat[] = []; private live = false; private act: Record<Threat, number> = { rocks: 0, spring: 0, bones: 0, tnt: 0, quake: 0 }; private bones = 0; private after = 0; private towers = new Towers(this.g); private sec = -1; private readonly out: boolean[] = [false, false]; private known: Threat[] = [];
  private readonly vars = { n: 1, t: '0:00' };
  override begin(): void {
    const g = this.g; g.collect = B.cobble; g.addRaiders(6); g.raidDig = 1.4; this.view = 36; g.onPlaced = (_m, x, y, z) => this.towers.placed(x, y, z); g.onBroken = () => this.towers.touch(); g.onRaid = () => false; g.onGift = (m) => this.loot(m);
    for (let i = 0; i < CRATES; i++) g.gemsAt.push({ p: new THREE.Vector3(), on: false, kind: 'crate' }); for (let i = 0; i < HEARTS; i++) g.gemsAt.push({ p: new THREE.Vector3(), on: false, kind: 'heart' });
    g.onPick = (m, i) => { if (i < CRATES) this.loot(m); else g.ctx.ui.toast(g.text('giftHeart'), { icon: 'heart', tone: 'good' }); };
    const rise = g.tide.onRise, warn = g.tide.onWarn; g.tide.onWarn = () => { warn?.(); const t = this.now[0]; if (t) g.ctx.ui.banner(g.text('eWave', { n: this.wave + 1 }), { sub: g.text(LINE[t]), tone: 'lava', seconds: 3 }); }; g.tide.onRise = () => { rise?.(); this.start(); }; g.tide.onRest = () => this.rest(); this.next();
  }
  private get easy(): number { return [1.35, 1.18, 1, 0.86, 0.72][this.g.difficulty - 1]; }
  /** Plan one wave: a trouble nobody has seen yet, later two or three known ones together. */
  private next(): void {
    const g = this.g, n = this.wave, r = g.rng; this.now.length = 0;
    if (n > 0) { const fresh = THREATS.filter((t) => !this.known.includes(t)); if (n === 1) this.now.push('rocks'); else if (fresh.length) this.now.push(fresh[r.int(0, fresh.length - 1)]); for (const t of this.now) this.known.push(t); const want = n < 4 ? 1 : n < 8 ? 2 : 3; for (let k = 0; k < 12 && this.now.length < want; k++) { const t = THREATS[r.int(0, THREATS.length - 1)]; if (!this.now.includes(t)) this.now.push(t); } }
    const to = Math.min(CAP, 12.6 + n * 5.4 + Math.min(n, 4) * 0.4); g.tide.warn = 7; g.tide.plan({ wait: Math.max(13, 36 - n * 2.6) * this.easy, to: Math.max(g.world.seaLevel + 0.02, to), speed: Math.min(1.1, 0.34 + n * 0.05) });
  }
  private start(): void { this.live = true; this.after = 0; for (const t of THREATS) this.act[t] = this.now.includes(t) ? 0.01 : 0; this.bones = this.now.includes('bones') ? 2 + Math.floor(this.wave / 3) : 0; if (this.act.spring) this.spring(); }
  private rest(): void {
    const g = this.g; this.live = false; this.after = 4; this.wave++; g.sfx('checkpoint', null, 0.8); g.world.stopSources(); g.ctx.ui.toast(g.text('eCalm', { n: this.wave }), { icon: 'shield', tone: 'good' }); this.next(); this.supply(2 + (g.miners.length > 1 ? 1 : 0), this.wave % 2 === 1 || g.miners.some((m) => m.hearts === 1));
    for (const m of g.miners) if (this.out[m.index]) { const mate = g.miners.find((q) => !this.out[q.index]); if (mate) { this.out[m.index] = false; m.motor.teleport(mate.motor.pos); m.hearts = 2; m.invuln = 3; m.frozen = false; m.body.root.visible = true; g.ctx.fx.burst('portal', m.motor.pos); g.ctx.ui.toast(g.text('eBack', { who: m.name }), { icon: 'heart', tone: 'good' }); g.hudDirty = true; } }
  }
  /** Presents float down close to the heroes, on dry ground that can be reached. */
  private supply(n: number, heart: boolean): void {
    const g = this.g, w = g.world; let left = n, h = heart ? 1 : 0; g.gemsAt.forEach((q, i) => {
      if (q.on || (i < CRATES ? left <= 0 : h <= 0)) return; const m = g.miners[i % g.miners.length].motor.pos; let ok = false;
      for (let k = 0; k < 14 && !ok; k++) { const a = g.rng.next() * 6.283, d = 5 + g.rng.next() * 13, x = Math.floor(clamp(m.x + Math.cos(a) * d, 3, N - 4)), z = Math.floor(clamp(m.z + Math.sin(a) * d, 3, N - 4)), y = w.heightAt(x, z); if (y > w.seaLevel + 1 && y < m.y + 9 && y > m.y - 14) { q.p.set(x + 0.5, Math.min(y + 26, 110), z + 0.5); ok = true; } }
      if (!ok) q.p.set(m.x, Math.min(m.y + 24, 112), m.z); q.on = true; if (i < CRATES) left--; else h--;
    }); g.sfx('sleigh_bells' as 'bell', null, 0.6);
  }
  private loot(m: Miner): void {
    const g = this.g, k = g.rng.next(), give = (id: number, n: number, name: Key): void => { m.give(id, n); g.ctx.ui.toast(g.text('giftItems', { what: g.text(name), n }), { icon: 'gift', tone: 'good' }); }; m.give(B.cobble, 12);
    if (k < 0.26) give(ICE, 2, 'iceBomb'); else if (k < 0.44) give(B.tnt, 3, 'eTntName'); else if (k < 0.56) give(LAVA, 2, 'lavaBucket'); else if (k < 0.7 && m.hearts < m.maxHearts) { m.heal(); g.ctx.ui.toast(g.text('giftHeart'), { icon: 'heart', tone: 'good' }); } else if (k < 0.82) give(B.cobble, 20, 'l7blocks'); else { const n = 8 + Math.min(12, this.wave * 2); g.coins += n; g.ctx.ui.toast(g.text('giftCoins', { n }), { icon: 'coin', tone: 'good' }); } g.hudDirty = true;
  }
  private someone(): Miner { const g = this.g, a = g.miners[g.miners.length > 1 && g.rng.next() < 0.5 ? 1 : 0]; return this.out[a.index] ? g.miners[1 - a.index] : a; }
  /** Lava breaks out of the ground above the hero. */
  private spring(): void {
    const g = this.g, w = g.world, m = this.someone().motor.pos; let bx = 0, bz = 0, by = -1; for (let k = 0; k < 40; k++) { const a = k * 2.4, d = 6 + k * 0.45, x = Math.floor(clamp(m.x + Math.cos(a) * d, 3, N - 4)), z = Math.floor(clamp(m.z + Math.sin(a) * d, 3, N - 4)), y = w.heightAt(x, z); if (y > by && y < m.y + 22) { by = y; bx = x; bz = z; } }
    if (by < 0) return; for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const y = w.heightAt(bx + a, bz + b); w.pour(bx + a, y, bz + b, 7, 30 + Math.min(60, this.wave * 6)); } _p.set(bx + 0.5, by + 0.5, bz + 0.5); g.ctx.fx.burst('explosion', _p); g.sfx('explosion', _p); g.ctx.fx.burst('lava_splash', _p);
  }
  private danger(dt: number): void {
    const g = this.g, w = g.world, r = g.rng, a = this.act, n = this.wave;
    if (a.rocks && (a.rocks -= dt) <= 0) { a.rocks = Math.max(0.45, 2 - n * 0.1) * (0.7 + r.next() * 0.6); const m = this.someone().motor, aim = r.next() < 0.5, x = clamp(m.pos.x + (aim ? m.vel.x : 0) + (r.next() - 0.5) * (aim ? 4 : 34), 1, N - 2), z = clamp(m.pos.z + (aim ? m.vel.z : 0) + (r.next() - 0.5) * (aim ? 4 : 34), 1, N - 2), q = r.next() * 6.283; _p.set(x + Math.cos(q) * 46, 100, z + Math.sin(q) * 46); _q.set(x, w.heightAt(x, z), z); g.meteor(_p, _q, 2.5); }
    if (a.tnt && (a.tnt -= dt) <= 0) { a.tnt = Math.max(0.8, 2.6 - n * 0.12); const m = this.someone().motor.pos, q = r.next() * 6.283, d = 2 + r.next() * 9, x = Math.floor(clamp(m.x + Math.cos(q) * d, 1, N - 2)), z = Math.floor(clamp(m.z + Math.sin(q) * d, 1, N - 2)), y = Math.min(94, w.heightAt(x, z) + 14); if (!w.get(x, y, z)) { w.igniteTnt(x, y, z, 2.9, 3.4); g.sfx('whoosh', _p.set(x, y, z), 0.6); } }
    if (a.quake && (a.quake -= dt) <= 0) { a.quake = Math.max(0.12, 0.42 - n * 0.02); const m = this.someone().motor.pos, q = r.next() * 6.283, d = 2.2 + r.next() * 11, x = Math.floor(clamp(m.x + Math.cos(q) * d, 1, N - 2)), z = Math.floor(clamp(m.z + Math.sin(q) * d, 1, N - 2)), y = w.heightAt(x, z) - 1; if (y > 2) { for (let k = 0; k < 2 + (n >> 2); k++) w.break(x, y - k, z, 5); this.towers.touch(); g.ctx.engine.shake(0.22); if (r.next() < 0.3) { _p.set(x + 0.5, y + 1, z + 0.5); g.ctx.fx.burst('dust', _p); g.sfx('break_block', _p, 0.7, 0.7); } } }
    if (this.bones && (a.bones -= dt) <= 0) {
      a.bones = 1.2; const q = g.raiders.find((e) => !e.active), m = this.someone().motor.pos; if (q) for (let k = 0; k < 24; k++) { const f = r.next() * 6.283, d = 9 + r.next() * 9, x = Math.floor(clamp(m.x + Math.cos(f) * d, 2, N - 3)), z = Math.floor(clamp(m.z + Math.sin(f) * d, 2, N - 3)), y = w.heightAt(x, z); if (y < w.seaLevel + 0.5 || Math.abs(y - m.y) > 14 || !standable(w, x, y, z)) continue; q.spawn(mid(x, y, z), m, 14 + n * 2, Math.min(7.6, 5.2 + n * 0.15)); this.bones--; break; } else this.bones = 0;
    }
  }
  override update(dt: number): void {
    const g = this.g, w = g.world; if (g.over) return; this.towers.step(dt);
    const t = Math.floor(g.time); if (t !== this.sec) { this.sec = t; this.vars.n = this.wave + 1; this.vars.t = `${Math.floor(t / 60)}:${t % 60 < 10 ? '0' : ''}${t % 60}`; g.goal('eGoal', null, this.vars); }
    if (this.live || (this.after -= dt) > 0) this.danger(dt);
    for (const e of g.raiders) if (e.active) { const m = g.nearestMiner(e.motor.pos); if (m) e.goal.copy(m.motor.pos); }
    for (const q of g.gemsAt) if (q.on) { const y = w.heightAt(q.p.x, q.p.z, q.p.y) + 0.9; if (q.p.y > y) q.p.y = Math.max(y, q.p.y - 5.5 * dt); else if (y > q.p.y + 0.4) q.p.y = y; if (w.lavaAt(Math.floor(q.p.x), Math.floor(q.p.y), Math.floor(q.p.z))) { q.on = false; g.ctx.fx.burst('lava_pop', q.p); } }
    // Whoever sits far above it all does not have to wait for long.
    if (!g.tide.rising && g.tide.left > 9 && g.miners.every((m) => this.out[m.index] || m.motor.pos.y > g.tide.next + 16)) g.tide.hurry(9);
    this.focus.copy(g.miners[0].motor.pos).setY(w.seaLevel + 8);
  }
  /** Hearts are gone. Alone that is the end; a friend can hold out until the wave is over. */
  override fallen(m: Miner): boolean {
    const g = this.g; m.hearts = 0; g.hudDirty = true; g.sfx('ko', m.motor.pos, 0.9); g.ctx.fx.burst('lava_splash', m.motor.pos); this.out[m.index] = true;
    if (g.miners.every((q) => this.out[q.index])) { this.focus.copy(m.motor.pos); this.lose(); } else { m.frozen = true; m.invuln = 999; m.body.root.visible = false; g.ctx.ui.toast(g.text('eOut', { who: m.name }), { icon: 'heart', tone: 'bad' }); } return true;
  }
  override gone(m: Miner): boolean { return this.out[m.index]; }
  stars(): [boolean, boolean, boolean] { return [false, false, false]; }
  override rows(): { label: string; value: string }[] { return [{ label: this.g.text('rowWave'), value: String(this.wave + 1) }, { label: this.g.text('rowHeight'), value: String(Math.round(this.g.world.seaLevel)) }]; }
  override finish(): Finish {
    const g = this.g, sec = Math.floor(g.overAt), ms = Math.round(g.overAt * 1000); return { won: this.wave >= 3, title: g.text('eEnd', { n: this.wave + 1 }), subtitle: g.text(this.wave < 3 ? 'eEnd1' : this.wave < 8 ? 'eEnd2' : 'eEnd3'), coins: Math.min(300, 10 + Math.floor(sec * 0.6) + this.wave * 6) + g.coins, record: { board: 'flood.endless', value: ms, better: 'high', format: 'time' } };
  }
}
