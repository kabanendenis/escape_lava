// «Ледяной кратер»: a lake froze over the lava in one night, and nobody told the lava. Snowmen came to watch, somebody
// put up New Year trees. The floor is ice floes: they slide under your feet, crack under heavy blows, and the lava
// spits through them. While it is cold enough the holes freeze again.
import * as THREE from 'three';
import { RAPIER } from '../../../core/physics';
import type { PackId } from '../../../core/assets';
import type { Hit, Target } from '../../../game/combat';
import { Slabs } from '../slabs';
import { hullPoints, prism, stone, type P2 } from '../stone';
import { fxOf } from '../glue';
import { Arena, face, Hazard, type ArenaDeps } from './base';

const S = 1.95, H = 1, TAU = Math.PI * 2, HEX: P2[] = Array.from({ length: 6 }, (_, i) => [Math.sin((i / 6) * TAU) * (S - 0.05), Math.cos((i / 6) * TAU) * (S - 0.05)] as P2);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _hit: Hit = { by: null, damage: 14, knock: new THREE.Vector3(), at: new THREE.Vector3(), heavy: true, sweeping: true, element: 'fire', lag: 0.08 };

/** A snowball taller than a hero. Rolls across, bursts when struck. */
class Boulder implements Target {
  team = -1; alive = false; radius = 1.5; readonly pos = new THREE.Vector3(); readonly vel = new THREE.Vector3(); readonly hazard: Hazard; readonly mesh: THREE.Mesh;
  constructor(readonly home: Frost) { this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 3), stone('ice', { tint: '#ffffff' })); this.mesh.visible = false; this.hazard = new Hazard(this.mesh, 15, 0.6, 9).ball(0, 0, 0, 1.45); this.hazard.on = false; }
  center(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.pos); }
  hurt(_h: Hit): boolean { this.home.crush(this); return true; }
}
interface Geyser { i: number; t: number }

