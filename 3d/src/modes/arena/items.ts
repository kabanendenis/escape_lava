// What falls from the sky: a heart, a plate of armour, a bomb that can be kicked or thrown, the giant's potion, and a
// chicken that is not to be trusted. A mark on the floor shows the place first.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { G } from '../../core/physics';
import { clamp, wrapAngle, type Rng } from '../../core/math';
import { patchMaterial } from '../../fx/materials';
import type { Combat, Fighter, Hit, Target } from '../../game/combat';
import type { Arena } from './arenas/base';
import { fxOf } from './glue';
import { join } from './stone';

export type ItemKind = 'heart' | 'shield' | 'bomb' | 'potion' | 'chicken';
const DOWN = { x: 0, y: -1, z: 0 }, _v = new THREE.Vector3(), _w = new THREE.Vector3(), _hit: Hit = { by: null, damage: 0, knock: new THREE.Vector3(), at: new THREE.Vector3(), heavy: true, sweeping: true, lag: 0.09 };
const FUSE = 2.6;

export class Item implements Target {
  team = -1; alive = false; radius = 0.7; readonly pos = new THREE.Vector3(); readonly vel = new THREE.Vector3(); readonly mesh = new THREE.Group();
  /** Seconds since it appeared; `on` while it is anywhere. */ age = 0; on = false; landed = false; fuse = -1; owner: Fighter | null = null; carrier: Fighter | null = null; yaw = 0; lay = 0; turn = 0; hot = 0;
  constructor(readonly kind: ItemKind | 'egg', readonly bag: Items) { this.mesh.visible = false; }
  center(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.pos).setY(this.pos.y + 0.75); }
  /** Bombs, eggs and chickens can be struck; the rest is simply taken. */
  hurt(h: Hit): boolean {
    if (this.kind !== 'bomb' && this.kind !== 'egg' && this.kind !== 'chicken') return false;
    const l = Math.hypot(h.knock.x, h.knock.z) || 1, v = clamp(13 + l * 0.55, 14, 26); this.vel.set((h.knock.x / l) * v, 6.5 + h.knock.y * 0.25, (h.knock.z / l) * v); this.landed = false; this.pos.y += 0.1; this.owner = h.by; this.carrier = null; this.hot = 0.12;
    if (this.kind === 'chicken') { this.lay = 0.6; this.bag.ctx.audio.sfx('giggle', { at: this.pos, pitch: 1.8 }); this.bag.fx.burst('snow_puff', this.pos, { count: 14 }); } else { this.fuse = this.fuse < 0 ? FUSE : Math.min(this.fuse, 2); this.bag.ctx.audio.sfx('block', { at: this.pos, pitch: 0.8 }); }
    return true;
  }
}

const HALO: Partial<Record<Item['kind'], string>> = { heart: '#ff5a4a', shield: '#6fd0ea', potion: '#8ed94f' };
export class Items {
  readonly list: Item[] = []; readonly fx; private next = 9; private readonly spark = new THREE.Vector3(); private readonly spots: { x: number; z: number; t: number }[] = []; private last: ItemKind = 'heart';
  onTake: ((f: Fighter, kind: ItemKind) => void) | null = null;
  enabled = true;
  constructor(readonly ctx: Ctx, private readonly combat: Combat, private readonly arena: Arena, private readonly rng: Rng) {
    this.fx = fxOf(ctx);
    const make = (kind: Item['kind'], n: number, look: () => THREE.Object3D): void => { for (let i = 0; i < n; i++) { const it = new Item(kind, this), o = look(); o.traverse((m) => { if ((m as THREE.Mesh).isMesh) m.castShadow = true; }); it.mesh.add(o); ctx.scene.add(it.mesh); this.list.push(it); combat.targets.push(it); } };
    const model = (name: string, k: number, y = 0): THREE.Object3D => { const o = ctx.assets.model(name); o.scale.setScalar(k); o.position.y = y; return o; };
    make('heart', 1, () => model('heart_red', 1.75, 0.95)); make('shield', 1, () => model('shield_badge_color', 1.8, 1.25)); make('potion', 1, () => model('potion_huge_green', 2.9, 0.7)); make('bomb', 3, () => model('bomb', 1.45, 0.62)); make('chicken', 1, chicken); make('egg', 6, egg);
    for (const it of this.list) if (it.kind === 'heart' || it.kind === 'shield' || it.kind === 'potion') it.radius = -9;
    // A lit circle under everything good, so that it is found from across the arena.
    const ring = new THREE.RingGeometry(0.95, 1.25, 28).rotateX(-Math.PI / 2); for (const it of this.list) { const c = HALO[it.kind]; if (c) { const m = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.position.y = 0.06; m.renderOrder = 2; it.mesh.add(m); } }
    for (const it of this.list) if (it.kind === 'egg') it.radius = 0.4;
  }
  reset(): void { this.next = this.rng.range(7, 10); for (const it of this.list) this.drop(it); }
  private drop(it: Item): void { it.on = it.alive = it.landed = false; it.mesh.visible = false; it.carrier = it.owner = null; it.fuse = -1; }
  /** What lies there and is good to take, for the bots. */
  *good(): Generator<Item> { for (const it of this.list) if (it.on && it.landed && (it.kind === 'heart' || it.kind === 'shield' || it.kind === 'potion')) yield it; }
  carried(f: Fighter): Item | null { for (const it of this.list) if (it.carrier === f) return it; return null; }
  bombNear(f: Fighter, r = 2.1): Item | null { for (const it of this.list) if (it.kind === 'bomb' && it.on && it.landed && !it.carrier && it.pos.distanceToSquared(f.motor.pos) < r * r) return it; return null; }

