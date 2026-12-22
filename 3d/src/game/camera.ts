// Third-person camera made for a child: it never needs the mouse, but obeys it at once.
import * as THREE from 'three';
import type { Engine } from '../core/engine';
import { G, type Physics } from '../core/physics';
import type { PlayerInput } from '../core/input';
import type { CharacterMotor } from './motor';
import { clamp, damp, dampAngle, wrapAngle } from '../core/math';

const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3(), _s = new THREE.Vector3();

export class FollowCamera {
  readonly camera: THREE.PerspectiveCamera;
  yaw = 0; pitch = 0.32; distance = 9.5; height = 2.0; fov = 62;
  minPitch = -0.55; maxPitch = 1.25;
  /** Turn behind the player when nobody touches the camera. 0 = never. */
  auto = 1;
  /** Preferred pitch for the automatic camera; levels can tilt it to show what is below or above. */
  autoPitch: number | null = null;
  /** Look at this point as well, keeping both on screen (boss, rival). */
  focus: THREE.Vector3 | null = null;
  /** Extra FOV from speed, set by the mode, 0..1. */
  rush = 0;
  /** Radius of free air round the world's middle (0 = no limit). Where the scenery begins, the camera climbs over it instead of backing into it. */
  air = 0;
  private readonly at = new THREE.Vector3();
  private readonly slide = new THREE.Vector3();
  private dist = 9.5; private idle = 9; private groundY = 0; private rushNow = 0; private seed = Math.random() * 100;

  constructor(private readonly engine: Engine, private readonly physics: Physics | null, fov = 62) {
    this.fov = fov;
    this.camera = new THREE.PerspectiveCamera(fov, 1, 0.15, 900);
  }
  snap(motor: CharacterMotor, yaw = motor.yaw): void {
    this.yaw = yaw; this.at.copy(motor.pos); this.groundY = motor.pos.y; this.dist = this.distance; this.idle = 9; this.slide.set(0, 0, 0);
  }
  update(dt: number, alpha: number, motor: CharacterMotor, input: PlayerInput | null): void {
    motor.at(alpha, _t);
    if (input) {
      const lx = input.look.x, ly = input.look.y;
      this.yaw = wrapAngle(this.yaw - lx); this.pitch = clamp(this.pitch + ly, this.minPitch, this.maxPitch);
      this.idle = lx || ly ? 0 : this.idle + dt;
      if (input.pressed('recenter')) { this.yaw = motor.yaw; this.idle = 9; }
      input.look.x = input.look.y = 0;
    } else this.idle += dt;

    // Automatic turn: faster when running sideways, none when running straight at the camera.
    if (this.auto > 0 && this.idle > 1.1 && motor.pace > 0.25 && !this.focus) {
      const diff = wrapAngle(motor.yaw - this.yaw), side = Math.abs(Math.sin(diff));
      if (Math.abs(diff) < 2.5) this.yaw = dampAngle(this.yaw, motor.yaw, (0.5 + side * 1.5) * this.auto, dt);
      if (this.autoPitch !== null) this.pitch = damp(this.pitch, this.autoPitch, 0.9, dt);
    }
    if (this.focus) {
      const want = Math.atan2(this.focus.x - _t.x, this.focus.z - _t.z);
      if (this.idle > 0.6) this.yaw = dampAngle(this.yaw, want, 3.2, dt);
    }

    // Small hops do not move the picture; climbing and falling do.
    if (motor.grounded || motor.state === 'climb') this.groundY = damp(this.groundY, _t.y, 9, dt);
    else if (_t.y < this.groundY) this.groundY = damp(this.groundY, _t.y, 16, dt);
    else { const lag = Math.min(3.2, this.dist * 0.32); if (_t.y > this.groundY + lag) this.groundY = damp(this.groundY, _t.y - lag, 9, dt); } // a near camera must not lose the hero over the top edge
    this.at.x = damp(this.at.x, _t.x, 20, dt); this.at.z = damp(this.at.z, _t.z, 20, dt); this.at.y = damp(this.at.y, this.groundY, 14, dt);

    const heroY = _t.y; let cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    if (this.air > 0) {
      const ux = -Math.sin(this.yaw), uz = -Math.cos(this.yaw), b = this.at.x * ux + this.at.z * uz, c = this.at.x * this.at.x + this.at.z * this.at.z - this.air * this.air, room = c < 0 ? Math.sqrt(b * b - c) - b : 0;
      if (this.distance * cp > room) { cp = Math.min(cp, Math.max(room / this.distance, 0.5)); sp = Math.sqrt(1 - cp * cp); }
    }
    _d.set(-Math.sin(this.yaw) * cp, sp, -Math.cos(this.yaw) * cp);
    _t.copy(this.at); _t.y += this.height;
    let want = this.distance * (1 + Math.max(0, this.pitch - 0.5) * 0.25);
    if (this.physics) {
      let h = this.physics.sweepBall(_t, _d, 0.35, want, G.WORLD);
      // Running close along a wall: the camera slides along it instead of jumping into the hero's neck.
      _s.set(0, 0, 0);
      if (h && h.dist < want * 0.75 && Math.abs(h.normal.y) < 0.4) {
        const reach = want * 0.94, deep = (_t.x + _d.x * reach - h.point.x) * h.normal.x + (_t.z + _d.z * reach - h.point.z) * h.normal.z - 0.42;
        if (deep < 0) { _s.set(_d.x * reach - h.normal.x * deep, _d.y * reach, _d.z * reach - h.normal.z * deep); if (_s.lengthSq() > h.dist * h.dist * 1.4) _s.normalize().sub(_d); else _s.set(0, 0, 0); }
      }
      this.slide.lerp(_s, 1 - Math.exp(-14 * dt));
      if (this.slide.lengthSq() > 1e-5) { _d.add(this.slide).normalize(); h = this.physics.sweepBall(_t, _d, 0.35, want, G.WORLD); }
      if (h) want = Math.max(1.6, h.dist - 0.05);
    }
    this.dist = want < this.dist ? damp(this.dist, want, 30, dt) : damp(this.dist, want, 4, dt);
    this.camera.position.copy(_t).addScaledVector(_d, this.dist);
    // Close to the hero the camera bows its head, or only a helmet would stay at the lower edge.
    _o.copy(_t); _o.y -= this.dist < 3.4 ? (3.4 - this.dist) * 0.2 : 0;
    // Pushed close by a wall or a floor, it follows the hero with its eyes instead of losing them over the edge.
    _o.y += Math.max(0, heroY + 1.2 - _o.y) * clamp((7 - this.dist) / 3.5);
    _o.y -= Math.max(0, _o.y - heroY - 2.8) * clamp((11 - this.dist) / 4);
    this.camera.lookAt(_o);

    const s = this.engine.shakeAmount;
    if (s > 0.002) {
      const t = performance.now() * 0.001 * 27 + this.seed, k = s * s;
      this.camera.position.x += Math.sin(t * 1.13) * 0.55 * k; this.camera.position.y += Math.sin(t * 1.71 + 2) * 0.55 * k;
      this.camera.rotateZ(Math.sin(t * 1.37 + 4) * 0.05 * k);
    }
    this.rushNow = damp(this.rushNow, this.rush, 5, dt);
    const fov = this.fov + this.rushNow * 16;
    if (Math.abs(fov - this.camera.fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }
}
