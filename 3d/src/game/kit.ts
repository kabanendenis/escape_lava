// Level construction kit: every piece is a model, a collider, a behaviour and a sound in one call.
// Static pieces are merged by finish(), so a level of 600 blocks costs a few draw calls.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { RAPIER, type Mover, type Surface, type Tag } from '../core/physics';
import { smooth } from '../core/math';
import type { CharacterMotor } from './motor';

export type Color = 'blue' | 'red' | 'green' | 'yellow';
export interface Place { x: number; y: number; z: number }
/** Someone the level can hurt or carry. */
export interface Body {
  motor: CharacterMotor;
  /** Return false while untouchable. dir is a unit vector away from the hazard. */
  hazard?(kind: HazardKind, dir: THREE.Vector3, power: number): boolean | void;
  coin?(value: number): void;
  /** Squared distance at which coins fly over. A magnet makes it bigger. Default 6.2. */
  readonly reach?: number;
}
export type HazardKind = 'spikes' | 'saw' | 'hammer' | 'roller' | 'ball' | 'fire';
interface Danger { kind: HazardKind; object: THREE.Object3D; /** local boxes or balls */ balls: { p: THREE.Vector3; r: number }[]; power: number; up: number; active: () => boolean }
interface Tick { update(t: number, dt: number): void }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const Y = new THREE.Vector3(0, 1, 0);

export type Path = 'pingpong' | 'loop';
export class Crumble { state: 'solid' | 'shaking' | 'gone' = 'solid'; t = 0; constructor(readonly mover: Mover, readonly home: THREE.Vector3, readonly object: THREE.Object3D) {} }

export class Kit {
  /** Seconds of level time: every machine is a pure function of it, so bots can look into the future. */
  time = 0;
  readonly bodies: Body[] = [];
  private readonly statics: { name: string; matrix: THREE.Matrix4 }[] = [];
  private readonly ticks: Tick[] = [];
  private readonly dangers: Danger[] = [];
  private readonly group = new THREE.Group();
  private coins: { p: THREE.Vector3; value: number; got: boolean; pull: Body | null; phase: number }[] = [];
  private coinMesh: THREE.InstancedMesh | null = null; private coinChain = 0; private coinAt = -9;
  coinsTaken = 0;
  onCoin: ((b: Body, value: number, at: THREE.Vector3) => void) | null = null;

  constructor(readonly ctx: Ctx) { ctx.scene.add(this.group); }

  // ---- Static pieces ----
  /** Model at a place with a box collider of its own size. `solid: false` for decoration. */
  put(name: string, at: Place, o: { rot?: number; scale?: number; solid?: boolean | 'hull' | 'mesh'; tag?: Tag; surface?: Surface } = {}): void {
    const k = o.scale ?? 1, part = this.ctx.assets.part(name);
    _q.setFromAxisAngle(Y, o.rot ?? 0); _m.compose(_p.set(at.x, at.y, at.z), _q, _s.set(k, k, k));
    this.statics.push({ name, matrix: _m.clone() });
    if (o.solid === false) return;
    const tag: Tag = { surface: o.surface ?? 'stone', ...o.tag };
    if (o.solid === 'hull') this.ctx.physics.hull(part.geometry, _m, tag);
    else if (o.solid === 'mesh') this.ctx.physics.mesh(part.geometry, _m, tag);
    else {
      _v.addVectors(part.min, part.max).multiplyScalar(0.5 * k).applyQuaternion(_q).add(_p);
      this.ctx.physics.box(_v, _w.copy(part.size).multiplyScalar(k), _q, tag);
    }
  }
  /** Merge everything put() so far. Call once after building. */
  finish(): void {
    if (this.statics.length) for (const m of this.ctx.assets.merged(this.statics)) { m.castShadow = m.receiveShadow = true; this.group.add(m); }
    this.statics.length = 0;
    this.buildCoins();
  }

