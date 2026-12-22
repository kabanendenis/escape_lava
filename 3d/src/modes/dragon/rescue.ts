// The end of the hunt. She falls, you hold the chain, she lives, and the wildness goes out of her. Nobody can lose here.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { clamp, damp, lerp, smooth, wrapAngle } from '../../core/math';
import type { BarWidget } from '../../ui/hud';
import type { Arena } from './arena';
import type { Climber } from './climber';
import type { Cine, Shot } from './cine';
import { type Iskra } from './iskra';
import type { Mark, Marks } from './marks';
import { key } from './pad';
import { s } from './strings';

const DT = 1 / 60, EDGE = 14.9, LINKS = 30, BEAT = 1.0, HX = 7.9, OUT = 4.6;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0), Q90 = new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2);
type Script = Generator<void, void, void>;

export class Chain {
  readonly mesh: THREE.InstancedMesh; private readonly step: number;
  constructor(ctx: Ctx) { this.mesh = ctx.assets.instanced('chain_link', LINKS); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.castShadow = true; const p = ctx.assets.part('chain_link').size; this.step = Math.max(p.x, p.y, p.z); this.axis = p.y >= p.x && p.y >= p.z ? Y : p.x >= p.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1); ctx.scene.add(this.mesh); }
  private readonly axis: THREE.Vector3;
  /** Hangs between two points; `slack` is how deep it sags. */
  span(a: THREE.Vector3, b: THREE.Vector3, slack: number, n = LINKS): void {
    const len = a.distanceTo(b), k = Math.max(0.2, (len / n) * 1.35) / this.step; let px = a.x, py = a.y, pz = a.z;
    for (let i = 0; i < LINKS; i++) { if (i >= n) { this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); continue; } const t = (i + 1) / n; _b.lerpVectors(a, b, t); _b.y -= Math.sin(t * Math.PI) * slack; _c.set(_b.x - px, _b.y - py, _b.z - pz).normalize(); _q.setFromUnitVectors(this.axis, _c); if (i % 2) _q.multiply(Q90); _m.compose(_a.set((px + _b.x) / 2, (py + _b.y) / 2, (pz + _b.z) / 2), _q, _s.set(k, k, k)); this.mesh.setMatrixAt(i, _m); px = _b.x; py = _b.y; pz = _b.z; }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Rescue {
  state: 'fall' | 'pull' | 'up' | 'tame' | 'fly' | 'done' = 'fall'; pull = 0.06; hits = 0; beat = 0; private lastPress = [9, 9]; private t = 0; private bar: BarWidget | null = null; private disc: Mark | null = null; private ring: Mark | null = null; private slip = 0; private seed = 0; private jerk = 0; private readonly stand: THREE.Vector3[] = []; private readonly hand = new THREE.Vector3(); private readonly neck = new THREE.Vector3(); private inBeat = false; private chainOn = false; private chainFall = 0; time = 0; onDone: (() => void) | null = null;
  constructor(private readonly ctx: Ctx, private readonly arena: Arena, private readonly boss: Iskra, private readonly players: readonly Climber[], private readonly marks: Marks, private readonly cine: Cine, private readonly chain: Chain, private readonly easy: number) {}

  begin(): void {
    const { ctx, boss, players } = this; this.boss.chill = 0; this.arena.setPhase(3); ctx.audio.duck(0.6, 5); ctx.engine.slowmo(0.35, 1.1);
    players.forEach((p, i) => { this.stand.push(new THREE.Vector3(HX, 0, players.length > 1 ? (i ? 1.5 : -1.5) : 0)); p.crystal = false; p.noHud(); });
    boss.run(this.fall_(), 'fall'); const side = new THREE.Vector3(3, 7.5, 17), shots: Shot[] = [
      { t: 2.6, from: () => _a.set(boss.pos.x - 9, boss.pos.y + 5, boss.pos.z + 13), look: () => boss.chest, fov: 46 },
      { t: 2.5, from: side, to: new THREE.Vector3(6, 4, 15), look: () => _b.copy(boss.chest).lerp(this.stand[0], 0.25), fov: 48, fovTo: 42, enter: () => { players.forEach((p, i) => { p.mode = 'held'; p.motor.teleport(_a.set(4, this.arena.floorAt(4, 0), this.stand[i].z), Math.PI / 2); p.motor.state = 'off'; p.hero.character.pose = 'Running_A'; }); this.run = true; ctx.ui.toast(s('falls1'), { tone: 'bad', icon: 'warning' }); } },
      { t: 2.2, from: new THREE.Vector3(HX - 2.4, 2.6, 5.6), to: new THREE.Vector3(HX - 3.2, 2.9, 5.0), look: () => _b.copy(this.stand[0]).setY(1.7).lerp(boss.head, 0.3), fov: 46, enter: () => { this.chainOn = true; ctx.ui.say(ctx.save.data.name, s('save1'), { portrait: ctx.save.data.equipped.skin, seconds: 2.4 }); } }];
    this.cine.play(shots, () => this.startPull());
  }
  private run = false;
  /** She rises once more, the wings give up, and she slides over the edge. */
  private *fall_(): Script {
    const b = this.boss; b.base('stand'); b.act('roar'); b.speed = 0; yield* b.wait(1.2); b.dragon.play('takeoff'); yield* b.wait(0.45); b.air = true; const f = b.pos.clone(), y0 = b.yaw, y1 = y0 + wrapAngle(-Math.PI / 2 - y0);
    yield* b.wait(1.3, (k) => { const e = smooth(k); b.pos.set(lerp(f.x, EDGE + OUT, e), lerp(f.y, 0, k) + Math.sin(k * Math.PI) * 6, lerp(f.z, 0, e)); b.yaw = lerp(y0, y1, e); b.roll = Math.sin(k * 11) * 0.35 * (1 - k); b.dir.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); });
    b.base('hover'); this.ctx.audio.sfx('giant_slam', { at: b.pos, volume: 0.8 }); this.ctx.engine.shake(0.7); _a.set(EDGE, 0.2, 0); this.ctx.fx.burst('debris', _a, { scale: 2 }); this.ctx.fx.burst('land', _a, { scale: 2 }); this.hanging = true;
    for (;;) yield;
  }
  hanging = false; private bossY = -1;
  private startPull(): void {
    const { ctx } = this; this.state = 'pull'; if (!this.hanging) { this.boss.run(this.hang_(), 'hang'); this.boss.air = true; this.hanging = true; this.boss.yaw = -Math.PI / 2; this.boss.base('hover'); } this.chainOn = true; this.run = false; this.pull = Math.max(this.pull, 0.06);
    this.players.forEach((p, i) => { p.mode = 'held'; p.motor.teleport(_a.copy(this.stand[i]).setY(this.arena.floorAt(HX, this.stand[i].z)), Math.PI / 2); p.motor.state = 'off'; p.hero.character.pose = 'Fishing_Struggling'; p.hero.character.hold('r', null); });
    ctx.engine.setViews([this.cine.camera]); this.bar = ctx.ui.hud.bar({ view: 'both', zone: 'tc', tone: 'gold', icon: 'heart' }); this.bar.set(this.pull * 100); ctx.ui.hud.layout(null); ctx.ui.say(ctx.save.data.name, s('save2'), { portrait: ctx.save.data.equipped.skin, seconds: 3.4 });
    this.disc = this.marks.take('ring', HX, 0.02, 0, 1.75, 1.4, 0, true); this.ring = this.marks.take('ring', HX, 0.03, 0, 4, 3.6, 0, true);
  }
  private *hang_(): Script { for (;;) yield; }
  private press(i: number): void {
    const { ctx } = this, on = this.beat > BEAT - 0.24 || this.beat < 0.14; if (this.lastPress[i] < 0.28) return; this.lastPress[i] = 0; const p = this.players[i];
    if (on && !this.inBeat) { this.inBeat = true; this.hits++; this.pull += this.easy; ctx.audio.sfx('bell', { pitch: 0.8 + this.pull * 0.7, volume: 0.9 }); ctx.audio.sfx('grab_ledge', { at: p.pos, volume: 1, pitch: 0.7 }); ctx.engine.shake(0.35); this.jerk = 1; ctx.engine.post.pulse({ vignette: 0.25, color: '#ffc040' }, 0.3); ctx.fx.burst('dust', p.pos, { count: 10, scale: 1.3 }); this.disc!.k = 1; }
    else { this.pull += this.easy * 0.22; ctx.audio.sfx('grab_ledge', { at: p.pos, volume: 0.5 }); this.jerk = Math.max(this.jerk, 0.4); }
    p.hero.character.anim.once('Fishing_Tug', { seconds: 0.45, fade: 0.05 });
  }
  /** Rules; `pressed(i)` tells whether a player pulls now. */
  step(dt: number): void {
    this.t += dt; this.time += dt; this.lastPress[0] += dt; this.lastPress[1] += dt; const { boss, players, ctx } = this;
    if (this.run) for (const p of players) { const m = p.motor; m.prev.copy(m.pos); m.pos.x = Math.min(HX, m.pos.x + 9 * dt); m.pos.y = this.arena.floorAt(m.pos.x, 0); if (m.pos.x >= HX) p.hero.character.pose = 'Fishing_Struggling'; }
    if (this.hanging && (this.state === 'fall' || this.state === 'pull')) {
      this.slip = damp(this.slip, 1, 1.4, dt); const y = lerp(-1, lerp(-9.3, -4.6, clamp(this.pull)), this.slip) + Math.sin(this.t * 2.1) * 0.12; this.bossY = damp(this.bossY, y, 5, dt); boss.pos.set(EDGE + OUT - clamp(this.pull) * 0.7, this.bossY, 0); boss.dir.set(-1, 0, 0); boss.yaw = -Math.PI / 2; boss.speed = 0; boss.roll = Math.sin(this.t * 1.7) * 0.07 * (1 - this.pull); boss.dragon.effort = 0.3 + this.jerk;
    }
    if (this.state !== 'pull') return;
    this.beat += dt; if (this.beat >= BEAT) { this.beat -= BEAT; ctx.audio.sfx('step_stone', { volume: 0.9, pitch: 0.5 }); } if (this.beat > 0.2 && this.beat < BEAT - 0.26) this.inBeat = false;
    const k = this.beat / BEAT, r = 1.75 + (1 - k) * 2.8; this.ring!.a = r; this.ring!.b = r - 0.36; this.ring!.k = k > 0.75 ? 1 : 0; this.disc!.k = damp(this.disc!.k, 0, 6, dt);
    players.forEach((p, i) => { if (p.pad.attack || p.pad.jump || p.pad.use) this.press(i); }); this.pull = Math.max(0.04, this.pull - dt * 0.022); this.jerk = damp(this.jerk, 0, 5, dt); this.bar!.set(Math.round(clamp(this.pull) * 20) * 5); ctx.ui.prompt(s('pull', { k: key(ctx, 0, 'attack') }));
    if (this.pull >= 0.98) this.saved();
  }
  private saved(): void {
    const { ctx, boss, players } = this; this.state = 'up'; this.marks.clear(); this.bar?.remove(); ctx.ui.prompt(null); ctx.audio.music(null, 2.5); ctx.audio.sfx('dragon_wing', { at: boss.pos, volume: 1 }); ctx.engine.slowmo(0.4, 0.7); ctx.engine.shake(0.8, 0.6); ctx.engine.post.pulse({ flash: 0.4, color: '#ffe0a0' }, 0.6); this.hanging = false; ctx.ui.banner(s('saved'), { tone: 'gold', seconds: 1.8 });
    players.forEach((p) => { p.hero.character.pose = null; p.hero.character.anim.once('Hit_B', { seconds: 0.7 }); p.fighter.equip(p.fighter.weapon); }); boss.run(this.tame_(), 'tame');
    const h = players[0].pos, face = (): THREE.Vector3 => _b.copy(boss.head).lerp(_c.copy(h).setY(h.y + 1.6), 0.4);
    this.cine.from(this.cine.camera); this.cine.play([
      { t: 2.7, from: new THREE.Vector3(3, 6, 15), to: new THREE.Vector3(-2, 5, 14), look: () => _b.copy(boss.chest).lerp(h, 0.4), fov: 48, blend: 0.6 },
      { t: 3.4, from: () => _a.set(h.x - 3.4, h.y + 1.5, h.z + 3.6), look: () => _b.copy(boss.head), fov: 52, fovTo: 44 },
      { t: 4.6, from: () => _a.set(h.x + 5, h.y + 3.4, h.z + 14.5), to: () => _a.set(h.x + 2.5, h.y + 3.2, h.z + 13), look: face, fov: 48, enter: () => this.sweep() },
      { t: 4.6, from: () => _a.set(h.x + 1.5, h.y + 2.2, h.z + 11), to: () => _a.set(h.x + 1.5, h.y + 2.4, h.z + 9.4), look: () => face().lerp(_c, 0.3), fov: 48, enter: () => { ctx.ui.say(s('iskra'), `${s('chirp')} ${s('chirpS')}`, { portrait: 'dragon', seconds: 3 }); } },
      { t: 3.6, from: () => _a.set(1.5, h.y + 4.5, 14), to: () => _a.set(0.5, h.y + 7, 21), look: () => _b.copy(boss.chest).lerp(h, 0.35), fov: 54, enter: () => { ctx.ui.banner(s('friend'), { sub: s('friendS'), tone: 'gold', seconds: 3.2 }); ctx.audio.sfx('win'); this.cheer = true; } }],
    () => this.takeFlight());
  }
  private cheer = false; private tamed = false; private sweepT = -1;
  private sweep(): void {
    if (this.tamed) return; this.tamed = true; const { ctx, boss } = this; boss.dragon.setLook(1, 3.6); this.sweepT = 0; this.chainFall = 0.001; ctx.audio.sfx('gem_big'); ctx.audio.sfx('chest', { volume: 0.8 }); ctx.audio.music('hub', 3);
    ctx.engine.post.pulse({ flash: 0.5, color: '#fff0c8' }, 1.2); ctx.fx.environment('sunset', { noVolcano: true, weather: 'fireflies', weatherAmount: 1, sunAzimuth: 1.9 }); this.arena.cloudColors('#ffe6c4', '#9a7a96'); this.arena.setPhase(1);
  }
  /** Up on the slab, over the hero, and then the anger is gone. */
  private *tame_(): Script {
    const b = this.boss, h = this.players[0].pos, f = b.pos.clone(); b.dragon.play('takeoff'); b.air = true; b.lookAt(null); const ex = 17.2 - 5.2;
    yield* b.wait(0.95, (k) => { b.pos.set(lerp(f.x, ex + 5.6, smooth(k)), lerp(f.y, 0, smooth(k)) + Math.sin(k * Math.PI) * 4.5, 0); if (k > 0.35) b.dragon.play('land'); }); for (const p of this.players) p.motor.vel.set(0, 0, 0);
    // The heroes stumble back to the middle, she comes after them.
    b.air = false; b.pos.y = 0; b.emit('slam', b.pos); yield* b.wait(0.7, () => { this.walkBack(5.5); }); b.base('walk'); b.dragon.anger = 0.7;
    yield* b.wait(1.5, () => { b.speed = 3.4; b.pos.x = Math.max(h.x + 8.6, b.pos.x - 3.4 * DT); b.yaw = -Math.PI / 2; this.walkBack(2.4); }); b.speed = 0; b.base('stand'); b.act('roar'); yield* b.wait(1.0); b.dragon.stopAction(); b.dragon.anger = 0; yield* b.wait(0.6); this.sweep(); yield* b.wait(3.8);
    b.base('walk'); yield* b.wait(1.1, () => { b.speed = 2; b.pos.x = Math.max(h.x + 7.2, b.pos.x - 2 * DT); }); b.speed = 0; b.base('stand'); b.act('happy'); yield* b.wait(2.4); b.act('happy'); for (;;) { yield* b.wait(3.4); b.act('happy'); }
  }
  private walkBack(v: number): void { for (const p of this.players) { const m = p.motor; m.prev.copy(m.pos); m.pos.x = Math.max(2, m.pos.x - v * DT); m.pos.y = this.arena.floorAt(m.pos.x, m.pos.z); m.yaw = Math.PI / 2; } }
  private takeFlight(): void {
    if (this.state === 'fly') return; this.state = 'fly'; const { ctx, boss } = this; this.sweep(); this.chain.mesh.visible = false; this.chainOn = false; boss.run(this.away_(), 'away'); this.cheer = false; ctx.ui.say(ctx.save.data.name, s('climb'), { portrait: ctx.save.data.equipped.skin, seconds: 2.6 });
    this.cine.play([
      { t: 2.6, from: () => _a.set(boss.pos.x - 9, 4.6, boss.pos.z + 14), look: () => _b.copy(boss.chest), fov: 52, fovTo: 56 },
      { t: 5.5, from: () => _a.set(boss.pos.x - Math.sin(boss.yaw - 0.75) * 17, boss.pos.y + 6.5, boss.pos.z - Math.cos(boss.yaw - 0.75) * 17), to: () => _a.set(boss.pos.x - Math.sin(boss.yaw + 0.2) * 17, boss.pos.y + 9, boss.pos.z - Math.cos(boss.yaw + 0.2) * 17), look: () => _b.copy(boss.chest), fov: 56, blend: 1.2 },
      { t: 4.2, from: () => _a.set(boss.pos.x + Math.sin(boss.yaw + 0.75) * 24, boss.pos.y + 8.5, boss.pos.z + Math.cos(boss.yaw + 0.75) * 24), look: () => _b.copy(boss.chest), fov: 46, enter: () => { boss.act('roar'); ctx.fx.burst('confetti', boss.chest, { scale: 1.6 }); } }],
    () => { this.state = 'done'; this.onDone?.(); });
  }
  riding = false;
  private *away_(): Script {
    const b = this.boss; b.air = false; b.pos.set(6, 0, 0); b.yaw = -Math.PI / 2; b.speed = 0; b.base('stand'); this.riding = true; yield* b.wait(1.4); b.dragon.play('takeoff'); yield* b.wait(0.42); b.air = true; b.dir.set(-0.7, 0.55, 0.2).normalize(); yield* b.wait(1, (k) => { b.pos.y = smooth(k) * 9; b.pos.x -= k * 5 * DT; }); b.base('fly'); b.speed = 9;
    for (let u = 0; ; u += DT) { const a = Math.atan2(b.pos.x, b.pos.z) + 0.6, r = Math.min(75, 26 + u * 7); b.fly(Math.sin(a) * r, 13 + Math.sin(u * 0.7) * 5 + Math.min(9, u * 2), Math.cos(a) * r, 22, 1.7); if (u > 7) b.base('glide'); yield; }
  }
  /** After everybody is posed. */
  draw(dt: number): void {
    const { boss, players } = this, d = boss.dragon; for (const p of players) p.motor.at(1, _a);
    if (this.cheer && !this.riding) for (const p of players) p.hero.character.pose = 'Cheering';
    if (this.riding) players.forEach((p, i) => { const c = p.hero.character; c.pose = 'Sit_Chair_Idle'; d.saddle.getWorldPosition(_a); d.saddle.getWorldQuaternion(_q); _b.set(0, 0, 1).applyQuaternion(_q); _a.addScaledVector(_b, -0.2 - i * 1.5).y -= 0.55; p.motor.pos.copy(_a); p.motor.prev.copy(_a); p.hero.draw(dt, 1); c.root.position.copy(_a); c.root.quaternion.copy(_q); });
    // Rings of gold light run along her while the colour changes.
    if (this.sweepT >= 0 && this.sweepT < 3.8) { const was = Math.floor(this.sweepT / 0.28); this.sweepT += dt; const n = Math.floor(this.sweepT / 0.28); if (n > was && n < 13) { const k = n / 12, q = d.hitSpheres; _a.copy(k < 0.35 ? q[0].position : k < 0.6 ? q[2].position : q[3].position); if (k > 0.8) _a.copy(q[4].position); this.ctx.fx.burst('magic', _a, { color: '#ffc860', scale: 2.0 }); this.ctx.fx.burst('heal', _a, { scale: 1.6 }); this.ctx.audio.sfx('crystal', { at: _a, pitch: 0.8 + k * 0.6, volume: 0.8 }); } }
    this.chain.mesh.visible = this.chainOn; if (this.chainOn) { d.hitSpheres[1].position && this.neck.copy(d.hitSpheres[1].position); players[0].hero.character.bone('handslotr').getWorldPosition(this.hand); if (this.chainFall > 0) { this.chainFall += dt; this.hand.y = Math.max(0.1, this.hand.y - this.chainFall * 2); this.neck.y = Math.max(0.1, this.neck.y - this.chainFall * this.chainFall * 14); if (this.chainFall > 3) this.chainOn = false; } this.chain.span(this.hand, this.neck, this.state === 'pull' ? 0.25 + (1 - this.jerk) * 0.35 : 0.8); }
    if (this.state === 'pull') { this.seed += dt; const c = this.cine.camera, k = clamp(this.pull); _a.set(3.4 - k * 0.6, 4.9 - k * 0.6, 10.6 - k * 1.2); _a.x += Math.sin(this.seed * 0.5) * 0.3; c.position.lerp(_a, 1 - Math.exp(-3 * dt)); _b.set(12, 0.9 + k * 0.7, 0); c.lookAt(_b); const f = lerp(54, 48, k) - this.jerk * 1.5; if (Math.abs(f - c.fov) > 0.05) { c.fov = damp(c.fov, f, 6, dt); c.updateProjectionMatrix(); } }
    if (this.state === 'done') { const c = this.cine.camera, a = boss.yaw + 2.5; _a.set(boss.pos.x + Math.sin(a) * 21, boss.pos.y + 7, boss.pos.z + Math.cos(a) * 21); c.position.lerp(_a, 1 - Math.exp(-2.5 * dt)); _b.copy(boss.chest); c.getWorldDirection(_c).cross(Y).normalize(); c.lookAt(_b.addScaledVector(_c, innerWidth > innerHeight ? 7 : 0)); }
  }
}
