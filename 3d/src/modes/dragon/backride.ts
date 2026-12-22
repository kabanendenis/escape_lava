// On her back in the storm: keep your balance, break three glowing spikes, hold on when she rolls.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { clamp, damp, lerp, smooth, wrapAngle } from '../../core/math';
import { crystalGeometry } from './arena';
import type { Climber } from './climber';
import type { Iskra } from './iskra';
import { shake } from './cine';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);

/** Three crystals of hot stone that grow out of her spine: the chain of the mountain's old magic. They go when she is free. */
export class Spikes {
  readonly at: THREE.Object3D[] = []; readonly mesh: THREE.Mesh[] = []; readonly k = [1, 1, 1]; readonly mat: THREE.MeshStandardMaterial; hot = -1; private t = 0;
  constructor(boss: Iskra) {
    const g = crystalGeometry(); this.mat = new THREE.MeshStandardMaterial({ color: '#a5280a', emissive: '#ff4a08', emissiveIntensity: 0.5, roughness: 0.35, flatShading: true });
    const rig = boss.dragon.rig; for (const [n, bone, y, z] of [['spikeA', 'chest', 4.42, 1.35], ['spikeB', 'chest', 4.2, -0.35], ['spikeC', 'hips', 4.05, -1.85]] as const) {
      const o = rig.socket(n, bone, [0, y, z]), m = new THREE.Mesh(g, this.mat.clone()); m.rotation.set(-1.25, 0, 0); m.castShadow = true; o.add(m); this.at.push(o); this.mesh.push(m);
    }
    this.mat.dispose();
  }
  reset(): void { this.k.fill(1); this.hot = -1; }
  update(dt: number): void { this.t += dt; this.mesh.forEach((m, i) => { const hot = i === this.hot, w = this.k[i]; const s = damp(m.scale.y, w > 0 ? (hot ? 1.5 : 0.95) : 0.001, 9, dt); m.scale.set(s, s, s * 1.15); m.visible = s > 0.02; (m.material as THREE.MeshStandardMaterial).emissiveIntensity = hot ? 1.5 + Math.sin(this.t * 9) * 0.9 : 0.32; }); }
}

export type RideEnd = 'won' | 'thrown';
export class BackRide {
  /** 0..1 along the back, 0 = neck. */
  along = 0.3; lean = 0; private leanV = 0; i = 0; left = 2; roll: 'no' | 'warn' | 'roll' = 'no'; t = 0; private next = 4; private rollT = 0; private held = false; private swing = 0; private time = 0; private dir = 1; done: RideEnd | null = null; popped = 0;
  readonly camera: THREE.PerspectiveCamera; private readonly cp = new THREE.Vector3(); private readonly cl = new THREE.Vector3(); private seed = 0; private cut = true; private readonly feet = new THREE.Vector3(); private readonly q = new THREE.Quaternion();
  constructor(private readonly ctx: Ctx, readonly who: Climber, private readonly boss: Iskra, private readonly spikes: Spikes) { this.camera = who.cam.camera; who.mode = 'ride'; who.motor.state = 'off'; who.fighter.cancel(); this.left = boss.tune.spikes; spikes.reset(); spikes.hot = 0; this.next = 4.4; }
  get warn(): number { return this.roll === 'warn' ? this.rollT : 0; }
  onPop: ((n: number, at: THREE.Vector3) => void) | null = null;
  /** Rules. */
  step(dt: number, rng: () => number): void {
    if (this.done) return; const { pad } = this.who, tu = this.boss.tune, { audio, engine, fx } = this.ctx; this.t += dt; this.time += dt; this.swing = Math.max(0, this.swing - dt);
    // Balance: she banks and shakes, you lean against it. Without any input an easy fight takes ten seconds to drop you.
    const wind = Math.sin(this.time * 0.9) * 0.9 + Math.sin(this.time * 2.3 + 1) * 0.6, side = pad.world ? pad.x : pad.x;
    this.leanV += (wind * tu.hold * 1.5 + this.lean * tu.hold * 1.1 + side * 5.2 - this.leanV * 2.4) * dt; this.lean = clamp(this.lean + this.leanV * dt, -1.3, 1.3); if (this.roll !== 'no') this.lean = damp(this.lean, 0, this.who.pad.hold ? 6 : 0.5, dt);
    if (Math.abs(this.lean) > 1.12) { this.end('thrown'); return; }
    this.along = damp(this.along, [0.16, 0.55, 0.95][this.i] ?? 0.5, 4, dt);
    // The roll: a second of warning, then the world turns over.
    if (this.roll === 'no') { if ((this.next -= dt) <= 0) { this.roll = 'warn'; this.rollT = 0; this.held = false; this.dir = rng() < 0.5 ? -1 : 1; audio.sfx('dragon_roar', { at: this.who.pos, volume: 0.7, pitch: 1.25 }); } }
    else if (this.roll === 'warn') { this.rollT += dt / (1.15 / this.boss.tune.tempo); this.boss.roll = Math.sin(this.rollT * 22) * 0.12; if (this.rollT >= 1) { this.roll = 'roll'; this.rollT = 0; audio.sfx('whoosh', { at: this.who.pos, pitch: 0.6 }); } }
    else { this.rollT += dt / 1.05; this.boss.roll = smooth(this.rollT) * Math.PI * 2 * this.dir; if (pad.hold) this.held = true; if (this.rollT > 0.24 && !this.held) { this.end('thrown'); return; } if (this.rollT >= 1) { this.roll = 'no'; this.boss.rollDone(); this.next = lerp(6.5, 3.6, tu.tempo) + rng() * 1.5; engine.shake(0.4); } }
    // The hammering.
    if (this.swing <= 0 && this.roll === 'no' && (pad.attack || (pad.attackHeld && this.swing <= -0.05))) {
      this.swing = 0.36; const c = this.who.hero.character; c.anim.once(this.who.fighter.weapon.model ? 'Melee_1H_Attack_Chop' : 'Melee_Unarmed_Attack_Punch_A', { seconds: 0.36, fade: 0.04 }); this.left--; const o = this.spikes.at[this.i]; o.getWorldPosition(_a);
      audio.sfx('hit_heavy', { at: _a, pitch: 1.15 - this.left * 0.08 }); fx.burst('spark', _a, { count: 16 }); engine.hitStop(0.05); engine.shake(0.35); this.boss.dragon.flash(0.6);
      if (this.left <= 0) { this.spikes.k[this.i] = 0; this.popped++; fx.burst('explosion', _a, { scale: 0.45 }); fx.burst('crystal', _a, { color: '#ff8a30', scale: 1.4 }); audio.sfx('explosion', { at: _a, volume: 0.7, pitch: 1.3 }); engine.hitStop(0.1); engine.shake(0.7); this.boss.act('hurt'); this.onPop?.(this.popped, _a); this.i++; this.left = tu.spikes; this.spikes.hot = this.i < 3 ? this.i : -1; if (this.i >= 3) this.end('won'); else if (this.roll === 'no') this.next = Math.max(this.next, 1.4); }
    }
  }
  private end(e: RideEnd): void { this.done = e; this.boss.roll = 0; this.boss.rollDone(); this.spikes.hot = -1; if (e === 'thrown') this.spikes.reset(); }

