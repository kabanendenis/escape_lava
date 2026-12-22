// The hero's motor in the block world. Same speeds, jumps, dash and events as game/motor.ts, but it walks on blocks:
// one block is climbed without a jump, ladders work, and it asks no physics engine. Character, Combat and separate()
// only read public fields, so they take it as a CharacterMotor (see `asMotor`).
import * as THREE from 'three';
import type { MoveIntent } from '../../core/types';
import type { Surface } from '../../core/physics';
import { approach, clamp, dampAngle, wrapAngle } from '../../core/math';
import { DEFAULT_TUNING, type CharacterMotor, type MotorEvent, type MotorState, type MotorTuning } from '../../game/motor';
import { DEFS, boxBlocked, isLadder, newMoveResult, type VoxelWorld } from '../../voxel';

const SURFACE: Record<string, Surface> = { stone: 'stone', wood: 'wood', sand: 'sand', grass: 'grass', glass: 'ice', wool: 'grass', snow: 'snow', leaves: 'grass', metal: 'metal' };
const _c = new THREE.Vector3(), _h = new THREE.Vector3(), _d = new THREE.Vector3(), mv = newMoveResult();

export class VoxelMotor {
  readonly pos = new THREE.Vector3(); readonly prev = new THREE.Vector3(); readonly vel = new THREE.Vector3();
  yaw = 0; prevYaw = 0; state: MotorState = 'move'; grounded = false; surface: Surface = 'stone';
  pace = 0; airTime = 0; dashCd = 0; readonly push = new THREE.Vector3(); speedMult = 1; jumpMult = 1; faceYaw: number | null = null;
  tuning: MotorTuning; stepLift = 0; onEvent: ((e: MotorEvent, power: number) => void) | null = null;
  /** On a ladder right now. */
  climbing = false;
  /** Free building: no gravity, jump up, dash down. */
  flying = false;
  /** Highest point since the feet left the ground. */
  peak = 0;
  private coyote = 0; private buffer = 0; private airJumps = 0; private airDashes = 0; private dashLeft = 0; private cut = false; private rising = false; private stun = 0; private stride = 0; private snapOff = 0;
  private readonly dashDir = new THREE.Vector3();

  constructor(private readonly world: VoxelWorld, at: THREE.Vector3Like, tuning: Partial<MotorTuning> = {}) {
    // A hair slimmer and shorter than the picture, so that a tunnel one block wide and two high can be walked, as in every block game.
    this.tuning = { ...DEFAULT_TUNING, radius: 0.42, height: 1.9, ...tuning }; this.pos.copy(at as THREE.Vector3); this.prev.copy(this.pos); this.peak = this.pos.y;
  }
  get asMotor(): CharacterMotor { return this as unknown as CharacterMotor; }
  teleport(at: THREE.Vector3Like, yaw = this.yaw): void {
    this.pos.copy(at as THREE.Vector3); this.prev.copy(this.pos); this.yaw = this.prevYaw = yaw; this.vel.set(0, 0, 0); this.state = 'move'; this.stun = this.dashLeft = this.coyote = this.buffer = 0; this.grounded = false; this.peak = this.pos.y;
  }
  knock(x: number, y: number, z: number, stun = 0.35): void { this.vel.set(x, y, z); this.state = 'knocked'; this.stun = stun; this.snapOff = 0.15; this.grounded = false; this.dashLeft = 0; this.rising = false; this.onEvent?.('knock', Math.hypot(x, y, z)); }
  bounce(speed: number): void { this.vel.y = speed; this.grounded = false; this.coyote = 0; this.snapOff = 0.12; this.refresh(); this.rising = this.cut = false; if (this.state === 'dash') this.state = 'move'; this.onEvent?.('bounce', speed); }
  refresh(): void { this.airJumps = this.tuning.airJumps; this.airDashes = this.tuning.airDashes; this.dashCd = 0; }
  get dashReady(): number { return 1 - clamp(this.dashCd / this.tuning.dashCooldown); }
  /** Would a body with its feet at p overlap a block? */
  blockedAt(x: number, y: number, z: number): boolean { const t = this.tuning; return boxBlocked(this.world.grid, x, y + t.height / 2, z, t.radius, t.height / 2, t.radius); }
  /** Does cell (x, y, z) touch the body? */
  overlaps(x: number, y: number, z: number, slack = 0): boolean {
    const t = this.tuning, p = this.pos; return x + 1 > p.x - t.radius + slack && x < p.x + t.radius - slack && z + 1 > p.z - t.radius + slack && z < p.z + t.radius - slack && y + 1 > p.y + 0.02 && y < p.y + t.height;
  }

