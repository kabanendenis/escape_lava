// How every hero moves: the player and the bots share this exact code, so bots can never cheat physics.
// Run, double jump, dash, ledge climb, bounce pads, moving platforms, conveyor belts, ice, knockback.
import * as THREE from 'three';
import { G, groups, RAPIER, type Collider, type Physics, type Surface, type Tag } from '../core/physics';
import type { MoveIntent } from '../core/types';
import { approach, clamp, dampAngle, wrapAngle } from '../core/math';

export interface MotorTuning {
  speed: number; accel: number; airAccel: number; friction: number;
  jumpSpeed: number; airJumpSpeed: number; airJumps: number;
  gravity: number; fallGravity: number; cutGravity: number; maxFall: number;
  dashSpeed: number; dashTime: number; dashCooldown: number; airDashes: number;
  coyote: number; buffer: number; turn: number;
  radius: number; height: number; grab: boolean;
}
/** Single jump ≈ 2.9 up and 6.5 across at full speed; double ≈ 5.0 up and 11.5 across; a dash adds about 4. */
export const DEFAULT_TUNING: MotorTuning = {
  speed: 9.2, accel: 85, airAccel: 46, friction: 70,
  jumpSpeed: 13.4, airJumpSpeed: 11.8, airJumps: 1,
  gravity: 31, fallGravity: 41, cutGravity: 78, maxFall: 34,
  dashSpeed: 23, dashTime: 0.17, dashCooldown: 0.75, airDashes: 1,
  coyote: 0.12, buffer: 0.14, turn: 16,
  radius: 0.5, height: 2.2, grab: true,
};
export type MotorState = 'move' | 'dash' | 'climb' | 'knocked' | 'frozen' | 'off';
export type MotorEvent = 'jump' | 'airjump' | 'land' | 'dash' | 'climb' | 'bounce' | 'step' | 'knock';

const UP = { x: 0, y: 1, z: 0 }, DOWN = { x: 0, y: -1, z: 0 };
const _d = new THREE.Vector3(), _p = new THREE.Vector3(), _f = new THREE.Vector3(), _m = new THREE.Vector3(), _r = { x: 0, y: 0, z: 0 };
const WORLD_ONLY = groups(0xffff, G.WORLD | G.NOCAM);

export class CharacterMotor {
  /** Feet position after the last fixed step. */
  readonly pos = new THREE.Vector3();
  readonly prev = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  /** Heading, radians: 0 looks along +Z. */
  yaw = 0; prevYaw = 0;
  state: MotorState = 'move';
  grounded = false;
  readonly groundNormal = new THREE.Vector3(0, 1, 0);
  groundTag: Tag | undefined;
  surface: Surface = 'stone';
  /** Horizontal speed as a fraction of tuning.speed, for animation. */
  pace = 0;
  airTime = 0;
  dashCd = 0;
  /** Extra velocity from wind, magnets and pushes; the caller resets it each step. */
  readonly push = new THREE.Vector3();
  speedMult = 1; jumpMult = 1;
  /** Turn to the movement direction. Combat modes set faceYaw to strafe instead. */
  faceYaw: number | null = null;
  tuning: MotorTuning;
  onEvent: ((e: MotorEvent, power: number) => void) | null = null;
  readonly body: RAPIER.RigidBody;
  readonly collider: Collider;

  private coyote = 0; private buffer = 0; private airJumps = 0; private airDashes = 0; private dashLeft = 0;
  private cut = false; private rising = false; private stun = 0; private stride = 0; private snapOff = 0;
  private climbT = 0; private climbDur = 0.28; private readonly climbFrom = new THREE.Vector3(); private readonly climbTo = new THREE.Vector3();
  private readonly dashDir = new THREE.Vector3(); private readonly carry = new THREE.Vector3();