  /** After the dragon is posed: glue the hero to her back, then follow with the camera. */
  draw(dt: number): void {
    const A = this.spikes.at, k = clamp(this.along) * 2, i = Math.min(1, Math.floor(k)), c = this.who.hero.character; A[i].getWorldPosition(_a); A[i + 1].getWorldPosition(_b); A[0].getWorldQuaternion(_q); this.feet.lerpVectors(_a, _b, k - i);
    _f.set(0, 0, 1).applyQuaternion(_q); _u.set(0, 1, 0).applyQuaternion(_q); _r.crossVectors(_f, _u); this.feet.addScaledVector(_f, -1.75).addScaledVector(_r, this.lean * 0.95).addScaledVector(_u, -Math.abs(this.lean) * 0.35 - 0.12);
    const m = this.who.motor; m.prev.copy(this.feet); m.pos.copy(this.feet); this.q.copy(_q).multiply(_q2.setFromAxisAngle(Z, this.lean * 0.75)); const hang = this.roll !== 'no' && this.who.pad.hold; c.pose = hang ? 'Crouching' : 'Melee_2H_Idle'; this.who.hero.draw(dt, 1); c.root.position.copy(this.feet); c.root.quaternion.copy(this.q); if (c.pose === 'Crouching') c.root.position.addScaledVector(_u, -0.25);
    // Behind and above, with only a part of her roll: enough to feel it, not enough to be sick.
    const calm = this.ctx.save.data.settings.calm ? 0 : 0.28, flat = Math.atan2(_f.x, _f.z); _b.set(Math.sin(flat), 0, Math.cos(flat)).lerp(_f, 0.55).normalize();
    _a.copy(this.feet).addScaledVector(_b, -8.6); _a.y += 4.4; if (this.cut) { this.cp.copy(_a); this.cl.copy(this.feet); this.cut = false; } const e = 1 - Math.exp(-9 * dt); this.cp.lerp(_a, e); const max = 13, d = this.cp.distanceTo(this.feet); if (d > max) this.cp.lerp(this.feet, 1 - max / d); this.cl.lerp(_a.copy(this.feet).addScaledVector(_b, 5).setY(this.feet.y + _b.y * 5 + 1), 1 - Math.exp(-12 * dt));
    this.camera.position.copy(this.cp); this.camera.up.set(0, 1, 0).lerp(_u, this.roll === 'roll' ? 0 : calm * 0.6).normalize(); this.camera.lookAt(this.cl); this.camera.up.set(0, 1, 0); if (Math.abs(this.camera.fov - 74) > 0.1) { this.camera.fov = damp(this.camera.fov, 74, 4, dt); this.camera.updateProjectionMatrix(); } shake(this.camera, this.ctx, (this.seed += dt)); void wrapAngle;
  }
  leave(): void { const c = this.who.hero.character; c.pose = null; c.root.quaternion.identity(); this.camera.fov = 60; this.camera.updateProjectionMatrix(); }
}