  // ---- Machines ----
  private box(name: string, scale = 1): RAPIER.ColliderDesc { const p = this.ctx.assets.part(name), c = _v.addVectors(p.min, p.max).multiplyScalar(0.5 * scale); return RAPIER.ColliderDesc.cuboid((p.size.x * scale) / 2, (p.size.y * scale) / 2, (p.size.z * scale) / 2).setTranslation(c.x, c.y, c.z); }
  private body(name: string, at: Place, tag: Tag, scale = 1): Mover {
    const object = this.ctx.assets.model(name); object.scale.setScalar(scale); this.group.add(object);
    return this.ctx.physics.mover(object, at, [this.box(name, scale)], { tag });
  }
  /** Platform that travels through `points`; `period` seconds for the whole trip there and back (or round). */
  moving(name: string, points: Place[], period: number, o: { path?: Path; phase?: number; spin?: number; scale?: number } = {}): { mover: Mover; at(t: number, out: THREE.Vector3): THREE.Vector3 } {
    const pts = points.map((p) => new THREE.Vector3(p.x, p.y, p.z)), n = pts.length;
    const at = (t: number, out: THREE.Vector3): THREE.Vector3 => {
      let u = (((t / period + (o.phase ?? 0)) % 1) + 1) % 1;
      if (o.path === 'loop') { const f = u * n, i = Math.floor(f); return out.lerpVectors(pts[i % n], pts[(i + 1) % n], smooth(f - i)); }
      u = u < 0.5 ? u * 2 : 2 - u * 2; const f = u * (n - 1), i = Math.min(n - 2, Math.floor(f));
      return out.lerpVectors(pts[i], pts[i + 1], smooth(f - i));
    };
    const mover = this.body(name, at(0, new THREE.Vector3()), { surface: 'metal' }, o.scale), to = new THREE.Vector3(), q = new THREE.Quaternion();
    this.ticks.push({ update: (t) => { at(t, to); if (o.spin) mover.moveTo(to, q.setFromAxisAngle(Y, t * o.spin)); else mover.moveTo(to); } });
    return { mover, at };
  }
  /** Turntable: carries riders round. */
  turning(name: string, at: Place, speed: number, scale = 1): Mover {
    const mover = this.body(name, at, { surface: 'metal' }, scale), p = new THREE.Vector3(at.x, at.y, at.z), q = new THREE.Quaternion();
    this.ticks.push({ update: (t) => mover.moveTo(p, q.setFromAxisAngle(Y, t * speed)) });
    return mover;
  }
  /** Shakes when stepped on, falls after `delay`, comes back after `back` (0 = never). */
  crumble(name: string, at: Place, o: { delay?: number; back?: number; scale?: number } = {}): Crumble {
    const delay = o.delay ?? 0.55, back = o.back ?? 3.5, home = new THREE.Vector3(at.x, at.y, at.z), to = new THREE.Vector3();
    let c: Crumble;
    const mover = this.body(name, at, { surface: 'wood', onStand: () => { if (c.state === 'solid') { c.state = 'shaking'; c.t = 0; this.ctx.audio.sfx('crumble', { at: home, jitter: 0.1 }); this.ctx.fx.burst('dust', home); } } }, o.scale);
    c = new Crumble(mover, home, mover.object!);
    this.ticks.push({ update: (_t, dt) => {
      if (c.state === 'solid') return;
      c.t += dt;
      if (c.state === 'shaking') {
        mover.moveTo(to.set(home.x + Math.sin(c.t * 62) * 0.06, home.y - 0.05 * c.t, home.z + Math.cos(c.t * 55) * 0.06));
        if (c.t >= delay) { c.state = 'gone'; c.t = 0; for (const k of mover.colliders) k.setEnabled(false); this.ctx.fx.burst('debris', home); }
      } else if (c.t < 1.1) mover.moveTo(to.set(home.x, home.y - 22 * c.t * c.t, home.z));
      else if (back > 0 && c.t > back) { c.state = 'solid'; mover.teleport(home); mover.object!.scale.setScalar(o.scale ?? 1); mover.object!.visible = true; for (const k of mover.colliders) k.setEnabled(true); this.ctx.fx.burst('smoke_puff', home); }
      else mover.object!.visible = false;
    } });
    return c;
  }
  /** Spring pad. 17 = up 3.5, 22 = up 6, 27 = up 9, 32 = up 12.5 (gravity 31, held jump not needed). */
  pad(at: Place, power = 24, color: Color = 'yellow'): void {
    const o = this.ctx.assets.model(`spring_pad_${color}`), pos = new THREE.Vector3(at.x, at.y, at.z); o.position.copy(pos); this.group.add(o);
    let k = 0;
    const part = this.ctx.assets.part(`spring_pad_${color}`);
    this.ctx.physics.box({ x: at.x, y: at.y + part.size.y / 2, z: at.z }, part.size, undefined, { surface: 'metal', bounce: power, noGrab: true, onStand: () => { k = 1; this.ctx.audio.sfx('pad', { at: pos, jitter: 0.05 }); this.ctx.fx.ring(pos, { to: 2.4 }); } });
    this.ticks.push({ update: (_t, dt) => { if (k <= 0) return; k = Math.max(0, k - dt * 2.4); o.scale.set(1 - 0.15 * k, 1 + Math.sin(k * 14) * 0.5 * k, 1 - 0.15 * k); } });
  }

