// Flying Искра: turn, climb, dive, flap, breathe fire. Learnt in ten seconds; the ground, the sea and rocks are soft.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { clamp, damp, dampAngle, lerp, Rng, smooth } from '../../core/math';
import { patchMaterial } from '../../fx/materials';
import { createDragon, type Dragon } from '../../creatures/dragon';
import { Hero } from '../../game/hero';
import type { Emitter, Trail } from '../../fx/fx';
import type { LoopHandle } from '../../core/audio';
import { boulderGeometry } from '../../creatures/magnus';
import type { Isle } from './isle';
import { SIZE, voice } from './iskra';
import { P2_SKINS } from './climber';
import { shake } from './cine';
import { emptyPad, type Pad } from './pad';

const DT = 1 / 60, _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
export const CRUISE = 31, FAST = 58, BODY = 3.4;
/** Something fire can hit. */
export interface Mark3 { alive: boolean; /** Behind something: cannot be aimed at now. */ hidden?: boolean; radius: number; at: THREE.Vector3; hit(pos: THREE.Vector3): void }
interface Ball { on: boolean; pos: THREE.Vector3; prev: THREE.Vector3; vel: THREE.Vector3; t: number; to: Mark3 | null; mesh: THREE.Mesh; em: Emitter }

export class Rider {
  readonly dragon: Dragon; readonly camera = new THREE.PerspectiveCamera(64, 1, 0.3, 2400); readonly pads: Pad[] = [emptyPad(), emptyPad()]; readonly heroes: Hero[] = [];
  readonly pos = new THREE.Vector3(); readonly prev = new THREE.Vector3(); readonly dir = new THREE.Vector3(0, 0, 1); yaw = 0; pitch = 0; yawRate = 0; speed = CRUISE; private lift = 0; private flapT = 0; private stroke = 0;
  /** Extra push, filled by rings and coins. 0..1 */ turbo = 0.4; boosting = false; /** Seconds without control after a knock. */ dizzy = 0; auto: ((dt: number) => void) | null = null;
  targets: Mark3[] = []; lock: Mark3 | null = null; private readonly balls: Ball[] = []; private cool = 0; /** Where player 2 points: right and up, in radians. */ private readonly aim = new THREE.Vector2(); shots = 0; range = 170;
  onBump: ((power: number) => void) | null = null; onSkim: (() => void) | null = null; skim = 0;
  private readonly lines: THREE.InstancedMesh; private readonly lineAt: THREE.Vector3[] = []; private readonly reticle: THREE.Mesh; private wind: LoopHandle | null = null; private readonly trails: Trail[] = []; private readonly at = new THREE.Vector3(); private camYaw = 0; private camPitch = 0; private roll = 0; private seed = 0; private camReady = false; private offYaw = 0; private offPitch = 0; private idle = 9; private skimT = 0; private bumpT = 0; private readonly rng = new Rng(4); camOff = 0; private lastWing = 0;
  /** Camera distance on top of the normal one; the giant needs more. */ far = 0; /** Point the camera leans towards, or null. */ focus: THREE.Vector3 | null = null; focusK = 0.45; /** Lifts the picture so that she flies below what she looks at. */ focusUp = 0; private up = 0;

