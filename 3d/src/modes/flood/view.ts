// The camera over the shoulder, and through the eyes. In a tight tunnel it moves in by itself.
import * as THREE from 'three';
import type { Engine } from '../../core/engine';
import type { PlayerInput } from '../../core/input';
import { clamp, damp, dampAngle, wrapAngle } from '../../core/math';
import { SOLID, newRayHit, type VoxelWorld } from '../../voxel';
import type { VoxelMotor } from './motor';
import type { Miner } from './miner';

const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _q = new THREE.Vector3(), hit = newRayHit();
export class ShoulderView {
  readonly camera: THREE.PerspectiveCamera; yaw = 0; pitch = 0.18; first = false; distance = 5.6; side = 1.15;
  /** Turns behind the hero by itself: for those without a mouse. */ auto = false;
  /** 0 = outside, 1 = the eyes. The body is hidden above 0.6. */ inside = 0;
  private y = 0; private dist = 5.6; private idle = 9; private seed = Math.random() * 100; fov = 66; private shift = 1;
  constructor(private readonly engine: Engine, private readonly w: VoxelWorld) { this.camera = new THREE.PerspectiveCamera(this.fov, 1, 0.12, 1600); }
  /** Turn towards a direction: the scripted player looks where it works. */
  follow(d: THREE.Vector3, dt: number): void { this.yaw = dampAngle(this.yaw, Math.atan2(d.x, d.z), 7, dt); this.pitch = damp(this.pitch, clamp(-Math.asin(clamp(d.y, -1, 1)), -1.4, 1.4), 7, dt); }
  snap(m: VoxelMotor, yaw: number): void { this.yaw = yaw; this.y = m.pos.y; this.dist = this.distance; }

  update(dt: number, alpha: number, miner: Miner, input: PlayerInput | null): void {
    const m = miner.motor; m.at(alpha, _p); const duo = this.auto;
    if (input) { const { x, y } = input.look; this.yaw = wrapAngle(this.yaw - x); this.pitch = clamp(this.pitch + y, -1.5, 1.5); this.idle = x || y ? 0 : this.idle + dt; input.look.x = input.look.y = 0; }
    if (duo && this.idle > 0.8 && m.pace > 0.2) { const diff = wrapAngle(m.yaw - this.yaw), side = Math.abs(Math.sin(diff)); if (Math.abs(diff) < 2.6) this.yaw = dampAngle(this.yaw, m.yaw, 0.6 + side * 1.6, dt); this.pitch = damp(this.pitch, 0.5, 1, dt); }
    // No room behind the back: look from above. In a pit that shows everything, in a tunnel the eyes take over.
    if (duo && this.idle > 0.8 && this.dist < 4.2) this.pitch = damp(this.pitch, 1.15, 2.4, dt);
    // Steps and small hops are eased, falls are followed.
    this.y = Math.abs(_p.y - this.y) > 6 ? _p.y : damp(this.y, _p.y, m.grounded || m.climbing ? 15 : 34, dt);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), sx = Math.sin(this.yaw), sz = Math.cos(this.yaw); _d.set(sx * cp, -sp, sz * cp); _r.set(-sz, 0, sx);
    const eyeY = this.y + 1.72; _q.set(_p.x, eyeY, _p.z);
    // Shoulder first, then back; each only as far as there is room.
    const wantSide = this.first ? 0 : duo ? 0 : this.side; let room = this.free(_q, _r, wantSide + 0.3) - 0.3; this.shift = damp(this.shift, clamp(room, 0, wantSide), 16, dt);
    _q.addScaledVector(_r, this.shift); _q.y += this.first ? 0 : this.free(_q, UP, 0.75) * 0.6;
    const far = this.first ? 0 : (duo ? 8.6 : this.distance) * (1 + Math.max(0, this.pitch - 0.6) * 0.25); _d.negate(); room = far ? Math.max(0, this.back(_q, _d, far) - 0.28) : 0; _d.negate();
    this.dist = room < this.dist ? damp(this.dist, room, 34, dt) : damp(this.dist, room, 5, dt);
    this.inside = this.first ? 1 : clamp((2.4 - this.dist) / 0.9);
    if (this.inside > 0) { _q.x += (_p.x - _q.x) * this.inside; _q.z += (_p.z - _q.z) * this.inside; _q.y += (eyeY - _q.y) * this.inside; }
    this.camera.position.copy(_q).addScaledVector(_d, -this.dist * (1 - this.inside)); this.camera.lookAt(_r.copy(this.camera.position).add(_d));
    miner.eye.copy(this.camera.position); miner.look.copy(_d);
    // The ray starts beside the hero, so that nothing between the camera and the back is ever dug.
    if (this.inside < 1) miner.eye.addScaledVector(_d, Math.max(0, _q.copy(_p).sub(this.camera.position).dot(_d) - 0.2));
    const s = this.engine.shakeAmount; if (s > 0.002) { const t = performance.now() * 0.027 + this.seed, k = s * s; this.camera.position.x += Math.sin(t * 1.13) * 0.4 * k; this.camera.position.y += Math.sin(t * 1.71 + 2) * 0.4 * k; this.camera.rotateZ(Math.sin(t * 1.37 + 4) * 0.045 * k); }
    const fov = this.fov + (m.state === 'dash' ? 8 : 0) + (this.first ? 6 : 0); if (Math.abs(fov - this.camera.fov) > 0.05) { this.camera.fov = damp(this.camera.fov, fov, 9, dt); this.camera.updateProjectionMatrix(); }
  }
  private free(from: THREE.Vector3, dir: THREE.Vector3, max: number): number { if (max <= 0) return 0; const h = this.w.raycast(from, dir, max, hit, false); return h.hit ? h.t : max; }
  /** Way back for the camera: a thick ray, leaves do not count. */
  private back(from: THREE.Vector3, dir: THREE.Vector3, max: number): number {
    for (let t = 0.3; t < max; t += 0.22) { const x = from.x + dir.x * t, y = from.y + dir.y * t, z = from.z + dir.z * t; for (let k = 0; k < 6; k++) if (SOLID[this.w.get(x + OX[k], y + OY[k], z + OZ[k])]) return t; if (this.w.lavaDepth(x, y - 0.3, z) > 0) return t; }
    return max;
  }
}
const UP = new THREE.Vector3(0, 1, 0), OX = [0.22, -0.22, 0, 0, 0, 0], OY = [0, 0, 0.22, -0.22, 0, 0], OZ = [0, 0, 0, 0, 0.22, -0.22];