export class Frost extends Arena {
  readonly id = 'frost' as const; readonly env = 'snow'; static override packs: PackId[] = ['heroes', 'skeletons', 'weapons', 'platformer', 'dungeon', 'nature', 'holiday'];
  private ice!: Slabs; private snow!: Slabs; private readonly geysers: Geyser[] = []; private nextGeyser = 6; private boulder!: Boulder; private nextBoulder = 11; private readonly ringOf: number[] = []; private readonly back: number[] = []; private vapour: { stop?(): void }[] = [];
  constructor(d: ArenaDeps) { super(d, 17.2); this.radius = 15.4; this.air = 18.4; }
  build(): void {
    const { ctx, kit, rng } = this.d; this.base = -3.6; this.lava = ctx.fx.createLava({ size: 90, level: this.base, open: 0.5 } as never);
    const places: { x: number; y: number; z: number; r: number }[] = [], w = S * Math.sqrt(3);
    for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) { const k = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)); if (k > 4) continue; places.push({ x: w * (q + r / 2), y: 0, z: S * 1.5 * r, r: k }); }
    const mid = places.filter((p) => p.r <= 1), out = places.filter((p) => p.r > 1), hull = hullPoints(HEX, 0, H), shape = () => RAPIER.ColliderDesc.convexHull(hull)!;
    this.ice = this.slab(new Slabs(ctx, prism(HEX, { height: H, bevel: 0.1, taper: 0.9, torn: 0.35, uv: 0.24 }), stone('ice', { snow: false }), out, shape, { x: 0, y: 0, z: 0 }, { surface: 'ice', grip: 0.5 })); out.forEach((p) => this.ringOf.push(p.r)); this.back.length = out.length;
    this.snow = this.slab(new Slabs(ctx, prism(HEX, { height: H, bevel: 0.14, taper: 0.9, torn: 0.35, uv: 0.24, top: 0 }), stone('ice', { tint: '#f4f8ff' }), mid, shape, { x: 0, y: 0, z: 0 }, { surface: 'snow', grip: 0.92 }));
    // The crater wall: black rock with snow on it, icicles, trees with lights, and the audience.
    for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU + rng.range(-0.05, 0.05), r = 23.5 + (i % 2) * 5 + rng.range(-1, 1), s = 1.7 + (i % 2) * 1.5 + rng.range(0, 0.7); kit.put(`Rock_3_${'MNOPQR'[i % 6]}_Color${i % 3 ? 5 : 4}`, { x: Math.sin(a) * r, y: -6.4 + (i % 2) * 2.2, z: Math.cos(a) * r }, { rot: rng.range(0, 6), scale: s, solid: false }); }
    for (let i = 0; i < 30; i++) { const a = rng.range(0, TAU), r = rng.range(36, 52); kit.put(`Rock_3_${'QR'[i % 2]}_Color4`, { x: Math.sin(a) * r, y: -5, z: Math.cos(a) * r }, { rot: rng.range(0, 6), scale: rng.range(3.5, 6), solid: false }); }
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + 0.2, r = 21.4, x = Math.sin(a) * r, z = Math.cos(a) * r, y = -0.6; this.d.kit.put('Hill_4x4x4_Color4', { x: x * 1.05, y: y - 4, z: z * 1.05 }, { rot: a, scale: 1.12, solid: false }); const what = i % 3; kit.put(what === 0 ? 'christmas_tree_decorated' : what === 1 ? 'snowman_A' : 'snowman_B', { x, y: y + 0.45, z }, { rot: a + Math.PI, scale: what === 0 ? 1.7 : 1.25, solid: false }); if (what) { kit.put('lantern_decorated', { x: x + Math.cos(a) * 1.9, y: y + 0.45, z: z - Math.sin(a) * 1.9 }, { rot: a + Math.PI, solid: false }); kit.put(`present_${'ABDF'[i % 4]}_${['red', 'blue', 'green'][i % 3]}`, { x: x - Math.cos(a) * 1.6, y: y + 0.45, z: z + Math.sin(a) * 1.6 }, { rot: i, scale: 1.3, solid: false }); } }
    const spike: { g: THREE.BufferGeometry; m: THREE.Matrix4 }[] = []; const cone = new THREE.ConeGeometry(0.7, 5, 6, 1); for (let i = 0; i < 26; i++) { const a = rng.range(0, TAU), r = rng.range(18.6, 20.6), k = rng.range(0.4, 1.2); spike.push({ g: cone, m: new THREE.Matrix4().compose(_v.set(Math.sin(a) * r, -3.2 + k * 1.6, Math.cos(a) * r), new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.3, 0.3), a, rng.range(-0.3, 0.3))), new THREE.Vector3(k, k, k)) }); }
    const im = new THREE.InstancedMesh(cone, stone('ice', { snow: false }), spike.length); spike.forEach((s, i) => im.setMatrixAt(i, s.m)); im.computeBoundingSphere(); this.add(im);
    this.boulder = new Boulder(this); this.add(this.boulder.mesh); this.hazards.push(this.boulder.hazard); this.d.combat.targets.push(this.boulder);
    for (let i = 0; i < 3; i++) this.vapour.push(fxOf(ctx).emitter('steam', { position: _v.set(Math.sin(i * 2.1) * 16.6, this.base, Math.cos(i * 2.1) * 16.6).clone(), scale: 1.6 }));
    kit.finish(); this.reset();
  }
  spawn(team: number, i: number, n: number, out: THREE.Vector3): number { return face(team, i, n, 7.4, out); }
  override reset(): void { super.reset(); this.geysers.length = 0; this.nextGeyser = 5; this.nextBoulder = 10; this.back.fill(0); this.boulder.alive = this.boulder.hazard.on = this.boulder.mesh.visible = false; this.nav.scan(); }
  protected phase(dt: number): void {
    const { ctx, rng } = this.d, t = this.t, fx = fxOf(ctx), cold = t < (this.d.crowd <= 3 ? 24 : 34), list = this.ice.list;
    // The lava spits through: a red spot, then a column of fire and a hole.
    if (t > this.nextGeyser) {
      this.nextGeyser = t + (cold ? 2.4 : 1.25) * (this.d.crowd <= 3 ? 0.85 : 1); let best = -1, score = -9;
      for (let k = 0; k < 12; k++) { const i = rng.int(0, list.length - 1); if (list[i].state !== 'solid') continue; const s = this.ringOf[i] * (cold ? 0.35 : 1.1) + rng.next() * 1.6; if (s > score) { score = s; best = i; } }
      if (best >= 0) { this.ice.doom(best, 1.7); this.geysers.push({ i: best, t: 1.7 }); } else if (!cold && t > 60) { const i = this.snow.list.findIndex((s, k) => k !== 3 && s.state === 'solid'); if (i >= 0) this.snow.doom(i, 1.9); }
    }
    for (let k = this.geysers.length - 1; k >= 0; k--) {
      const g = this.geysers[k], s = list[g.i]; g.t -= dt; this.threat(s.mid.x, s.mid.z, 2.3, Math.max(0, g.t)); if (g.t > 0) continue;
      this.geysers.splice(k, 1); _v.copy(s.mid).setY(-0.5); fx.burst('lava_splash', _v, { scale: 1.6, count: 30 }); fx.burst('explosion', _v, { scale: 0.8 }); fx.ring(s.mid, { to: 3.4, life: 0.4 }); ctx.audio.sfx('explosion', { at: s.mid, volume: 0.6, pitch: 1.2 });
      for (const f of this.d.combat.fighters) { const dx = f.motor.pos.x - s.mid.x, dz = f.motor.pos.z - s.mid.z, d = Math.hypot(dx, dz); if (!f.alive || d > 2.3 || f.motor.pos.y > 4) continue; _hit.knock.set((dx / (d || 1)) * 6, 19, (dz / (d || 1)) * 6); _hit.at.copy(f.motor.pos); f.hurt(_hit); }
    }
    for (let i = 0; i < list.length; i++) { const s = list[i]; if (s.state === 'gone' && cold && s.t > 9 && !this.under(s.mid.x, s.mid.z)) { s.state = 'solid'; s.heat = 0; s.dip = 1; s.mover.teleport(s.home); for (const c of s.mover.colliders) c.setEnabled(true); fx.burst('ice', s.mid, { count: 12 }); ctx.audio.sfx('freeze', { at: s.mid, volume: 0.4 }); } }
    // The snowball rolls down from the rim.
    const b = this.boulder;
    if (!b.alive && t > this.nextBoulder) { const a = rng.range(0, TAU), o = rng.range(-5, 5); this.nextBoulder = t + 9; b.pos.set(Math.sin(a) * 21 + Math.cos(a) * o, 5, Math.cos(a) * 21 - Math.sin(a) * o); b.vel.set(-Math.sin(a) * 9.5, 0, -Math.cos(a) * 9.5); b.alive = b.hazard.on = b.mesh.visible = true; ctx.audio.sfx('giant_slam', { at: b.pos, volume: 0.4, pitch: 1.6 }); }
    if (b.alive) {
      const floor = this.nav.floor(b.pos.x, b.pos.z), on = floor > -900 && b.pos.y > floor + 0.6; b.pos.addScaledVector(b.vel, dt); b.vel.y -= 30 * dt; if (on && b.pos.y < floor + 1.5) { b.pos.y = floor + 1.5; if (b.vel.y < -6) { ctx.audio.sfx('hit_heavy', { at: b.pos, pitch: 0.7 }); fx.burst('snow_puff', b.pos, { count: 16 }); } b.vel.y = Math.max(0, -b.vel.y * 0.3); }
      b.mesh.position.copy(b.pos); b.mesh.rotateOnWorldAxis(_w.set(b.vel.z, 0, -b.vel.x).normalize(), 6.3 * dt); if (Math.random() < dt * 20) fx.burst('snow_puff', _v.copy(b.pos).setY(b.pos.y - 1.3), { count: 2 });
      for (const k of [0.3, 0.7]) this.threat(b.pos.x + b.vel.x * k, b.pos.z + b.vel.z * k, 2.2, k); b.hazard.power = 14;
      if (b.pos.y < this.level) { this.lava.splash(b.pos, 1.4); ctx.audio.sfx('splash_lava', { at: b.pos }); fx.burst('smoke_puff', b.pos); b.alive = b.hazard.on = b.mesh.visible = false; }
    }
    if (t > 60) this.setLava(Math.min(-0.8, this.base + (t - 60) * 0.12)); if (t > 88) this.setLava(-0.8 + (t - 88) * 0.09);
  }
  private under(x: number, z: number): boolean { for (const f of this.d.combat.fighters) if (f.alive && Math.hypot(f.motor.pos.x - x, f.motor.pos.z - z) < 2.6 && f.motor.pos.y < 0.4) return true; return false; }
  /** @internal */ crush(b: Boulder): void { fxOf(this.d.ctx).burst('snow_puff', b.pos, { count: 40, scale: 1.8 }); fxOf(this.d.ctx).burst('ice', b.pos, { count: 16 }); this.d.ctx.audio.sfx('break_block', { at: b.pos }); b.alive = b.hazard.on = b.mesh.visible = false; }
  /** Heavy blows crack the floe: the first time it groans, the second time it goes. */
  override quake(at: THREE.Vector3, r: number): void { for (let i = 0; i < this.ice.list.length; i++) { const s = this.ice.list[i]; if (s.state !== 'solid' || Math.hypot(s.mid.x - at.x, s.mid.z - at.z) > r * 0.55 + 0.6) continue; s.dip = 1; if (s.heat > 0.1) this.ice.doom(i, 1.1); else { s.heat = 0.22; fxOf(this.d.ctx).burst('ice', s.mid, { count: 8 }); } } }
  override dispose(): void { for (const v of this.vapour) v.stop?.(); }
}
