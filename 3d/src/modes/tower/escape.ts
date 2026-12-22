// The way out: grab the handle under a rocket or a balloon and fly while the tower goes down behind you.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { clamp, damp, smooth, type Rng } from '../../core/math';
import { Kit } from '../../game/kit';
import type { Runner } from './race';
import type { Tower } from './tower';
import * as P from './props';
import type { Magnus } from '../../creatures/magnus';

const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _r = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export const RIDE = 8.2;
const TAIL = 5.4;

export class Escape {
  readonly craft: { object: THREE.Group; flame: THREE.Object3D }; readonly kit: Kit;
  t = -1; private readonly out = new THREE.Vector3(); private readonly side = new THREE.Vector3();
  private readonly pos = new THREE.Vector3(); private readonly was = new THREE.Vector3(); private sway = 0; private swayV = 0; private riders: Runner[] = []; private boom = 0.7; private fell = -999; private act = 0; private readonly narrow: number; private readonly shift = new THREE.Vector3();
  constructor(private readonly ctx: Ctx, private readonly tower: Tower, private readonly goal: THREE.Vector3, readonly kind: 'rocket' | 'balloon', private readonly rng: Rng, private readonly magnus: Magnus | null = null) {
    this.narrow = tower.theme.id === 1 ? 0.4 : 1; // the cellar has walls: there the way out is straight up
    this.craft = kind === 'rocket' ? P.rocket() : P.balloon(); const rope = P.tail(TAIL); rope.position.y = -TAIL; this.craft.object.add(rope); ctx.scene.add(this.craft.object);
    tower.sections[tower.sections.length - 1].b.dir(1, 0, this.out).normalize().applyAxisAngle(UP, -1.65); // past the finish sign, not through it
    this.side.set(this.out.z, 0, -this.out.x);
    this.kit = new Kit(ctx); this.pos.copy(goal); this.was.copy(goal);
    // Coins stand along the way in three arcs, now left, now right.
    for (let g = 0; g < 3; g++) for (let i = 0; i < 6; i++) { const t = 2 + g * 1.75 + i * 0.2; this.path(t, _p); _p.addScaledVector(this.side, [5, -5.5, 3][g] * Math.sin(((i + 1) / 7) * Math.PI) + [2, -2, 0][g]); this.kit.coin({ x: _p.x, y: _p.y + 1, z: _p.z }); }
    this.kit.finish(); this.pose(0);
  }
  /** Feet of the rider, without the swaying. */
  private path(t: number, o: THREE.Vector3): THREE.Vector3 {
    t = t < 7 ? t : 7 + (1 - Math.exp(-(t - 7) / 2.2)) * 2.2; // up there the flight becomes a slow drift
    const up = this.kind === 'rocket' ? 3.8 * t + 1.25 * t * t : 4.4 * t + 0.95 * t * t, k = Math.max(0, t - 0.9); return o.copy(this.goal).addScaledVector(this.out, (k * k * 1.3 + k * 1.5) * this.narrow).setY(this.goal.y + up);
  }
  start(riders: Runner[]): void {
    this.t = 0; this.riders = riders; for (const r of riders) { r.motor.state = 'off'; r.motor.vel.set(0, 0, 0); this.kit.bodies.push({ motor: r.motor, reach: 9, coin: (v) => { r.coins += v; } }); }
    this.ctx.audio.sfx(this.kind === 'rocket' ? 'board_boost' : 'whoosh', { at: this.goal }); this.ctx.audio.sfx('giant_roar', { volume: 0.9 }); this.ctx.engine.shake(0.7, 1.4); this.ctx.fx.burst('smoke_puff', this.goal, { count: 12, scale: 1.6 }); this.fell = -20;
  }
  get active(): boolean { return this.t >= 0; }
  get done(): boolean { return this.t >= RIDE; }

