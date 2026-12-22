// Cutscenes and the boss camera. A scene is a list of shots; any button skips it.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import type { PlayerInput } from '../../core/input';
import type { CharacterMotor } from '../../game/motor';
import { G, type Physics } from '../../core/physics';
import { clamp, damp, dampAngle, lerp, smooth, wrapAngle } from '../../core/math';

export interface Shot {
  /** Seconds. */
  t: number;
  /** Camera and target at the start and at the end; functions are asked every frame. */
  from: THREE.Vector3 | (() => THREE.Vector3); to?: THREE.Vector3 | (() => THREE.Vector3);
  look: THREE.Vector3 | (() => THREE.Vector3); lookTo?: THREE.Vector3 | (() => THREE.Vector3);
  fov?: number; fovTo?: number; /** Ease from the last picture instead of cutting. */ blend?: number;
  enter?: () => void;
}
const V = (v: THREE.Vector3 | (() => THREE.Vector3)): THREE.Vector3 => (typeof v === 'function' ? v() : v);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _l = new THREE.Vector3(), _d = new THREE.Vector3();

export class Cine {
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.2, 1600);
  on = false;
  private shots: Shot[] = []; private i = 0; private t = 0; private done: (() => void) | null = null; private skippable = true; private wait = 0;
  private readonly p0 = new THREE.Vector3(); private readonly l0 = new THREE.Vector3(); private readonly look = new THREE.Vector3(); private f0 = 50; private seed = 0;
  constructor(private readonly ctx: Ctx, private readonly players: number) {}
  play(shots: Shot[], done: () => void, skippable = true): void {
    this.shots = shots; this.i = -1; this.t = 0; this.done = done; this.on = true; this.skippable = skippable; this.wait = 0.8;
    this.ctx.engine.setViews([this.camera]); this.ctx.ui.hud.show(false); this.next();
  }
  private next(): void {
    this.p0.copy(this.camera.position); this.l0.copy(this.look); this.f0 = this.camera.fov; this.i++; this.t = 0;
    const s = this.shots[this.i]; if (!s) { this.end(); return; }
    s.enter?.();
  }
  /** Start the next picture from where another camera was. */
  from(cam: THREE.PerspectiveCamera): void { this.camera.position.copy(cam.position); cam.getWorldDirection(_d); this.look.copy(cam.position).addScaledVector(_d, 12); this.camera.fov = cam.fov; }
  end(): void { if (!this.on) return; this.on = false; this.ctx.ui.hud.show(true); const d = this.done; this.done = null; d?.(); }
  /** True when a player asked to go on. Call once per fixed step. */
  step(dt: number): void {
    if (!this.on) return;
    this.wait -= dt; this.t += dt;
    let hit = false;
    for (let p = 0; p < this.players; p++) { const q = this.ctx.input.player(p as 0 | 1); for (const a of ['attack', 'jump', 'use'] as const) if (q.pressed(a)) hit = true; }
    if (hit && this.skippable && this.wait <= 0) { this.end(); return; }
    if (this.t >= this.shots[this.i].t) this.next();
  }
  draw(dt: number): void {
    if (!this.on) return;
    const s = this.shots[this.i]; if (!s) return;
    const k = clamp(this.t / s.t), e = smooth(k);
    _a.copy(V(s.from)); if (s.to) _a.lerp(_b.copy(V(s.to)), e);
    _l.copy(V(s.look)); if (s.lookTo) _l.lerp(_b.copy(V(s.lookTo)), e);
    let f = lerp(s.fov ?? 50, s.fovTo ?? s.fov ?? 50, e);
    if (s.blend) { const b = smooth(this.t / s.blend); if (b < 1) { _a.lerpVectors(this.p0, _b.copy(_a), b); _l.lerpVectors(this.l0, _b.copy(_l), b); f = lerp(this.f0, f, b); } }
    this.camera.position.copy(_a); this.look.copy(_l); this.camera.up.set(0, 1, 0); this.camera.lookAt(_l);
    shake(this.camera, this.ctx, (this.seed += dt));
    if (Math.abs(f - this.camera.fov) > 0.02) { this.camera.fov = f; this.camera.updateProjectionMatrix(); }
  }
}
export function shake(cam: THREE.PerspectiveCamera, ctx: Ctx, t: number, k = 1): void {
  const s = ctx.engine.shakeAmount; if (s < 0.004) return;
  const q = s * s * k, u = t * 27; cam.position.x += Math.sin(u * 1.13) * 0.6 * q; cam.position.y += Math.sin(u * 1.71 + 2) * 0.6 * q; cam.rotateZ(Math.sin(u * 1.37 + 4) * 0.045 * q);
}

