// Riding Искра round the island: rings in order, coins on the way, balloons to pop, warm air, bubbles of lava. Then the sky is yours.
import * as THREE from 'three';
import type { Ctx, ModeSetup } from '../../core/types';
import { clock, onLang } from '../../core/i18n';
import { clamp, damp, Rng, wrapAngle } from '../../core/math';
import { patchMaterial } from '../../fx/materials';
import { boulderGeometry } from '../../creatures/magnus';
import { loadDragon } from '../../creatures/dragon';
import type { ArrowWidget, CounterWidget, RingWidget, TimerWidget } from '../../ui/hud';
import type { Emitter } from '../../fx/fx';
import { Cine } from './cine';
import { ARCH_A, ARCH_B, ARCH_C, CAVE, Isle, join, PEAK, tint } from './isle';
import { key, readPad } from './pad';
import { Rider, type Mark3 } from './rider';
import { s } from './strings';
import { reward, type Variant } from './variant';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0), OFF = new THREE.Matrix4().makeScale(0, 0, 0);
/** The way round. Low over the sea, through the village, round the coast, through the cave, up and over the crater, and home. */
const WAY = [V(0, 24, -330), V(0, 17, -262), V(-6, 15, -205), V(-6, 27, -120), V(26, 34, -20), V(4, 36, 60), V(-72, 32, 62), V(-150, 26, 24), V(-222, 16, 34), V(-262, 18, 100), V(ARCH_A.x, 17, ARCH_A.z), V(-226, 24, 282), V(-176, 30, 338), V(-112, 40, 408), V(-34, 24, 458), CAVE[0], CAVE[1], CAVE[2], CAVE[3], CAVE[4], V(236, 32, 306), V(ARCH_C.x + 2, 34, ARCH_C.z), V(268, 48, 196), V(212, 84, 152), V(132, 122, 150), V(PEAK.x + 30, 146, PEAK.z - 36), V(-34, 152, PEAK.z + 30), V(-112, 158, 268), V(-176, 164, 200), V(-172, 128, 118), V(-128, 74, 44), V(-84, 38, -34), V(-40, 22, -132), V(48, 16, -218), V(118, 18, -226), V(ARCH_B.x, 19, ARCH_B.z), V(244, 26, -146), V(276, 26, -82), V(272, 28, -14), V(226, 32, 32), V(150, 36, 4), V(86, 30, -70), V(30, 26, -160), V(0, 30, -240)];
const RINGS = 40, RAD = 11.5, GAP = 4;
const PENALTY = 3000;

export class Fly implements Variant {
  private ctx!: Ctx; private setup!: ModeSetup; private isle!: Isle; private rider!: Rider; private cine!: Cine; private curve!: THREE.CatmullRomCurve3; private n: 1 | 2 = 1;
  private readonly at: THREE.Vector3[] = []; private readonly tan: THREE.Vector3[] = []; private readonly fade: number[] = []; private rings!: THREE.InstancedMesh; private hot!: THREE.Mesh; private beam!: THREE.Mesh; i = 0; got = 0; missed = 0; private row = 0; private best = 0; private bull = 0;
  private coins!: THREE.InstancedMesh; private readonly coinAt: THREE.Vector3[] = []; private readonly coinOn: number[] = []; purse = 0; private coinRow = 0; private coinT = 0;
  private balloons!: THREE.InstancedMesh; private readonly marks: (Mark3 & { home: THREE.Vector3; hue: number })[] = []; pops = 0; private bubbles!: THREE.InstancedMesh; private readonly bub: { x: number; z: number; r: number; per: number; off: number; pos: THREE.Vector3; safe: number }[] = []; private readonly therm: { x: number; y: number; z: number; em: Emitter; t: number }[] = []; private rose = false;
  state: 'intro' | 'count' | 'race' | 'after' | 'over' = 'intro'; private time = 0; private t = 0; private penalty = 0; private free = false; private hints = 0; private hintT = 0;
  private w: { timer: TimerWidget; rings: CounterWidget; pops: CounterWidget; purse: CounterWidget; turbo: RingWidget; arrow: ArrowWidget } | null = null; private unLang: (() => void) | null = null; private bot = 0; private readonly rng = new Rng(9); private stuck = 0; private live = true; private shown = 0; private readonly late: number[] = [];