  /** steer -1..1 to the left or right as seen by the rider. */
  step(dt: number, steer: number, lava: number): void {
    this.kit.step(dt); if (this.t < 0) return; this.t += dt; const { t, ctx, tower } = this;
    this.swayV += (steer * 46 - this.swayV * 3.4 - this.sway * 2) * dt; this.sway = clamp(this.sway + this.swayV * dt, -9, 9);
    this.was.copy(this.pos); this.path(t, this.pos); this.shift.copy(this.side).multiplyScalar(this.sway); this.pos.add(this.shift);
    this.riders.forEach((r, i) => { const m = r.motor, o = this.riders.length > 1 ? (i ? 0.75 : -0.75) : 0; m.prev.copy(m.pos); m.prevYaw = m.yaw; m.pos.copy(this.pos).addScaledVector(this.side, o); m.yaw = Math.atan2(this.out.x, this.out.z) + Math.sin(t * 2.2) * 0.25; m.vel.set(0, 0, 0); });
    this.kit.touch(dt);
    // From below the storeys lean over and go down one after another.
    const front = lava - 8 + (tower.height - lava + 24) * smooth((t - 0.5) / 5.2); if (front > this.fell) { this.fell = front; tower.collapse(front, Math.atan2(this.out.z, -this.out.x)); }
    if ((this.boom -= dt) <= 0 && t < 7) { this.boom = 0.26; const a = this.rng.range(0, 6.28); _p.set(Math.sin(a) * 15, Math.min(tower.height, front) - this.rng.range(0, 9), Math.cos(a) * 15); ctx.fx.burst(this.rng.chance(0.4) && t > 1.6 ? 'explosion' : 'debris', _p, { scale: 2.2 }); ctx.audio.sfx(this.rng.chance(0.5) ? 'explosion' : 'crumble', { at: _p, volume: 0.6 }); ctx.engine.shake(0.32, 0.4); }
this.rage(dt, lava);
  }
  /** Magnus climbs out of the lava where his tower stood, strikes at the rider a moment too late, and roars after them. */
  private rage(dt: number, lava: number): void {
    const m = this.magnus, t = this.t, { ctx } = this; if (!m || t < 1.1) return;
    if (this.act === 0) { this.act = 1; m.root.visible = true; m.root.rotation.y = Math.atan2(this.out.x, this.out.z); m.root.position.copy(this.out).multiplyScalar(-24); m.play('rise', { blend: 0.001 }); _p.copy(m.root.position).setY(lava + 1); ctx.fx.burst('explosion', _p, { scale: 5 }); ctx.audio.sfx('giant_slam', { volume: 0.8 }); }
    if (this.act === 1 && t > 3.9) { this.act = 2; m.play('sweep', { side: this.sway > 0 ? 1 : -1 }); }
    if (this.act === 2 && t > 5) { this.act = 3; ctx.audio.sfx('whoosh', {}); ctx.engine.shake(0.7, 0.6); }
    if (this.act === 3 && t > 6.1) { this.act = 4; m.play('roar'); ctx.audio.sfx('giant_roar', { volume: 0.7 }); }
    m.setLevel(lava); m.lookAt(this.pos); m.update(dt);
  }
  private pose(alpha: number): void {
    const o = this.craft.object, now = performance.now() * 0.001; _p.lerpVectors(this.was, this.pos, alpha); if (this.t < 0) _p.y += Math.sin(now * 1.6) * 0.18; o.position.copy(_p); o.position.y += 2.15 + TAIL;
    _q.copy(this.out).multiplyScalar(clamp(this.t - 0.9, 0, 3) * 0.1).addScaledVector(this.side, this.swayV * 0.016); o.quaternion.setFromUnitVectors(UP, _r.set(_q.x, 1, _q.z).normalize()); o.position.addScaledVector(_q, TAIL * 0.8);
    this.craft.flame.scale.set(1, (this.t >= 0 ? 1.25 : 0.35) + Math.sin(now * 47) * 0.12, 1);
  }
  update(dt: number, alpha: number): void {
    this.pose(this.t < 0 ? 0 : alpha); this.kit.update(dt); if (this.t >= 0) { _p.copy(this.craft.object.position).setY(this.craft.object.position.y - (this.kind === 'rocket' ? 2 : 0)); if (this.kind === 'rocket') this.ctx.fx.burst('smoke_puff', _p, { count: 2, scale: 1.4 }); }
  }
  /** Looks back at the rider with the falling tower behind. */
  camera(dt: number, cam: THREE.PerspectiveCamera, first: boolean): void {
    const t = Math.max(0, this.t), far = 11.5 + t * 0.9, turn = 0.75 - smooth(t / 3) * 0.55; _p.copy(this.craft.object.position).setY(this.craft.object.position.y - TAIL - 0.6);
    _q.copy(this.out).applyAxisAngle(UP, turn).multiplyScalar(far).add(_p); _q.y += 2.4 + smooth((t - 1) / 3) * 2.6; if (first) cam.position.lerp(_q, 1 - Math.exp(-3.4 * dt)); else cam.position.copy(_q);
    cam.position.x = damp(cam.position.x, _q.x, 7, dt); cam.position.y = damp(cam.position.y, _q.y, 9, dt); cam.position.z = damp(cam.position.z, _q.z, 7, dt); _r.copy(_p); _r.y += 2.6 - smooth((t - 0.6) / 2.5) * 2.2; cam.lookAt(_r);
    const aside = smooth((t - RIDE + 1) / 1.6); if (aside > 0) { cam.rotateY(-0.42 * aside); cam.rotateX(-0.06 * aside); } // makes room for the results
    const s = this.ctx.engine.shakeAmount, k = s * s, n = performance.now() * 0.03; cam.position.x += Math.sin(n * 1.1) * 0.5 * k; cam.position.y += Math.sin(n * 1.7) * 0.5 * k; if (Math.abs(cam.fov - 64) > 0.1) { cam.fov = 64; cam.updateProjectionMatrix(); }
  }
}