  constructor(private readonly ctx: Ctx, readonly isle: Isle, readonly players: 1 | 2) {
    const v = voice(ctx, () => this.dragon, 0.8); this.dragon = createDragon({ look: 1, patch: (m) => { patchMaterial(m, { snow: false }); }, onEvent: (e, at) => { if (e === 'wing') { this.lastWing = 0.4; this.ctx.audio.sfx('dragon_wing', { at, volume: 0.45 + this.stroke * 0.4, jitter: 0.08 }); } else if (e !== 'step') v(e, at); } }); this.dragon.root.scale.setScalar(SIZE); ctx.scene.add(this.dragon.root); this.dragon.play('fly');
    const e = ctx.save.data.equipped; for (let i = 0; i < players; i++) { const h = new Hero(ctx, { at: { x: 0, y: -500, z: 0 }, skin: i ? P2_SKINS.find((k) => k !== e.skin)! : e.skin, decorations: i ? [] : [e.hat, e.garland].filter((x): x is string => !!x) }); h.motor.state = 'off'; this.heroes.push(h); }
    const geo = boulderGeometry(1), mat = new THREE.MeshStandardMaterial({ color: '#5a2410', emissive: '#ff7a1c', emissiveIntensity: 3.4, roughness: 1, flatShading: true });
    for (let i = 0; i < 7; i++) { const mesh = new THREE.Mesh(geo, mat); mesh.visible = false; ctx.scene.add(mesh); const em = ctx.fx.emitter('fire', { scale: 2.2, rate: 0.9 }); em.active = false; this.balls.push({ on: false, pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), t: 0, to: null, mesh, em }); }
    this.lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }), 46); this.lines.frustumCulled = false; this.lines.renderOrder = 7; ctx.scene.add(this.lines); for (let i = 0; i < 46; i++) this.lineAt.push(new THREE.Vector3(this.rng.range(-26, 26), this.rng.range(-15, 15), this.rng.range(-40, 40)));
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 4, 1), new THREE.MeshBasicMaterial({ color: '#ffd34a', transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, fog: false })); this.reticle.renderOrder = 9; this.reticle.visible = false; ctx.scene.add(this.reticle);
    for (let i = 0; i < 2; i++) this.trails.push(ctx.fx.trail({ color: '#e8f6ff', glow: 0.7, life: 0.7 }));
  }
  startSound(): void { this.wind ??= this.ctx.audio.loop('wind_loop', { volume: 0.2 }); }
  place(x: number, y: number, z: number, yaw: number, speed = CRUISE): void { this.pos.set(x, y, z); this.prev.copy(this.pos); this.yaw = yaw; this.pitch = 0; this.yawRate = 0; this.speed = speed; this.dir.set(Math.sin(yaw), 0, Math.cos(yaw)); this.camReady = false; }

  step(dt: number): void {
    const p = this.pads[0], { audio, fx, engine } = this.ctx; this.prev.copy(this.pos); this.dizzy = Math.max(0, this.dizzy - dt); this.cool -= dt; this.bumpT -= dt; this.flapT -= dt; this.lastWing -= dt; this.stroke = damp(this.stroke, 0, 2.2, dt);
    for (const h of this.heroes) h.motor.prev.copy(h.motor.pos);
    if (this.auto) { this.auto(dt); this.yaw = Math.atan2(this.dir.x, this.dir.z); this.pitch = Math.asin(clamp(this.dir.y, -1, 1)); this.fly(dt); return; }
    const free = this.dizzy <= 0 ? 1 : 0.35, x = clamp(p.x, -1, 1) * free, y = clamp(this.ctx.save.data.settings.invertY && !p.world ? -p.y : p.y, -1, 1) * free;
    this.yawRate = damp(this.yawRate, -x * lerp(1.35, 1.05, clamp((this.speed - 20) / 40)), Math.abs(x) > 0.05 ? 3.6 : 5, dt); this.yaw += this.yawRate * dt;
    this.pitch = damp(this.pitch, y > 0 ? y * 0.72 : y * 0.9, Math.abs(y) > 0.05 ? 2.6 : 3.4, dt);
    // One press is one beat; held, she beats on.
    if (p.jump || (p.jumpHeld && this.flapT <= -0.12)) if (this.flapT <= 0) { this.flapT = 0.42; this.speed += this.speed < CRUISE + 14 ? 6 : 1.5; this.lift += 8.5; this.stroke = 1; audio.sfx('dragon_wing', { at: this.pos, volume: 0.9, jitter: 0.1 }); }
    const was = this.boosting; this.boosting = p.dash && this.turbo > 0.12 ? true : this.boosting && this.turbo > 0; if (this.boosting) this.turbo = Math.max(0, this.turbo - dt * 0.42); if (this.boosting && !was) { audio.sfx('board_boost', { volume: 0.9 }); fx.ring(this.pos, { from: 2, to: 13, life: 0.6, color: '#bfefff', glow: 1.2, normal: this.dir }); engine.shake(0.25); this.stroke = 1; }
    const want = (this.boosting ? FAST : CRUISE) - Math.sin(this.pitch) * (this.pitch > 0 ? 13 : 30); this.speed = damp(this.speed, want, this.speed > want ? 0.42 : this.boosting ? 2.6 : 1.1, dt); this.speed = clamp(this.speed, 13, 72); this.lift = damp(this.lift, 0, 1.9, dt);
    const c = Math.cos(this.pitch); this.dir.set(Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c); this.fly(dt);
    this.world(dt); if (this.players > 1) { const q = this.pads[1]; this.aim.x = clamp(this.aim.x - q.x * 1.5 * dt, -0.75, 0.75); this.aim.y = clamp(this.aim.y + q.y * 1.1 * dt, -0.5, 0.5); } this.seek(); const f = this.pads[this.players - 1]; if ((f.attack || f.attackHeld || p.attack) && this.cool <= 0 && this.dizzy <= 0) this.shoot();
    this.stepBalls(dt);
  }
  private fly(dt: number): void { this.pos.addScaledVector(this.dir, this.speed * dt); this.pos.y += this.lift * dt; if (this.auto) { this.stepBalls(dt); } }
  /** Sea, hills, rocks, the edge of the world: she looks after herself. */
  private world(dt: number): void {
    const p = this.pos, g = this.isle.ground(p.x, p.z), a = this.isle.ground(p.x + this.dir.x * 26, p.z + this.dir.z * 26), sea = g < 0.2, low = Math.max(0.2, g) + (sea ? 2.7 : BODY + 0.8), ahead = Math.max(0.2, a) + 5;
    if (ahead > p.y) this.lift += clamp((ahead - p.y) * 2.6, 0, 60) * dt * 2.2; if (p.y < low) { if (!sea && this.pitch < -0.25) this.bump(0.3, UP); p.y = damp(p.y, low, 14, dt); if (p.y < low - 2) p.y = low - 2; this.pitch = Math.max(this.pitch, 0); this.lift = Math.max(this.lift, 0); }
    if (p.y > 225) p.y = damp(p.y, 225, 2, dt); const s = this.isle.solve(p, 2.8); if (s.hit) { const into = -this.dir.dot(s.n); if (into > 0.12) { this.bump(into, s.n); _a.copy(this.dir).addScaledVector(s.n, into * 1.15).normalize(); this.yaw = Math.atan2(_a.x, _a.z); this.pitch = clamp(Math.asin(_a.y), -0.6, 0.6); } }
    const h = this.home, r = Math.hypot(p.x - h.x, p.z - h.z), w = Math.atan2(h.x - p.x, h.z - p.z); if (r > h.r) this.yaw = dampAngle(this.yaw, w, clamp((r - h.r) / 60) * 2.2, dt);
    // Hands off the stick near the giant: she keeps circling him on her own.
    if (h.orbit && Math.abs(this.pads[0].x) < 0.1) { let side = Math.sin(this.yaw - w) >= 0 ? 1 : -1; const lean = clamp((r - h.orbit) / 60, -0.9, 1.1); side *= 1.571 - lean; this.yaw = dampAngle(this.yaw, w + side, 0.75, dt); }
    this.skim = sea && p.y < 7.5 ? this.skim + dt : 0;
  }
  bump(k: number, n: THREE.Vector3): void { if (this.bumpT > 0) return; this.bumpT = 0.5; const { audio, engine, fx } = this.ctx; this.speed *= 1 - 0.32 * k; engine.shake(0.25 + k * 0.4); audio.sfx('land', { at: this.pos, volume: 0.8, pitch: 0.8 }); fx.burst('dust', _b.copy(this.pos).addScaledVector(n, -3), { count: 14, scale: 2.4 }); if (k > 0.55) this.dragon.play('hurt'); this.onBump?.(k); }
  /** Something hot or heavy hit her. */
  knock(from: THREE.Vector3, k = 1): void { const { audio, engine, fx } = this.ctx; this.dizzy = 0.7; this.speed *= 0.7; this.bumpT = 1; _a.copy(this.pos).sub(from).normalize(); this.lift += _a.y * 9; this.yaw += _a.dot(_b.set(this.dir.z, 0, -this.dir.x)) * 0.35 * k; this.dragon.play('hurt'); this.dragon.flash(1); engine.shake(0.8); engine.hitStop(0.06); engine.post.pulse({ vignette: 0.55, chroma: 0.4, color: '#ff3010' }, 0.5); audio.sfx('hit_heavy', { at: this.pos }); fx.burst('hit_heavy', this.pos, { scale: 2.4 }); }

  lift_(v: number): void { this.lift += v; }
  /** Where she may fly: a soft wall. */ readonly home = { x: 0, z: 80, r: 560, orbit: 0 };

  // ---- Fire ----
  private aimDir(out: THREE.Vector3): THREE.Vector3 { if (this.players > 1) { const y = this.yaw + this.aim.x, q = this.pitch * 0.6 + this.aim.y; return out.set(Math.sin(y) * Math.cos(q), Math.sin(q), Math.cos(y) * Math.cos(q)); } return out.copy(this.dir); }
  private seek(): void { this.aimDir(_a); if (this.focus && this.players < 2) this.camera.getWorldDirection(_a); let best: Mark3 | null = null, k = this.players > 1 ? 0.955 : 0.87; for (const t of this.targets) { if (!t.alive || t.hidden) continue; _b.subVectors(t.at, this.pos); const d = _b.length(); if (d > this.range || d < 4) continue; const c = _b.dot(_a) / d + t.radius / d * 0.35 + (t === this.lock ? 0.012 : 0); if (c > k) { k = c; best = t; } } this.lock = best; }
  private shoot(): void {
    let s: Ball | null = null; for (const b of this.balls) if (!b.on) { s = b; break; } if (!s) return; this.cool = 0.3; this.shots++; this.dragon.mouth.getWorldPosition(s.pos); s.prev.copy(s.pos); s.on = true; s.t = 0; s.to = this.lock; this.aimDir(_a); if (s.to) _a.subVectors(s.to.at, s.pos).normalize(); s.vel.copy(_a).multiplyScalar(this.speed + 95); s.mesh.visible = true; s.em.active = true; s.em.position.copy(s.pos);
    this.ctx.audio.sfx('dragon_fire', { at: this.pos, volume: 0.65, pitch: 1.35, jitter: 0.1 }); this.ctx.fx.burst('explosion', s.pos, { scale: 0.22, count: 8 }); this.dragon.play('claw', { side: 1 }); this.dragon.stopAction(); this.stroke = Math.max(this.stroke, 0.3);
  }
  private stepBalls(dt: number): void {
    for (const b of this.balls) {
      if (!b.on) continue; b.t += dt; b.prev.copy(b.pos); if (b.to && b.to.alive) { _a.subVectors(b.to.at, b.pos); const d = _a.length(), v = b.vel.length(); b.vel.lerp(_a.multiplyScalar(v / Math.max(0.1, d)), 1 - Math.exp(-7 * dt)); } b.pos.addScaledVector(b.vel, dt);
      let hit: Mark3 | null = null; for (const t of this.targets) if (t.alive && t.at.distanceToSquared(b.pos) < (t.radius + 2) ** 2) { hit = t; break; }
      if (hit) { hit.hit(b.pos); this.kill(b, false); } else if (b.t > 1.9 || b.pos.y < Math.max(0, this.isle.ground(b.pos.x, b.pos.z))) this.kill(b, true);
    }
  }
  private kill(b: Ball, pop: boolean): void { b.on = false; b.mesh.visible = false; b.em.active = false; if (pop) { this.ctx.fx.burst('explosion', b.pos, { scale: 0.7, count: 14 }); if (b.pos.y < 1) this.ctx.fx.burst('water_splash', b.pos.setY(0.2), { scale: 2.4 }); } }

  // ---- One picture ----
  draw(dt: number, alpha: number): void {
    const { fx, input, save, players } = { fx: this.ctx.fx, input: this.ctx.input, save: this.ctx.save, players: this.players }, d = this.dragon; this.at.lerpVectors(this.prev, this.pos, alpha);
    const beat = this.stroke > 0.12 || this.pitch > 0.18 || this.speed < CRUISE - 4; d.play(this.pitch < -0.5 && this.speed > 40 ? 'dive' : beat ? 'fly' : 'glide'); d.effort = clamp(this.stroke + (this.boosting ? 0.7 : 0)); d.moveTo(this.at, this.dir, this.speed); d.lookAt(this.lock ? this.lock.at : null); d.update(dt);
    for (const h of this.heroes) h.character.root.visible = this.crew; if (this.crew) this.heroes.forEach((h, i) => { const c = h.character, m = h.motor; c.pose = this.pose?.(i) ?? 'Sit_Chair_Idle'; d.saddle.getWorldPosition(_a); d.saddle.getWorldQuaternion(_q); _a.addScaledVector(_b.set(0, 0, 1).applyQuaternion(_q), -0.2 - i * 1.5).addScaledVector(_c.set(0, 1, 0).applyQuaternion(_q), -0.55); m.pos.copy(_a); m.prev.copy(_a); h.draw(dt, 1); c.root.position.copy(_a); c.root.quaternion.copy(_q); });
    for (const b of this.balls) if (b.on) { b.mesh.position.lerpVectors(b.prev, b.pos, alpha); b.mesh.scale.setScalar(1.05); b.mesh.rotation.x += dt * 9; b.em.position.copy(b.mesh.position); }
    // Wing tips: white threads in the air, two furrows on the sea.
    _c.set(1, 0, 0).applyQuaternion(d.root.quaternion); const bank = clamp(-this.yawRate * 0.8, -1, 1), fast = clamp((this.speed - 40) / 16); for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; _a.copy(this.at).addScaledVector(_c, s * 9.6); _a.y += 4.2 + s * bank * 5.5; if (fast > 0.1 || Math.abs(bank) > 0.55) this.trails[i].push(_a, _b.copy(_a).setY(_a.y - 0.16 - fast * 0.14)); }
    if ((this.skimT -= dt) < 0 && this.skim > 0) { this.skimT = 0.06; for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, w = clamp(1.2 - (this.pos.y - 2) * 0.12 + s * -bank * 0.6, 0, 1.5); if (w < 0.25) continue; _a.copy(this.at).addScaledVector(_c, s * 8.4); _a.y = 0.25; fx.burst('water_splash', _a, { count: 5, scale: 1.1 * w + 0.5 }); } if (this.lastWing > 0.3) { fx.ring(_a.copy(this.at).setY(0.3), { from: 3, to: 13, life: 0.9, color: '#e8fbff', glow: 0.8, alpha: 0.4 }); this.lastWing = 0; } this.onSkim?.(); }
    this.view(dt, input.player(0)); const m = this.lines.material as THREE.MeshBasicMaterial, calm = save.data.settings.calm ? 0.4 : 1; m.opacity = clamp((this.speed - 34) / 26) * 0.34 * calm; this.lines.visible = m.opacity > 0.01 && this.camOff <= 0;
    if (this.lines.visible) { _q.setFromUnitVectors(Z, this.dir); const len = 2 + (this.speed - 30) * 0.16; for (let i = 0; i < this.lineAt.length; i++) { const l = this.lineAt[i]; l.addScaledVector(this.dir, -this.speed * dt * 1.4); _b.subVectors(l, _c.set(0, 0, 0)); const al = _b.dot(this.dir); if (al < -32) { l.addScaledVector(this.dir, 74); } const lx = l.dot(_c.set(this.dir.z, 0, -this.dir.x).normalize()); if (Math.abs(lx) > 27) l.addScaledVector(_c, -Math.sign(lx) * 54); if (Math.abs(l.y) > 17) l.y -= Math.sign(l.y) * 34; _a.copy(this.camera.position).add(l); const near = Math.hypot(lx, l.y) < 4 ? 0 : 1; this.lines.setMatrixAt(i, _m.compose(_a, _q, _s.set(near, near, len * near))); } _s.set(1, 1, 1); this.lines.instanceMatrix.needsUpdate = true; }
    const lock = this.lock; this.reticle.visible = this.crew && this.camOff <= 0 && ((!!lock && this.showLock) || players > 1); if (this.reticle.visible) { if (lock) _a.copy(lock.at); else _a.copy(this.at).addScaledVector(this.aimDir(_b), 70).setY(_a.y + 3); const w = this.camera.position.distanceTo(_a); this.reticle.position.lerp(_a, 1 - Math.exp(-(lock ? 20 : 40) * dt)); if (this.reticle.position.distanceTo(_a) > 60) this.reticle.position.copy(_a); this.reticle.quaternion.copy(this.camera.quaternion); this.reticle.rotateZ(performance.now() * 0.001); this.reticle.scale.setScalar(lock ? Math.max(lock.radius * 1.25, w * 0.045) : w * 0.03); (this.reticle.material as THREE.MeshBasicMaterial).color.set(lock ? '#ff5a2a' : '#ffffff'); }
    this.wind?.volume(0.12 + clamp((this.speed - 18) / 40) * 0.75); this.wind?.pitch(0.75 + clamp((this.speed - 18) / 45) * 0.7); fx.followShadow(this.at, 62);
  }
  /** The heroes sit on her back. */ crew = true; showLock = true; pose: ((i: number) => string | null) | null = null;
  private view(dt: number, inp: { look: { x: number; y: number }; pressed(a: 'recenter'): boolean }): void {
    if (this.camOff > 0) return; const s = this.ctx.save.data.settings, lx = inp.look.x, ly = inp.look.y; this.idle = lx || ly ? 0 : this.idle + dt; this.offYaw = clamp(this.offYaw - lx, -2.4, 2.4); this.offPitch = clamp(this.offPitch + ly, -0.6, 0.8); if (this.idle > 1) { this.offYaw = damp(this.offYaw, 0, 2.2, dt); this.offPitch = damp(this.offPitch, 0, 2.2, dt); }
    let yaw = this.yaw, pitch = this.pitch; if (this.focus) { _a.subVectors(this.focus, this.at); const k = this.focusK, fy = Math.atan2(_a.x, _a.z); let dy = fy - yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; const see = k * (1 - smooth(clamp((Math.abs(dy) - 1.75) / 0.8))); yaw += dy * see; pitch += clamp(Math.atan2(_a.y, Math.hypot(_a.x, _a.z)) - pitch, -0.8, 0.8) * see; }
    if (!this.camReady) { this.camYaw = yaw; this.camPitch = pitch; this.roll = 0; } this.camYaw = dampAngle(this.camYaw, yaw, 4.2, dt); this.camPitch = damp(this.camPitch, pitch * 0.72, 3.4, dt); const y = this.camYaw + this.offYaw, q = this.camPitch - 0.2 - this.offPitch * 0.8, D = 17.5 + this.speed * 0.045 + this.far, c = Math.cos(q);
    const cam = this.camera; cam.position.set(this.at.x - Math.sin(y) * c * D, this.at.y + 5.6 - Math.sin(q) * D, this.at.z - Math.cos(y) * c * D); const g = Math.max(0.4, this.isle.ground(cam.position.x, cam.position.z)) + 1.8; if (cam.position.y < g) cam.position.y = g;
    _a.copy(this.at); _a.y += 7.6; _a.x += Math.sin(y) * 9; _a.z += Math.cos(y) * 9; this.up = damp(this.up, this.focus ? this.focusUp : 0, 2.5, dt); _a.y += Math.sin(this.camPitch) * 9 + this.up; cam.up.copy(UP); cam.lookAt(_a); this.roll = damp(this.roll, s.calm ? 0 : clamp(this.yawRate * 0.16, -0.2, 0.2), 3, dt); cam.rotateZ(this.roll); this.camReady = true;
    const f = 64 + smooth(clamp((this.speed - 28) / 34)) * (s.calm ? 6 : 19); if (Math.abs(f - cam.fov) > 0.02) { cam.fov = damp(cam.fov, f, 3.2, dt); cam.updateProjectionMatrix(); } shake(cam, this.ctx, (this.seed += dt)); void DT;
  }
  dispose(): void { this.wind?.stop(0); this.dragon.dispose(); for (const h of this.heroes) h.dispose(); }
}
