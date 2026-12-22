// «Башня»: Magnus woke up, the lava rises, and the only way is up. This file is the stage: heroes, cameras, light, pickups, sounds,
// HUD and the story around the race. The rules are in race.ts, the climbs in levels.ts, the pieces in chunks/, the bots in bot.ts.
// Extra URL option for checking levels: ?auto=1..5 lets a bot of that rank play for the person.
import * as THREE from 'three';
import type { Ctx, GameMode, ModeResult, ModeSetup, MoveIntent, SkillLevel } from '../../core/types';
import type { LoopHandle } from '../../core/audio';
import { readIntent } from '../../core/input';
import { clock, getLang, num } from '../../core/i18n';
import { clamp, damp, hashString, lerp, Rng, smooth, wrapAngle } from '../../core/math';
import { G } from '../../core/physics';
import type { FollowCamera } from '../../game/camera';
import { Hero } from '../../game/hero';
import { Combat } from '../../game/combat';
import { botCast } from '../../game/bots';
import { DECORATIONS, skinById } from '../../core/catalog';
import { shieldFor, weaponFor } from '../../game/loadout';
import type { Lava } from '../../fx/lava';
import type { Glows } from '../../fx/glows';
import type { IconName } from '../../ui/icons';
import type { ArrowWidget, CounterWidget, GaugeWidget, HeartsWidget, PlaceWidget, PlateWidget, RingWidget, TimerWidget } from '../../ui/hud';
import { today } from '../../ui/screens/setup';
import type { PowerKind } from './build';
import { Brain } from './bot';
import { Escape } from './escape';
import { giant, loadGiant } from './giant';
import type { Magnus } from '../../creatures/magnus';
import { daily, ENDLESS_LAVA, Endless, level as levelPlan, LEVELS, type LevelPlan } from './levels';
import { topOf, type NavNode } from './nav';
import { Race, Runner } from './race';
import { s, chapterName, levelName } from './strings';
import { THEMES, type Theme } from './theme';
import { Tower } from './tower';
import { mat, mesh, shared, balloon } from './props';
import { keyCap } from '../../ui/keys';

const COLORS = ['#ffd23f', '#58c4ff', '#ff6b4a', '#7be05a', '#c98bff', '#ff9ed2', '#f4f1e8'];
const POWER: Record<PowerKind, { icon: IconName; model: string; tone: 'ice' | 'gold' | 'good' | 'lava'; time: number }> = {
  ice: { icon: 'ice', model: 'diamond_blue', tone: 'ice', time: 7 }, boots: { icon: 'jump', model: 'spring_pad_green', tone: 'good', time: 10 }, magnet: { icon: 'magnet', model: 'power_red', tone: 'lava', time: 14 }, shield: { icon: 'shield', model: 'star_yellow', tone: 'gold', time: 14 }, jetpack: { icon: 'rocket', model: 'bomb_B_red', tone: 'lava', time: 3 },
};
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4();
const HEAL = 30, MAX_HEARTS = 5;
/** The first levels forgive more; whoever loses a level gets one more heart for the next try. The other climbs are the same for everybody. */
const heartsFor = (level: number, lost: number): number => Math.min(MAX_HEARTS, (level <= 3 ? 4 : 3) + lost);
const TILTS = [-1, 0.16, 0.55, 0.75, 0.98];
/** Seconds without progress until the way is shown. */
const LOST = 6;
type Phase = 'wait' | 'fly' | 'count' | 'race' | 'escape' | 'over';
interface Hud { hearts: HeartsWidget; place: PlaceWidget; coins: CounterWidget; gems: CounterWidget | null; gauge: GaugeWidget; rings: Map<PowerKind, RingWidget>; plates: { w: PlateWidget; r: Runner }[]; me: PlateWidget; way: ArrowWidget; /** Seconds without a step forward, and the best place so far. */ lost: number; best: number; top: number }

class TowerMode implements GameMode {
  readonly id = 'tower' as const;
  private ctx!: Ctx; private setup!: ModeSetup; private variant: 'levels' | 'endless' | 'daily' = 'levels'; private level = 1; private plan!: LevelPlan; private theme!: Theme;
  private tower!: Tower; private race!: Race; private combat!: Combat; private lava!: Lava; private rng = new Rng(1); private endless: Endless | null = null;
  private heroes: Hero[] = []; private people: Runner[] = []; private skins: string[] = []; private escape: Escape | null = null; private magnus: Magnus | null = null;
  private hearts = 3; private readonly lostKey = 'towerLost';
  private phase: Phase = 'wait'; private t = 0; private startAt = 0; private counted = false; private over = 0; private auto: SkillLevel | 0 = 0;
  private readonly fly = new THREE.PerspectiveCamera(58, 1, 0.15, 900); private hud: Hud[] = []; private timer: TimerWidget | null = null;
  private readonly smoke: number[] = []; private readonly calm: number[] = [0, 0]; private readonly eyes: THREE.Vector3[] = [];
  private gems: { o: THREE.Object3D; glow: Glows; i: number }[] = []; private boxes: { o: THREE.Object3D; kind: PowerKind; i: number }[] = []; private readonly lit: { glow: Glows | null; section: number }[] = [];
  private readonly lamps: THREE.PointLight[] = []; private loops: LoopHandle[] = []; private crustK = 0; private iced = false; private bye: { o: THREE.Object3D; r: Runner; t: number }[] = []; private readonly balloons: THREE.Object3D[] = [];
  private hints: { text: string; until: number; view: 0 | 1 }[] = [{ text: '', until: 0, view: 0 }, { text: '', until: 0, view: 1 }]; private readonly told = new Set<string>(); private tick = 0; private nextMark = 25; private rock = 0;