  constructor(readonly physics: Physics, at: THREE.Vector3Like, tuning: Partial<MotorTuning> = {}) {
    const t = (this.tuning = { ...DEFAULT_TUNING, ...tuning });
    this.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y + t.height / 2, at.z));
    this.collider = physics.world.createCollider(
      RAPIER.ColliderDesc.capsule(t.height / 2 - t.radius, t.radius).setCollisionGroups(groups(G.CHARACTER, G.DEBRIS | G.SENSOR | G.PROJECTILE)), this.body);
    this.pos.copy(at as THREE.Vector3); this.prev.copy(this.pos);
  }
  dispose(): void { this.physics.world.removeRigidBody(this.body); }

  teleport(at: THREE.Vector3Like, yaw = this.yaw): void {
    this.pos.copy(at as THREE.Vector3); this.prev.copy(this.pos); this.yaw = this.prevYaw = yaw;
    this.vel.set(0, 0, 0); this.carry.set(0, 0, 0); this.state = 'move'; this.stun = 0; this.dashLeft = 0; this.grounded = false; this.coyote = 0; this.buffer = 0;
    const c = { x: at.x, y: at.y + this.tuning.height / 2, z: at.z };
    this.body.setTranslation(c, true); this.body.setNextKinematicTranslation(c);
  }
  /** Launch the character; control comes back after `stun` seconds. */
  knock(x: number, y: number, z: number, stun = 0.35): void {
    this.vel.set(x, y, z); this.state = 'knocked'; this.stun = stun; this.snapOff = 0.15; this.grounded = false; this.dashLeft = 0; this.rising = false;
    this.onEvent?.('knock', Math.hypot(x, y, z));
  }
  bounce(speed: number): void {
    this.vel.y = speed; this.grounded = false; this.coyote = 0; this.snapOff = 0.12; this.stepGrace = 0; this.airJumps = this.tuning.airJumps; this.airDashes = this.tuning.airDashes; this.rising = false; this.cut = false;
    if (this.state === 'dash' || this.state === 'climb') this.state = 'move';
    this.onEvent?.('bounce', speed);
  }
  /** Give the air jump and air dash back, e.g. after a hit or a ring. */
  refresh(): void { this.airJumps = this.tuning.airJumps; this.airDashes = this.tuning.airDashes; this.dashCd = 0; }
  get dashReady(): number { return 1 - clamp(this.dashCd / this.tuning.dashCooldown); }

  step(dt: number, want: MoveIntent): void {
    const t = this.tuning;
    this.prev.copy(this.pos); this.prevYaw = this.yaw;
    this.dashCd = Math.max(0, this.dashCd - dt); this.snapOff = Math.max(0, this.snapOff - dt);
    if (this.state === 'off') return;
    if (this.state === 'climb') { this.climb(dt); return; }
    if (this.state === 'knocked' && (this.stun -= dt) <= 0 && (this.grounded || this.stun < -0.25)) this.state = 'move';
    const free = this.state === 'move' || this.state === 'dash';

    this.buffer = want.jump && free ? t.buffer : Math.max(0, this.buffer - dt);
    this.coyote = this.grounded ? t.coyote : Math.max(0, this.coyote - dt);

    // ---- Horizontal ----
    const grip = this.grounded ? this.groundTag?.grip ?? 1 : 1;
    const wx = free ? want.x : 0, wz = free ? want.z : 0, amount = Math.min(1, Math.hypot(wx, wz));
    const speed = t.speed * this.speedMult;
    if (this.state === 'dash') {
      this.vel.x = this.dashDir.x * t.dashSpeed; this.vel.z = this.dashDir.z * t.dashSpeed; this.vel.y = 0;
      if ((this.dashLeft -= dt) <= 0) { this.state = 'move'; this.vel.x = this.dashDir.x * speed * 1.15; this.vel.z = this.dashDir.z * speed * 1.15; }
    } else if (this.state !== 'frozen') {
      const tx = wx * speed, tz = wz * speed;
      const rate = this.state === 'knocked' ? (this.grounded ? 30 : 5) : (this.grounded ? (amount > 0.05 ? t.accel : t.friction) * grip * grip : t.airAccel * (amount > 0.05 ? 1 : 0.55));
      const dx = tx - this.vel.x, dz = tz - this.vel.z, d = Math.hypot(dx, dz), k = d > 1e-5 ? Math.min(1, (rate * dt) / d) : 0;
      this.vel.x += dx * k; this.vel.z += dz * k;
    } else { this.vel.x = approach(this.vel.x, 0, 60 * dt); this.vel.z = approach(this.vel.z, 0, 60 * dt); }

    // ---- Heading ----
    if (this.faceYaw !== null) this.yaw = dampAngle(this.yaw, this.faceYaw, 20, dt);
    else if (amount > 0.05 && this.state === 'move') this.yaw = dampAngle(this.yaw, Math.atan2(wx, wz), t.turn, dt);
    this.yaw = wrapAngle(this.yaw);

    // ---- Dash ----
    if (want.dash && this.state === 'move' && this.dashCd <= 0 && (this.grounded || this.airDashes > 0)) {
      if (!this.grounded) this.airDashes--;
      if (amount > 0.1) this.dashDir.set(wx, 0, wz).normalize(); else this.dashDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      this.state = 'dash'; this.dashLeft = t.dashTime; this.dashCd = t.dashCooldown; this.snapOff = 0;
      if (this.faceYaw === null) this.yaw = Math.atan2(this.dashDir.x, this.dashDir.z);
      this.onEvent?.('dash', 1);
    }

    // ---- Jump ----
    if (this.buffer > 0 && this.state !== 'frozen') {
      const ground = this.coyote > 0;
      if (ground || this.airJumps > 0) {
        this.vel.y = (ground ? t.jumpSpeed : t.airJumpSpeed) * this.jumpMult;
        if (ground) { this.vel.x += this.carry.x; this.vel.z += this.carry.z; this.vel.y += Math.max(0, this.carry.y); }
        else {
          this.airJumps--;
          // An air jump may change direction at once: forgiving for small hands.
          if (amount > 0.3) { const h = Math.max(Math.hypot(this.vel.x, this.vel.z), speed * 0.8); this.vel.x = (wx / amount) * h; this.vel.z = (wz / amount) * h; }
        }
        if (this.state === 'dash') this.state = 'move';
        this.buffer = this.coyote = 0; this.grounded = false; this.snapOff = 0.12; this.stepGrace = 0; this.rising = true; this.cut = false; this.airTime = 0;
        this.onEvent?.(ground ? 'jump' : 'airjump', 1);
      }
    }
    if (this.rising && !want.jumpHeld) this.cut = true;
    if (this.vel.y <= 0) { this.rising = false; this.cut = false; }

    // ---- Gravity ----
    if (this.state !== 'dash') {
      const g = this.vel.y > 0 ? (this.cut ? t.cutGravity : t.gravity) : t.fallGravity;
      this.vel.y = Math.max(-t.maxFall, this.vel.y - g * dt);
      if (this.grounded && this.vel.y < 0) this.vel.y = this.stepGrace > 0 || this.rested ? 0 : -2;
    }

    // ---- Move ----
    let lift = 0;
    this.carry.set(0, 0, 0);
    _d.copy(this.vel).add(this.push).multiplyScalar(dt);
    if (this.grounded && this.groundTag) {
      const gt = this.groundTag;
      // The lift goes in after the sweep: ground snapping would undo it, the platform's collider is still where it was.
      if (gt.mover) { gt.mover.displacementAt(this.pos, _m); this.carry.copy(_m).divideScalar(dt); _d.x += _m.x; _d.z += _m.z; lift = _m.y; }
      if (gt.belt) { this.carry.add(gt.belt); _d.addScaledVector(gt.belt, dt); }
    }
    const wantY = _d.y, wantX = _d.x, wantZ = _d.z, kcc = this.physics.kcc;
    const wasGrounded = this.grounded, fallSpeed = -this.vel.y;
    if (this.vel.y <= 0 && this.snapOff <= 0 && (wasGrounded || this.state === 'dash')) kcc.enableSnapToGround(0.45); else kcc.disableSnapToGround();
    kcc.computeColliderMovement(this.collider, _d, undefined, WORLD_ONLY);
    kcc.computedMovement(_r);
    this.pos.x += _r.x; this.pos.y += _r.y + lift; this.pos.z += _r.z;
    if (this.vel.y > 0 && _r.y < wantY - 0.01) this.vel.y = Math.min(this.vel.y, Math.max(0, _r.y / dt));
    // Lose the speed a wall took away, so the character does not stick or shoot off its corner.
    const wl = Math.hypot(wantX, wantZ);
    if (wl > 1e-4) { const kept = clamp((_r.x * wantX + _r.z * wantZ) / (wl * wl)); if (kept < 0.85 && wasGrounded && this.vel.y <= 0 && this.stepUp(wantX / wl, wantZ / wl, wl * (1 - kept))) this.blocked = 0; else if (kept < 0.7 && this.state !== 'dash') { if (++this.blocked > 3) { this.vel.x *= Math.max(kept, 0.12); this.vel.z *= Math.max(kept, 0.12); } } else this.blocked = 0; }

    // ---- What am I standing on ----
    this.grounded = false;
    if (this.vel.y <= 0.01 && this.snapOff <= 0) this.probe(kcc.computedGrounded());
    if (this.grounded) {
      const gt = this.groundTag;
      this.surface = gt?.surface ?? 'stone';
      this.airJumps = t.airJumps; this.airDashes = t.airDashes;
      if (!wasGrounded) this.onEvent?.('land', fallSpeed);
      this.airTime = 0;
      gt?.onStand?.(this);
      if (gt?.bounce) this.bounce(gt.bounce);
      const h = Math.hypot(this.vel.x, this.vel.z);
      this.stride += h * dt;
      if (this.stride > 2.6 && h > 1.5) { this.stride = 0; this.onEvent?.('step', h / t.speed); }
    } else {
      this.airTime += dt;
      if (wasGrounded && this.vel.y <= 0) { this.vel.x += this.carry.x; this.vel.z += this.carry.z; }
      if (t.grab && free && this.vel.y < 6 && amount > 0.25) this.tryGrab(wx / amount, wz / amount);
    }
    this.pace = Math.hypot(this.vel.x, this.vel.z) / t.speed;
    this.commit();
  }

  private commit(): void {
    _r.x = this.pos.x; _r.y = this.pos.y + this.tuning.height / 2; _r.z = this.pos.z;
    this.body.setNextKinematicTranslation(_r);
  }

  /** Low obstacles (up to 0.6) are walked over without a jump. Rapier's own autostep refuses round feet. */
  private stepUp(dx: number, dz: number, left: number): boolean {
    const t = this.tuning, ph = this.physics, max = 0.6, ahead = t.radius + 0.2;
    _p.set(this.pos.x + dx * ahead, this.pos.y + max + 0.1, this.pos.z + dz * ahead);
    const h = ph.cast(_p, DOWN, max + 0.16, G.WORLD | G.NOCAM);
    if (!h || h.dist < 0.01 || h.normal.y < 0.75) return false;
    const rise = h.point.y + 0.04 - this.pos.y;
    // Heels on the very lip of a floor: its corner holds the round feet back although the way is flat and free.
    const lip = !this.rested && rise > -0.03; if ((rise < 0.06 && !lip) || rise > max) return false;
    const go = Math.max(left, 0.04);
    _p.set(this.pos.x + dx * go, this.pos.y + rise + t.radius + 0.04, this.pos.z + dz * go);
    if (ph.overlapsBall(_p, t.radius * 0.86)) return false;
    _p.y = this.pos.y + rise + t.height - t.radius;
    if (ph.overlapsBall(_p, t.radius * 0.86)) return false;
    this.pos.x += dx * go; this.pos.z += dz * go; this.pos.y += rise;
    if (rise > 0.06) this.stepLift += rise; this.stepGrace = 6; this.groundTag = h.tag;
    return true;
  }
  /** Height climbed in one go by a step; the visual eases it out so stairs do not jerk. */
  stepLift = 0;
  private blocked = 0; private stepGrace = 0;

  private rested = false;
  private probe(touching: boolean): void {
    this.rested = false;
    // A ray straight down is exact; a small ball then finds the ground on edges where the ray misses.
    _p.set(this.pos.x, this.pos.y + 0.6, this.pos.z);
    const ray = this.physics.cast(_p, DOWN, 1.0, G.WORLD | G.NOCAM);
    if (ray && ray.normal.y > 0.55 && ray.dist < (touching ? 1.0 : 0.72)) {
      this.grounded = true; this.stepGrace = 0; this.groundTag = ray.tag; this.groundNormal.copy(ray.normal);
      // Rapier's controller slowly sinks into a box when pressed down exactly at its centre, so on clear ground
      // the height comes from the ray, and nothing presses down.
      const y = ray.point.y + 0.04 + this.tuning.radius * (1 / ray.normal.y - 1), off = y - this.pos.y;
      if (Math.abs(off) < 0.14) { this.pos.y = y; this.rested = true; }
      return;
    }
    const h = this.physics.sweepBall(_p, DOWN, 0.38, 0.42, G.WORLD | G.NOCAM);
    if (h && (touching || h.dist < 0.3) && (h.normal.y > 0.3 || touching)) {
      this.grounded = true; this.stepGrace = 0; this.groundTag = h.tag; this.groundNormal.set(0, 1, 0);
    } else if (this.stepGrace > 0) { this.stepGrace--; this.grounded = true; this.vel.y = 0; }
  }

  /** A jump that falls just short of a ledge pulls the hero up instead of dropping them. */
  private tryGrab(dx: number, dz: number): void {
    const t = this.tuning, ph = this.physics;
    _p.set(this.pos.x, this.pos.y + 1.1, this.pos.z); _f.set(dx, 0, dz);
    const wall = ph.cast(_p, _f, t.radius + 0.4, G.WORLD);
    if (!wall || wall.tag?.noGrab || Math.abs(wall.normal.y) > 0.4 || wall.normal.x * dx + wall.normal.z * dz > -0.4) {
      // The chest may already be above the edge while the feet are below it.
      _p.y = this.pos.y + 0.35;
      const low = ph.cast(_p, _f, t.radius + 0.4, G.WORLD);
      if (!low || low.tag?.noGrab || low.normal.x * dx + low.normal.z * dz > -0.4) return;
    }
    const reach = t.height + 0.55;
    _p.set(this.pos.x + dx * (t.radius + 0.5), this.pos.y + reach, this.pos.z + dz * (t.radius + 0.5));
    const top = ph.cast(_p, DOWN, reach, G.WORLD);
    if (!top || top.dist < 0.02 || top.normal.y < 0.75 || top.tag?.noGrab || top.tag?.bounce) return;
    const rise = top.point.y - this.pos.y;
    if (rise < 0.35 || rise > reach - 0.1) return;
    this.climbTo.set(_p.x, top.point.y + 0.06, _p.z);
    _p.set(this.climbTo.x, this.climbTo.y + t.radius + 0.1, this.climbTo.z);
    if (ph.overlapsBall(_p, t.radius * 0.8)) return;
    _p.y = this.climbTo.y + t.height - t.radius;
    if (ph.overlapsBall(_p, t.radius * 0.8)) return;
    _p.set(this.pos.x, this.pos.y + t.height, this.pos.z);
    if (ph.cast(_p, UP, Math.max(0.05, rise - 0.2), G.WORLD)) return;
    this.groundTag = top.tag;
    this.climbFrom.copy(this.pos); this.climbT = 0; this.climbDur = 0.16 + rise * 0.06;
    this.state = 'climb'; this.vel.set(0, 0, 0); this.yaw = Math.atan2(dx, dz);
    this.onEvent?.('climb', rise);
  }
  private climb(dt: number): void {
    const mv = this.groundTag?.mover;
    if (mv) { mv.displacementAt(this.climbTo, _m); this.climbTo.add(_m); this.climbFrom.add(_m); }
    this.climbT += dt / this.climbDur;
    const k = Math.min(1, this.climbT), up = Math.min(1, k * 1.45), over = clamp((k - 0.35) / 0.65);
    this.pos.set(this.climbFrom.x + (this.climbTo.x - this.climbFrom.x) * over, this.climbFrom.y + (this.climbTo.y - this.climbFrom.y) * Math.sin(up * Math.PI / 2), this.climbFrom.z + (this.climbTo.z - this.climbFrom.z) * over);
    if (k >= 1) {
      this.state = 'move'; this.grounded = true; this.airJumps = this.tuning.airJumps; this.airDashes = this.tuning.airDashes; this.airTime = 0;
      this.vel.set(Math.sin(this.yaw) * 4, 0, Math.cos(this.yaw) * 4);
    }
    this.pace = 0.4;
    this.commit();
  }
  /** Position between the last two steps, for drawing. */
  at(alpha: number, out: THREE.Vector3): THREE.Vector3 { return out.lerpVectors(this.prev, this.pos, alpha); }
}

/** Characters gently push each other apart instead of overlapping. Call once per step after all motors have moved. */
export function separate(list: readonly CharacterMotor[], strength = 0.5): void {
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.state === 'off' || b.state === 'off') continue;
    const dy = a.pos.y - b.pos.y;
    if (Math.abs(dy) > 1.9) continue;
    let dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z;
    const min = a.tuning.radius + b.tuning.radius, d2 = dx * dx + dz * dz;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2);
    if (d < 1e-3) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
    const f = (min - d) * strength * 12;
    a.push.x += dx * f; a.push.z += dz * f; b.push.x -= dx * f; b.push.z -= dz * f;
  }
}