  spawn(kind: Item['kind'], x: number, z: number, y = 15): Item | null {
    const it = this.list.find((i) => i.kind === kind && !i.on); if (!it) return null;
    const floor = this.arena.nav.floor(x, z); it.on = it.alive = true; it.landed = false; it.age = 0; it.fuse = -1; it.owner = null; it.carrier = null; it.pos.set(x, (floor > -900 ? floor : 0) + y, z); it.vel.set(0, y > 5 ? -9 : 0, 0); it.yaw = this.rng.range(0, 6.28); it.lay = 1.4; it.hot = 0; it.mesh.visible = true; this.place(it, 0);
    if (y > 5) { this.fx.ring(_v.set(x, floor + 0.08, z), { from: 1.7, to: 0.7, life: 1.3, color: kind === 'bomb' || kind === 'chicken' ? 0xff5a2a : 0x9be86a, kind: 'aim' }); this.ctx.audio.sfx('whoosh', { at: _v, pitch: 0.7, volume: 0.5 }); }
    return it;
  }
  private fall(running: boolean): void {
    if (!running || !this.enabled || this.arena.t < this.next) return;
    const few = this.combat.fighters.length <= 3; this.next = this.arena.t + this.rng.range(few ? 7 : 5, few ? 11 : 8.5);
    const pool: ItemKind[] = ['heart', 'shield', 'bomb', 'bomb', 'potion', 'chicken'], kind = this.rng.pick(pool.filter((k) => k !== this.last)); this.last = kind;
    for (let i = 0; i < 30; i++) { const a = this.rng.range(0, 6.28), r = Math.sqrt(this.rng.next()) * this.arena.radius, x = Math.sin(a) * r, z = Math.cos(a) * r; if (this.arena.nav.safe(x, z) && this.arena.nav.room(x, z) > 1.8) { this.spawn(kind, x, z); return; } }
  }
  /** Buttons: E near a bomb picks it up, E or a blow throws it. True when the press was used up here. */
  use(f: Fighter, use: boolean, attack: boolean): boolean {
    const held = this.carried(f);
    if (held && (use || attack)) { const t = this.combat.aim(f, 16, 0.9), yaw = t ? Math.atan2(t.center(_v).x - f.motor.pos.x, _v.z - f.motor.pos.z) : f.motor.yaw, d = t ? Math.hypot(_v.x - f.motor.pos.x, _v.z - f.motor.pos.z) : 9; f.motor.yaw = yaw; held.carrier = null; held.landed = false; held.owner = f; const T = 0.55; held.vel.set(Math.sin(yaw) * Math.min(20, d / T), 7.5, Math.cos(yaw) * Math.min(20, d / T)); held.hot = 0.12; f.character.anim.once('Throw', { seconds: 0.5, arms: true, from: 0.3 }); this.ctx.audio.sfx('whoosh', { at: f.motor.pos }); return true; }
    if (use && !held) { const b = this.bombNear(f); if (b) { b.carrier = f; if (b.fuse < 0) b.fuse = 3.6; b.owner = f; f.character.anim.once('PickUp', { seconds: 0.35, arms: true, from: 0.3 }); this.ctx.audio.sfx('item_pickup', { at: b.pos }); return true; } }
    return false;
  }
  step(dt: number, running: boolean): void {
    this.fall(running); this.spots.length = 0;
    for (const it of this.list) {
      if (!it.on) continue; it.age += dt; it.hot = Math.max(0, it.hot - dt);
      if (it.carrier) { const c = it.carrier; if (!c.alive || c.motor.state === 'knocked' || c.helpless) { it.carrier = null; it.landed = false; it.vel.set(0, 3, 0); } else it.pos.copy(c.motor.pos).setY(c.motor.pos.y + 2.5 * c.character.root.scale.y); }
      else if (!it.landed) {
        it.vel.y -= (it.vel.y < 0 && it.age < 2 && !it.owner ? 6 : 27) * dt; it.pos.addScaledVector(it.vel, dt);
        if (it.vel.y <= 0) { _v.copy(it.pos).setY(it.pos.y + 1); const h = this.ctx.physics.cast(_v, DOWN, 1.05 - it.vel.y * dt, G.WORLD); if (h) this.land(it, h.point.y); }
        if (it.owner && it.hot <= 0) this.bump(it);
      } else { const y = this.floor(it); if (y === null) { it.landed = false; it.vel.y = 0; } else { it.pos.y = y; if (it.kind === 'chicken') this.walk(it, dt); else if (this.taken(it)) continue; } }
      if (it.fuse >= 0) { it.fuse -= dt; if (Math.floor(it.fuse * 12) !== Math.floor((it.fuse + dt) * 12)) this.fx.burst('spark', this.spark.copy(it.pos).setY(it.pos.y + 1.5), { count: 2 }); if (!it.carrier) this.arena.threats.push({ x: it.pos.x, z: it.pos.z, r: 3.6, soon: it.fuse }); if (it.fuse <= 0) { this.explode(it.pos, it.kind === 'egg' ? 2.7 : 4, it.kind === 'egg' ? 16 : 28, it.owner); this.drop(it); continue; } }
      if (it.kind === 'bomb' && it.landed && it.fuse < 0 && it.age > 7) it.fuse = FUSE;
      if (it.pos.y < this.arena.level) { this.arena.lava.splash(it.pos, 0.5); this.ctx.audio.sfx('splash_lava', { at: it.pos, volume: 0.6 }); this.drop(it); continue; }
      if (it.age > (it.kind === 'chicken' ? 11 : 16) && it.kind !== 'bomb' && it.kind !== 'egg') { this.fx.burst('smoke_puff', it.pos); this.drop(it); continue; }
      this.place(it, dt);
    }
  }
  private floor(it: Item): number | null { _v.copy(it.pos).setY(it.pos.y + 1); const h = this.ctx.physics.cast(_v, DOWN, 1.6, G.WORLD); return h ? h.point.y : null; }
  private land(it: Item, y: number): void {
    it.pos.y = y; const v = Math.hypot(it.vel.x, it.vel.z);
    if (it.kind === 'egg' && it.owner) { it.fuse = 0; return; }
    // A kicked bomb hops on a little, then rolls to a stop.
    if ((it.kind === 'bomb' || it.kind === 'chicken') && it.vel.y < -7) { it.vel.y *= -0.35; it.vel.x *= 0.55; it.vel.z *= 0.55; this.ctx.audio.sfx('land', { at: it.pos }); this.fx.burst('land', it.pos, { count: 8 }); return; }
    it.vel.set(0, 0, 0); it.landed = true; if (it.kind === 'egg' && it.fuse < 0) it.fuse = 2.2; if (v < 1) { this.fx.burst('land', it.pos, { count: 8 }); this.ctx.audio.sfx('land', { at: it.pos, volume: 0.5 }); }
  }
  /** A flying bomb goes off on the first rival it meets. */
  private bump(it: Item): void { for (const f of this.combat.fighters) if (f.alive && f !== it.owner && f.team !== it.owner!.team && f.motor.pos.distanceToSquared(it.pos) < 2.6 && it.kind !== 'chicken') { it.fuse = 0; return; } }
  private taken(it: Item): boolean {
    if (it.kind === 'bomb' || it.kind === 'egg') return false;
    for (const f of this.combat.fighters) {
      if (!f.alive || f.mass > 2 || f.motor.pos.distanceToSquared(it.pos) > 2.2) continue;
      if (it.kind === 'heart') { f.heal(50); this.fx.burst('heal', _v.copy(f.motor.pos).setY(f.motor.pos.y + 1)); } else if (it.kind === 'shield') { f.maxArmour = Math.max(f.maxArmour, 40); f.armour = Math.min(Math.max(f.maxArmour, f.armour), f.armour + 40); f.guard = 1; this.fx.burst('magic', _v.copy(f.motor.pos).setY(f.motor.pos.y + 1), { color: 0x9fd8ff }); }
      else { this.big.set(f, 9); this.fx.burst('magic', _v.copy(f.motor.pos).setY(f.motor.pos.y + 1), { color: 0x9be86a, count: 30 }); this.ctx.audio.sfx('giant_roar', { at: f.motor.pos, pitch: 1.4, volume: 0.6 }); }
      this.ctx.audio.sfx('item_pickup', { at: f.motor.pos }); this.onTake?.(f, it.kind as ItemKind); this.drop(it); return true;
    }
    return false;
  }
  /** Who is a giant now, and how many seconds are left. */ readonly big = new Map<Fighter, number>();
  private walk(it: Item, dt: number): void {
    it.turn -= dt; const nav = this.arena.nav; if (it.turn <= 0) { it.turn = this.rng.range(0.3, 0.9); it.yaw += this.rng.range(-1.6, 1.6); }
    const sp = 5.2, ax = it.pos.x + Math.sin(it.yaw) * 1.6, az = it.pos.z + Math.cos(it.yaw) * 1.6; if (nav.safe(ax, az)) { it.pos.x += Math.sin(it.yaw) * sp * dt; it.pos.z += Math.cos(it.yaw) * sp * dt; } else it.yaw = wrapAngle(it.yaw + 9 * dt);
    it.lay -= dt; if (it.lay <= 0) { it.lay = this.rng.range(1.2, 1.9); const e = this.spawn('egg', it.pos.x - Math.sin(it.yaw) * 0.7, it.pos.z - Math.cos(it.yaw) * 0.7, 0.4); if (e) { e.pos.y = it.pos.y + 0.4; this.ctx.audio.sfx('giggle', { at: it.pos, pitch: 2, volume: 0.6 }); } }
  }
  explode(at: THREE.Vector3, r: number, damage: number, by: Fighter | null): void {
    const { audio, engine } = this.ctx; _w.copy(at).setY(at.y + 0.6); this.fx.burst('explosion', _w, { scale: r / 3.2 }); this.fx.burst('debris', _w); this.fx.ring(_w, { to: r * 1.2, life: 0.35 }); audio.sfx('explosion', { at, pitch: r < 3 ? 1.35 : 1 }); engine.shake(0.45); this.arena.quake(at, r);
    for (const f of this.combat.fighters) {
      if (!f.alive) continue; const dx = f.motor.pos.x - at.x, dz = f.motor.pos.z - at.z, d = Math.hypot(dx, f.motor.pos.y - at.y, dz); if (d > r + 0.5) continue; const k = 1 - 0.45 * clamp(d / r), l = Math.hypot(dx, dz) || 1, own = by === f || (by && by.team === f.team) ? 0.5 : 1;
      _hit.by = by && by !== f && by.team !== f.team ? by : null; _hit.damage = damage * k * own; _hit.knock.set((dx / l) * 15 * k, 11 * k, (dz / l) * 15 * k); _hit.at.copy(f.motor.pos).setY(f.motor.pos.y + 1); _hit.element = 'fire'; f.hurt(_hit);
    }
  }
  private place(it: Item, dt: number): void {
    const m = it.mesh; m.position.copy(it.pos); let k = Math.min(1, it.age * 5);
    if (it.kind === 'heart' || it.kind === 'shield' || it.kind === 'potion') { m.rotation.y = it.age * 2; m.position.y += it.landed ? 0.18 + Math.sin(it.age * 3) * 0.14 : 0; if (it.age > 12.5 && Math.floor(it.age * 6) % 2) k *= 0.8; }
    else if (it.kind === 'chicken') { m.rotation.set(0, it.landed ? it.yaw : m.rotation.y + 12 * dt, it.landed ? Math.sin(it.age * 22) * 0.14 : 0); m.position.y += it.landed ? Math.abs(Math.sin(it.age * 14)) * 0.2 : 0; }
    else if (!it.landed && !it.carrier) { m.rotation.x += 7 * dt; m.rotation.z += 4 * dt; } else { m.rotation.set(0, it.yaw, 0); }
    if (it.fuse >= 0) { const b = Math.sin(it.age * (it.fuse < 1 ? 38 : 18)); k *= 1 + 0.09 * b; }
    m.scale.setScalar(k);
  }
}