  step(dt: number, want: MoveIntent): void {
    const t = this.tuning; this.prev.copy(this.pos); this.prevYaw = this.yaw;
    this.dashCd = Math.max(0, this.dashCd - dt); this.snapOff = Math.max(0, this.snapOff - dt);
    if (this.state === 'off') return;
    if (this.state === 'knocked' && (this.stun -= dt) <= 0 && (this.grounded || this.stun < -0.25)) this.state = 'move';
    const free = this.state === 'move' || this.state === 'dash';
    this.buffer = want.jump && free ? t.buffer : Math.max(0, this.buffer - dt); this.coyote = this.grounded ? t.coyote : Math.max(0, this.coyote - dt);
    const wx = free ? want.x : 0, wz = free ? want.z : 0, amount = Math.min(1, Math.hypot(wx, wz)), speed = t.speed * this.speedMult * (this.flying ? 1.5 : 1);

    if (this.state === 'dash') {
      this.vel.x = this.dashDir.x * t.dashSpeed; this.vel.z = this.dashDir.z * t.dashSpeed; this.vel.y = 0;
      if ((this.dashLeft -= dt) <= 0) { this.state = 'move'; this.vel.x = this.dashDir.x * speed * 1.15; this.vel.z = this.dashDir.z * speed * 1.15; }
    } else if (this.state !== 'frozen') {
      const rate = this.state === 'knocked' ? (this.grounded ? 30 : 5) : this.grounded || this.flying ? (amount > 0.05 ? t.accel : t.friction) : t.airAccel * (amount > 0.05 ? 1 : 0.55);
      const dx = wx * speed - this.vel.x, dz = wz * speed - this.vel.z, d = Math.hypot(dx, dz), k = d > 1e-5 ? Math.min(1, (rate * dt) / d) : 0; this.vel.x += dx * k; this.vel.z += dz * k;
    } else { this.vel.x = approach(this.vel.x, 0, 60 * dt); this.vel.z = approach(this.vel.z, 0, 60 * dt); }

    if (this.faceYaw !== null) this.yaw = dampAngle(this.yaw, this.faceYaw, 20, dt); else if (amount > 0.05 && this.state === 'move') this.yaw = dampAngle(this.yaw, Math.atan2(wx, wz), t.turn, dt);
    this.yaw = wrapAngle(this.yaw);

    if (!this.flying && want.dash && this.state === 'move' && this.dashCd <= 0 && (this.grounded || this.airDashes > 0)) {
      if (!this.grounded) this.airDashes--;
      if (amount > 0.1) this.dashDir.set(wx, 0, wz).normalize(); else this.dashDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      this.state = 'dash'; this.dashLeft = t.dashTime; this.dashCd = t.dashCooldown; this.snapOff = 0; this.onEvent?.('dash', 1);
    }

    // Ladder: forward or jump goes up, letting go holds on, back goes down.
    const wasClimbing = this.climbing;
    this.climbing = !this.flying && free && this.state !== 'dash' && (isLadder(this.world.get(this.pos.x, this.pos.y + 0.1, this.pos.z)) || isLadder(this.world.get(this.pos.x, this.pos.y + 1.2, this.pos.z)));
    if (this.climbing && !(this.grounded && amount < 0.05 && !want.jumpHeld)) {
      this.vel.y = want.jumpHeld || amount > 0.3 ? 6.4 : approach(this.vel.y, want.block ? -5 : 0, 90 * dt); this.vel.x *= 0.72; this.vel.z *= 0.72; this.buffer = 0; this.rising = false; this.refresh();
    } else if (wasClimbing && !this.climbing && this.vel.y > 0 && !this.grounded) this.vel.y = Math.max(this.vel.y, 8.5); // over the top edge

    if (this.flying) {
      const vy = (want.jumpHeld ? 1 : 0) * 11 - (want.dash || this.sink ? 1 : 0) * 11; this.vel.y = approach(this.vel.y, vy, 90 * dt); this.buffer = 0;
    } else if (this.buffer > 0 && this.state !== 'frozen') {
      const ground = this.coyote > 0;
      if (ground || this.airJumps > 0) {
        this.vel.y = (ground ? t.jumpSpeed : t.airJumpSpeed) * this.jumpMult;
        if (!ground) { this.airJumps--; if (amount > 0.3) { const h = Math.max(Math.hypot(this.vel.x, this.vel.z), speed * 0.8); this.vel.x = (wx / amount) * h; this.vel.z = (wz / amount) * h; } }
        if (this.state === 'dash') this.state = 'move';
        this.buffer = this.coyote = 0; this.grounded = false; this.snapOff = 0.12; this.rising = true; this.cut = false; this.airTime = 0; this.onEvent?.(ground ? 'jump' : 'airjump', 1);
      }
    }
    if (this.rising && !want.jumpHeld) this.cut = true;
    if (this.vel.y <= 0) { this.rising = false; this.cut = false; }
    if (this.state !== 'dash' && !this.climbing && !this.flying) { const g = this.vel.y > 0 ? (this.cut ? t.cutGravity : t.gravity) : t.fallGravity; this.vel.y = Math.max(-t.maxFall, this.vel.y - g * dt); if (this.grounded && this.vel.y < 0) this.vel.y = -2; }

    // Never stay inside a block that appeared around the body (falling sand, a friend's wall).
    if (this.blockedAt(this.pos.x, this.pos.y, this.pos.z)) this.unstick();
    const was = this.grounded, fall = -this.vel.y;
    _h.set(t.radius, t.height / 2, t.radius); _c.set(this.pos.x, this.pos.y + t.height / 2, this.pos.z); _d.copy(this.vel).add(this.push).multiplyScalar(dt);
    // On the ground the way down reaches half a block further, so that stairs down are walked and not hopped.
    const m = this.world.moveBox(_c, _h, _d, (was || this.climbing) && this.vel.y <= 0.01 && !this.flying ? 1.05 : 0, mv);
    this.pos.set(m.x, m.y - t.height / 2, m.z);
    if (m.stepped > 0) this.stepLift += m.stepped;
    if (m.hitX) this.vel.x = 0; if (m.hitZ) this.vel.z = 0;
    if (m.hitY && this.vel.y > 0 && !this.nudge(dt)) this.vel.y = 0;
    let on = m.grounded && this.vel.y <= 0.01 && this.snapOff <= 0;
    if (!on && was && this.vel.y <= 0 && this.snapOff <= 0 && !this.flying && !this.climbing) {
      _c.set(this.pos.x, this.pos.y + t.height / 2, this.pos.z); _d.set(0, -1.05, 0); const d = this.world.moveBox(_c, _h, _d, 0, mv);
      if (d.grounded) { this.stepLift -= this.pos.y - (d.y - t.height / 2); this.pos.y = d.y - t.height / 2; on = true; }
    }
    this.grounded = on;
    if (on) {
      if (mv.ground) this.surface = SURFACE[DEFS[mv.ground].sound] ?? 'stone';
      this.airJumps = t.airJumps; this.airDashes = t.airDashes; if (!was) this.onEvent?.('land', fall); this.airTime = 0; this.peak = this.pos.y; if (this.vel.y < 0) this.vel.y = 0;
      const h = Math.hypot(this.vel.x, this.vel.z); this.stride += h * dt; if (this.stride > 2.6 && h > 1.5) { this.stride = 0; this.onEvent?.('step', h / t.speed); }
    } else { this.airTime += dt; this.peak = Math.max(this.peak, this.pos.y); }
    this.pace = Math.hypot(this.vel.x, this.vel.z) / t.speed;
  }
  /** The head caught the rim of a hole: slide under the middle of it instead of stopping. */
  private nudge(dt: number): boolean {
    const { x, y, z } = this.pos, cx = Math.floor(x) + 0.5, cz = Math.floor(z) + 0.5, H = this.tuning.height; if (this.world.isSolid(cx, y + H + 0.12, cz)) return false;
    const k = 5 * dt, X = x + Math.max(-k, Math.min(k, cx - x)), Z = z + Math.max(-k, Math.min(k, cz - z)); if (Math.abs(X - x) + Math.abs(Z - z) < 1e-4 || this.blockedAt(X, y, Z)) return false; this.pos.x = X; this.pos.z = Z; this.vel.y = Math.max(this.vel.y, 4); return true;
  }
  /** Set by the mode while the "down" button is held in flight. */
  sink = false;
  private unstick(): void {
    const { x, y, z } = this.pos;
    for (let k = 0.1; k <= 1.3; k += 0.1) if (!this.blockedAt(x, y + k, z)) { this.pos.y += k; return; }
    for (let r = 0.2; r <= 1.6; r += 0.2) for (let a = 0; a < 8; a++) { const X = x + Math.cos(a * Math.PI / 4) * r, Z = z + Math.sin(a * Math.PI / 4) * r; if (!this.blockedAt(X, y, Z)) { this.pos.x = X; this.pos.z = Z; return; } }
    // Buried: the way up is always the right one.
    for (let k = 1.4; k < 40; k += 0.5) if (!this.blockedAt(x, y + k, z)) { this.pos.y += k; return; }
  }
  at(alpha: number, out: THREE.Vector3): THREE.Vector3 { return out.lerpVectors(this.prev, this.pos, alpha); }
  dispose(): void { this.state = 'off'; }
}