/** Behind the hero, looking past them at the boss: both stay in the picture, whether she walks or flies. The mouse may look round; it swings back. */
export class BossCam {
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.2, 1600);
  yaw = 0; distance = 11.5; pitch = 0.3;
  /** 0 = follow the hero only, 1 = frame the boss. */
  weight = 1;
  private offYaw = 0; private offPitch = 0; private idle = 9; private readonly at = new THREE.Vector3(); private readonly look = new THREE.Vector3(); private dist = 11; private gy = 0; private seed = Math.random() * 9; private w = 1; private lift = 0;
  constructor(private readonly ctx: Ctx, private readonly physics: Physics) {}
  snap(m: CharacterMotor, boss: THREE.Vector3): void { this.at.copy(m.pos); this.gy = m.pos.y; this.yaw = Math.atan2(boss.x - m.pos.x, boss.z - m.pos.z); this.offYaw = this.offPitch = 0; this.dist = this.distance; this.look.copy(m.pos).setY(m.pos.y + 2.4); }
  update(dt: number, alpha: number, m: CharacterMotor, input: PlayerInput | null, boss: THREE.Vector3, size: number): void {
    m.at(alpha, _a);
    if (input) {
      const lx = input.look.x, ly = input.look.y; this.idle = lx || ly ? 0 : this.idle + dt;
      this.offYaw = wrapAngle(this.offYaw - lx); this.offPitch = clamp(this.offPitch + ly, -0.7, 0.9); if (input.pressed('recenter')) this.idle = 9; input.look.x = input.look.y = 0;
    }
    if (this.idle > 1.4) { this.offYaw = dampAngle(this.offYaw, 0, 2.6, dt); this.offPitch = damp(this.offPitch, 0, 2.6, dt); }
    this.w = damp(this.w, this.weight, 3, dt);
    const dx = boss.x - _a.x, dz = boss.z - _a.z, d = Math.hypot(dx, dz), near = clamp((d - 3) / 6);
    // Right under her the direction flips quickly: turn slower the closer she is.
    this.yaw = dampAngle(this.yaw, d > 1.5 ? Math.atan2(dx, dz) : this.yaw, (0.6 + 3.4 * near) * this.w, dt);
    if (m.grounded || m.state === 'climb') this.gy = damp(this.gy, _a.y, 9, dt); else if (_a.y < this.gy || _a.y > this.gy + 3) this.gy = damp(this.gy, _a.y > this.gy ? _a.y - 3 : _a.y, 12, dt);
    this.at.x = damp(this.at.x, _a.x, 16, dt); this.at.z = damp(this.at.z, _a.z, 16, dt); this.at.y = damp(this.at.y, this.gy, 12, dt);
    // The higher she is, the lower the camera sits and the more it looks up.
    const up = clamp((boss.y - this.at.y - size) / Math.max(10, d)); this.lift = damp(this.lift, up * this.w, 3, dt);
    const pitch = clamp(this.pitch - this.lift * 0.38 + (1 - near) * 0.16 + this.offPitch, -0.12, 1.2), y = this.yaw + this.offYaw, c = Math.cos(pitch);
    _d.set(-Math.sin(y) * c, Math.sin(pitch), -Math.cos(y) * c); _l.copy(this.at); _l.y += 2.1;
    let want = this.distance + size * 0.7 * (1 - clamp((d - 8) / 12)) * this.w;
    const h = this.physics.sweepBall(_l, _d, 0.4, want, G.WORLD); if (h) want = Math.max(2.4, h.dist - 0.05);
    this.dist = want < this.dist ? damp(this.dist, want, 22, dt) : damp(this.dist, want, 3.5, dt);
    this.camera.position.copy(_l).addScaledVector(_d, this.dist); if (this.camera.position.y < this.at.y + 0.5) this.camera.position.y = this.at.y + 0.5;
    // Aim between the two, but never lose the hero.
    const k = 0.36 * this.w * (1 - clamp(Math.abs(this.offYaw) / 1.2)); _b.copy(this.at); _b.y += 2.6;
    const far = Math.min(1, 26 / Math.max(1, d)); _b.x += dx * far * k; _b.z += dz * far * k; _b.y += (clamp(boss.y - this.at.y - 1, -2, 16) * k + (1 - clamp((d - 6) / 12)) * size * 0.16 * this.w) * 1.05;
    // The hero never slides under the lower edge, however high she flies.
    const cp = this.camera.position, hd = Math.max(1, Math.hypot(this.at.x - cp.x, this.at.z - cp.z)), ld = Math.hypot(_b.x - cp.x, _b.z - cp.z), top = cp.y + Math.tan(Math.min(1.2, Math.atan2(this.at.y + 1 - cp.y, hd) + 0.27)) * ld; if (_b.y > top) _b.y = top;
    this.look.lerp(_b, 1 - Math.exp(-9 * dt)); this.camera.up.set(0, 1, 0); this.camera.lookAt(this.look);
    shake(this.camera, this.ctx, (this.seed += dt));
  }
}