// ---- Models of our own ----
let paint: THREE.MeshStandardMaterial | null = null; const material = (): THREE.MeshStandardMaterial => { if (!paint) { paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }); paint.userData.shared = true; patchMaterial(paint, { snow: false }); } return paint; };
function tinted(g: THREE.BufferGeometry, color: string, m: THREE.Matrix4): { g: THREE.BufferGeometry; m: THREE.Matrix4 } { const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return { g, m }; }
const at = (x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(sx, sy, sz));
let hen: THREE.BufferGeometry | null = null, shell: THREE.BufferGeometry | null = null;
function chicken(): THREE.Object3D {
  const ball = (): THREE.BufferGeometry => new THREE.SphereGeometry(1, 14, 10), cone = (): THREE.BufferGeometry => new THREE.ConeGeometry(1, 1, 8);
  hen ??= Object.assign(join([
    tinted(ball(), '#f6f1e6', at(0, 0.72, 0, 0.5, 0.46, 0.6)), tinted(ball(), '#f6f1e6', at(0, 1.22, 0.42, 0.29, 0.36, 0.29)), tinted(ball(), '#e2d8c4', at(0.46, 0.74, -0.04, 0.12, 0.28, 0.4)), tinted(ball(), '#e2d8c4', at(-0.46, 0.74, -0.04, 0.12, 0.28, 0.4)),
    tinted(cone(), '#e2d8c4', at(0, 1.02, -0.62, 0.3, 0.62, 0.16, -0.7)), tinted(cone(), '#ffab2e', at(0, 1.2, 0.78, 0.11, 0.26, 0.09, Math.PI / 2)), tinted(ball(), '#e23a2e', at(0, 1.06, 0.7, 0.07, 0.13, 0.07)),
    ...[-0.12, 0.02, 0.16].map((z, i) => tinted(ball(), '#e23a2e', at(0, 1.58 - i * 0.03, 0.38 + z, 0.06, 0.13, 0.1))), ...[-1, 1].flatMap((s) => [tinted(ball(), '#1c1512', at(s * 0.2, 1.32, 0.62, 0.065)), tinted(cone(), '#241a14', at(s * 0.17, 1.44, 0.64, 0.12, 0.05, 0.05, 0, s * 0.45)), tinted(new THREE.CylinderGeometry(1, 1, 1, 6), '#ffab2e', at(s * 0.2, 0.18, 0, 0.045, 0.36, 0.045)), tinted(ball(), '#ffab2e', at(s * 0.2, 0.04, 0.09, 0.12, 0.04, 0.18))]),
  ]), { userData: { shared: true } }); return new THREE.Mesh(hen, material());
}
function egg(): THREE.Object3D { shell ??= Object.assign(join([tinted(new THREE.SphereGeometry(1, 14, 10), '#fff3dc', at(0, 0.42, 0, 0.32, 0.42, 0.32)), ...[0, 2.1, 4.2].map((a, i) => tinted(new THREE.SphereGeometry(1, 8, 6), '#e2502a', at(Math.sin(a) * 0.27, 0.36 + i * 0.12, Math.cos(a) * 0.27, 0.085)))]), { userData: { shared: true } }); return new THREE.Mesh(shell, material()); }
