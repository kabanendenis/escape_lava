// Magnus as a rival: where he sits, what he throws, the hot boils that make him so cross, and his voice.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { clamp, damp, lerp, Rng, smooth, wrapAngle } from '../../core/math';
import { patchMaterial } from '../../fx/materials';
import { GLSL_ENV, envRefs } from '../../fx/shared';
import { boulderGeometry, createMagnus, MAGNUS_TIMING, type Magnus, type MagnusEvent } from '../../creatures/magnus';
import type { Emitter } from '../../fx/fx';
import { join, PEAK, tint, type Isle } from './isle';
import type { Mark3, Rider } from './rider';
import { s } from './strings';

const DT = 1 / 60, _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
type Script = Generator<void, void, void>;
/** The lava he sits in, and the middle of the lake. */
export const LAKE = 108, HOME = new THREE.Vector3(PEAK.x, LAKE, PEAK.z);
export const GIANT = [
  { rest: 3.4, boil: 2, hearts: 8, fly: 2.7, spouts: 2, core: 5, open: 7, pops: 3 }, { rest: 3.4, boil: 2, hearts: 8, fly: 2.7, spouts: 2, core: 5, open: 7, pops: 3 }, { rest: 2.6, boil: 2, hearts: 7, fly: 2.4, spouts: 3, core: 6, open: 6, pops: 4 },
  { rest: 1.9, boil: 3, hearts: 6, fly: 2.1, spouts: 4, core: 8, open: 5.2, pops: 5 }, { rest: 1.3, boil: 3, hearts: 5, fly: 1.85, spouts: 5, core: 9, open: 4.6, pops: 6 }, { rest: 0.8, boil: 4, hearts: 4, fly: 1.6, spouts: 6, core: 10, open: 4, pops: 8 },
] as const;

export interface Rock extends Mark3 { on: boolean; vel: THREE.Vector3; t: number; T: number; to: THREE.Vector3; mesh: THREE.Mesh; ring: THREE.Mesh; em: Emitter; prev: THREE.Vector3 }
interface Spout { on: boolean; x: number; z: number; y: number; t: number; warn: number; mesh: THREE.Mesh; em: Emitter; hit: boolean }
export interface Boil extends Mark3 { anchor: THREE.Object3D; mesh: THREE.Mesh; halo: THREE.Mesh; hp: number; shown: number; round: number; hurt: number }

export class Colossus {
  readonly d: Magnus; yaw = Math.PI; turn = 0.5; private script: Script | null = null; readonly rocks: Rock[] = []; readonly spouts: Spout[] = []; readonly boils: Boil[] = []; readonly head = new THREE.Vector3(); move = ''; round = 0; private t = 0; private talkT = 0; private readonly rng: Rng; readonly hat: THREE.Mesh; private hatK = 0; hatOn = false; private quakeT = 0; busy = false; clapAt: THREE.Mesh; clapK = 0; clapped = false;
  onBoil: ((left: number) => void) | null = null; onClap: ((inside: boolean) => void) | null = null; onHurtRider: (() => void) | null = null;