  async init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void> {
    this.ctx = ctx; this.setup = setup; this.n = setup.players === 2 ? 2 : 1; this.free = !!setup.free; this.bot = Number(setup.bot ?? 0);
    await Promise.all([ctx.assets.load(['holiday', 'dungeon'], (p) => progress(p * 0.5)), loadDragon()]); progress(0.55);
    ctx.fx.environment('islandDay', { noVolcano: true, fog: 0.34, sunAzimuth: 0.9 }); progress(0.65); this.isle = new Isle(ctx); progress(0.85); this.rider = new Rider(ctx, this.isle, this.n); this.cine = new Cine(ctx, this.n);
    this.course(); if (this.free) this.hideCourse(); this.rider.targets = this.marks; this.rider.place(0, 26, -372, 0, 26);
    this.rider.onBump = () => { this.row = 0; if (this.shown < 2 && this.live) { this.shown++; ctx.ui.toast(s('bounce'), { tone: 'info' }); } };
    this.rider.step(1 / 60); this.rider.draw(1 / 60, 1); ctx.engine.setViews([this.rider.camera]); this.unLang = onLang(() => { if (this.w) this.widgets(); }); progress(1);
  }

  // ---- Building the course ----
  private course(): void {
    const { ctx } = this, c = (this.curve = new THREE.CatmullRomCurve3(WAY, false, 'centripetal')); c.arcLengthDivisions = 900; for (let i = 0; i < RINGS; i++) { const k = (i + 0.35) / (RINGS - 0.6), p = c.getPointAt(Math.min(1, k)), t = c.getTangentAt(Math.min(1, k)); p.y = Math.max(p.y, Math.max(0, this.isle.ground(p.x, p.z)) + RAD + 1.5); this.at.push(p); this.tan.push(t.setY(t.y * 0.7).normalize()); this.fade.push(1); }
    const g = new THREE.TorusGeometry(RAD, 0.62, 8, 44); this.rings = new THREE.InstancedMesh(g, patchMaterial(new THREE.MeshStandardMaterial({ color: '#ffd257', emissive: '#c26a08', emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.35 }), { snow: false }), RINGS); this.rings.frustumCulled = false; this.rings.castShadow = false; ctx.scene.add(this.rings);
    this.hot = new THREE.Mesh(new THREE.TorusGeometry(RAD, 0.85, 10, 56), new THREE.MeshStandardMaterial({ color: '#ffe27a', emissive: '#ff9a1a', emissiveIntensity: 1.5, roughness: 0.3 })); ctx.scene.add(this.hot);
    this.beam = new THREE.Mesh(new THREE.RingGeometry(RAD * 0.25, RAD * 0.96, 40, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 p; uniform float t; void main(){ float r = length(p) / ${(RAD * 0.96).toFixed(2)}; float w = smoothstep(.55, 1., fract(r * 2.2 - t * .9)) * smoothstep(1., .85, r) * smoothstep(.2, .5, r); gl_FragColor = vec4(vec3(1., .78, .3) * w * .5, w * .5); }` })); ctx.scene.add(this.beam);
    // Coins between some of the rings, in the line you would fly anyway.
    for (let i = 0; i + 1 < RINGS; i++) { if (i % 3 === 2) continue; for (let j = 1; j <= GAP; j++) { const p = c.getPointAt(Math.min(1, (i + 0.35 + j / (GAP + 1)) / (RINGS - 0.6))), side = Math.sin(j * 1.25) * (i % 2 ? 5 : -5); c.getTangentAt(Math.min(1, (i + 0.35) / (RINGS - 0.6)), _a); p.x += _a.z * side; p.z -= _a.x * side; p.y = Math.max(p.y, Math.max(0, this.isle.ground(p.x, p.z)) + 7); this.coinAt.push(p); this.coinOn.push(1); } }
    this.coins = ctx.assets.instanced('coin', this.coinAt.length); this.coins.frustumCulled = false; this.coins.castShadow = false; ctx.scene.add(this.coins);
    // Balloons with a target on them.
    const body = new THREE.SphereGeometry(4.6, 18, 12); body.scale(1, 1.12, 1); const striped = tint(body, '#ffffff'), pos = striped.getAttribute('position'), col = striped.getAttribute('color'), A = new THREE.Color('#ffffff'), B = new THREE.Color('#ff4a3a'), D = new THREE.Color('#ffd23f'); for (let i = 0; i < pos.count; i += 3) { const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3, a = Math.floor(((Math.atan2(z, x) / Math.PI) * 9 + 9.01) % 18), q = a % 3 === 0 ? B : a % 3 === 1 ? A : D; for (let j = 0; j < 3; j++) col.setXYZ(i + j, q.r, q.g, q.b); }
    const geo = join([striped, tint(new THREE.ConeGeometry(1.4, 1.8, 10, 1, true).rotateX(Math.PI).translate(0, -5.6, 0), '#c33227'), tint(new THREE.CylinderGeometry(1.15, 0.9, 1.7, 10).translate(0, -9.2, 0), '#8a5a32'), ...[0, 1, 2, 3].map((i) => tint(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 4).translate(Math.sin(i * 1.571) * 1.0, -7.3, Math.cos(i * 1.571) * 1.0), '#6b4a30'))]);
    const mb = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), { snow: false }), spots = [2, 4, 7, 9, 12, 14, 21, 23, 25, 27, 29, 31, 34, 36, 38]; this.balloons = new THREE.InstancedMesh(geo, mb, spots.length); this.balloons.frustumCulled = false; this.balloons.castShadow = true; ctx.scene.add(this.balloons);
    spots.forEach((r, i) => { const p = this.at[r].clone(), t = this.tan[r], side = i % 2 ? 1 : -1; p.x += t.z * side * 27 + t.x * 40; p.z += -t.x * side * 27 + t.z * 40; p.y = Math.max(p.y + 9 + (i % 3) * 4, this.isle.ground(p.x, p.z) + 24); const m = { alive: true, radius: 5, at: p.clone(), home: p, hue: i, hit: (q: THREE.Vector3): void => this.pop(m, q) }; this.marks.push(m); });
    // Bubbles of lava near the river's mouth and under the second arch.
    const list: [number, number, number, number][] = [[-238, 70, 5, 5.2], [-252, 96, 4, 6.1], [-222, 48, 4.4, 5.6], [-268, 128, 4.6, 6.8], [150, -236, 4.4, 5.4], [206, -166, 4.8, 6.2], [226, -186, 4, 5]]; list.forEach(([x, z, r, per], i) => this.bub.push({ x, z, r, per, off: i * 1.7, pos: V(x, -20, z), safe: 0 }));
    const lava = new THREE.MeshStandardMaterial({ color: '#c23a10', emissive: '#ff4a08', emissiveIntensity: 0.75, roughness: 0.5, flatShading: true }); this.bubbles = new THREE.InstancedMesh(boulderGeometry(1), lava, list.length); this.bubbles.frustumCulled = false; ctx.scene.add(this.bubbles);
    for (const [x, z] of [[244, 178], [-60, 446], [-118, 60]] as const) { const y = Math.max(0, this.isle.ground(x, z)), em = ctx.fx.emitter('magic_swirl', { position: V(x, y + 6, z), scale: 6, rate: 1.5, area: 3, color: '#dff6ff' }); this.therm.push({ x, y, z, em, t: 0 }); }
  }
  private hideCourse(): void { this.rings.visible = this.hot.visible = this.beam.visible = false; }
  private pop(m: Mark3, p: THREE.Vector3): void { const { fx, audio, engine, ui } = this.ctx; m.alive = false; this.pops++; this.rider.turbo = Math.min(1, this.rider.turbo + 0.25); fx.burst('confetti', p, { scale: 2.6 }); fx.burst('explosion', p, { scale: 0.8 }); fx.ring(p, { from: 2, to: 14, life: 0.5, color: '#ffd34a', glow: 1.4 }); audio.sfx('explosion', { at: p, volume: 0.6, pitch: 1.6 }); audio.sfx('coin', { pitch: 1.3 }); engine.shake(0.2); this.purse += 3; this.w?.pops.set(this.pops); this.w?.purse.set(this.purse); _a.copy(p).project(this.rider.camera); if (_a.z < 1) ui.hud.damage(_a.x, _a.y, s('perfect'), 'crit'); }

  private widgets(): void {
    const { hud } = this.ctx.ui, o = this.w; o?.timer.remove(); o?.rings.remove(); o?.pops.remove(); o?.purse.remove(); o?.turbo.remove(); o?.arrow.remove();
    this.w = { timer: hud.timer({}), rings: hud.counter({ icon: 'ring', tone: 'gold', label: s('rings'), value: this.got, of: RINGS }), pops: hud.counter({ icon: 'target', tone: 'lava', value: this.pops, of: this.marks.length }), purse: hud.counter({ icon: 'coin', tone: 'gold', value: this.purse }), turbo: hud.ring({ icon: 'bolt', key: key(this.ctx, 0, 'dash'), tone: 'ice' }), arrow: hud.arrow({ icon: 'ring', tone: 'gold' }) };
  }

  // ---- The game ----
  start(): void {
    const { ctx, rider } = this; ctx.audio.music('race'); ctx.audio.intensity(0.4); rider.startSound(); this.widgets(); ctx.ui.hud.show(false); if (this.bot) { this.go(); return; }
    if (!this.free) { rider.pos.z -= 150; rider.prev.copy(rider.pos); } // she glides that far while the pictures and the countdown run
    rider.auto = () => { rider.dir.set(Math.sin(this.t * 0.6) * 0.05, 0.02, 1).normalize(); rider.speed = 25; };
    this.cine.play([{ t: 2.6, from: () => _a.copy(rider.pos).add(_b.set(11, 1.5, 23)), to: () => _a.copy(rider.pos).add(_b.set(15, 5, 9)), look: () => _b.copy(rider.pos).setY(rider.pos.y + 4), fov: 44 }, { t: 1.6, from: () => _a.copy(rider.pos).add(_b.set(4, 9.4, -17.5)), look: () => _b.copy(rider.pos).add(V(0, 5.6, 14)), fov: 60, blend: 1.4 }], () => this.go());
  }
  private go(): void {
    const { ctx, rider } = this; ctx.engine.setViews([rider.camera]); ctx.ui.hud.show(true); if (this.free) { this.state = 'after'; rider.auto = null; ctx.ui.banner(s('freeTitle'), { tone: 'gold', seconds: 2.4 }); return; }
    if (this.bot) { this.state = 'race'; rider.auto = null; return; } this.state = 'count'; rider.speed = 14; rider.auto = () => { rider.dir.set(0, 0.015, 1).normalize(); rider.speed = 12; };
    void ctx.ui.countdown(s('goFly')).then(() => { if (!this.live || this.state !== 'count') return; this.state = 'race'; rider.auto = null; rider.speed = 40; rider.turbo = 0.6; ctx.audio.sfx('dragon_roar', { at: rider.pos, volume: 0.6, pitch: 1.2 }); ctx.audio.intensity(0.7); });
  }
  fixedUpdate(dt: number): void {
    this.t += dt; if (this.cine.on) this.cine.step(dt); const r = this.rider, { ctx } = this; if (this.bot) this.think(dt); else for (let i = 0 as 0 | 1; i < this.n; i++) readPad(ctx, i, r.pads[i]); if (this.cine.on || this.state === 'over') for (const p of r.pads) { p.x = p.y = 0; p.jump = p.jumpHeld = p.attack = p.attackHeld = p.dash = p.use = false; }
    if (this.state === 'race') { this.magnet(dt); this.time += dt; } r.step(dt); this.things(dt); if (this.state === 'race') this.gates(); if (this.state === 'after') { if (r.pads[0].use || this.bot) this.finish(); }
  }
  /** The last forty metres to a ring help a little. */
  private magnet(dt: number): void { const r = this.rider, p = this.at[this.i], t = this.tan[this.i]; _a.subVectors(p, r.pos); const along = _a.dot(t); if (along < 2 || along > 55) return; _a.addScaledVector(t, -along); const off = _a.length(); if (off > 3 && off < RAD * 2.1) r.pos.addScaledVector(_a.divideScalar(off), Math.min(off, 10.5 * (1 - along / 70)) * dt); }
  private gates(): void {
    const r = this.rider, { ctx } = this, p = this.at[this.i], t = this.tan[this.i], a = _a.subVectors(r.prev, p).dot(t), b = _b.subVectors(r.pos, p).dot(t);
    if (a <= 0 && b > 0) {
      const k = a / (a - b), off = _a.lerpVectors(r.prev, r.pos, k).setY(_a.y + 2.4).distanceTo(p); if (off < RAD + 2.6) { const bull = off < 4.6; this.got++; this.row++; this.best = Math.max(this.best, this.row); if (bull) this.bull++; r.turbo = Math.min(1, r.turbo + (bull ? 0.24 : 0.14)); r.speed += bull ? 9 : 5; ctx.audio.sfx('checkpoint', { pitch: Math.min(1.7, 0.85 + this.row * 0.05), volume: 0.8 }); if (bull) ctx.audio.sfx('crystal', { pitch: 1.3 }); ctx.fx.ring(p, { from: RAD * 0.8, to: RAD * 2.3, life: 0.6, color: bull ? '#fff0b0' : '#ffb84a', glow: 1.6, normal: t }); ctx.fx.burst('magic', p, { color: '#ffd76a', scale: 2.6 }); ctx.engine.shake(0.12); if (this.row % 5 === 0) ctx.ui.toast(s('combo', { n: this.row }), { tone: 'good', icon: 'bolt' }); this.pass(); return; }
      if (off < 75) { this.miss(); return; }
    }
    if (b > 34 && _a.subVectors(r.pos, p).length() < 130) this.miss();
  }
  private miss(): void { this.missed++; this.late.push(this.i); this.row = 0; this.penalty += PENALTY; this.ctx.audio.sfx('ui_back', { volume: 0.7 }); this.ctx.ui.toast(`${s('missed')}  +3`, { tone: 'bad', icon: 'clock' }); this.pass(); }
  private pass(): void {
    this.fade[this.i] = 0.999; this.i++; this.w?.rings.set(this.got); const { ctx, rider } = this; if (this.i < RINGS) { if (this.i === RINGS - 6) ctx.audio.intensity(1); return; }
    this.i = RINGS - 1; this.state = 'after'; this.hideCourse(); for (let i = 0; i < 7; i++) ctx.fx.burst('firework', _a.copy(rider.pos).addScaledVector(rider.dir, 60 + i * 14).add(_b.set(((i * 37) % 60) - 30, 12 + ((i * 23) % 26), 0)), { scale: 2.4 }); ctx.audio.sfx('win'); ctx.audio.sfx('crowd_cheer'); rider.dragon.play('happy'); ctx.ui.banner(s('freeTitle'), { sub: s('freeAsk'), tone: 'gold', seconds: 3.4 }); ctx.audio.music('hub', 3); this.w?.arrow.hide();
  }
  private things(dt: number): void {
    const r = this.rider, { ctx } = this, p = r.pos; this.coinT -= dt; if (this.coinT < 0) this.coinRow = 0;
    if (this.state === 'race' || this.state === 'after') for (let i = 0; i < this.coinAt.length; i++) if (this.coinOn[i] === 1) { const c = this.coinAt[i], d = (c.x - p.x) ** 2 + (c.y - p.y - 2) ** 2 + (c.z - p.z) ** 2; if (d < 60) { this.coinOn[i] = 0; this.purse++; this.coinRow++; this.coinT = 1.5; r.turbo = Math.min(1, r.turbo + 0.025); ctx.audio.sfx('coin', { pitch: Math.min(1.6, 0.95 + this.coinRow * 0.05), volume: 0.7 }); ctx.fx.burst('coin', c, { scale: 2.2 }); this.w?.purse.set(this.purse); } }
    for (const b of this.bub) { b.safe -= dt; const k = ((this.t + b.off) % b.per) / b.per, was = b.pos.y; b.pos.y = k < 0.62 ? -6 + Math.sin((k / 0.62) * Math.PI) * 46 : -12; if (was < 0 && b.pos.y >= 0) { ctx.fx.burst('lava_splash', _a.copy(b.pos).setY(0.4), { scale: 3 }); ctx.audio.sfx('lava_bubble', { at: b.pos, volume: 0.9 }); } if (b.safe <= 0 && b.pos.y > 0 && b.pos.distanceTo(_a.copy(p).setY(p.y + 2)) < b.r + 3.4) { b.safe = 3; r.knock(b.pos); ctx.fx.burst('lava_splash', b.pos, { scale: 3 }); ctx.audio.sfx('splash_lava', { at: b.pos }); this.row = 0; } }
    for (const h of this.therm) { h.t -= dt; const d = Math.hypot(p.x - h.x, p.z - h.z), near = d < 420; h.em.active = near; if (near && h.t < 0) { h.t = 0.8; for (let i = 0; i < 2; i++) ctx.fx.ring(_a.set(h.x, h.y + 12 + ((this.t * 26 + i * 45) % 90), h.z), { from: 13, to: 17, life: 1, color: '#e6faff', glow: 0.7, alpha: 0.35, normal: UP }); } if (d < 17 && p.y < h.y + 110) { p.y += 24 * dt; if (!this.rose) { this.rose = true; ctx.audio.sfx('whoosh', { volume: 0.8 }); } } }
  }
  /** Finds the rings with the same stick a person has. ?bot=1..5 */
  private think(dt: number): void {
    const r = this.rider, p = r.pads[0], k = this.bot; if (this.state !== 'race') return; const t = this.at[this.i], n = this.tan[this.i]; _a.copy(t).addScaledVector(n, -Math.min(30, r.pos.distanceTo(t) * 0.35)); _a.sub(r.pos); _a.y -= 2; this.stuck += dt; const noise = (6 - k) * 0.09 * Math.sin(this.stuck * 1.1), y = wrapAngle(Math.atan2(_a.x, _a.z) - r.yaw) + noise, e = Math.atan2(_a.y, Math.hypot(_a.x, _a.z)) + noise * 0.4;
    p.world = false; p.x = clamp(-y * 2.6, -1, 1); p.y = clamp(e * 2.2, -1, 1); p.jump = p.jumpHeld = k > 1 && Math.abs(y) < 0.35 && r.speed < 26 + k * 4; p.dash = k > 2 && Math.abs(y) < 0.2 && r.turbo > 0.4 && !r.boosting; p.attack = !!r.lock && this.rng.chance(0.02 * k);
  }

  update(dt: number, alpha: number): void {
    const { ctx, rider: r } = this; r.camOff = this.cine.on ? 1 : 0; r.showLock = this.n > 1 || !!r.lock; r.draw(dt, alpha); this.cine.draw(dt); this.isle.update(dt);
    if (this.rings.visible) { for (let i = 0; i < RINGS; i++) { let k = i === this.i ? 0 : 1; if (this.fade[i] < 1) { this.fade[i] = Math.max(0, this.fade[i] - dt * 3); k = this.fade[i]; if (k > 0) k = 1 + (1 - k) * 0.4; } else if (i > this.i + 5) k = 0; _q.setFromUnitVectors(Z, this.tan[i]); this.rings.setMatrixAt(i, k <= 0 ? OFF : _m.compose(this.at[i], _q, _s.setScalar(k * (i === this.i ? 1 : 0.94)))); } this.rings.instanceMatrix.needsUpdate = true; const p = this.at[this.i]; this.hot.position.copy(p); this.hot.quaternion.setFromUnitVectors(Z, this.tan[this.i]); this.hot.scale.setScalar(1 + Math.sin(this.t * 5) * 0.03); this.beam.position.copy(p); this.beam.quaternion.copy(this.hot.quaternion); (this.beam.material as THREE.ShaderMaterial).uniforms.t.value = this.t; }
    const e = _q.setFromAxisAngle(UP, this.t * 2.6), tip = _spin.multiplyQuaternions(e, _lay); for (let i = 0; i < this.coinAt.length; i++) { const on = this.coinOn[i]; this.coins.setMatrixAt(i, on ? _m.compose(this.coinAt[i], tip, _s.setScalar(8.5)) : OFF); } this.coins.instanceMatrix.needsUpdate = true;
    this.marks.forEach((m, i) => { if (m.alive) { m.at.copy(m.home); m.at.y += Math.sin(this.t * 0.8 + i) * 2; m.at.x += Math.sin(this.t * 0.35 + i * 2) * 3; } this.balloons.setMatrixAt(i, m.alive ? _m.compose(m.at, _q.setFromAxisAngle(UP, this.t * 0.2 + i), _s.setScalar(1)) : OFF); }); this.balloons.instanceMatrix.needsUpdate = true;
    this.bub.forEach((b, i) => { const w = 1 + Math.sin(this.t * 6 + i) * 0.06; this.bubbles.setMatrixAt(i, b.pos.y > -5 ? _m.compose(b.pos, _q.identity(), _s.set(b.r * w, b.r * (2 - w), b.r * w)) : OFF); }); this.bubbles.instanceMatrix.needsUpdate = true;
    if (!this.w) return; this.w.timer.set(this.time * 1000 + this.penalty); this.w.turbo.set(r.turbo); if (this.state === 'race') { _a.copy(this.at[this.i]).project(r.camera); this.w.arrow.at(_a.x, _a.y, _a.z > 1); } this.hint(dt);
  }
  /** One thing at a time, while there is nothing else to think about. */
  private hint(dt: number): void {
    const { ctx } = this; if (this.state === 'after') { ctx.ui.prompt(s('freeS', { k: key(ctx, 0, 'use') })); return; } if (this.state !== 'race') return; this.hintT += dt; const h = this.hintT; if (this.n > 1) ctx.ui.prompt(h < 9 ? s('p2fire') : null, 0);
    else ctx.ui.prompt(h < 4.5 ? s('fTurn') : h < 9 ? s('fFlap', { k: key(ctx, 0, 'jump') }) : h < 13 ? s('fTurbo', { k: key(ctx, 0, 'dash') }) : this.rider.lock && this.pops < 3 ? s('fFire', { k: key(ctx, 0, 'attack') }) : null);
  }
  private finish(): void {
    if (this.state === 'over') return; this.state = 'over'; const { ctx, rider } = this, data = ctx.save.data, ms = Math.round(this.time * 1000 + this.penalty); ctx.ui.prompt(null); rider.auto = (dt) => { rider.yaw += dt * 0.12; rider.dir.set(Math.sin(rider.yaw), Math.sin(this.t * 0.4) * 0.05, Math.cos(rider.yaw)).normalize(); rider.speed = damp(rider.speed, 28, 1, dt); if (rider.pos.y < 60) rider.dir.y = 0.3; const g = this.isle.ground(rider.pos.x + rider.dir.x * 60, rider.pos.z + rider.dir.z * 60); if (g + 20 > rider.pos.y) rider.dir.y = 0.5; };
    if (this.free) { ctx.finish({ mode: 'dragon', setup: this.setup, won: true, title: s('flyTitle'), subtitle: s('flySub'), coins: Math.min(60, this.purse), rows: [{ label: s('rTargets'), value: `${this.pops} / ${this.marks.length}` }], next: { label: s('toMagnus'), mode: 'dragon', setup: { variant: 'magnus' } } }); return; }
    const first = !data.flags.dragonFlown, good = clamp((this.got / RINGS) * 0.7 + (this.pops / this.marks.length) * 0.3); data.flags.dragonFlown = true; ctx.save.commit();
    ctx.finish({ mode: 'dragon', setup: this.setup, won: true, title: s('flyTitle'), subtitle: s('flySub'), coins: reward(2, good, !first) - 60 + Math.round(this.purse * 0.5), stars: this.missed <= 2 ? 3 : this.missed <= 8 ? 2 : 1, rows: [{ label: s('rFlyTime'), value: clock(ms) }, { label: s('rRings'), value: `${this.got} / ${RINGS}` }, { label: s('rTargets'), value: `${this.pops} / ${this.marks.length}` }, { label: s('coins'), value: String(this.purse) }], record: { board: 'dragon.fly', value: ms, better: 'low', format: 'time' }, next: { label: s('toMagnus'), mode: 'dragon', setup: { variant: 'magnus', difficulty: 2, players: this.n } } });
  }
  earned(): number { return this.free ? Math.min(60, this.purse) : Math.round(this.purse * 0.5); }
  debugState(): Record<string, unknown> { const r = this.rider; return { state: this.state, t: +this.time.toFixed(1), ring: this.i, got: this.got, missed: this.missed, bull: this.bull, pops: this.pops, purse: this.purse, speed: +r.speed.toFixed(1), pos: r.pos.toArray().map((v) => +v.toFixed(1)), log: { missed: this.late.join(' '), pops: this.pops, coins: this.purse }, note: `rings ${this.got}/${RINGS}` }; }
  /** For screenshots: put her right before a ring. */
  debugJump(i: number): void { this.cine.end(); this.state = 'race'; this.rider.auto = null; this.i = i; const p = this.at[i], t = this.tan[i]; this.rider.place(p.x - t.x * 45, p.y - 3 - t.y * 45, p.z - t.z * 45, Math.atan2(t.x, t.z), 34); this.rider.pitch = Math.asin(clamp(t.y, -0.9, 0.9)); }
  dispose(): void { this.live = false; this.unLang?.(); this.rider.dispose(); this.isle.dispose(); }
}
const _spin = new THREE.Quaternion(), _lay = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
