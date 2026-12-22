// The finale with Magnus. In the air on Искра, up the giant on foot, water from the sea into the crater; then a lullaby, a hat, and fireworks.
import * as THREE from 'three';
import type { Ctx, ModeSetup } from '../../core/types';
import { clock, onLang } from '../../core/i18n';
import { clamp, damp, lerp, Rng, smooth, wrapAngle } from '../../core/math';
import { loadDragon } from '../../creatures/dragon';
import { loadMagnus } from '../../creatures/magnus';
import { Combat } from '../../game/combat';
import { separate, type CharacterMotor } from '../../game/motor';
import type { ArrowWidget, BossWidget, HeartsWidget, RingWidget } from '../../ui/hud';
import type { LoopHandle } from '../../core/audio';
import type { Emitter } from '../../fx/fx';
import { crystalGeometry } from './arena';
import { Cine } from './cine';
import { Climb, CROWN, toWorld } from './climb';
import { Climber } from './climber';
import { Colossus, GIANT, HOME, LAKE } from './colossus';
import { Isle } from './isle';
import { Marks } from './marks';
import { emptyPad, key, readPad } from './pad';
import { Rider } from './rider';
import { Shots } from './shots';
import { s } from './strings';
import { reward, type Variant } from './variant';

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z), P = (x: number, y: number, z: number): THREE.Vector3 => toWorld(x, y, z, V());
const _a = V(), _b = V(), _c = V(), _d = V(), UP = V(0, 1, 0), DT = 1 / 60;
type State = 'intro' | 'air' | 'board' | 'foot' | 'leave' | 'cool' | 'freeze' | 'song' | 'credits' | 'lost' | 'over';
type Script = Generator<void, void, void>;
/** Twinkle, twinkle: half tones and length in beats. */
const TUNE: [number, number][] = [[0, 1], [0, 1], [7, 1], [7, 1], [9, 1], [9, 1], [7, 2], [5, 1], [5, 1], [4, 1], [4, 1], [2, 1], [2, 1], [0, 2]];
const BEAT = 0.68, LOADS = [2, 2, 2, 3, 3, 3], BASE = P(0, 0, 0);
interface Catch { p: Climber; t: number; from: THREE.Vector3; to: THREE.Vector3; on: boolean }

export class Finale implements Variant {
  private ctx!: Ctx; private setup!: ModeSetup; private isle!: Isle; rider!: Rider; giant!: Colossus; climb!: Climb; private combat!: Combat; private marks!: Marks; private shots!: Shots; private cine!: Cine; private tune!: (typeof GIANT)[number]; private n: 1 | 2 = 1; private diff = 3; private bot = -1; private rng!: Rng;
  readonly players: Climber[] = []; private readonly motors: CharacterMotor[] = []; state: State = 'intro'; private part = 1; private round = 1; private time = 0; private t = 0; private wait = 0; private retries = 0; private lost = 0; private hearts = 5; private safe = 0; private popped = 0; private claps = 0; private readonly log: Record<string, number | string> = {}; private partAt = 0;
  water = 0; pours = 0; private globe!: THREE.Mesh; private steam!: Emitter; private pourT = 0; private readonly shore: { a: number; x: number; z: number }[] = []; private readonly goal = V(); private readonly catches: Catch[] = []; private fly: Script | null = null; private frost!: THREE.InstancedMesh; private frostK = 0; private crustK = 0;
  private note = 0; private noteT = 0; private sung = 0; private hit = false; private ringA!: THREE.Mesh; private ringB!: THREE.Mesh; private songCam = V(); private songLook = V(); private fw = 0; private live = true; private away = false;
  private w: { boss: BossWidget | null; hearts: HeartsWidget | null; turbo: RingWidget | null; arrow: ArrowWidget | null; water: RingWidget | null } = { boss: null, hearts: null, turbo: null, arrow: null, water: null }; private loops: LoopHandle[] = []; private unLang: (() => void) | null = null; private readonly mid = V(); private readonly faceV = V(); private tips = new Set<string>();