  constructor(private readonly ctx: Ctx, private readonly isle: Isle, private readonly rider: Rider, readonly tune: (typeof GIANT)[number], seed: number) {
    this.rng = new Rng(seed); const { scene, fx } = ctx; this.d = createMagnus({ mood: 0.7, patch: (m) => { patchMaterial(m, { snow: false }); }, onEvent: (e, at) => this.heard(e, at) }); this.d.root.position.copy(HOME); this.d.root.rotation.y = this.yaw; scene.add(this.d.root);
    const geo = boulderGeometry(4.6), mat = new THREE.MeshStandardMaterial({ color: '#5a4238', emissive: '#ff4a0c', emissiveIntensity: 0.5, roughness: 0.95, flatShading: true }), rg = new THREE.RingGeometry(0.86, 1, 40, 1), rm = new THREE.MeshBasicMaterial({ color: '#ff3a14', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, fog: false });
    for (let i = 0; i < 6; i++) { const mesh = new THREE.Mesh(geo, mat), ring = new THREE.Mesh(rg, rm); mesh.castShadow = true; mesh.visible = ring.visible = false; ring.renderOrder = 8; scene.add(mesh, ring); const em = fx.emitter('fire', { scale: 3.4, rate: 0.8 }); em.active = false; const r: Rock = { on: false, alive: false, radius: 4.8, at: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), t: 0, T: 1, to: new THREE.Vector3(), mesh, ring, em, hit: (p) => this.smash(r, p) }; this.rocks.push(r); }
    const sm = (this.flame = new THREE.ShaderMaterial(FLAME())), sg = new THREE.CylinderGeometry(4.2, 6.4, 1, 18, 14, true).translate(0, 0.5, 0);
    for (let i = 0; i < 7; i++) { const mesh = new THREE.Mesh(sg, sm); mesh.visible = false; mesh.frustumCulled = false; scene.add(mesh); const em = fx.emitter('embers', { scale: 4, rate: 6, area: 3 }); em.active = false; this.spouts.push({ on: false, x: 0, z: 0, y: 0, t: 0, warn: 1, mesh, em, hit: false }); }
    // Boils: places where the old anger comes out.
    const mg = new THREE.RingGeometry(0.84, 1, 40), mm = new THREE.MeshBasicMaterial({ color: '#fff3c0', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, fog: false }), bg = new THREE.IcosahedronGeometry(3.7, 2), spots: [string, string, number, number, number, number][] = [['b0', 'chest', 19, 41, 6, 1], ['b1', 'chest', -19, 41, 6, 1], ['b2', 'chest', 0, 27, 17, 2], ['b3', 'armFL', 31, 22, 8, 2], ['b4', 'armFR', -31, 22, 8, 2], ['b5', 'chest', 13, 34, -13, 3], ['b6', 'chest', -13, 34, -13, 3], ['b7', 'head', 0, 60, 9, 3]];
    for (const [n, bone, x, y, z, round] of spots) { const anchor = this.d.rig.socket(n, bone, [x, y, z]), mesh = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: '#fff2c0', emissive: '#ffd23a', emissiveIntensity: 1.6, roughness: 0.25 })); mesh.scale.setScalar(0.001); mesh.visible = false; anchor.add(mesh); const halo = new THREE.Mesh(mg, mm); halo.visible = false; halo.renderOrder = 8; scene.add(halo); const b: Boil = { anchor, mesh, halo, hp: tune.boil, shown: 0, round, alive: false, radius: 4, at: new THREE.Vector3(), hurt: 0, hit: (p) => this.prick(b, p) }; this.boils.push(b); }
    this.clapAt = new THREE.Mesh(new THREE.TorusGeometry(9, 0.6, 8, 40), new THREE.MeshStandardMaterial({ color: '#ffe27a', emissive: '#ff9a1a', emissiveIntensity: 1.6 })); this.clapAt.visible = false; scene.add(this.clapAt);
    // For the end: a New Year hat, as big as a house.
    const wool = tint(new THREE.TorusGeometry(9.6, 2.2, 8, 22).rotateX(Math.PI / 2), '#f6f8ff'), cone = new THREE.ConeGeometry(9.6, 19, 22, 5).translate(0, 9.5, 0), p = cone.getAttribute('position'); for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 19; p.setX(i, p.getX(i) + y * y * 7); p.setY(i, p.getY(i) - y * y * 3); }
    this.hat = new THREE.Mesh(join([wool, tint(cone, '#d8262a'), tint(new THREE.SphereGeometry(2.8, 14, 10).translate(7, 17, 0), '#f6f8ff')]), patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { snow: false })); this.hat.castShadow = true; this.hat.visible = false; this.d.rig.socket('hat', 'head', [0, 59.5, 1]).add(this.hat);
  }

  // ---- Voice ----
  private heard(e: MagnusEvent, at: THREE.Vector3): void {
    const { audio, fx, engine } = this.ctx, near = clamp(1.3 - at.distanceTo(this.rider.camera.position) / 260, 0.25, 1), sfx = audio.sfx.bind(audio);
    if (e === 'roar') { sfx('giant_roar', { at, volume: 1 }); engine.shake(0.7 * near, 1.4); for (let i = 0; i < 3; i++) fx.ring(at, { from: 4 + i * 3, to: 60 + i * 26, life: 1 + i * 0.25, color: '#ffc890', glow: 0.9, alpha: 0.4, normal: _c.set(0, 0.1, 1).applyQuaternion(this.d.root.quaternion) }); }
    else if (e === 'rise' || e === 'splash') { sfx('giant_slam', { at, pitch: 0.7 }); sfx('splash_lava', { at, pitch: 0.5, volume: 1 }); engine.shake(0.8 * near, 1.2); for (let i = 0; i < 7; i++) fx.burst('lava_splash', _a.set(HOME.x + Math.sin(i * 0.9) * 24, LAKE + 2, HOME.z + Math.cos(i * 0.9) * 24), { scale: 4.5 }); }
    else if (e === 'slam' || e === 'clap') { sfx('giant_slam', { at, volume: 1 }); engine.shake(0.7 * near, 0.6); if (e === 'clap') { fx.ring(this.clapAt.position, { from: 4, to: 46, life: 0.6, color: '#fff0c8', glow: 1.4 }); fx.burst('debris', at, { scale: 4 }); fx.burst('dust', at, { scale: 5, count: 26 }); } }
    else if (e === 'windup') sfx('whoosh', { at, pitch: 0.5, volume: 0.8 }); else if (e === 'scoop') { sfx('splash_lava', { at, pitch: 0.7 }); fx.burst('lava_splash', at, { scale: 4 }); }
    else if (e === 'throw') { sfx('whoosh', { at, pitch: 0.6 }); this.launch(at); } else if (e === 'inhaleStart') sfx('whoosh', { at, pitch: 0.35 }); else if (e === 'sniff') sfx('whoosh', { at, pitch: 1.5, volume: 0.6 });
    else if (e === 'sneeze') { sfx('explosion', { at, pitch: 0.7, volume: 1 }); sfx('giant_roar', { at, pitch: 1.7, volume: 0.8 }); engine.shake(0.9 * near, 0.7); this.blow(at); }
    else if (e === 'hurt' || e === 'surprised') sfx('giant_roar', { at, pitch: e === 'hurt' ? 1.25 : 1.6, volume: 0.7 }); else if (e === 'laugh') { sfx('giant_roar', { at, pitch: 1.45, volume: 0.6 }); sfx('giggle', { at, pitch: 0.45, volume: 1 }); } else if (e === 'crack') { sfx('crumble', { at, volume: 1 }); sfx('freeze', { at, pitch: 0.7 }); fx.burst('ice', at, { scale: 8, count: 60 }); } else if (e === 'snore') sfx('giant_roar', { at, pitch: 0.6, volume: 0.25 });
  }
  /** A line now and then, never over another one. */
  say(k: Parameters<typeof s>[0], force = false, seconds = 2.6): void { if (this.talkT > 0 && !force) return; this.talkT = seconds + 2.5; this.ctx.ui.say(s('magnus'), s(k), { portrait: 'magnus', seconds }); }

  // ---- Stones ----
  private aimT = 2;
  private launch(from: THREE.Vector3): void { const r = this.rocks.find((x) => !x.on); if (!r) return; const p = this.rider; this.aimT = this.tune.fly * (0.7 + from.distanceTo(p.pos) / 260); _b.copy(p.pos).addScaledVector(p.dir, p.speed * this.aimT * 0.92); _b.y = Math.max(14, _b.y + this.rng.range(-3, 3)); this.toss(r, from, _b, this.aimT); }
  toss(r: Rock, from: THREE.Vector3, to: THREE.Vector3, T: number, size = 1): void { r.on = r.alive = true; r.t = 0; r.T = T; r.at.copy(from); r.prev.copy(from); r.to.copy(to); r.vel.subVectors(to, from).divideScalar(T); r.vel.y += 9 * T; r.mesh.visible = r.ring.visible = true; r.mesh.scale.setScalar(size); r.radius = 4.8 * size; r.em.active = true; r.ring.position.copy(to); }
  private smash(r: Rock, p: THREE.Vector3): void { this.endRock(r); const { fx, audio, engine } = this.ctx; fx.burst('explosion', p, { scale: 2 }); fx.burst('debris', p, { scale: 3.4 }); audio.sfx('break_block', { at: p, volume: 1, pitch: 0.6 }); audio.sfx('explosion', { at: p, volume: 0.7 }); engine.shake(0.25); this.rider.turbo = Math.min(1, this.rider.turbo + 0.12); }
  private endRock(r: Rock): void { r.on = r.alive = false; r.mesh.visible = r.ring.visible = false; r.em.active = false; }
  clear(): void { for (const r of this.rocks) if (r.on) this.endRock(r); for (const q of this.spouts) { q.on = false; q.mesh.visible = false; q.em.active = false; } this.clapAt.visible = false; }
  // ---- Fountains ----
  erupt(x: number, z: number, warn: number): void { const q = this.spouts.find((k) => !k.on); if (!q) return; q.on = true; q.hit = false; q.t = 0; q.warn = warn; q.x = x; q.z = z; q.y = Math.max(0, Math.hypot(x - HOME.x, z - HOME.z) < 34 ? LAKE : this.isle.ground(x, z)); q.em.active = true; q.em.position.set(x, q.y + 2, z); }
  /** A sneeze: a cone of hot wind out of his nose. */
  private blow(at: THREE.Vector3): void {
    const { fx } = this.ctx, p = this.rider, dir = _a.set(Math.sin(this.yaw), -0.12, Math.cos(this.yaw)); for (let i = 1; i < 6; i++) { fx.ring(_b.copy(at).addScaledVector(dir, i * 15), { from: i * 3, to: 9 + i * 10, life: 0.7 + i * 0.1, color: '#ffe0b0', glow: 0.8, alpha: 0.4, normal: dir }); if (i < 4) fx.burst('smoke_puff', _b, { scale: 5, count: 14 }); } fx.burst('lava_splash', at, { scale: 4, dir });
    _b.subVectors(p.pos, at); const d = _b.length(); if (d < 130 && _b.dot(dir) / d > 0.9) { p.knock(at, 1.5); p.pos.addScaledVector(dir, 5); p.lift_(16); if (this.tune.pops > 3) this.onHurtRider?.(); }
  }
  // ---- Boils ----
  /** Show the boils of a round. */
  open(round: number): number { this.round = round; let n = 0; for (const b of this.boils) { b.alive = b.round === round && b.hp > 0; if (b.alive) n++; } return n; }
  closeAll(): void { for (const b of this.boils) b.alive = false; }
  get left(): number { let n = 0; for (const b of this.boils) if (b.alive) n++; return n; }
  private prick(b: Boil, p: THREE.Vector3): void {
    if (!b.alive) return; const { fx, audio, engine, ui } = this.ctx; b.hp--; b.hurt = 1; this.d.flash(0.6); fx.burst('hit_heavy', p, { scale: 2.6 }); audio.sfx('hit_heavy', { at: p, volume: 1 }); _a.copy(p).project(this.rider.camera); if (_a.z < 1) ui.hud.damage(_a.x, _a.y, b.hp > 0 ? 10 : 50, b.hp > 0 ? 'fire' : 'crit');
    if (b.hp > 0) return; b.alive = false; fx.burst('explosion', p, { scale: 3 }); fx.burst('lava_splash', p, { scale: 4 }); fx.ring(p, { from: 3, to: 26, life: 0.6, color: '#ffb050', glow: 1.8 }); audio.sfx('explosion', { at: p, volume: 1 }); engine.shake(0.5); engine.hitStop(0.08); if (this.move !== 'clap' && this.move !== 'sneeze') this.d.play('hurt', { side: b.at.x > HOME.x ? 1 : -1 }); this.onBoil?.(this.left);
  }

  // ---- What he does ----
  run(g: Script | null): void { this.script = g; this.move = ''; this.busy = false; }
  *wait(t: number): Script { for (let u = 0; u < t; u += DT) yield; }
  *throwOne(): Script { this.move = 'throw'; const side = this.rng.sign(); this.d.play('throw', { side }); yield* this.wait(MAGNUS_TIMING.throw.total); this.move = ''; }
  *fountains(n: number): Script { this.move = 'spout'; const p = this.rider; for (let i = 0; i < n; i++) { const T = 1.25 + i * 0.12, a = this.rng.range(-0.35, 0.35) + i * 0.12; _b.copy(p.dir).setY(0).normalize().applyAxisAngle(UP, a); this.erupt(p.pos.x + _b.x * p.speed * (T + 0.25 + i * 0.35), p.pos.z + _b.z * p.speed * (T + 0.25 + i * 0.35), T); yield* this.wait(0.3); } yield* this.wait(1.4); this.move = ''; }
  *clap(): Script {
    this.move = 'clap'; this.turn = 0.12; this.d.play('clap'); this.clapped = false; this.clapAt.visible = true; let u = 0; const hit = MAGNUS_TIMING.clap.hit; this.ctx.ui.banner(s('clapGo'), { tone: 'gold', seconds: 1.5 });
    for (; u < hit; u += DT) { this.clapK = u / hit; this.d.palms[0].getWorldPosition(_a); this.d.palms[1].getWorldPosition(_b); this.clapAt.position.lerpVectors(_a, _b, 0.5); if (!this.clapped && this.rider.pos.distanceTo(this.clapAt.position) < 11) { this.clapped = true; this.clapAt.visible = false; this.onClap?.(true); } yield; }
    this.clapAt.visible = false; if (!this.clapped && this.rider.pos.distanceTo(this.clapAt.position) < 15) { this.rider.knock(this.clapAt.position, 1); this.onClap?.(false); this.onHurtRider?.(); } this.turn = this.lazy; yield* this.wait(0.9); if (this.clapped) { this.d.play('laugh'); this.say('magH', true); yield* this.wait(2.4); } this.move = '';
  }
  *sneeze(): Script { this.move = 'sneeze'; this.turn = 0.9; this.ctx.ui.toast(s('sneezeHold'), { tone: 'bad', icon: 'warning' }); this.d.play('sneeze'); this.say('magD', true, 2); yield* this.wait(MAGNUS_TIMING.sneeze.hit - 0.95); this.turn = 0.03; yield* this.wait(MAGNUS_TIMING.sneeze.total - MAGNUS_TIMING.sneeze.hit + 0.95); this.turn = this.lazy; this.move = ''; }
  /** Turning speed between attacks: in the last round you can fly behind his back. */ lazy = 0.5;
  /** One round in the air. */
  *duel(round: number): Script {
    const T = this.tune; this.turn = this.lazy = round === 3 ? 0.24 : 0.5; yield* this.wait(1.2); let n = 0;
    for (;;) {
      if (round === 1) yield* this.throwOne(); else if (round === 2) yield* n % 3 === 1 ? this.clap() : n % 3 === 2 ? this.fountains(T.spouts) : this.throwOne(); else yield* n % 4 === 1 ? this.sneeze() : n % 4 === 3 ? this.clap() : n % 4 === 2 ? this.fountains(T.spouts + 1) : this.throwOne();
      n++; if (n % 3 === 0 && this.rng.chance(0.6)) this.say(this.rng.pick(['magG', 'magF', 'magO'] as const)); yield* this.wait(T.rest * this.rng.range(0.7, 1.15));
    }
  }
  /** While you carry water he only grumbles and throws now and then. */
  *grumble(): Script { yield* this.wait(5); for (let n = 0; ; n++) { yield* n % 3 === 2 ? this.sneeze() : n % 3 === 1 ? this.fountains(Math.max(2, this.tune.spouts - 1)) : this.throwOne(); yield* this.wait(this.tune.rest * 1.6 + 2); } }

  step(dt: number, face = true): void {
    this.t += dt; this.talkT -= dt; const p = this.rider.pos; if (face) { const w = Math.atan2(p.x - HOME.x, p.z - HOME.z), d = wrapAngle(w - this.yaw); this.yaw = wrapAngle(this.yaw + clamp(d * 1.6, -this.turn, this.turn) * dt); } if (this.script?.next().done) this.script = null;
    for (const r of this.rocks) { if (!r.on) continue; r.t += dt; r.prev.copy(r.at); r.at.addScaledVector(r.vel, dt); r.vel.y -= 18 * dt; if (r.at.distanceTo(p) < r.radius + 3) { this.smash(r, r.at); this.rider.knock(r.at); this.onHurtRider?.(); continue; } const g = Math.max(0, this.isle.ground(r.at.x, r.at.z)); if (r.at.y < g) { const { fx, audio } = this.ctx; if (g < 0.5) { fx.burst('water_splash', r.at.setY(0.3), { scale: 6, count: 40 }); fx.ring(r.at, { from: 3, to: 26, life: 1, color: '#e8fbff', glow: 0.9 }); } else fx.burst('explosion', r.at, { scale: 2 }); audio.sfx('explosion', { at: r.at, volume: 0.6, pitch: 0.7 }); this.endRock(r); } }
    for (const q of this.spouts) { if (!q.on) continue; const was = q.t; q.t += dt; const u = q.t - q.warn; if (was < q.warn && q.t >= q.warn) { _a.set(q.x, q.y + 3, q.z); this.ctx.fx.burst('lava_splash', _a, { scale: 7, count: 44 }); this.ctx.audio.sfx('explosion', { at: _a, pitch: 0.55 }); this.ctx.audio.sfx('splash_lava', { at: _a, pitch: 0.7 }); this.ctx.engine.shake(0.3); } if (u < 0 && (Math.floor(q.t * 5) !== Math.floor(was * 5))) this.ctx.fx.ring(_a.set(q.x, q.y + 2, q.z), { from: 13, to: 3, life: 0.5, color: '#ff6a20', glow: 2, normal: UP }); if (!q.hit && u > 0.05 && u < 1.7 && Math.hypot(p.x - q.x, p.z - q.z) < 8.4 && p.y < q.y + this.tall(u)) { q.hit = true; this.rider.knock(_a.set(q.x, p.y - 5, q.z)); this.onHurtRider?.(); } if (u > 2.3) { q.on = false; q.mesh.visible = false; q.em.active = false; } }
  }
  private tall(u: number): number { return 118 * smooth(clamp(u / 0.4)) * (1 - smooth(clamp((u - 1.4) / 0.9))); }

  draw(dt: number, alpha: number): void {
    const d = this.d, eye = this.rider.camera; d.root.rotation.y = this.yaw; d.lookAt(this.look ?? this.rider.pos); d.update(dt); this.head.copy(d.hitSpheres[0].position);
    for (const r of this.rocks) if (r.on) { r.mesh.position.lerpVectors(r.prev, r.at, alpha); r.mesh.rotation.x += dt * 2.6; r.mesh.rotation.z += dt * 1.7; r.em.position.copy(r.mesh.position); r.ring.quaternion.copy(eye.quaternion); const k = clamp(r.t / r.T); r.ring.scale.setScalar(lerp(17, 7.5, k)); if (k >= 1) r.ring.visible = false; }
    for (const q of this.spouts) { if (!q.on) continue; const u = q.t - q.warn, h = u > 0 ? this.tall(u) : 0; q.mesh.visible = h > 1; q.mesh.position.set(q.x, q.y - 2, q.z); q.mesh.scale.set(1, h, 1); }
    for (const b of this.boils) { b.shown = damp(b.shown, b.alive ? 1 : 0, 7, dt); b.hurt = damp(b.hurt, 0, 6, dt); b.mesh.visible = b.shown > 0.02; b.anchor.getWorldPosition(b.at); _a.set(b.at.x - HOME.x, 0, b.at.z - HOME.z); b.hidden = (_a.x * (this.rider.pos.x - b.at.x) + _a.z * (this.rider.pos.z - b.at.z)) / (_a.length() * b.at.distanceTo(this.rider.pos) + 0.01) < -0.32; if (b.mesh.visible) { const k = b.shown * (1 + Math.sin(this.t * 5 + b.round) * 0.07 + b.hurt * 0.35); b.mesh.scale.set(k, k * (1 - b.hurt * 0.2), k); (b.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2 + Math.sin(this.t * 5) * 0.5 + b.hurt * 3; } const h = b.halo; h.visible = b.mesh.visible && !b.hidden && b !== this.rider.lock; if (h.visible) { h.position.copy(b.at); h.quaternion.copy(eye.quaternion); const w = ((this.t * 0.9 + b.round * 0.3 + this.boils.indexOf(b) * 0.37) % 1); h.scale.setScalar(b.shown * (9.5 - w * 4.5)); } }
    if (this.clapAt.visible) { this.clapAt.rotation.set(0, this.yaw, 0); this.clapAt.scale.setScalar(1 + Math.sin(this.t * 9) * 0.05); }
    this.hatK = damp(this.hatK, this.hatOn ? 1 : 0, 3.4, dt); this.hat.visible = this.hatK > 0.02; if (this.hat.visible) { this.hat.scale.setScalar(this.hatK * 1.05); this.hat.rotation.set(-0.12, 0.4, 0.14 + Math.sin(this.t * 1.2) * 0.02); } void this.quakeT;
  }
  look: THREE.Vector3 | null = null; /** Moving fire on a tube; the crown borrows it. */ flame!: THREE.ShaderMaterial;
  dispose(): void { this.d.dispose(); }
}
const FLAME = (): THREE.ShaderMaterialParameters => ({ name: 'spout', side: THREE.DoubleSide, fog: false, uniforms: envRefs(), vertexShader: `${GLSL_ENV} varying vec3 vP; varying vec3 vN; varying float vY; void main(){ vec3 p = position; float h = length(vec3(modelMatrix[1])); float y = p.y * h; float w = 1. + .16 * sin(y * .22 - elTime * 13.) + .12 * sin(y * .57 - elTime * 19. + atan(p.z, p.x) * 3.); p.xz *= w; vY = p.y; vec4 q = modelMatrix * vec4(p, 1.); vP = q.xyz; vN = normalize((modelMatrix * vec4(normal, 0.)).xyz); gl_Position = projectionMatrix * viewMatrix * q; }`, fragmentShader: `${GLSL_ENV} varying vec3 vP; varying vec3 vN; varying float vY; void main(){ float a = atan(vP.z, vP.x); vec2 u = vec2(dot(vP.xz, vec2(.05, .07)), vP.y * .02 - elTime * 1.1); float n = elSoft(u).r * .6 + elSoft(u * 2.7 + 3.).g * .4; float e = abs(dot(normalize(cameraPosition - vP), normalize(vN))); if (n + e * .5 < .42 + smoothstep(.75, 1., vY) * .35) discard; vec3 c = elHeat(.42 + n * .5 + (1. - e) * -.12); gl_FragColor = vec4(elFog(c, vP - cameraPosition), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