  // ---- Hazards: they push, they do not kill; the lava does that ----
  private danger(kind: HazardKind, object: THREE.Object3D, balls: { p: THREE.Vector3; r: number }[], power: number, up = 0.55, active: () => boolean = () => true): void { this.dangers.push({ kind, object, balls, power, up, active }); }
  /** Hammer swinging like a pendulum from above, across `rot`. */
  hammer(at: Place, o: { rot?: number; period?: number; phase?: number; arc?: number; color?: Color; big?: boolean; spikes?: boolean } = {}): (t: number) => number {
    const name = `hammer${o.big ? '_large' : ''}${o.spikes ? '_spikes' : ''}_${o.color ?? 'red'}`, h = this.ctx.assets.model(name), piv = new THREE.Group(), len = o.big ? 7.5 : 5.5;
    // The model stands on its handle; hang it upside down from the pivot.
    h.rotation.x = Math.PI; piv.add(h); piv.position.set(at.x, at.y, at.z); piv.rotation.order = 'YXZ'; piv.rotation.y = o.rot ?? 0; this.group.add(piv);
    const angle = (t: number): number => Math.sin((t / (o.period ?? 2.6) + (o.phase ?? 0)) * Math.PI * 2) * (o.arc ?? 1.15);
    let last = 0;
    this.ticks.push({ update: (t) => { const a = angle(t); piv.rotation.z = a; if (a * last < 0) this.ctx.audio.sfx('whoosh', { at: piv.position, volume: 0.5, jitter: 0.1 }); last = a; } });
    this.danger('hammer', piv, [{ p: new THREE.Vector3(0, -len, 0), r: o.big ? 2.1 : 1.6 }], o.big ? 21 : 17);
    return angle;
  }
  /** Beam turning just above the floor: jump over it. */
  roller(at: Place, o: { speed?: number; color?: Color; length?: number; height?: number } = {}): (t: number) => number {
    const name = `swiper_double_long_${o.color ?? 'red'}`, m = this.ctx.assets.model(name), part = this.ctx.assets.part(name), long = Math.max(part.size.x, part.size.z), k = (o.length ?? long) / long;
    m.scale.setScalar(k); const piv = new THREE.Group(); piv.add(m); piv.position.set(at.x, at.y + (o.height ?? 0), at.z); this.group.add(piv);
    const angle = (t: number): number => t * (o.speed ?? 1.6), alongX = part.size.x >= part.size.z, balls: { p: THREE.Vector3; r: number }[] = [], half = (long * k) / 2, y = (part.min.y + part.max.y) * 0.5 * k;
    for (let d = 0.9; d < half; d += 0.75) for (const g of [-1, 1]) balls.push({ p: new THREE.Vector3(alongX ? d * g : 0, y, alongX ? 0 : d * g), r: 0.45 });
    this.ticks.push({ update: (t) => { piv.rotation.y = angle(t); } });
    this.danger('roller', piv, balls, 14, 0.5);
    return angle;
  }
  saw(points: Place[], period: number, o: { phase?: number; rot?: number } = {}): void {
    const m = this.ctx.assets.model('sawblade'), piv = new THREE.Group(); m.rotation.z = Math.PI / 2; piv.add(m); piv.rotation.y = o.rot ?? 0; this.group.add(piv);
    const a = new THREE.Vector3(points[0].x, points[0].y, points[0].z), b = points[1] ? new THREE.Vector3(points[1].x, points[1].y, points[1].z) : a;
    this.ticks.push({ update: (t) => { const u = Math.sin((t / period + (o.phase ?? 0)) * Math.PI * 2) * 0.5 + 0.5; piv.position.lerpVectors(a, b, u); m.rotation.x = t * 9; } });
    this.danger('saw', piv, [{ p: new THREE.Vector3(), r: 1.25 }], 15);
  }
  /** Floor spikes; with a period they pop up and hide. */
  spikes(at: Place, o: { size?: 2 | 4; period?: number; phase?: number; up?: number } = {}): (t: number) => boolean {
    const n = o.size ?? 2, name = `floor_spikes_${n}x${n}x1`, m = this.ctx.assets.model(name); m.position.set(at.x, at.y, at.z); this.group.add(m);
    const out = (t: number): boolean => !o.period || (((t / o.period + (o.phase ?? 0)) % 1) + 1) % 1 < (o.up ?? 0.45);
    let k = 1;
    this.ticks.push({ update: (t, dt) => { const was = k > 0.5; k += ((out(t) ? 1 : 0) - k) * Math.min(1, dt * 18); m.position.y = at.y - (1 - k) * 0.95; if (!was && k > 0.5 && o.period) this.ctx.audio.sfx('grab_ledge', { at: m.position, volume: 0.4 }); } });
    const balls: { p: THREE.Vector3; r: number }[] = [], c = n / 4;
    for (const x of [-c, c]) for (const z of [-c, c]) balls.push({ p: new THREE.Vector3(x, 0.45, z), r: c * 0.95 });
    this.danger('spikes', m, balls, 9, 1.3, () => k > 0.6);
    return out;
  }
  tick(update: (t: number, dt: number) => void): void { this.ticks.push({ update }); }