  async init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void> {
    this.ctx = ctx; this.setup = setup; this.n = setup.players === 2 ? 2 : 1; this.diff = clamp(Math.round(setup.difficulty ?? 2), 1, 5); this.tune = GIANT[this.diff]; this.bot = setup.bot === undefined ? -1 : clamp(Number(setup.bot), 0, 5); this.rng = new Rng(setup.seed ?? (Date.now() & 0xffff));
    await Promise.all([ctx.assets.load(['holiday', 'dungeon', 'platformer', 'weapons'], (p) => progress(p * 0.45)), loadDragon(), loadMagnus()]); progress(0.5);
    this.mood(2); progress(0.6); this.mood(1); progress(0.7); this.isle = new Isle(ctx, { light: this.n > 1, lake: LAKE, night: 0.35, cloud: '#8a4038', clear: 185, clouds: 30 }); this.isle.pipes.push({ pts: [P(0, -6, 0), P(0, 34, 0)], r: 18, inner: 0 }, { pts: [P(0, 42, 1), P(0, 56, 1)], r: 12.5, inner: 0 }); progress(0.85);
    this.rider = new Rider(ctx, this.isle, this.n); this.giant = new Colossus(ctx, this.isle, this.rider, this.tune, this.rng.int(1, 9999)); this.combat = new Combat(ctx); this.marks = new Marks(ctx.scene);
    const ice = crystalGeometry(), iceMat = new THREE.MeshStandardMaterial({ color: '#bfeeff', emissive: '#2a86b8', emissiveIntensity: 0.4, roughness: 0.12, flatShading: true }); this.shots = new Shots(ctx, this.marks, { geo: ice, mat: iceMat }, 12, 1); this.cine = new Cine(ctx, this.n);
    for (let i = 0 as 0 | 1; i < this.n; i++) { const p = new Climber(ctx, this.combat, i as 0 | 1, this.tune.hearts - 1, P(i * 3, -300, 47), Math.PI * 0); p.motor.state = 'off'; p.hero.character.root.visible = false; p.mode = 'held'; this.players.push(p); this.motors.push(p.motor); this.catches.push({ p, t: 0, from: V(), to: V(), on: false }); }
    this.climb = new Climb(ctx, this.giant, this.players, this.combat, this.marks, this.shots, this.tune, this.diff, this.rng.int(1, 9999), this.giant.flame);
    // Ice on the lake for the end, and the water she carries.
    this.frost = new THREE.InstancedMesh(ice, iceMat, 46); this.frost.frustumCulled = false; this.frost.visible = false; ctx.scene.add(this.frost); this.globe = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), new THREE.MeshStandardMaterial({ color: '#58c8ff', emissive: '#0a5f9a', emissiveIntensity: 0.5, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.8 })); this.globe.visible = false; ctx.scene.add(this.globe);
    this.steam = ctx.fx.emitter('steam', { position: P(0, 68, 1), scale: 9, area: 6, rate: 2.2 }); this.steam.active = false; const flat = (r0: number, r1: number, c: string): THREE.Mesh => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, fog: false })); m.renderOrder = 9; m.visible = false; ctx.scene.add(m); return m; }; this.ringA = flat(0.8, 1, '#ffffff'); this.ringB = flat(0.88, 1, '#ffd24a');
    for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; for (let r = 90; r < 330; r += 6) { const x = HOME.x + Math.sin(a) * r, z = HOME.z + Math.cos(a) * r; if (this.isle.ground(x, z) < -0.8) { this.shore.push({ a, x: HOME.x + Math.sin(a) * (r + 34), z: HOME.z + Math.cos(a) * (r + 34) }); break; } } }
    this.wire(); this.rider.home.x = HOME.x; this.rider.home.z = HOME.z; this.rider.home.r = 175; this.rider.home.orbit = 82; this.rider.far = 3; this.rider.place(HOME.x, 150, HOME.z - 150, 0, 24); this.rider.targets = [...this.giant.boils, ...this.giant.rocks];
    this.giant.d.play('hidden'); this.climb.hide(); this.giant.step(DT); this.giant.draw(DT, 1); this.rider.step(DT); this.rider.draw(DT, 1); ctx.engine.setViews([this.rider.camera]); this.unLang = onLang(() => this.widgets()); progress(1);
  }
  private wire(): void {
    const { ctx, giant, rider, climb, shots } = this;
    giant.onBoil = (left) => { this.popped++; this.bossBar(); if (left > 0) { ctx.ui.toast(s('chain', { n: left }), { tone: 'good', icon: 'target' }); if (this.popped % 2 === 1) giant.say('magC'); } else this.roundWon(); };
    giant.onClap = (inside) => { if (!inside) return; this.claps++; this.heal(1); rider.turbo = 1; ctx.audio.sfx('checkpoint'); ctx.fx.burst('confetti', giant.clapAt.position, { scale: 3 }); ctx.fx.burst('magic', giant.clapAt.position, { color: '#ffd76a', scale: 3 }); ctx.engine.slowmo(0.4, 0.5); ctx.engine.post.pulse({ flash: 0.3, chroma: 0.4 }, 0.4); };
    giant.onHurtRider = () => this.hurtRider(); rider.onBump = null;
    climb.onFall = (p, to) => this.fell(p, to); climb.onTop = () => { ctx.audio.intensity(1); giant.say('magE', true, 3); giant.d.mood = 0.8; this.bossBar(); }; climb.onRound = (r) => { this.bossBar(); if (r >= 3) { this.crownWon(); return; } giant.say(r === 1 ? 'magC' : 'magF', true); };
    climb.onHit = (at, d, by) => { this.bossBar(); _a.copy(at).project(by.cam.camera); if (_a.z < 1) ctx.ui.hud.damage(_a.x, _a.y, Math.round(d * 10), d > 1.2 ? 'crit' : 'hit', by.id); };
    shots.onLand = (p, r) => { ctx.fx.burst('explosion', p, { scale: r * 0.26 }); ctx.audio.sfx('explosion', { at: p, volume: 0.7, jitter: 0.1 }); ctx.engine.shake(0.25); for (const q of this.players) if (q.up && Math.abs(q.pos.y - p.y) < 3 && Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < r + 0.2) { climb.cause = 'ball'; q.hurt(p, 9, 'fire'); climb.cause = 'fall'; } };
    for (const p of this.players) p.onHurt = () => { this.lost++; const k = `by_${this.climb.cause}${this.climb.top ? this.climb.round : ''}`; this.climb.cause = 'fall'; if (this.bot >= 0) this.log[k] = Number(this.log[k] ?? 0) + 1; };
  }

  // ---- The sky ----
  private mood(k: 1 | 2): void { this.isle?.cloudTint.value.set(k === 1 ? '#8a4038' : '#5a6c9c'); const { fx } = this.ctx; if (k === 1) fx.environment('volcano', { noVolcano: true, sunAzimuth: 3.5, weather: 'ash', weatherAmount: 0.6, fog: 0.3 }); else fx.environment('night', { noVolcano: true, weather: 'snow', weatherAmount: 1, fog: 0.22 }); }

  // ---- What the screen shows ----
  private widgets(): void {
    const { hud } = this.ctx.ui, w = this.w, air = this.part !== 2; for (const k of ['boss', 'hearts', 'turbo', 'arrow', 'water'] as const) { w[k]?.remove(); w[k] = null; } for (const p of this.players) p.noHud(); this.climb.end_arrows();
    if (['freeze', 'song', 'credits', 'over'].includes(this.state)) return; w.boss = hud.boss({ name: s('magnus'), portrait: 'magnus', phases: 3, view: this.part === 2 && this.n > 1 ? 'both' : 0 }); this.bossBar();
    if (air) { w.hearts = hud.hearts({ max: this.tune.hearts, view: 0 }); w.hearts.set(this.hearts); w.turbo = hud.ring({ icon: 'bolt', key: key(this.ctx, 0, 'dash'), tone: 'ice' }); w.arrow = hud.arrow({ icon: this.part === 3 ? 'ice' : 'target', tone: this.part === 3 ? 'ice' : 'lava' }); if (this.part === 3) { w.water = hud.ring({ zone: 'tc', icon: 'ice', tone: 'ice' }); w.water.set(this.water); } }
    else { for (const p of this.players) p.hud(); this.climb.widgets(); }
  }
  private bossBar(): void { const need = LOADS[this.diff], c = this.climb; const v = this.part === 1 ? 1 - this.popped / 8 / 3 : this.part === 2 ? 2 / 3 - (c.top ? (Math.min(3, c.round) - 1 + (c.round > 3 ? 1 : 1 - clamp(c.hp / this.tune.core))) / 3 : 0) / 3 : (1 - this.pours / need) / 3; this.w.boss?.set(clamp(v), this.part - 1); }
  private tip(k: Parameters<typeof s>[0]): void { if (this.tips.has(k)) return; this.tips.add(k); this.ctx.ui.toast(s(k), { tone: 'info' }); }
  private heal(n: number): void { this.hearts = Math.min(this.tune.hearts, this.hearts + n); this.w.hearts?.set(this.hearts); }
  private hurtRider(): void {
    if (this.safe > 0 || (this.state !== 'air' && this.state !== 'cool')) return; this.safe = 1.6; this.hearts--; this.lost++; const k = `air_${this.giant.move || 'rock'}`; if (this.bot >= 0) this.log[k] = Number(this.log[k] ?? 0) + 1; this.w.hearts?.set(this.hearts); this.ctx.audio.sfx('hurt'); if (this.hearts <= 0) this.lose();
  }
  private lose(): void { const { ctx } = this; this.state = 'lost'; this.wait = 2.6; const k = `lost${this.part}`; this.log[k] = Number(this.log[k] ?? 0) + 1; this.giant.run(null); this.giant.clear(); this.giant.d.play('laugh'); this.marks.clear(); this.shots.clear(); ctx.ui.banner(s('again'), { sub: s('againS'), tone: 'ice', seconds: 2.4 }); ctx.engine.slowmo(0.4, 0.8); ctx.engine.post.pulse({ vignette: 0.9, color: '#200808' }, 2.6); }

  // ---- He wakes up ----
  start(): void {
    const { ctx, giant, rider } = this; ctx.audio.music('boss'); ctx.audio.intensity(0.3); rider.startSound(); this.loops.push(ctx.audio.loop('rumble_loop', { volume: 0.7 })); this.widgets(); const from = clamp(Number(this.setup.from ?? 1), 1, 3);
    if (this.bot >= 0) { giant.d.play('idle'); if (from === 2) this.beginFoot(0); else if (from === 3) this.beginCool(); else this.beginAir(1); return; }
    rider.auto = () => { rider.dir.set(0, 0.02, 1).normalize(); rider.speed = 13; if (this.away) { const a = this.t * 0.3; rider.pos.set(HOME.x + Math.sin(a) * 105, LAKE + 62, HOME.z + Math.cos(a) * 105); rider.dir.set(Math.cos(a), 0, -Math.sin(a)); rider.speed = 0; } }; const look = (): THREE.Vector3 => _b.copy(BASE).setY(LAKE + 26);
    this.cine.play([
      { t: 2.7, from: () => _a.copy(rider.pos).add(_c.set(5, 7.5, -16)), to: () => _a.copy(rider.pos).add(_c.set(3, 8, -14)), look, fov: 52, enter: () => { ctx.engine.shake(0.5, 2.4); for (let i = 0; i < 5; i++) giant.erupt(HOME.x + Math.sin(i * 1.26) * 24, HOME.z + Math.cos(i * 1.26) * 24, 0.5 + i * 0.35); } },
      { t: 3.5, from: P(-13, 16, 62), to: P(-9, 22, 70), look: () => _b.copy(BASE).setY(LAKE + 34), fov: 62, fovTo: 56, enter: () => { this.away = true; giant.clear(); giant.d.play('rise'); giant.look = P(0, 40, 90); } },
      { t: 3.2, from: P(11, 38, 60), to: P(6, 40, 52), look: () => _b.copy(giant.head).setY(giant.head.y + 6), fov: 54, fovTo: 50, enter: () => { giant.d.play('roar'); ctx.ui.hud.show(false); ctx.ui.banner(s('m1'), { tone: 'lava', seconds: 2.6 }); } },
      { t: 2.6, from: P(9, 41, 48), look: () => _b.copy(giant.head).setY(giant.head.y - 3), fov: 46, fovTo: 44, enter: () => { giant.look = null; giant.say('magA', true, 2.6); } }],
    () => { giant.look = null; if (giant.d.base !== 'idle') giant.d.play('idle'); if (from === 2) this.beginFoot(0); else if (from === 3) this.beginCool(); else this.beginAir(1); });
  }

  // ---- Part one: in the air ----
  private beginAir(round: number, again = false): void {
    const { ctx, giant, rider } = this; this.part = 1; this.round = round; this.state = 'air'; this.partAt = this.time; this.hearts = again || round === 1 ? this.tune.hearts : this.hearts; this.safe = 2; this.climb.hide(); rider.crew = true; rider.auto = null; rider.home.r = 175; rider.home.orbit = 82; rider.focus = giant.head; rider.focusK = 0.74; rider.far = 7; rider.focusUp = 2.2; giant.clear(); for (const b of giant.boils) if (b.round === round) b.hp = this.tune.boil; this.popped = [0, 0, 2, 5][round]; giant.d.mood = 0.6 + round * 0.12;
    if (again || round === 1) { const a = giant.yaw + 0.3; rider.place(HOME.x + Math.sin(a) * 120, 152, HOME.z + Math.cos(a) * 120, a + Math.PI - 0.5, 30); } giant.open(round); giant.run(giant.duel(round)); ctx.engine.setViews([rider.camera]); ctx.ui.hud.layout(null); this.widgets(); ctx.audio.intensity(0.4 + round * 0.15);
    if (round === 1) { if (again) ctx.ui.banner(s('m1'), { sub: s('m1s'), tone: 'lava', seconds: 2.4 }); else ctx.ui.toast(s('m1s'), { tone: 'info', icon: 'target' }); }
  }
  private roundWon(): void {
    const { ctx, giant } = this; this.log[`r${this.round}`] = +(this.time - this.partAt).toFixed(1); this.partAt = this.time; giant.run(null); this.heal(2); ctx.engine.slowmo(0.35, 0.8); ctx.audio.sfx('crowd_cheer', { volume: 0.6 }); ctx.engine.post.pulse({ flash: 0.4, color: '#ffd090' }, 0.4);
    if (this.round < 3) { this.round++; giant.say(this.round === 2 ? 'magO' : 'magF', true); giant.d.play(this.round === 2 ? 'roar' : 'laugh'); giant.lazy = giant.turn = 0.4; giant.run(this.next(this.round)); return; }
    this.toFoot();
  }
  private *next(r: number): Script { yield* this.giant.wait(2.8); this.giant.open(r); this.giant.d.mood = 0.6 + r * 0.12; this.giant.say(r === 2 ? 'magG' : 'magB', true); yield* this.giant.duel(r); }

  // ---- Part two: on foot ----
  private toFoot(): void {
    const { ctx, giant, rider } = this; giant.clear(); giant.closeAll(); if (this.bot >= 0) { this.beginFoot(0); return; } this.state = 'board'; ctx.ui.prompt(null); this.face(); const y0 = giant.yaw, d = wrapAngle(Math.PI - y0); let u = 0; giant.run((function* (): Script { for (; u < 2.2; u += DT) { giant.yaw = y0 + d * smooth(clamp(u / 2)); yield; } })()); this.fly = this.deliver();
    this.cine.from(rider.camera); this.cine.play([
      { t: 2.4, from: P(-12, 44, 58), to: P(-8, 46, 52), look: () => _b.copy(giant.head), fov: 48, blend: 1.1, enter: () => { giant.d.play('surprised'); giant.say('magC', true, 2.2); } },
      { t: 3.4, from: P(44, 26, 78), to: P(34, 40, 74), look: P(12, 34, 10), fov: 58, enter: () => { this.part = 2; this.climb.begin(0); ctx.audio.sfx('crumble', { volume: 1, pitch: 0.7 }); ctx.audio.sfx('giant_slam', { pitch: 0.7 }); ctx.engine.shake(0.6, 2.4); giant.d.mood = 0.45; ctx.ui.banner(s('m2'), { sub: s('m2s'), tone: 'gold', seconds: 3.2 }); } },
      { t: 2.3, from: P(-9, 16.5, 58), to: P(-7, 16.5, 57), look: P(0, 14.5, 46), fov: 54, enter: () => this.drop() }],
    () => this.beginFoot(0));
  }
  /** She hovers over the first stone and the heroes jump down. */
  private *deliver(): Script { const r = this.rider; r.place(...P(24, 40, 96).toArray() as [number, number, number], 0.3, 20); for (let u = 0; u < 5.6; u += DT) { const k = smooth(clamp(u / 5)); r.pos.lerpVectors(P(24, 40, 96), P(4, 19, 53), k); r.dir.set(0.25 * (1 - k), -0.1 * (1 - k), 1).normalize(); r.speed = 14 * (1 - k) + 2; yield; } yield* this.patrol(); }
  private *patrol(): Script { const r = this.rider; for (let u = 0; ; u += DT) { const a = Math.PI + 0.7 + u * 0.32, R = 62; _a.set(HOME.x + Math.sin(a) * R, LAKE + (this.climb.top ? 66 : 38) + Math.sin(u * 0.6) * 6, HOME.z + Math.cos(a) * R); r.pos.lerp(_a, 1 - Math.exp(-1.6 * DT)); r.dir.set(Math.cos(a), 0, -Math.sin(a)); r.speed = 22; yield; } }
  private drop(): void { for (const p of this.players) { this.climb.refuge(p.id, _c); p.hero.character.root.visible = true; p.motor.pos.copy(this.rider.pos).setY(this.rider.pos.y + 3); p.motor.prev.copy(p.motor.pos); p.fling(_c, 0.95, 2.5); p.motor.yaw = Math.PI * 0; } this.rider.crew = false; }
  /** Magnus turned to the south, as the stones expect him. */
  private face(): void { this.giant.lazy = this.giant.turn = 0; }
  private beginFoot(from: number, round = 1): void {
    const { ctx, giant, rider } = this; this.part = 2; this.state = 'foot'; this.partAt = this.time; this.face(); giant.run(null); giant.clear(); giant.closeAll(); giant.yaw = Math.PI; giant.d.stopAction(); giant.d.mood = 0.5; rider.crew = false; rider.focus = null; rider.targets = []; this.fly ??= this.patrol(); rider.auto = () => undefined; if (from > 0 || !this.climb.on || this.bot >= 0) this.climb.begin(from, round); this.climb.ready();
    for (const p of this.players) { this.climb.refuge(p.id, _a); p.hero.character.root.visible = true; if (p.mode !== 'play' && p.mode !== 'fling') p.revive(_a, p.max, 0); else { p.motor.teleport(_a, 0); p.mode = 'play'; } p.motor.yaw = 0; p.hero.character.anim.release(0); this.climb.view(p, _b); p.cam.snap(p.motor, _b); }
    ctx.engine.setViews(this.players.map((p) => p.cam.camera)); ctx.ui.hud.layout(this.n > 1 ? ctx.engine.views : null); this.widgets(); ctx.audio.intensity(0.6);
  }
  private fell(p: Climber, to: THREE.Vector3): void {
    const { ctx } = this, c = this.catches[p.id]; if (c.on || p.mode === 'down') return; if (this.bot >= 0) { const f = `f${this.climb.at[p.id]}`; this.log[f] = Number(this.log[f] ?? 0) + 1; } const alive = p.slip(); if (!alive) { p.motor.teleport(to); return; } c.on = true; c.t = 0; c.from.copy(p.pos); c.to.copy(to); ctx.audio.sfx('dragon_wing', { at: p.pos, volume: 1 }); ctx.audio.sfx('dragon_roar', { at: p.pos, volume: 0.5, pitch: 1.4 }); ctx.ui.toast(s('caught'), { tone: 'good', icon: 'heart' }); p.hero.character.anim.once('Jump_Full_Long', { seconds: 0.4 });
  }
  private carry(dt: number): void {
    const r = this.rider; let used = false; for (const c of this.catches) {
      if (!c.on) continue; c.t += dt; const p = c.p, m = p.motor, k = clamp(c.t / 2.1), e = smooth(k); m.prev.copy(m.pos); m.prevYaw = m.yaw; _d.set(c.from.x - HOME.x, 0, c.from.z - HOME.z).normalize(); m.pos.lerpVectors(c.from, _a.copy(c.to).setY(c.to.y + 3.5), e).addScaledVector(_d, Math.sin(k * Math.PI) * 15); m.pos.y -= Math.sin(clamp(k * 3) * Math.PI) * 3; p.hero.character.pose = k > 0.12 ? 'Sit_Chair_Idle' : null; _b.subVectors(m.pos, m.prev); if (_b.lengthSq() > 1e-5) m.yaw = Math.atan2(_b.x, _b.z);
      if (!used) { used = true; _a.copy(m.pos).setY(m.pos.y - 5.2); r.pos.lerp(_a, c.t < 0.45 ? 1 - Math.exp(-14 * dt) : 1); r.dir.copy(_b.lengthSq() > 1e-5 ? _b.normalize() : r.dir); r.speed = 26; }
      if (k >= 1) { c.on = false; p.hero.character.pose = null; p.mode = 'play'; p.fling(c.to, 0.4, 0.6); p.safe = 2.4; }
    }
  }
  private crownWon(): void {
    const { ctx, giant } = this; this.log.foot = +(this.time - this.partAt).toFixed(1); if (this.bot >= 0) { this.beginCool(); return; } this.state = 'leave'; ctx.ui.prompt(null, 0); if (this.n > 1) ctx.ui.prompt(null, 1); giant.run(null); this.marks.clear(); this.shots.clear(); giant.d.mood = 1; this.fly = this.pickUp();
    this.cine.from(this.players[0].cam.camera); this.cine.play([
      { t: 2.7, from: P(-15, 74, 24), to: P(-13, 73, 20), look: () => _b.copy(this.climb.core), fov: 54, blend: 0.8, enter: () => { for (let i = 0; i < 6; i++) giant.erupt(HOME.x + Math.sin(i) * 27, HOME.z + Math.cos(i) * 27, 0.4 + i * 0.22); } },
      { t: 3.1, from: P(12, 46, 56), to: P(9, 47, 50), look: () => _b.copy(giant.head), fov: 48, enter: () => { this.climb.hide(); giant.d.play('surprised'); giant.say('magP', true, 3); for (const p of this.players) p.hero.character.root.visible = false; this.rider.crew = true; } }],
    () => this.beginCool());
  }
  private *pickUp(): Script { const r = this.rider; const from = r.pos.clone(), top = P(-4, CROWN + 3, 26); for (let u = 0; u < 2.6; u += DT) { const k = smooth(clamp(u / 2)); r.pos.lerpVectors(from, top, k); r.dir.set(0.4 * (1 - k), 0, 1).normalize(); r.speed = 16; yield; } for (;;) { r.dir.set(0.3, 0.1, -1).normalize(); r.speed = 30; r.pos.addScaledVector(r.dir, r.speed * DT); yield; } }

  // ---- Part three: water ----
  private beginCool(again = false): void {
    const { ctx, giant, rider } = this; this.part = 3; this.state = 'cool'; if (!again) this.partAt = this.time; this.fly = null; this.climb.hide(); for (const p of this.players) { p.mode = 'held'; p.motor.state = 'off'; p.motor.teleport(P(0, -300, 0)); p.motor.state = 'off'; p.hero.character.root.visible = false; } this.hearts = this.tune.hearts; this.safe = 2.5; if (!again) { this.pours = 0; this.water = 0; } rider.crew = true; rider.auto = null; rider.home.r = 330; rider.home.orbit = 0; rider.targets = [...giant.rocks]; rider.focus = null; rider.far = 1;
    const q = this.sea(_a.set(HOME.x, 0, HOME.z - 100)), a = Math.atan2(q.x - HOME.x, q.z - HOME.z); rider.place(HOME.x + Math.sin(a) * 62, 172, HOME.z + Math.cos(a) * 62, a, 34); giant.lazy = giant.turn = 0.4; giant.closeAll(); giant.clear(); giant.d.mood = 1; giant.d.stopAction(); giant.run(giant.grumble()); ctx.engine.setViews([rider.camera]); ctx.ui.hud.layout(null); this.widgets(); ctx.ui.banner(s('m3'), { sub: s('m3s'), tone: 'ice', seconds: 3.2 }); ctx.audio.intensity(0.8);
  }
  /** The nearest open water, seen from where she is. */
  private sea(p: THREE.Vector3): { x: number; z: number } { let best = this.shore[0], d = 1e9; for (const q of this.shore) { const k = Math.hypot(q.x - p.x, q.z - p.z); if (k < d) { d = k; best = q; } } return best; }
  private cool(dt: number): void {
    const { ctx, rider, giant } = this, need = LOADS[this.diff], full = this.water >= 1; const dx = rider.pos.x - HOME.x, dz = rider.pos.z - HOME.z, near = Math.hypot(dx, dz), over = near < 46 && rider.pos.y > LAKE + 48;
    if (!full && rider.skim > 0) { const was = Math.floor(this.water * 8); this.water = Math.min(1, this.water + dt / 1.05); this.w.water?.set(this.water); if (Math.floor(this.water * 8) !== was) { ctx.audio.sfx('lava_bubble', { volume: 0.9, pitch: 1.5 + this.water }); ctx.fx.burst('water_splash', _a.copy(rider.pos).setY(0.4), { scale: 3.2, count: 22 }); } if (this.water >= 1) { ctx.audio.sfx('checkpoint'); ctx.ui.banner(s('waterFull'), { sub: s('toCrater'), tone: 'ice', seconds: 2.4 }); rider.turbo = Math.min(1, rider.turbo + 0.6); if (this.pours === 0) giant.say('magQ', true); } }
    // Close to him, with water on board, she keeps to him by herself.
    rider.focus = full && near < 190 ? giant.head : null; rider.focusK = 0.4; if (full && over && (this.diff <= 2 || rider.pads.some((p) => p.attack || p.use) || this.bot >= 0)) this.pour(need); else if (full && near < 120) { const p = rider.pads[0]; if (Math.abs(p.x) < 0.1) { const w = Math.atan2(-dx, -dz); if (Math.abs(wrapAngle(w - rider.yaw)) < 1) rider.yaw += wrapAngle(w - rider.yaw) * 1.4 * dt; } }
    if (full) this.goal.set(HOME.x, LAKE + 66, HOME.z); else { const q = this.sea(rider.pos); this.goal.set(q.x, 2, q.z); } const hint = this.pourT > 0 ? null : full ? (near < 110 && this.diff > 2 ? s('pourWater', { k: key(ctx, 0, 'attack') }) : near < 110 ? s('toCrater') : null) : s('fillWater'); ctx.ui.prompt(hint, 0);
  }
  private pour(need: number): void { const { ctx, giant, rider } = this; this.water = 0; this.w.water?.set(0); this.pours++; this.pourT = 2.6; giant.d.chill = this.pours / need; giant.d.mood = 1 - this.pours / need; this.bossBar(); ctx.audio.sfx('splash_lava', { at: giant.head, pitch: 1.5 }); ctx.audio.sfx('freeze', { at: giant.head }); ctx.engine.shake(0.5); ctx.engine.slowmo(0.45, 0.7); this.heal(1); rider.onSkim?.(); if (giant.move === '') giant.d.play('surprised'); giant.say(this.pours === 1 ? 'magI' : 'magC', true); this.steam.active = true; if (this.pours === 1) ctx.fx.weather('snow', 0.5); if (this.pours >= need) { this.log.cool = +(this.time - this.partAt).toFixed(1); this.wait = 1.4; this.state = 'freeze'; giant.run(null); giant.clear(); } }

  // ---- Frozen, thawed, tired ----
  private freeze(): void {
    const { ctx, giant, rider } = this; this.wait = 1e9; ctx.ui.prompt(null); giant.run(null); giant.clear(); giant.closeAll(); giant.d.stopAction(); this.water = 0; if (this.bot >= 0) { giant.d.play('frozen'); this.sing(); return; } this.widgets(); this.fly = this.hover(); rider.focus = null; giant.d.play('frozen'); giant.lazy = giant.turn = 0; giant.yaw = Math.PI; giant.look = null; this.frost.visible = true; giant.d.chill = 1; ctx.audio.music(null, 2); for (const l of this.loops) l.volume(0.1);
    this.cine.play([
      { t: 3.0, from: P(24, 38, 66), to: P(7, 44, 62), look: () => _b.copy(giant.head).setY(giant.head.y + 7), fov: 56, enter: () => { this.mood(2); ctx.engine.post.pulse({ flash: 0.9, color: '#d8f4ff' }, 0.8); ctx.audio.sfx('freeze'); ctx.audio.sfx('crystal', { pitch: 0.6 }); ctx.engine.shake(0.7, 0.8); for (let i = 0; i < 6; i++) ctx.fx.burst('ice', P(Math.sin(i) * 16, 20 + i * 8, Math.cos(i) * 16), { scale: 6, count: 34 }); ctx.ui.hud.show(false); ctx.ui.banner(s('frozen'), { tone: 'ice', seconds: 2.4 }); } },
      { t: 2.6, from: P(7, 45, 40), to: P(5, 46, 36), look: () => _b.copy(giant.head).setY(giant.head.y - 2), fov: 48, enter: () => { giant.d.chill = 0.35; giant.d.mood = 0; giant.d.play('idle'); ctx.engine.shake(0.6, 0.6); giant.d.play('surprised'); giant.say('magJ', true, 2.5); ctx.audio.music('hub', 3); ctx.audio.intensity(0.2); giant.look = rider.pos; } },
      { t: 3.4, from: P(6, 40, 66), to: P(3, 41, 61), look: () => _b.copy(giant.head).lerp(rider.pos, 0.35), fov: 50, enter: () => { giant.d.play('look'); giant.d.chill = 0.12; giant.say('magK', true, 3.3); } },
      { t: 2.6, from: P(6, 47, 44), to: P(4, 47, 40), look: () => _b.copy(giant.head).setY(giant.head.y - 2), fov: 46, enter: () => { giant.d.play('idle'); giant.d.drowse = 0.25; giant.say('magL', true, 2.6); } }],
    () => this.sing());
  }
  /** In front of his nose, wings beating softly. */
  private *hover(): Script { const r = this.rider; r.place(...P(-19, 33, 43).toArray() as [number, number, number], 0.1, 6); for (let u = 0; ; u += DT) { toWorld(-19, 0, 43, r.pos); r.pos.y = LAKE + 32 + Math.sin(u * 1.3) * 1.2; r.dir.set(0.32, 0.05, -1).multiplyScalar(-1).normalize(); r.speed = 4; yield; } }
  private sing(): void {
    const { ctx, giant } = this; this.state = 'song'; this.note = 0; giant.d.chill = 0.12; giant.d.mood = 0; giant.d.drowse = 0.25; if (this.bot < 0) { ctx.audio.music('hub', 3); ctx.audio.intensity(0.2); } /* also when the scene before was skipped */ this.noteT = -1.4; this.hit = false; giant.d.play('idle'); if (giant.d.base !== 'idle') giant.d.play('idle'); giant.look = this.rider.pos; ctx.engine.setViews([this.cine.camera]); this.cine.camera.fov = 50; this.cine.camera.updateProjectionMatrix(); this.songCam.copy(P(3, 43, 82)); this.songLook.copy(P(-5, 39, 18)); this.cine.camera.position.copy(P(4, 47, 68)); ctx.audio.duck(0.75, 14); ctx.ui.hud.show(true); ctx.ui.banner(s('song'), { tone: 'gold', seconds: 1.8 }); if (this.bot >= 0) this.note = TUNE.length;
  }
  private song(dt: number): void {
    const { ctx, giant } = this; this.noteT += dt; if (this.note >= TUNE.length) { if (this.noteT > (this.bot >= 0 ? 0 : 0.6)) this.sleep(); return; } const [tone, len] = TUNE[this.note], press = this.rider.pads.some((p) => p.attack || p.jump || p.use), T = BEAT; ctx.ui.prompt(s('sing', { k: key(ctx, 0, 'attack') }));
    if (press && !this.hit && Math.abs(this.noteT) < 0.22) { this.hit = true; this.sung++; this.chime(tone, true); } if (this.noteT >= 0.22) { if (!this.hit) this.chime(tone, false); this.hit = false; this.noteT -= T * len; this.note++; giant.d.drowse = 0.25 + (this.note / TUNE.length) * 0.75; if (this.note >= TUNE.length) { ctx.ui.prompt(null); ctx.ui.banner(s('slept'), { tone: 'ice', seconds: 1.5 }); } }
  }
  private chime(tone: number, good: boolean): void { const { ctx } = this, pitch = 0.75 * 2 ** (tone / 12); ctx.audio.sfx('bell', { pitch, volume: good ? 1 : 0.45, jitter: 0 }); if (good) { ctx.audio.sfx('crystal', { pitch: pitch * 1.33, volume: 0.35, jitter: 0 }); if (this.note === 6 || this.note === 13) this.rider.dragon.play('happy'); _a.copy(this.ringA.position); ctx.fx.burst('magic', _a, { color: '#ffd76a', scale: 1.4 }); ctx.fx.burst('heal', _b.copy(this.giant.head).add(_c.set(0, 4, -14)), { scale: 3 }); } }
  private sleep(): void {
    const { ctx, giant, rider } = this; this.state = 'credits'; ctx.ui.prompt(null); this.ringA.visible = this.ringB.visible = false; giant.d.drowse = 0; giant.d.play('sleep'); giant.d.chill = 0; giant.hatOn = true; giant.look = null; if (this.bot >= 0) { this.finish(); return; } ctx.audio.music('hub', 1); ctx.audio.intensity(0.7);
    let home = false; const side = (r: number, a: number, y: number) => (): THREE.Vector3 => { const w = Math.atan2(rider.dir.x, rider.dir.z) + a; return _a.set(rider.pos.x + Math.sin(w) * r, rider.pos.y + y, rider.pos.z + Math.cos(w) * r); }, on = (): THREE.Vector3 => _b.copy(rider.pos).setY(rider.pos.y + 9.5), card = (k: 'credits1' | 'credits2' | 'credits3' | 'credits4') => (): void => { ctx.ui.hud.show(false); ctx.ui.banner(s(k), { tone: 'gold', seconds: 4.2 }); };
    this.cine.from(this.cine.camera); this.cine.play([
      { t: 4.4, from: P(9, 37, 88), to: P(7, 37, 72), look: () => _b.copy(giant.head).setY(giant.head.y + 3), fov: 50, blend: 1, enter: () => { ctx.ui.hud.show(false); giant.say('magM', true, 4); } },
      { t: 5.4, from: side(25, 2.4, 9), to: side(28, 2.8, 11), look: on, fov: 58, enter: () => { home = true; this.fly = this.homeward(); this.fw = 0.2; card('credits1')(); } }, { t: 5.6, from: side(27, 0.85, 4), to: side(24, 0.45, 5), look: on, fov: 48, enter: card('credits2') },
      { t: 5.6, from: side(27, -2.5, 13), to: side(25, -2.95, 12), look: on, fov: 60, enter: card('credits3') }, { t: 5.2, from: side(26, 1.4, 5), to: side(34, 1.7, 8), look: on, fov: 46, enter: card('credits4') }], () => { if (!home) this.fly = this.homeward(); this.finish(); });
  }
  /** One round over the sleeping island, low over the tree. */
  private *homeward(): Script { const r = this.rider, c = new THREE.CatmullRomCurve3([V(150, 110, 150), V(120, 62, 40), V(52, 52, -50), V(-36, 48, -40), V(-60, 58, 60), V(-96, 96, 150), V(-70, 160, 250), V(20, 176, 330), V(130, 150, 270)], true, 'centripetal'); for (let u = 0; ; u += DT) { const k = (u / 34) % 1; c.getPointAt(k, r.pos); c.getTangentAt(k, r.dir); r.speed = 30; yield; } }
  private works(dt: number): void { if ((this.fw -= dt) > 0) return; const { ctx, rider } = this; this.fw = 0.34; _a.copy(rider.pos).addScaledVector(rider.dir, this.rng.range(95, 180)); _a.x += this.rng.range(-70, 70); _a.z += this.rng.range(-70, 70); _a.y += this.rng.range(14, 58); ctx.fx.burst('firework', _a, { scale: 3, color: this.rng.pick(['#ffd34a', '#ff5a4a', '#58d8ff', '#7dff9a', '#ffffff']) }); ctx.audio.sfx('explosion', { at: _a, volume: 0.35, pitch: 1.5 }); }
  private finish(): void {
    if (this.state === 'over') return; this.state = 'over'; this.fly ??= this.homeward(); if (this.bot < 0 && this.cine.on) this.cine.end(); this.widgets(); this.ctx.engine.setViews([this.cine.camera]); const { ctx } = this, data = ctx.save.data, first = !data.flags.magnus, ms = Math.round(this.time * 1000), good = clamp(1 - this.retries * 0.25 - this.lost * 0.03 + this.claps * 0.05); data.flags.magnus = true; data.flags.magnusWins = Number(data.flags.magnusWins ?? 0) + 1; ctx.save.commit();
    ctx.finish({ mode: 'dragon', setup: this.setup, won: true, title: s('magTitle'), subtitle: s('magSub'), coins: reward(this.diff, good, !first), stars: this.retries === 0 ? (this.lost <= 5 ? 3 : 2) : this.retries < 3 ? 2 : 1, rows: [{ label: s('rTime'), value: clock(ms) }, { label: s('rHearts'), value: String(this.lost) }, { label: s('song'), value: `${this.sung} / ${TUNE.length}` }, ...(this.retries ? [{ label: s('rFalls'), value: String(this.retries) }] : [])], record: { board: 'dragon.magnus', value: ms, better: 'low', format: 'time' }, next: { label: s('rGames'), mode: 'dragon', setup: { variant: 'fly', players: this.n, free: true } } });
  }

  // ---- One step ----
  fixedUpdate(dt: number): void {
    this.t += dt; const { ctx, rider, giant, players, cine, state: st } = this; if (cine.on) cine.step(dt); const play = !cine.on, foot = this.part === 2;
    for (let i = 0 as 0 | 1; i < this.n; i++) { const fly = rider.pads[i], run = players[i].pad; Object.assign(fly, NOTHING); Object.assign(run, NOTHING); if (play && this.bot < 0) readPad(ctx, i as 0 | 1, foot ? run : fly); }
    if (this.bot >= 0) { if (foot) for (const p of players) this.climb.think(p, this.bot, dt); else this.think(dt); }
    if (st === 'air' || st === 'foot' || st === 'cool') this.time += dt; this.safe = Math.max(0, this.safe - dt);
    if (this.fly) rider.auto = this.pilot; else if (rider.auto === this.pilot) rider.auto = null; rider.step(dt); giant.step(dt, giant.turn > 0 && st !== 'song' && st !== 'credits' && st !== 'over');
    if (this.climb.on) { this.climb.step(dt); this.combat.step(dt); this.shots.step(dt); this.carry(dt);
      for (const p of players) { if (p.mode === 'held') continue; p.step(dt, this.combat, this.climb.top); if (p.mode === 'down' && st === 'foot') { p.back -= dt; if (this.n > 1 && players.some((q) => q !== p && q.up) && p.back <= 0) { this.climb.refuge(p.id, _a); p.revive(_a, Math.ceil(p.max / 2)); p.hero.character.anim.release(0.2); } } }
      if (players.length > 1 && players.every((p) => p.up)) separate(this.motors); if (st === 'foot') { for (const p of players) ctx.ui.prompt(p.mode === 'down' && this.n > 1 ? s('mate', { n: Math.max(0, Math.ceil(p.back)) }) : this.climb.hint(p), p.id); if (players.every((p) => p.mode === 'down')) this.lose(); } }
    if (st === 'air') this.lessons(); else if (st === 'cool') this.cool(dt); else if (st === 'song') this.song(dt); else if (st === 'freeze') { if ((this.wait -= dt) <= 0) this.freeze(); } else if (st === 'credits' || st === 'over') this.works(dt);
    else if (st === 'lost' && (this.wait -= dt) <= 0) { this.retries++; if (this.part === 1) this.beginAir(this.round, true); else if (this.part === 2) { const at = Math.min(...players.map((p) => this.climb.safe[p.id])), top = this.climb.top, r = this.climb.round; for (const p of players) p.mode = 'down'; this.climb.end(); this.beginFoot(top ? this.climb.nodes.length - 1 : at, r); } else this.beginCool(true); }
    if (this.pourT > 0) { this.pourT -= dt; if (this.pourT <= 0) this.steam.active = false; if (Math.random() < 0.3) { _a.copy(rider.pos).lerp(_b.copy(BASE).setY(LAKE + CROWN), this.rng.next()); ctx.fx.burst('water_splash', _a, { scale: 2.6, count: 10 }); } }
  }
  private readonly pilot = (dt: number): void => { if (this.fly?.next().done) this.fly = null; this.rider.pos.addScaledVector(this.rider.dir, -this.rider.speed * dt); };
  private lessons(): void { const { giant, ctx } = this, m = giant.move; if (this.diff <= 3) { if (m === 'throw') this.tip('dodgeRock'); else if (m === 'spout') this.tip('spout'); } const k = this.t; ctx.ui.prompt(this.time < 16 && this.round === 1 ? (this.n > 1 ? s('p2fire') : Math.floor(k / 4) % 2 ? s('fFire', { k: key(ctx, 0, 'attack') }) : s('fTurn')) : null, 0); }

  /** The bot in the air: circles, looks, shoots, gets out of the way when it is good enough. */
  private think(dt: number): void {
    const r = this.rider, k = this.bot, p = r.pads[0]; if (k <= 0) return; const steer = (to: THREE.Vector3, w = 1): void => { _a.subVectors(to, r.pos); const y = wrapAngle(Math.atan2(_a.x, _a.z) - r.yaw); p.x = clamp(-y * 2.4, -1, 1) * w; p.y = clamp(Math.atan2(_a.y, Math.hypot(_a.x, _a.z)) * 2.2, -1, 1); };
    if (this.state === 'air') {
      p.y = clamp((LAKE + 40 - r.pos.y) * 0.05, -0.8, 0.8); if (r.lock && this.rng.chance(0.012 + k * 0.022)) p.attack = true; if (this.giant.move === 'clap' && k >= 3) { steer(this.giant.clapAt.position); return; } if (this.round === 3 && k > 1) p.dash = r.turbo > 0.3;
      const see = Math.sin(this.t * 0.9 + k) < -0.6 + k * 0.32; for (const q of this.giant.rocks) if (q.on && see && q.at.distanceTo(r.pos) < 75) { p.x = Math.sin(this.t * 0.35) > 0 ? 1 : -1; p.y = p.x * 0.7; } for (const q of this.giant.spouts) if (q.on && see) { _b.set(q.x - r.pos.x, 0, q.z - r.pos.z); const d = _b.length(); if (d < 52 && (_b.x * r.dir.x + _b.z * r.dir.z) / d > 0.6) p.x = _b.x * r.dir.z - _b.z * r.dir.x > 0 ? 1 : -1; }
    } else if (this.state === 'cool') { _c.copy(this.goal); if (this.water >= 1) _c.y = Math.hypot(r.pos.x - HOME.x, r.pos.z - HOME.z) < 70 ? LAKE + 70 : LAKE + 78; steer(_c); if (Math.hypot(_c.x - r.pos.x, _c.z - r.pos.z) < 30 && this.water < 1) { p.x = 0.3; p.y = -0.6; } p.jump = p.jumpHeld = this.water >= 1 && r.pos.y < LAKE + 60 && Math.random() < 0.1 * k; p.dash = k > 2 && r.turbo > 0.5; } void dt;
  }

  // ---- One picture ----
  update(dt: number, alpha: number): void {
    const { ctx, rider, giant, players, cine, state: st } = this, play = !cine.on, foot = this.part === 2 && this.climb.on; if (foot && st !== 'leave') { let q = players[0]; for (const p of players) if (p.up && p.pos.y > q.pos.y) q = p; giant.look = this.climb.top ? toWorld(q.id ? -6 : 6, 52, 60, this.faceV) : this.faceV.copy(q.pos).setY(Math.min(q.pos.y + 1, LAKE + 54)); } else if (this.part !== 2 && st !== 'freeze' && st !== 'song' && st !== 'credits' && st !== 'over' && st !== 'intro') giant.look = null;
    giant.draw(dt, alpha); const ride = play && !foot && (st === 'air' || st === 'cool' || st === 'lost' || (st === 'freeze' && this.wait < 1e8)); rider.camOff = ride ? 0 : 1; rider.draw(dt, alpha); this.isle.update(dt);
    if (foot) { this.climb.draw(dt, play && st === 'foot'); for (const p of players) { p.draw(dt, alpha); if (cine.on) continue; this.climb.view(p, _d); p.cam.weight = p.mode === 'down' ? 0.3 : p.mode === 'held' ? 0.4 : 1; p.cam.update(dt, alpha, p.motor, this.bot >= 0 ? null : ctx.input.player(p.id), _d, this.climb.top ? 4 : 2); } if (play) { this.mid.copy(players[0].hero.character.root.position); ctx.fx.followShadow(this.mid, 30); } else ctx.fx.followShadow(this.mid.copy(BASE).setY(LAKE + 40), 60); } else if (cine.on || st === 'song') ctx.fx.followShadow(st === 'credits' ? rider.pos : this.mid.copy(giant.head), 62);
    cine.draw(dt); this.shots.draw(dt, alpha); this.marks.draw(dt); const c = rider.camera;
    if (ride) { this.w.turbo?.set(rider.turbo); let to: THREE.Vector3 | null = null; if (st === 'cool') to = this.goal; else if (st === 'air') { let d = 1e9; for (const b of giant.boils) if (b.alive && !b.hidden) { const q = b.at.distanceTo(rider.pos); if (q < d) { d = q; to = b.at; } } to ??= giant.left ? (giant.boils.find((b) => b.alive)?.at ?? null) : null; } if (to) { _a.copy(to).project(c); this.w.arrow?.at(_a.x, _a.y, _a.z > 1); } else this.w.arrow?.hide(); }
    // Water under her belly.
    const g = this.globe, r = this.part === 3 ? Math.cbrt(this.water) * 2.7 : 0; g.visible = r > 0.05 && st === 'cool'; if (g.visible) { const w = Math.sin(this.t * 7) * 0.07; g.scale.set(r * (1 + w), r * (1 - w), r * (1 + w * 0.5)); g.position.copy(rider.dragon.root.position).setY(rider.dragon.root.position.y - 1.6 - r * 0.4); }
    // Ice grows out of the lake.
    if (this.frost.visible) { this.frostK = Math.min(1, this.frostK + dt * 0.8); this.crustK = damp(this.crustK, 1, 2, dt); this.isle.lake?.setOpen(lerp(0.6, -1.6, this.crustK)); if (this.frostK <= 1) for (let i = 0; i < 46; i++) { const a = i * 2.4, R = 21 + ((i * 7.3) % 13), k = smooth(clamp(this.frostK * 1.7 - (i % 9) * 0.08)) * (2.2 + ((i * 3.7) % 4)); _q.setFromEuler(_e.set(-Math.PI / 2 + Math.sin(i * 5) * 0.35, a, 0)); this.frost.setMatrixAt(i, _m.compose(_a.set(HOME.x + Math.sin(a) * R, LAKE - 0.3, HOME.z + Math.cos(a) * R), _q, _b.set(k, k, k * 1.3))); } this.frost.instanceMatrix.needsUpdate = true; }
    if (st === 'song' && !cine.on) { const cam = cine.camera; cam.position.lerp(this.songCam, 1 - Math.exp(-0.7 * dt)); cam.up.copy(UP); cam.lookAt(this.songLook); const lead = clamp(-this.noteT / BEAT, 0, 1), show = this.note < TUNE.length; _a.set(0, -0.19, -1).multiplyScalar(22).applyQuaternion(cam.quaternion).add(cam.position); for (const m of [this.ringA, this.ringB]) { m.visible = show; m.position.copy(_a); m.quaternion.copy(cam.quaternion); } this.ringA.scale.setScalar(1.25 + (this.hit ? 0.35 : 0)); this.ringB.scale.setScalar(lerp(1.25, 4.2, lead)); (this.ringB.material as THREE.MeshBasicMaterial).opacity = this.hit ? 0 : 0.95 * (1 - lead * 0.6); (this.ringA.material as THREE.MeshBasicMaterial).color.set(Math.abs(this.noteT) < 0.22 || this.hit ? '#ffd24a' : '#ffffff'); }
    if (st === 'over') { const cam = cine.camera, a = Math.atan2(rider.dir.x, rider.dir.z) + 2.5; _a.set(rider.pos.x + Math.sin(a) * 20, rider.pos.y + 7, rider.pos.z + Math.cos(a) * 20); cam.position.lerp(_a, 1 - Math.exp(-3 * dt)); _b.copy(rider.pos).setY(rider.pos.y + 3); cam.getWorldDirection(_c).cross(UP).normalize(); cam.up.copy(UP); cam.lookAt(_b.addScaledVector(_c, innerWidth > innerHeight ? 7 : 0)); }
  }
  debugState(): Record<string, unknown> { const r = this.rider; return { state: this.state, part: this.part, round: this.round, t: +this.time.toFixed(1), hearts: this.hearts, left: this.giant.left, move: this.giant.move, pos: r.pos.toArray().map((v) => +v.toFixed(1)), at: this.climb.at.slice(0, this.n), safe: this.climb.safe.slice(0, this.n), top: this.climb.top, core: [this.climb.round, +this.climb.hp.toFixed(1), this.climb.open], players: this.players.map((p) => ({ p: [+(HOME.x - p.pos.x).toFixed(1), +(p.pos.y - LAKE).toFixed(1), +(HOME.z - p.pos.z).toFixed(1)], h: p.hearts, m: p.mode })), water: +this.water.toFixed(2), pours: this.pours, note: this.note, log: this.log, retries: this.retries, cine: this.cine.on }; }
  /** For screenshots: jump to a moment. */
  debugJump(what: string, k = 0): void {
    this.cine.end(); if (what === 'air') this.beginAir(k || 1, true); else if (what === 'board') this.toFoot(); else if (what === 'foot') this.beginFoot(k); else if (what === 'leave') this.crownWon(); else if (what === 'cool') this.beginCool(); else if (what === 'full') { this.water = 1; } else if (what === 'freeze') { this.part = 3; this.pours = 9; this.climb.hide(); this.state = 'freeze'; this.wait = 0; this.rider.crew = true; } else if (what === 'song') this.sing(); else if (what === 'sleep') this.sleep(); else if (what === 'finish') this.finish();
    else { const g = this.giant as unknown as Record<string, (n: number) => Script>; this.giant.run(g[what].call(this.giant, k || 4)); }
  }
  dispose(): void { this.live = false; void this.live; void this.crustK; this.unLang?.(); for (const l of this.loops) l.stop(0); this.climb.dispose(); this.frost.dispose(); this.rider.dispose(); this.giant.dispose(); this.isle.dispose(); for (const p of this.players) p.dispose(); }
}
const NOTHING = emptyPad(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