  async init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void> {
    this.ctx = ctx; this.setup = setup; const v = setup.variant; this.variant = v === 'endless' || v === 'daily' ? v : 'levels'; this.level = clamp(Math.round(setup.level ?? 1), 1, LEVELS); this.auto = clamp(Math.round(Number(setup.auto ?? 0)), 0, 5) as SkillLevel | 0;
    const [at, lost] = String(ctx.save.data.flags[this.lostKey] ?? '').split(':').map(Number); this.hearts = this.variant === 'levels' ? heartsFor(this.level, at === this.level ? lost : 0) : 3;
    const seed = this.variant === 'daily' ? setup.seed ?? hashString(today()) : setup.seed ?? (Date.now() & 0xfffffff); this.rng = new Rng(seed ^ 0x51ed);
    await ctx.assets.load(['dungeon', 'platformer', 'nature', 'blocks', 'holiday', 'resources'], (p) => progress(p * 0.66)); await loadGiant();
    if (this.variant === 'endless') { this.endless = new Endless(seed); this.plan = { theme: this.endless.theme, items: Array.from({ length: 22 }, () => this.endless!.next()), lava: ENDLESS_LAVA, par: 0, mirror: false, seed, finale: false }; }
    else this.plan = this.variant === 'daily' ? daily(seed) : levelPlan(this.level);
    const { plan } = this, theme = (this.theme = THEMES[plan.theme]);
    ctx.fx.environment(theme.env, theme.envOptions); this.tower = new Tower(ctx, { theme: plan.theme, rng: new Rng(plan.seed), mirror: plan.mirror });
    for (let i = 0; i < plan.items.length; i++) { this.tower.add(plan.items[i]); if (i % 3 === 2) { progress(0.7 + (0.25 * i) / plan.items.length); await new Promise((ok) => setTimeout(ok)); } }
    this.tower.map(); if (plan.theme !== 1) this.tower.shell.rocks(30, 90);
    this.lava = ctx.fx.createLava({ ...theme.lava, ...(plan.theme === 1 ? { shape: 'rect' as const, size: 82 } : { shape: 'ocean' as const }), level: plan.lava.start });
    this.combat = new Combat(ctx); this.race = new Race(ctx, this.tower, this.combat, plan.lava, this.rng.fork(1));
    this.cast(); this.race.register(); this.pickups(); this.lights(0); this.listen(); this.stage(); if (this.variant !== 'endless') this.magnus = giant(ctx); progress(1);
  }