  // ---- Coins ----
  coin(at: Place, value = 1): void { this.coins.push({ p: new THREE.Vector3(at.x, at.y, at.z), value, got: false, pull: null, phase: this.coins.length * 0.35 }); }
  coinLine(a: Place, b: Place, n: number, arc = 0): void { for (let i = 0; i < n; i++) { const t = n === 1 ? 0.5 : i / (n - 1); this.coin({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * arc, z: a.z + (b.z - a.z) * t }); } }
  get coinsTotal(): number { return this.coins.length; }
  resetCoins(): void { for (const c of this.coins) { c.got = false; c.pull = null; } this.coinsTaken = 0; }
  private buildCoins(): void {
    if (!this.coins.length) return;
    this.coinMesh?.removeFromParent();
    this.coinMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.42, 0.13, 18).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffc531, metalness: 0.75, roughness: 0.28, emissive: 0xb86a00, emissiveIntensity: 0.45 }), this.coins.length);
    this.coinMesh.castShadow = true; this.coinMesh.frustumCulled = false; this.group.add(this.coinMesh);
  }

  // ---- Per step and per frame ----
  /** First thing in the mode's fixedUpdate: machines move before characters do. */
  step(dt: number): void { this.time += dt; for (const t of this.ticks) t.update(this.time, dt); }
  /** After the characters moved: hazards and coins. */
  touch(dt: number): void {
    for (const d of this.dangers) {
      if (!d.active()) continue;
      let ready = false;
      for (const b of this.bodies) {
        const m = b.motor;
        if (!b.hazard || m.state === 'off' || Math.abs(m.pos.x - d.object.position.x) > 12 || Math.abs(m.pos.z - d.object.position.z) > 12 || Math.abs(m.pos.y - d.object.position.y) > 12) continue;
        if (!ready) { d.object.updateMatrixWorld(); ready = true; }
        for (const s of d.balls) {
          _p.copy(s.p).applyMatrix4(d.object.matrixWorld);
          const dx = m.pos.x - _p.x, dz = m.pos.z - _p.z, y = Math.max(m.pos.y, Math.min(m.pos.y + m.tuning.height, _p.y)) - _p.y, r = s.r + m.tuning.radius * 0.7;
          if (dx * dx + dz * dz + y * y > r * r) continue;
          const l = Math.hypot(dx, dz) || 1; _v.set(dx / l, 0, dz / l);
          if (b.hazard(d.kind, _v, d.power) !== false) { m.knock(_v.x * d.power, d.power * d.up, _v.z * d.power, 0.4); this.ctx.fx.burst('hit', _p); this.ctx.audio.sfx('hit_heavy', { at: _p }); }
          break;
        }
      }
    }
    if (this.time - this.coinAt > 0.9) this.coinChain = 0;
    for (const c of this.coins) {
      if (c.got) continue;
      if (c.pull) {
        _p.copy(c.pull.motor.pos).setY(c.pull.motor.pos.y + 1.1).sub(c.p); const d = _p.length();
        if (d < 0.8) {
          c.got = true; this.coinsTaken++; this.coinChain = Math.min(12, this.coinChain + 1); this.coinAt = this.time;
          c.pull.coin?.(c.value); this.onCoin?.(c.pull, c.value, c.p); this.ctx.fx.burst('coin', c.p, { count: 6 }); this.ctx.audio.sfx('coin', { at: c.p, pitch: 1 + this.coinChain * 0.045 });
        } else c.p.addScaledVector(_p, Math.min(1, (24 * dt) / d));
        continue;
      }
      for (const b of this.bodies) { if (!b.coin) continue; const p = b.motor.pos, dx = p.x - c.p.x, dz = p.z - c.p.z, dy = p.y + 1.1 - c.p.y; if (dx * dx + dz * dz + dy * dy < (b.reach ?? 6.2)) { c.pull = b; break; } }
    }
  }
  /** Drawing only. */
  update(_dt: number): void {
    const m = this.coinMesh; if (!m) return;
    const t = performance.now() * 0.001;
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i], k = c.got ? 0 : 1;
      _q.setFromAxisAngle(Y, t * 2.6 + c.phase); _m.compose(_p.set(c.p.x, c.p.y + Math.sin(t * 2.2 + c.phase) * 0.09, c.p.z), _q, _s.set(k, k, k)); m.setMatrixAt(i, _m);
    }
    _s.set(1, 1, 1); m.instanceMatrix.needsUpdate = true;
  }
}