  // ---- Building the stage ----
  private cast(): void {
    const { ctx, setup, tower, race } = this, people = setup.players === 2 ? 2 : 1, rank = clamp(Math.round(setup.difficulty ?? 2), 1, 5) as SkillLevel, bots = clamp(Math.round(Number(setup.bots ?? 3)), 0, 5), eq = ctx.save.data.equipped, total = people + bots;
    const mine = skinById(eq.skin).hero, pool = botCast(this.rng, 12, rank, getLang(), [eq.skin]), seen = new Set<string>([mine]), fresh = pool.filter((c) => { const h = skinById(c.skin).hero; return !seen.has(h) && !!seen.add(h); }), cast = [...fresh, ...pool.filter((c) => !fresh.includes(c))], start = tower.start, arms = ['fists', 'iron', 'axe_iron', 'fists', 'hammer_basalt'];
    for (let i = 0; i < total; i++) {
      const human = i < people, who = i === 0 ? { name: ctx.save.data.name, skin: eq.skin } : cast[i - 1];
      const h = new Hero(ctx, { at: { x: start.x + (i - (total - 1) / 2) * 1.15, y: 0.1, z: start.z - 2.2 - (i % 2) * 1.6 }, yaw: 0, skin: who.skin, decorations: i === 0 ? [eq.hat, eq.garland, eq.trail, eq.aura].filter((x): x is string => !!x) : !human && this.rng.chance(rank > 3 ? 0.8 : 0.45) ? [this.rng.pick(DECORATIONS).id] : undefined, armour: human ? ctx.save.data.armour : 0, view: human ? (i as 0 | 1) : undefined });
      const f = this.combat.add({ name: who.name, team: i, motor: h.motor, character: h.character, weapon: weaponFor(human ? eq.weapon : arms[(i + this.level) % arms.length]), human, armour: human ? shieldFor(ctx.save) : 0 }); h.fighter = f;
      const r = new Runner(i, who.name, human, h.motor, f, tower.sections[0].entry, human ? this.auto || rank : rank); if (!human || this.auto) r.brain = new Brain(race, r, this.rng.fork(20 + i)); if (human) { r.hearts = this.hearts; this.people.push(r); }
      race.addRunner(r); this.heroes.push(h); this.skins.push(who.skin); this.smoke.push(0);
    }
    for (const p of this.people) { const c = this.heroes[p.i].camera!; c.distance = 10; c.autoPitch = 0.34; c.pitch = 0.34; c.auto = 0.25; c.snap(p.motor, 0); this.eyes.push(c.camera.position); }
    for (let i = 0; i < bots; i++) { const b = balloon().object; b.scale.setScalar(0.42); b.visible = false; ctx.scene.add(b); this.balloons.push(b); }
    ctx.engine.setViews([this.fly]); this.flight(0);
  }
  private pickups(from = 0): void {
    const { ctx, race } = this; const gem = shared('gem', () => new THREE.OctahedronGeometry(0.62, 0).scale(0.8, 1.15, 0.8));
    for (let i = 0; i < race.crystals.length; i++) { const o = new THREE.Group(), g = mesh(gem, 'gem'), ring = mesh(shared('gemring', () => new THREE.TorusGeometry(0.95, 0.05, 6, 32)), 'gem'); o.add(g, ring); o.position.copy(race.crystals[i].p); ctx.scene.add(o); this.gems.push({ o, i, glow: ctx.fx.glows([race.crystals[i].p], '#59e6ff', 2.6, { power: 1.3, twinkle: 0.4 }) }); }
    for (let i = from; i < race.powers.length; i++) { const p = race.powers[i], d = POWER[p.kind], o = new THREE.Group(), m = ctx.assets.model(d.model), size = ctx.assets.part(d.model).size; m.scale.setScalar(1.15 / Math.max(size.x, size.y, size.z)); m.position.y = -0.5; const halo = mesh(shared('halo', () => new THREE.TorusGeometry(0.98, 0.07, 6, 36)), 'warm'); o.add(m, halo); o.position.copy(p.p); ctx.scene.add(o); this.boxes.push({ o, kind: p.kind, i }); }
  }
  /** Every torch glows; the three nearest really light the stones. */
  private lights(from: number): void {
    const col = this.theme.id === 2 ? '#ffb066' : '#ff9a3d'; for (const q of this.tower.sections) if (q.b.index >= from) this.lit.push({ section: q.b.index, glow: q.b.torches.length ? this.ctx.fx.glows(q.b.torches, col, 1.9, { power: 1.5, twinkle: 0.35, speed: 6 }) : null });
    if (!this.lamps.length) for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xff9440, 0, 17, 1.7); this.lamps.push(l); this.ctx.scene.add(l); }
  }
  private stage(): void {
    const { hud } = this.ctx.ui, two = this.people.length === 2, total = this.race.runners.length, alone = total === 1;
    if (two) hud.layout([{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }]);
    this.people.forEach((p, k) => {
      const view = k as 0 | 1, rivals = this.race.runners.filter((r) => r !== p), rings = new Map<PowerKind, RingWidget>();
      this.hud.push({
        hearts: hud.hearts({ view, max: this.hearts }), coins: hud.counter({ view, zone: 'tl', icon: 'coin', tone: 'gold', value: 0 }), gems: this.race.crystals.length ? hud.counter({ view, zone: 'tl', icon: 'crystal', tone: 'ice', value: 0, of: this.race.crystals.length }) : null,
        place: hud.place({ view, total }), gauge: hud.minimapLine({ view, rivals: rivals.map((r) => ({ color: COLORS[r.i], portrait: this.skins[r.i] })), unit: getLang() === 'ru' ? 'м' : 'm', color: COLORS[p.i] }), rings,
        plates: rivals.map((r) => ({ r, w: hud.plate({ view, name: r.name, color: COLORS[r.i] }) })), me: hud.plate({ view, name: '', hp: false, me: true }), way: hud.arrow({ view, icon: 'flag', tone: 'gold', pin: true }), lost: 0, best: Infinity, top: -99,
      });
      if (alone) this.hud[k].place.remove();
    });
    this.timer = hud.timer({ view: two ? 'both' : 0, zone: 'tc' }); hud.show(false);
  }

  // ---- What happens in the race ----
  private near(at: THREE.Vector3, d = 26): boolean { for (const p of this.people) if (p.motor.pos.distanceToSquared(at) < d * d) return true; return false; }
  private listen(): void {
    const { ctx, race } = this, { audio, fx, ui } = ctx, on = race.on;
    on.burn = (r) => {
      const p = r.motor.pos; this.lava.splash(p, 1.4); audio.sfx('splash_lava', { at: p }); fx.burst('lava_splash', p, { scale: 1.2 }); this.smoke[r.i] = 3.4; this.heroes[r.i].character.flash();
      if (r.human) { audio.sfx('hurt'); ctx.engine.shake(0.7, 0.4); ctx.engine.post.pulse({ flash: 0.4, chroma: 1, vignette: 0.6, color: '#ff5a1a' }, 0.6); if (r.hearts > 0) ui.toast(r.hearts === 1 ? s('last') : s(this.rng.pick(['pants', 'pants2', 'pants3'] as const)), { icon: 'heart', tone: 'bad' }); }
      else if (this.near(p)) audio.sfx('giggle', { at: p });
    };
    on.caught = (r) => { audio.sfx('whoosh', { at: r.motor.pos }); fx.burst('smoke_puff', r.motor.pos); };
    on.landed = (r) => { fx.burst('land', r.motor.pos, { count: 14 }); audio.sfx('land', { at: r.motor.pos }); if (r.human) { const c = this.heroes[r.i].camera!; c.yaw = r.motor.yaw; } };
    on.out = (r) => { audio.sfx('ko', { at: r.motor.pos }); if (r.human) audio.sfx('lose'); };
    on.home = (r) => this.home(r);
    on.crystal = (r, i, at) => { audio.sfx('gem_big'); fx.burst('crystal', at, { count: 40 }); fx.burst('confetti', at); fx.ring(at, { to: 5, color: '#59e6ff' }); this.gems[i].glow.remove(); this.gems[i].o.visible = false; ui.toast(s('crystal', { n: race.crystals.filter((c) => c.got).length, m: race.crystals.length }), { icon: 'crystal', tone: 'good' }); ctx.engine.slowmo(0.35, 0.35); void r; };
    on.power = (r, kind, at) => { audio.sfx('item_pickup', { at }); fx.burst(kind === 'ice' ? 'ice' : 'magic', at); if (r.human) { audio.sfx(kind === 'ice' ? 'freeze' : kind === 'shield' ? 'shield' : 'item_use'); ui.toast(s(kind), { icon: POWER[kind].icon, tone: 'good' }); if (kind === 'jetpack') this.hint(r, s('hJet', { k: this.key(r, 'jump') }), 4); } };
    on.freeze = (f) => { audio.sfx(f ? 'freeze' : 'crumble'); if (f) { ctx.engine.shake(0.25, 0.4); fx.burst('ice', _v.set(this.people[0].motor.pos.x, this.race.lava, this.people[0].motor.pos.z), { count: 60, scale: 2 }); } };
    on.fire = (r, c) => { audio.sfx('explosion', { at: c.from, volume: 0.7 }); audio.sfx('board_boost', { at: c.from }); fx.burst('explosion', c.from, { scale: 0.8 }); fx.burst('smoke_puff', c.from, { count: 16 }); if (r.human) { ctx.engine.shake(0.6, 0.4); this.heroes[r.i].camera!.yaw = Math.atan2(c.to.x - c.from.x, c.to.z - c.from.z); } };
    on.enter = (k) => {
      const q = this.tower.section(k); if (!q) return;
      if (q.item.surge) { if (!this.told.has('surge')) { this.told.add('surge'); ui.banner(s('surge'), { tone: 'lava', seconds: 1.8 }); ui.say(s('magnus'), s('mFinale'), { portrait: 'magnus' }); audio.music('boss'); } audio.sfx('giant_slam'); }
    };
  }
  private key(r: Runner, a: 'jump' | 'dash' | 'attack'): string { return keyCap(this.ctx.input.player(r.i as 0 | 1), r.i as 0 | 1, this.people.length === 2, a); }
  private hint(r: Runner, text: string, seconds: number): void { const h = this.hints[r.i as 0 | 1]; if (h) { h.text = text; h.until = this.t + seconds; } }
  private home(r: Runner): void {
    const { ctx } = this; ctx.audio.sfx('bell', { at: r.motor.pos }); ctx.audio.sfx('crowd_cheer', { at: r.motor.pos });
    if (r.human) { ctx.ui.banner(s('finish'), { sub: this.race.runners.length > 1 ? (r.place === 1 ? s('place1') : s('placeN', { n: r.place })) : undefined, tone: 'gold' }); ctx.fx.burst('confetti', r.motor.pos, { count: 80 }); ctx.fx.burst('firework', _v.copy(r.motor.pos).setY(r.motor.pos.y + 13)); return; }
    if (this.near(r.motor.pos, 60)) ctx.ui.toast(s('rivalHome', { n: r.name }), { icon: 'flag', tone: 'info' });
    const o = this.balloons.pop(); if (o) { r.motor.state = 'off'; o.visible = true; this.bye.push({ o, r, t: 0 }); }
  }

  // ---- The app calls ----
  start(): void {
    const { audio, ui } = this.ctx; this.phase = 'fly'; this.t = this.ctx.again ? 2.7 : 0; audio.music('tower');
    const lava = audio.loop('lava_loop'), rumble = audio.loop('rumble_loop'); lava.volume(0); rumble.volume(0); this.loops = [lava, rumble];
    const alone = this.race.runners.length === 1, par = this.par;
    audio.sfx('giant_roar', { volume: 0.6 }); if (!this.ctx.again) ui.say(s('magnus'), s(this.variant === 'endless' ? 'mEndless' : (`m${this.plan.theme}` as 'm1')), { portrait: 'magnus', seconds: 4.4 });
    ui.banner(this.variant === 'levels' ? levelName(this.level) : s(this.variant), { sub: this.variant === 'levels' ? chapterName(this.plan.theme) : this.variant === 'daily' ? chapterName(this.plan.theme) : s('goalsEndless'), tone: this.plan.theme === 2 ? 'ice' : this.plan.theme === 3 ? 'gold' : 'lava', seconds: this.ctx.again ? 0.6 : 2.6 });
    if (this.variant !== 'endless') this.goals = s(alone ? 'goalsAlone' : 'goals', { t: par });
  }
  private goals = ''; private get par(): string { const p = this.plan.par; return `${Math.floor(p / 60)}:${String(p % 60).padStart(2, '0')}`; }
  private go(): void {
    if (this.phase === 'race') return; this.phase = 'race'; this.race.running = true; this.startAt = this.race.time; this.ctx.ui.hud.show(true);
    if (this.variant === 'levels' && this.hearts > heartsFor(this.level, 0)) this.ctx.ui.toast(s('mercy'), { icon: 'heart', tone: 'good' }); else if (this.goals) this.ctx.ui.toast(this.goals, { icon: 'trophy', tone: 'info' });
  }
  private flight(dt: number): void {
    // One look at the whole tower on the way down to the hero.
    const c = this.fly, goal = this.heroes[0].camera!, k = clamp(this.t / 3.4), q = smooth(k), H = Math.min(this.tower.height, 130), a = 0.35 + (1 - q) * 3.1 * (this.plan.mirror ? -1 : 1), R = lerp(this.plan.theme === 1 ? 33 : 52, 24, q), y = lerp(H * 0.72, 5, q * q * (3 - 2 * q));
    _v.set(Math.sin(a) * R, y, -Math.cos(a) * R); goal.update(dt, 1, this.heroes[0].motor, null); const near = smooth((k - 0.72) / 0.28); c.position.lerpVectors(_v, goal.camera.position, near);
    _m.lookAt(_v, _w.set(0, y * 0.93 + 1, 0), THREE.Object3D.DEFAULT_UP); c.quaternion.setFromRotationMatrix(_m); c.quaternion.slerp(goal.camera.quaternion, near); c.fov = lerp(66, goal.camera.fov, near); c.updateProjectionMatrix();
  }

  fixedUpdate(dt: number): void {
    const { race, ctx } = this; this.t += dt;
    if (this.phase === 'fly' && (this.t > 3.4 || (this.t > 0.5 && ctx.input.player(0).pressed('jump')))) this.countIn();
    if (this.phase === 'count') { if (this.counted || this.t > 7) this.go(); }
    for (const r of race.runners) if (r.brain) r.brain.lead = this.phase === 'race' && r.state === 'run' && !r.human ? Math.max(0, Math.min(...this.people.map((p) => (p.active ? p.node.left - r.node.left : 0)))) : 0;
    race.step(dt, this.steer);
    if (this.phase === 'race') this.watch(dt);
    if (this.phase === 'escape' && this.escape) {
      const e = this.escape, p = this.people.find((q) => q.state === 'home') ?? this.people[0], x = this.auto ? Math.sin(e.t * 1.9 - 1) : ctx.input.player(p.i as 0 | 1).move.x; e.step(dt, -x, race.lava); race.lava = Math.min(this.tower.height - 5, race.lava + dt * 15); if (e.done) this.finish(true);
    } else this.escape?.step(dt, 0, race.lava);
    if (this.phase === 'over') { this.over += dt; if (this.over > 1.7) { this.over = -1e9; this.finish(false); } }
    for (const b of this.bye) { b.t += dt; const m = b.r.motor; m.prev.copy(m.pos); m.pos.y += dt * Math.min(5.5, b.t * 3); m.pos.x += Math.sin(b.r.i * 2.1) * dt * b.t; m.pos.z += Math.cos(b.r.i * 2.1) * dt * b.t; m.prevYaw = m.yaw; m.yaw += dt * 0.6; }
  }
  private readonly steer = (r: Runner, w: MoveIntent): void => { if (r.brain) r.brain.think(1 / 60, this.race.time, w); else readIntent(this.ctx.input.player(r.i as 0 | 1), this.heroes[r.i].camera!.yaw, w); };
  private countIn(): void { if (this.phase !== 'fly') return; this.phase = 'count'; this.t = 3.4; this.ctx.engine.setViews(this.people.map((p) => this.heroes[p.i].camera!.camera)); for (const p of this.people) this.heroes[p.i].camera!.snap(p.motor, 0); void this.ctx.ui.countdown().then(() => { this.counted = true; }); }

  /** Is it over? Is there something to tell? */
  private watch(dt: number): void {
    const { race, people } = this, busy = people.some((p) => p.active); this.tick += dt;
    if (!busy) {
      const up = people.filter((p) => p.state === 'home');
      if (up.length && this.escape) { this.phase = 'escape'; this.escape.start(up); this.ctx.ui.hud.show(false); this.ctx.ui.say(s('magnus'), s('mEscape'), { portrait: 'magnus' }); const cam = this.heroes[up[0].i].camera!.camera; this.fly.position.copy(cam.position); this.fly.quaternion.copy(cam.quaternion); this.ctx.engine.setViews([this.fly]); this.ctx.ui.hud.layout(null); this.hint(up[0], s('hSteer'), 3); }
      else this.phase = 'over'; return;
    }
    if (this.variant === 'endless') this.grow(); else if (!this.escape && people.some((p) => p.active && p.motor.pos.y > this.tower.height - 45)) this.makeEscape();
    if (this.tick < 0.2) return; this.tick = 0;
    // Thirty coins mend a heart: a reason to pick them up, and mercy for small players.
    for (const p of people) { if (p.hearts >= this.hearts || p.state !== 'run') { if (p.hearts >= this.hearts) p.mended = p.coins; continue; } if (p.coins - p.mended < HEAL) continue; p.mended = p.coins; p.hearts++; this.ctx.ui.toast(s('heal', { n: HEAL }), { icon: 'heart', tone: 'good' }); this.ctx.audio.sfx('checkpoint'); this.ctx.fx.ring(p.motor.pos, { to: 3, color: '#ff5a6e' }); }
    const p = people[0]; if (this.variant === 'levels' && this.level <= 2 && p.state === 'run') {
      const k = p.node.chunk, say = (id: string, text: string): void => { if (!this.told.has(id)) { this.told.add(id); for (const q of people) this.hint(q, text.replace('{k}', this.key(q, id === 'dash' ? 'dash' : id === 'hit' ? 'attack' : 'jump')), 6); } };
      if (this.level === 1) { if (k === 0) say('jump', s('hJump')); else if (k === 1) say('double', s('hDouble')); else if (k === 3) say('dash', s('hDash')); else if (k === 5) say('hit', s('hHit')); }
      const c = race.crystals.find((q) => !q.got && q.p.distanceTo(p.motor.pos) < 11); if (c) say('secret', s('hSecret'));
    }
  }
  private makeEscape(): void { const g = this.tower.goal.p; this.escape = new Escape(this.ctx, this.tower, g, (this.level + (this.variant === 'daily' ? this.plan.seed : 0)) % 2 ? 'rocket' : 'balloon', this.rng.fork(9), this.magnus); }
  /** Endless: always enough tower above, nothing left below. */
  private grow(): void {
    const { race, tower } = this; let top = 0, low = Infinity; for (const p of this.people) { top = Math.max(top, p.highest); if (p.active) low = Math.min(low, p.safe.p.y); }
    if (tower.height - top < 105 && Math.max(...race.runners.map((r) => r.node.chunk)) < tower.sections[tower.sections.length - 1].b.index + 1) { const from = tower.sections.length, n = race.powers.length; tower.add(this.endless!.next()); tower.map(); race.register(from); this.pickups(n); this.lights(tower.sections[tower.sections.length - 1].b.index); }
    tower.forget(Math.min(race.lava - 12, low - 40));
    if (top > this.nextMark) { this.ctx.ui.banner(s('height', { n: num(this.nextMark) }), { tone: 'gold', seconds: 1.4 }); this.ctx.audio.sfx('checkpoint'); this.nextMark += this.nextMark < 100 ? 25 : 50; }
  }

  private finish(home: boolean): void {
    const { race, people, ctx } = this; if (this.finished) return; this.finished = true; this.phase = 'over'; this.over = -1e9;
    const best = home ? people.filter((p) => p.state === 'home').sort((a, b) => a.finishedAt - b.finishedAt)[0] : [...people].sort((a, b) => b.highest - a.highest)[0], ms = Math.round((best.finishedAt - this.startAt) * 1000), alone = race.runners.length === 1, got = race.crystals.filter((c) => c.got).length, coins = people.reduce((n, p) => n + p.coins, 0);
    const third = home && ((best.place === 1 && !alone) || ms <= this.plan.par * 1000), rows: ModeResult['rows'] = [], again: ModeSetup = { ...this.setup };
    if (this.variant === 'endless') {
      const h = Math.max(0, Math.floor(best.highest)); rows.push({ label: s('climbed'), value: s('metres', { n: num(h) }) }, { label: s('time'), value: clock((race.time - this.startAt) * 1000) }); if (!alone) rows.push({ label: s('place'), value: s('placeOf', { a: best.place, b: race.runners.length }) });
      ctx.finish({ mode: 'tower', setup: again, won: h >= 60, title: s('endTitle', { n: num(h) }), subtitle: s('endSub'), coins, rows, record: { board: 'tower.endless', value: h, better: 'high', format: 'meters' } }); return;
    }
    if (this.variant === 'levels') { const [at, lost] = String(ctx.save.data.flags[this.lostKey] ?? '').split(':').map(Number); ctx.save.data.flags[this.lostKey] = home ? '' : `${this.level}:${at === this.level ? lost + 1 : 1}`; }
    const stars = home ? 1 + (got === race.crystals.length ? 1 : 0) + (third ? 1 : 0) : 0, par = this.par;
    if (home) rows.push({ label: s('time'), value: clock(ms) }); else rows.push({ label: s('climbed'), value: s('metres', { n: num(Math.max(0, Math.floor(best.highest))) }) });
    if (!alone) rows.push({ label: s('place'), value: s('placeOf', { a: best.place, b: race.runners.length }) }); rows.push({ label: s('secrets'), value: s('placeOf', { a: got, b: race.crystals.length }) }); if (home) rows.push({ label: s(alone ? 'thirdAlone' : 'third', { t: par }), value: s(third ? 'yes' : 'no') });
    const burns = people.reduce((n, p) => n + p.burns, 0); if (burns) rows.push({ label: s('falls'), value: num(burns) });
    const board = this.variant === 'daily' ? `tower.daily.${today()}` : `tower.l${this.level}`, more = this.variant === 'levels' && home && this.level < LEVELS;
    ctx.finish({
      mode: 'tower', setup: again, won: home, title: home ? s(this.variant === 'daily' ? 'wonDaily' : 'won') : s('lost'), subtitle: home ? (this.variant === 'levels' ? levelName(this.level) : undefined) : s('lostSub', { n: num(Math.max(1, Math.ceil(this.tower.height - best.highest))) }), coins, stars, rows,
      record: home ? { board, value: ms, better: 'low', format: 'time' } : undefined, next: more ? { label: s('next', { n: levelName(this.level + 1) }), mode: 'tower', setup: { ...again, level: this.level + 1, seed: undefined } } : undefined,
    });
  }
  private finished = false;

  // ---- Pictures and sounds ----
  update(dt: number, alpha: number): void {
    const { ctx, race, people, tower } = this, flying = this.phase === 'fly' || this.phase === 'wait', ride = this.phase === 'escape' || (this.finished && !!this.escape?.active);
    if (flying) this.flight(dt); else if (ride) this.escape!.camera(dt, this.fly, true); else for (const p of people) this.look(p, dt, alpha);
    this.eyes.length = 0; if (flying || ride) this.eyes.push(this.fly.position); else for (const p of people) this.eyes.push(this.heroes[p.i].camera!.camera.position);
    const eye = this.eyes[0]; this.rock += dt;
    for (const h of this.heroes) { const r = race.runners[h === this.heroes[0] ? 0 : this.heroes.indexOf(h)]; this.pose(r, h); h.draw(dt, alpha, eye); if ((this.smoke[r.i] -= dt) > 0 && r.state !== 'out' && Math.random() < dt * 26) ctx.fx.burst('smoke_puff', _v.copy(h.character.root.position).setY(h.character.root.position.y + 0.9), { count: 1, scale: 0.55 }); }
    for (const b of this.bye) { b.o.visible = b.t < 9; this.heroes[b.r.i].character.visible = b.t < 9; b.o.position.copy(this.heroes[b.r.i].character.root.position); b.o.position.y += 2.1; }
    const frozen = race.frozen > 0; this.crustK = damp(this.crustK, frozen ? 1 : 0, frozen ? 5 : 3, dt); this.lava.setLevel(race.lava, 0.12);
    if (this.crustK > 0.01 || this.iced) { // a frozen lake: closed dark plates with thin cracks, which light up again just before it breaks
      const k = this.crustK, l = this.theme.lava as { open?: number; glow?: number }, warn = frozen && race.frozen < 1.4 ? 0.5 + 0.5 * Math.sin(this.rock * 22) : 0; this.iced = k > 0.01;
      this.lava.setOpen(lerp(l.open ?? 0.3, -1.6, k)); this.lava.setGlow(lerp(l.glow ?? 1, 0.3 + warn * 0.9, k)); if (frozen && Math.random() < dt * 9) { const a = Math.random() * 6.28, r = 6 + Math.random() * 16; ctx.fx.burst('smoke_puff', _v.set(people[0].motor.pos.x + Math.sin(a) * r, race.lava + 0.2, people[0].motor.pos.z + Math.cos(a) * r), { count: 2, scale: 1.2 }); }
    }
    tower.update(dt, this.eyes, race.lava); this.escape?.update(dt, alpha); this.spin(); this.lamp(dt, eye);
    ctx.fx.followShadow(ride ? this.escape!.craft.object.position : this.heroes[people[0].i].character.root.position);
    if (!flying) this.show(); this.sound(dt);
  }
  /** Follows the hero and turns towards the next steps, unless a hand is on the mouse. */
  private look(p: Runner, dt: number, alpha: number): void {
    const h = this.heroes[p.i], c = h.camera!, input = this.ctx.input.player(p.i as 0 | 1), touched = Math.abs(input.look.x) + Math.abs(input.look.y) > 1e-4, k = p.i as 0 | 1; this.calm[k] = touched ? -1.6 : Math.min(1, this.calm[k] + dt); c.rush = clamp((Math.hypot(h.motor.vel.x, h.motor.vel.z) - 10) / 14);
    if (this.calm[k] > 0 && (p.state === 'run' || p.state === 'fly')) {
      const n = this.ahead(p, 13); if (n) { const dx = n.x - h.motor.pos.x, dz = n.z - h.motor.pos.z; if (dx * dx + dz * dz > 6) { const d = wrapAngle(Math.atan2(dx, dz) - c.yaw), rate = (h.motor.pace > 0.2 ? 1.5 : 0.55) * Math.min(1, this.calm[k] * 1.5); c.yaw = wrapAngle(c.yaw + d * (1 - Math.exp(-rate * dt))); } const up = clamp((n.y - h.motor.pos.y) / 12); c.autoPitch = 0.38 - up * 0.16; }
      this.open(c, h.motor, dt);
    }
    c.update(dt, alpha, h.motor, input);
  }
  /** Floors and shelves crowd the way up: of a few tilts the camera takes the one with free air behind the hero that is nearest to the wanted one. */
  private open(c: FollowCamera, m: Runner['motor'], dt: number): void {
    const want = c.autoPitch ?? 0.36; let best = want, score = -99; _v.set(m.pos.x, m.pos.y + c.height, m.pos.z);
    for (const p of TILTS) { const q = p < 0 ? want : p, k = Math.cos(q); _w.set(-Math.sin(c.yaw) * k, Math.sin(q), -Math.cos(c.yaw) * k); const hit = this.ctx.physics.sweepBall(_v, _w, 0.4, c.distance, G.WORLD), v = Math.min(8, hit ? hit.dist : c.distance) - Math.abs(q - want) * 3.2 - Math.abs(q - c.pitch) * 1.2; if (v > score) { score = v; best = q; } }
    c.autoPitch = best; c.pitch = damp(c.pitch, best, Math.abs(best - want) > 0.05 ? 3.6 : 1.8, dt);
  }
  private readonly aim = new THREE.Vector3();
  /** A point of the way about `far` units ahead. */
  private ahead(p: Runner, far: number): THREE.Vector3 | null {
    let n = p.node, left = far; this.aim.copy(n.p); for (let i = 0; i < 9 && left > 0; i++) { let next = null as typeof n | null; for (const l of n.links) if (l.brave < 0.3 && l.to.left < n.left && (!next || l.to.left + l.cost < next.left)) next = l.to as typeof n; if (!next) break; left -= Math.hypot(next.p.x - n.p.x, next.p.z - n.p.z); this.aim.copy(next.p); n = next; } return this.aim;
  }
  private pose(r: Runner, h: Hero): void {
    const c = h.character, ride = this.phase === 'escape' && r.human && r.state === 'home', bye = !r.human && r.state === 'home';
    c.pose = ride || (bye && r.motor.state === 'off') ? 'Fishing_Struggling' : r.state === 'fly' || r.state === 'barrel' ? 'Jump_Idle' : (r.state === 'home' || r.brain?.mood === 'cheer') && r.motor.grounded ? 'Cheering' : null;
    c.ghost = r.state === 'run' && r.fighter.invuln > 0.05 && r.shield <= 0;
    // A rival right in front of the lens would hide the way.
    let lens = 99; if (this.phase === 'race') for (const p of this.people) if (p !== r) { const e = this.heroes[p.i].camera!.camera.position, m = r.motor.pos; lens = Math.min(lens, Math.hypot(e.x - m.x, e.y - m.y - 1.1, e.z - m.z)); }
    if (lens < 5) c.ghost = true; if (!this.bye.some((b) => b.r === r)) c.visible = r.state !== 'out' && lens > 2.9; if (r.state === 'fly') c.root.rotation.x = 0;
    if (r.jet > 0 && r.intent.jumpHeld && r.motor.vel.y > 1) this.ctx.fx.burst('smoke_puff', r.motor.pos, { count: 1, scale: 0.6 });
  }
  private spin(): void {
    const t = this.rock; for (const g of this.gems) if (g.o.visible) { g.o.children[0].rotation.y = t * 1.7; g.o.children[1].rotation.set(t * 1.1, t * 0.7, 0); g.o.children[0].position.y = Math.sin(t * 2.1 + g.i) * 0.14; }
    for (const b of this.boxes) { const p = this.race.powers[b.i]; b.o.visible = p.gone <= this.race.time && p.p.y > this.race.lava; if (b.o.visible) { b.o.children[0].rotation.y = t * 1.9; b.o.children[1].rotation.y = -t * 1.2; b.o.children[1].scale.setScalar(1 + Math.sin(t * 4) * 0.05); } }
  }
  private lamp(dt: number, eye: THREE.Vector3): void {
    // The lights jump to the torches nearest to where the eye looks, fading in and out.
    const h = this.phase === 'fly' || this.phase === 'escape' ? eye : this.people[0].motor.pos; let a: THREE.Vector3 | null = null, b: THREE.Vector3 | null = null, da = 380, db = 380;
    for (const q of this.tower.sections) { if (q.y1 < h.y - 16 || q.y0 > h.y + 16) continue; for (const p of q.b.torches) { const d = p.distanceToSquared(h); if (d < da) { b = a; db = da; a = p; da = d; } else if (d < db) { b = p; db = d; } } }
    [a, b].forEach((p, i) => { const l = this.lamps[i], same = !!p && l.position.distanceToSquared(p) < 0.6, on = same ? 30 + Math.sin(this.rock * 11 + i * 2) * 3 + Math.sin(this.rock * 17.3) * 2 : 0; l.intensity = damp(l.intensity, on, 9, dt); if (!same && p && l.intensity < 1) l.position.copy(p); });
    for (const g of this.lit) if (g.glow) { const q = this.tower.section(g.section); g.glow.power = q && !q.fall && q.y1 > this.race.lava ? 1.5 : 0; }
  }
  private show(): void {
    const { race } = this, H = this.variant === 'endless' ? Math.max(90, race.runners.reduce((m, r) => Math.max(m, r.highest), 0) + 30) : this.tower.height, base = this.variant === 'endless' ? Math.max(-11, H - 130) : -11, f = (y: number): number => clamp((y - base) / (H - base));
    if (this.phase !== 'escape') this.timer?.set(Math.max(0, (race.running ? race.time - this.startAt : 0) * 1000));
    this.people.forEach((p, k) => {
      const h = this.hud[k], cam = this.heroes[p.i].camera!.camera; h.hearts.set(p.hearts); h.place.set(p.place); h.coins.set(p.coins); h.gems?.set(race.crystals.reduce((n, c) => n + (c.got ? 1 : 0), 0));
      let crowd = false; // an arrow over one's own head, only while somebody is close enough to be mixed up with
      this.marks.length = h.plates.length; h.plates.forEach(({ r, w }, i) => {
        if (r.active && r.motor.pos.distanceToSquared(p.motor.pos) < 64) crowd = true;
        this.marks[i] = f(r.state === 'home' ? H : r.motor.pos.y); const at = this.heroes[r.i].character.root.position; _v.set(at.x, at.y + 3, at.z); const d = _v.distanceTo(cam.position); _v.project(cam); w.at(_v.x, _v.y, d < 34 && _v.z < 1 && r.active && this.phase === 'race' && this.heroes[r.i].character.visible, clamp(11 / d, 0.45, 1));
      });
      const own = this.heroes[p.i].character; _v.copy(own.root.position); _v.y += 2.9; _v.project(cam); h.me.at(_v.x, _v.y, crowd && p.active && this.phase === 'race' && own.visible && _v.z < 1);
      this.guide(p, h, cam);
      h.gauge.set({ you: f(p.motor.pos.y), lava: f(race.lava), rivals: this.marks, gap: p.motor.pos.y - race.lava });
      this.power(p, h, 'boots', p.boots / 10); this.power(p, h, 'magnet', p.magnet / 14); this.power(p, h, 'shield', p.shield / 14); this.power(p, h, 'jetpack', p.jet / 3); this.power(p, h, 'ice', race.frozen / 7);
      const hint = this.hints[k]; this.ctx.ui.prompt(this.t < hint.until && this.phase !== 'over' ? hint.text : null, k as 0 | 1);
    });
  }
  private readonly marks: number[] = [];
  /** Somebody who gets no further for a while sees a flag over the next step. */
  private guide(p: Runner, h: Hud, cam: THREE.Camera): void {
    const now = this.race.time, playing = this.phase === 'race' && p.state === 'run'; if (!playing || p.best < h.best - 0.01 || p.highest > h.top + 1) { h.best = p.best; h.top = p.highest; h.lost = now; }
    let to: NavNode | null = null; if (playing && now - h.lost > LOST) for (const l of p.node.links) if (l.brave < 0.5 && (!to || l.to.left < to.left)) to = l.to;
    if (!to) { h.way.hide(); return; } topOf(to, now, _v); _v.y += 1.1; _v.project(cam); h.way.at(_v.x, _v.y, _v.z > 1);
  }
  private power(p: Runner, h: Hud, kind: PowerKind, v: number): void { let w = h.rings.get(kind); if (v <= 0) { if (w) { w.remove(); h.rings.delete(kind); } return; } if (!w) { w = this.ctx.ui.hud.ring({ view: p.i as 0 | 1, icon: POWER[kind].icon, tone: POWER[kind].tone }); h.rings.set(kind, w); } w.set(Math.min(0.99, v)); }
  private sound(dt: number): void {
    if (!this.loops.length) return; let gap = 99; for (const p of this.people) if (p.active) gap = Math.min(gap, p.motor.pos.y - this.race.lava); const near = clamp(1 - gap / 26);
    this.loops[0].volume(this.phase === 'escape' ? 0.7 : near * near); this.loops[1].volume(this.phase === 'escape' ? 0.9 : this.race.surge > 0 ? 0.75 : near * near * 0.35); this.ctx.engine.post.heat = damp(this.ctx.engine.post.heat, this.race.frozen > 0 ? 0 : clamp(1.15 - gap / 12), 3, dt);
  }

  earned(): number { return this.people.reduce((n, p) => n + p.coins, 0); }
  debugState(): Record<string, unknown> {
    const { race } = this; return { phase: this.phase, t: +race.time.toFixed(1), lava: +race.lava.toFixed(1), height: this.tower.height, frozen: +race.frozen.toFixed(1), crystals: race.crystals.map((c) => ({ got: c.got, p: c.p.toArray() })), eye: this.eyes[0]?.toArray().map((v) => +v.toFixed(1)),
      runners: race.runners.map((r) => ({ name: r.name, human: r.human, rank: r.rank, state: r.state, motor: r.motor.state, p: r.motor.pos.toArray().map((v) => +v.toFixed(2)), chunk: `${r.node.chunk}:${this.tower.section(r.node.chunk)?.def.id ?? 'top'}`, node: `${this.tower.section(r.node.chunk)?.b.nodes.indexOf(r.node)}`, left: +r.node.left.toFixed(1), hearts: r.hearts, coins: r.coins, place: r.place, burns: r.burns, falls: r.falls, home: +r.finishedAt.toFixed(1) })) };
  }
  dispose(): void { this.magnus?.dispose(); for (const l of this.loops) l.stop(0.2); this.loops = []; this.ctx.engine.post.heat = 0; for (const h of this.heroes) h.dispose(); this.ctx.ui.prompt(null, 0); this.ctx.ui.prompt(null, 1); }
}
export const create = (): GameMode => new TowerMode();
