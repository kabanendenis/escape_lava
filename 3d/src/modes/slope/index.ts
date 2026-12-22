// Склон: six hoverboards, one volcano, and an avalanche of lava that does not wait. `Sim` runs the race, everything here
// shows it, sounds it and turns thumbs into wishes.
import * as THREE from 'three';
import type { Ctx, GameMode, ModeResult, ModeSetup, SkillLevel } from '../../core/types';
import { clamp, damp, Rng, smooth } from '../../core/math';
import { clock, getLang, num } from '../../core/i18n';
import { BOARDS, DECORATIONS, boardById } from '../../core/catalog';
import { botCast, rankName } from '../../game/bots';
import type { Emitter, Lava, Trail } from '../../fx/fx';
import type { LoopHandle } from '../../core/audio';
import { AROUND, SURF, Spot, Track, lipR } from './track';
import { COURSES, courseTrack, endlessDef } from './tracks';
import { Sim, type Ev, type Rider, type RiderInit } from './sim';
import { Ribbon, ZONES, ribbonMaterials, type RibbonMaterials } from './ribbon';
import { Scatter } from './scatter';
import { Stage, type Eye } from './stage';
import { Wave, nearness } from './wave';
import { Chase } from './chase';
import { Rush } from './rush';
import { Figure } from './figure';
import { COLORS, Dash } from './dash';
import { seaMaterial } from './molten';
import { s, type Key } from './strings';

type Phase = 'wait' | 'intro' | 'race' | 'over';
interface Seat { me: Rider; chase: Chase; rush: Rush; dash: Dash; view: 0 | 1; seen: Eye }
interface Tail { trail: Trail; jet: Emitter; spray: number }
const q = new Spot(), v = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), INTRO = 3;
const PRIZE = [70, 45, 30, 20, 15, 10], BLUE = new THREE.Color('#39c8ff'), HOT = new THREE.Color('#ff8a1e');

class Slope implements GameMode {
  readonly id = 'slope' as const;
  private ctx!: Ctx; private setup!: ModeSetup; private sim!: Sim; private track!: Track; private ribbon!: Ribbon; private mats!: RibbonMaterials; private scatter!: Scatter; private stage!: Stage; private wave!: Wave; private figures: Figure[] = []; private seats: Seat[] = []; private tails: Tail[] = [];
  private phase: Phase = 'wait'; private t = 0; private n = 1; private endless = false; private level: SkillLevel = 2; private after = 0; private sent = false; private bestSpeed = 0; private warned = 0;
  private ocean: Lava | null = null; private sea: THREE.Mesh | null = null; private clouds: THREE.Mesh | null = null; private lamp!: THREE.PointLight; private orbs!: THREE.MeshBasicMaterial; private loops: { wind: LoopHandle; board: LoopHandle; rumble: LoopHandle } | null = null; private eyes: Eye[] = []; private seaLevel = 0;

  async init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void> {
    this.ctx = ctx; this.setup = setup; this.endless = setup.variant === 'endless'; this.n = clamp(Math.round(Number(setup.track ?? setup.level ?? 1)) || 1, 1, 3); this.level = clamp(Math.round(Number(setup.difficulty ?? 2)), 1, 5) as SkillLevel;
    await Promise.all([ctx.assets.load(['nature', 'holiday'], (p) => progress(p * 0.6)), document.fonts.load('100px "Dela Gothic One"', 'АBя').catch(() => [])]);
    const seed = Number(setup.seed ?? Math.floor(Math.random() * 1e6)) || 1, people = setup.players === 2 ? 2 : 1, bots = clamp(Math.round(Number(setup.bots ?? 6 - people)), 0, 6 - people), track = (this.track = this.endless ? new Track(endlessDef(seed)) : courseTrack(this.n)); progress(0.66); await tick();
    this.sky(); this.mats = ribbonMaterials(); this.ribbon = new Ribbon(track, this.mats, this.endless ? 30 : undefined); ctx.scene.add(this.ribbon.group); progress(0.8); await tick();
    const zones = new Set<number>(); for (const p of track.paths) for (let i = 0; i < p.n; i += 16) { zones.add(Math.floor(p.zone[i])); zones.add(Math.ceil(p.zone[i])); }
    this.orbs = new THREE.MeshBasicMaterial({ color: 0xffffff }); this.scatter = new Scatter(track, ctx.assets, ctx.quality.detail * (people > 1 ? 0.45 : 1), zones, this.endless ? 24 : 36, this.orbs); ctx.scene.add(this.scatter.group); progress(0.86); await tick();
    this.stage = new Stage(ctx, track, this.mats, { start: s('start'), finish: s('finish') }); this.wave = new Wave(ctx, track); this.lamp = new THREE.PointLight(0xffc070, 0, 34, 1.5); ctx.scene.add(this.lamp);

    // --- who rides
    const save = ctx.save.data, rng = new Rng(seed + 31), crew: RiderInit[] = [{ name: save.name, skin: save.equipped.skin, board: save.equipped.board, human: true, level: this.level, view: 0 }];
    if (people === 2) { const other = ['hero_mage', 'hero_ranger', 'hero_barbarian'].find((x) => x !== save.equipped.skin)!; crew.push({ name: s('player2'), skin: other, board: save.equipped.board === 'board_wave' ? 'board_ember' : 'board_wave', human: true, level: this.level, view: 1 }); }
    const cast = botCast(rng, bots, this.level, getLang(), crew.map((c) => c.skin)); cast.forEach((b, i) => crew.push({ name: b.name, skin: b.skin, board: rng.pick(BOARDS.slice(0, 2 + this.level > 6 ? 6 : 2 + this.level)).id, human: false, level: Math.max(1, i >= 3 ? this.level - 1 : this.level) as SkillLevel }));
    // people start in the second row, in the middle: something to chase from the first second
    const row = [...crew.filter((c) => !c.human).slice(0, 3), ...crew.filter((c) => c.human), ...crew.filter((c) => !c.human).slice(3)];
    this.sim = new Sim({ track, riders: row, seed, endless: this.endless }); const e = save.equipped, worn = [e.hat, e.garland, e.trail, e.aura].filter((x): x is string => !!x);
    for (const r of this.sim.riders) {
      this.figures.push(r.human ? new Figure(ctx, r, r.init.view === 0 ? worn : [], save.armour) : new Figure(ctx, r, rng.chance(0.55 + this.level * 0.07) ? [rng.pick(DECORATIONS.filter((d) => d.slot === 'hat')).id] : [], Math.max(0, this.level - 2))); const glow = boardById(r.init.board).glow;
      this.tails.push({ trail: ctx.fx.trail({ color: glow, glow: 1.6, life: 0.42 }), jet: ctx.fx.emitter('board_jet', { color: glow, rate: 0.8 }), spray: 0 }); this.tails[r.id].jet.active = false;
    }
    const from = Number(setup.from ?? 0); if (from) { this.sim.ava += from; for (const r of this.sim.riders) r.s += from; } // for checks: start further down
    if (setup.auto) for (const r of this.sim.riders) r.auto = true; // for checks: a bot of the chosen rank takes the seat
    progress(0.92); await tick();
    const humans = this.sim.riders.filter((r) => r.human), two = humans.length > 1; ctx.input.wantLock = false;
    humans.forEach((me) => { const view = me.init.view ?? 0, chase = new Chase(track, two); chase.camera.layers.enable(view + 1); chase.snap(me, 2.5); this.seats[view] = { me, chase, view, rush: new Rush(ctx.scene, track, view + 1), seen: { path: 0, s: 0 }, dash: undefined as unknown as Dash }; });
    ctx.engine.setViews(this.seats.map((x) => x.chase.camera)); ctx.ui.hud.layout(ctx.engine.views); const teach = !save.flags.slopeTaught;
    for (const x of this.seats) x.dash = new Dash(ctx, this.sim, x.me, x.view, two, ctx.input.player(x.view), teach); ctx.ui.hud.show(false); ctx.ui.touch.setIcon('attack', 'gift'); ctx.ui.touch.setIcon('use', 'gift'); this.eyes = this.seats.map((x) => x.seen);
    this.look(0, 1); progress(1);
  }

  private sky(): void {
    const { fx, scene } = this.ctx, m = this.track.main, f = Math.min(m.n - 1, Math.round(this.track.finish)) * 3, head = Math.atan2(m.T[f], m.T[f + 2]), foot = m.P[f + 1], theme = this.endless ? 'endless' : COURSES[this.n - 1].theme, plane6 = (mat: THREE.Material): THREE.Mesh => { const o = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000).rotateX(-Math.PI / 2), mat); o.frustumCulled = false; o.renderOrder = -8; scene.add(o); return o; };
    const [top, low, k] = FILL[theme]; scene.add(new THREE.HemisphereLight(top, low, k)); // the slope is ridden against the light: its shadows need air
    if (theme === 'ash') { fx.environment('sunset', { sunAzimuth: head + 0.5, volcanoAzimuth: head + Math.PI + 0.3, fog: 0.62, weather: 'embers', weatherAmount: 0.7 }); this.ocean = fx.createLava({ shape: 'ocean', level: this.track.floorAt(0), open: 0.45, light: false }); this.sea = plane6(seaMaterial('water', '#0c5f86', '#2fb6c2')); this.seaLevel = foot - 2.2; this.sea.visible = false; }
    else if (theme === 'ice') { fx.environment('night', { sunAzimuth: head + 0.7, volcanoAzimuth: Math.PI + 0.2, fog: 0.62, snow: 0.85, weather: 'snow', weatherAmount: 0.75 }); this.clouds = plane6(seaMaterial('cloud', '#132a4a', '#6f97cc')); }
    else if (theme === 'mine') { fx.environment('islandDay', { sunAzimuth: 0.9, volcanoAzimuth: Math.PI + 0.35, fog: 0.75, weather: 'dust', weatherAmount: 0.8 }); this.clouds = plane6(seaMaterial('cloud', '#b8763f', '#ffd9a0')); }
    else { fx.environment('volcano', { volcanoAzimuth: Math.PI + 0.1, sunAzimuth: 0.6, fog: 0.55, weather: 'embers', weatherAmount: 0.8 }); this.ocean = fx.createLava({ shape: 'ocean', level: this.track.floorAt(0), open: 0.5, light: false }); }
  }

  start(): void {
    this.phase = 'intro'; this.t = this.ctx.again ? INTRO - 0.8 : 0; const { audio, ui } = this.ctx; audio.music('race'); this.loops = { wind: audio.loop('wind_loop', { volume: 0 }), board: audio.loop('board_loop', { volume: 0 }), rumble: audio.loop('rumble_loop', { volume: 0 }) };
    ui.banner(this.endless ? s('endless') : s(`t${this.n}` as Key), { sub: this.endless ? s('subE') : s(`sub${this.n}` as Key), tone: this.n === 2 && !this.endless ? 'ice' : this.n === 3 ? 'gold' : 'lava', seconds: this.ctx.again ? 0.6 : INTRO - 0.7 }); audio.sfx('giant_roar', { volume: 0.5 });
  }

  fixedUpdate(dt: number): void {
    const { sim } = this; this.t += dt;
    if (this.phase === 'wait') return;
    if (this.phase === 'intro') { let skip = false; for (const x of this.seats) if (this.ctx.input.player(x.view).pressed('jump')) skip = true; if (this.t < INTRO && !(skip && this.t > 0.4)) return; this.phase = 'race'; this.ctx.ui.hud.show(true); void this.ctx.ui.countdown(s('go')); }
    for (const x of this.seats) { const p = this.ctx.input.player(x.view), c = x.me.ctl; if (x.me.done || x.me.auto) continue; c.steer = p.move.x; c.tuck = p.move.y > 0.5; c.brake = p.move.y < -0.5; c.jump = p.held('jump'); c.press = p.pressed('jump'); c.drift = p.held('dash') || p.held('block'); c.back = p.move.y < -0.4; const use = p.pressed('use'), item = p.pressed('item'), hit = p.pressed('attack'); c.use = use || item || hit; }
    sim.step(dt); for (let i = 0; i < sim.evN; i++) this.event(sim.ev[i]);
    if (this.phase === 'race') { let left = 0; for (const x of this.seats) if (!x.me.done && x.me.mode !== 'out') left++; if (!left) { this.phase = 'over'; this.after = 0; } }
    else if ((this.after += dt) > (this.endless ? 2.4 : 4.2) && !this.sent) { this.sent = true; this.ctx.finish(this.result()); }
  }

  // ---------------------------------------------------------------------------------------------- what is seen and heard
  private seat(id: number): Seat | null { for (const x of this.seats) if (x.me.id === id) return x; return null; }
  private event(e: Ev): void {
    const { fx, audio, engine, ui } = this.ctx, x = e.r >= 0 ? this.seat(e.r) : null, r = e.r >= 0 ? this.sim.riders[e.r] : null, fig = e.r >= 0 ? this.figures[e.r] : null; v.set(e.x, e.y, e.z); const at = x ? undefined : { at: v }, vol = x ? 1 : 0.55, sound = (n: Parameters<typeof audio.sfx>[0], volume = 1, pitch = 1): void => audio.sfx(n, { volume: volume * vol, pitch, ...at });
    const snow = r && (r.q.surf === SURF.snow || r.q.surf === SURF.ice), dust = snow ? 'snow_puff' as const : 'dust' as const; let near = !!x; if (!near) for (const y of this.seats) if (y.chase.camera.position.distanceToSquared(v) < 3600) near = true;
    switch (e.name) {
      case 'go': sound('go', 0.8); for (const f of this.figures) fx.burst('dust', f.at, { count: 8, scale: 1.4 }); engine.shake(0.35, 0.5); break;
      case 'start': if (x) { x.dash.shout(s(e.k === 2 ? 'perfect' : 'good')); sound('board_boost'); x.chase.bump(1); } break;
      case 'hop': sound('jump', 0.8); if (near) fx.burst(dust, v, { count: 5 }); break;
      case 'ramp': sound('pad', 0.9); sound('whoosh', 0.7, 0.8); if (near) fx.burst('dash', v, { count: 10, color: '#ffc23a' }); if (x) x.chase.bump(0.8); break;
      case 'air': if (e.k > 4) sound('whoosh', 0.6); break;
      case 'land': if (e.k > 5) { sound('board_land', clamp(e.k / 16, 0.3, 1)); if (near) fx.burst(snow ? 'snow_puff' : 'land', v, { count: Math.round(clamp(e.k, 6, 16)) }); fig?.bump(-e.k * 0.05); if (x) { x.chase.bump(e.k / 16); if (e.k > 13) engine.shake(0.3, 0.25); } } break;
      case 'clean': { sound('board_land', 0.8); sound('board_boost'); if (near) { fx.burst('ko_stars', v, { count: 6 }); fx.ring(v, { to: 4, life: 0.3, color: '#ffc23a' }); } if (x) { x.dash.shout(e.k > 1 ? s('combo', { n: e.k }) : s(this.lastTrick[e.r] ?? 'grab')); x.chase.bump(1); engine.shake(0.25, 0.25); if (e.k > 2) audio.sfx('crowd_cheer', { volume: 0.7 }); } break; }
      case 'crash': sound('hurt', 0.8); if (e.k !== 1) sound('giggle', 0.8); if (near) fx.burst(snow ? 'snow_puff' : 'land', v, { count: 16, scale: 1.3 }); if (x) { engine.shake(0.55, 0.4); if (e.k !== 1) x.dash.shout(s('oops')); } break;
      case 'trick': sound('double_jump', 0.8, 1 + e.k * 0.08); this.lastTrick[e.r] = r!.trick ?? 'grab'; if (x) x.dash.shout(s(r!.trick ?? 'grab'), 0.34); break;
      case 'boost': case 'pad': sound('board_boost', e.name === 'pad' ? 0.9 : 0.8, e.k === 2 ? 1.1 : 1); if (near) fx.burst('dash', v, { count: 12, color: e.k === 2 ? '#ff8a1e' : '#6fe3ff' }); if (x) { x.chase.bump(0.7); if (!this.ctx.save.data.settings.calm) engine.post.pulse({ chroma: 0.35 }, 0.35); } break;
      case 'spark': sound('checkpoint', 0.4, e.k === 2 ? 1.5 : 1.15); if (near) fx.burst('spark', this.tail(e.r), { count: 14, color: e.k === 2 ? HOT : BLUE }); break;
      case 'wall': sound('hit', 0.6); if (near) fx.burst('spark', v, { count: 12 }); if (x) engine.shake(0.3, 0.2); break;
      case 'bump': sound('hit', 0.7); if (near) fx.burst('hit', w.copy(v).addScaledVector(up, 1), { scale: 0.7 }); if (x || this.seat(e.k)) engine.shake(0.3, 0.2); break;
      case 'box': sound('item_pickup'); if (near) { fx.burst('confetti', v, { count: 26 }); fx.burst('magic', v, { count: 8, color: '#ffd23d' }); } break;
      case 'coin': sound('coin', 0.8); fx.burst('coin', v, { count: 4 }); break;
      case 'use': sound('item_use'); if (r!.item === 'giant' || r!.giant > 5.4) { sound('giant_roar', 0.5, 1.4); if (near) fx.burst('explosion', w.copy(v).addScaledVector(up, 1.2), { scale: 0.5 }); } else if (r!.shield > 8.9) sound('shield'); else if (r!.fire > 0.9) sound('dragon_fire', 0.7); if (x) x.chase.bump(0.4); break;
      case 'hit': sound('hit_heavy'); sound('hurt', 0.7); if (near) { fx.burst('hit_heavy', w.copy(v).addScaledVector(up, 1.2)); fx.burst('ko_stars', w); } if (x) { engine.shake(0.7, 0.45); engine.hitStop(0.05); } if (e.k >= 0 && this.seat(e.k)) { engine.hitStop(0.04); if (e.k !== e.r) this.seat(e.k)!.dash.shout(s('slap'), 0.4); } fig?.char.flash(); break;
      case 'slap': if (x) x.dash.shout(s('slapped'), 0.4); break;
      case 'dodge': if (x) { x.dash.shout(s('dodge')); sound('whoosh'); } break;
      case 'shieldpop': sound('shield', 1, 1.4); sound('break_block', 0.6); if (near) fx.burst('crystal', w.copy(v).addScaledVector(up, 1.2), { color: '#6fe3ff' }); break;
      case 'flock': sound('giggle'); if (x) x.dash.shout(s('hen'), 0.4); break;
      case 'crate': { const o = e.k >= 0 ? this.track.obstacles[e.k] : null; sound('break_block'); if (near) { if (!o || o.kind === 'snowman') { fx.burst('snow_puff', v, { count: 24, scale: 1.8 }); fx.burst('ice', v, { count: 8 }); } else fx.burst('block_break', w.copy(v).addScaledVector(up, 1), { color: o.kind === 'crate' ? '#a8713f' : '#6b605c', scale: 1.4 }); } if (x) engine.shake(0.35, 0.25); break; }
      case 'geyser': sound('explosion', 0.6); if (near) fx.burst('lava_splash', v, { scale: 1.4 }); break;
      case 'plank': sound('crumble'); for (const y of this.seats) if (Math.abs(y.me.prog - r!.prog) < 90) y.dash.shout(s('bridge'), 0.42); break;
      case 'lost': sound('hurt'); if (x) x.dash.shout(s('lost')); break;
      case 'back': sound('portal', 0.5, 1.4); if (near) fx.burst('portal', w.copy(v), { color: '#ffb03a' }); break;
      case 'swallow': sound('splash_lava'); if (near) fx.burst('lava_splash', v, { scale: 2 }); if (x) { engine.shake(1, 0.7); engine.post.pulse({ flash: 0.35, vignette: 0.6, color: '#ff5a14' }, 0.7); if (!this.endless) x.dash.shout(s('swallowed')); } break;
      case 'spit': sound('explosion', 0.8); if (near) { fx.burst('explosion', v, { scale: 0.8 }); fx.burst('lava_splash', v, { scale: 1.8 }); } if (x) { engine.shake(0.7, 0.5); x.dash.shout(s('spat')); } break;
      case 'overtake': if (x && e.k <= 3 && this.sim.t > 6) sound('checkpoint', 0.45, 1.3 - e.k * 0.1); break;
      case 'slip': if (x) { sound('whoosh', 0.7); x.dash.shout(s('wake'), 0.2); } break;
      case 'finish': if (near) { fx.burst('confetti', w.copy(v).addScaledVector(up, 3), { count: 60, scale: 1.4 }); } if (x) { const k = e.k; audio.sfx(k <= 3 ? 'win' : 'go'); audio.sfx('crowd_cheer'); ui.banner(k <= 3 ? s(`place${k}` as Key) : s('placeN', { n: k }), { tone: k === 1 ? 'gold' : 'lava', seconds: 3 }); this.fireworks = 5; } break;
      case 'out': sound('lose'); break;
      default: break;
    }
  }
  private lastTrick: Record<number, Key | undefined> = {}; private fireworks = 0; private fwT = 0;
  private tail(id: number): THREE.Vector3 { const f = this.figures[id], r = this.sim.riders[id]; return r.drift > 0 ? f.tailR : f.tailL; }

  update(dt: number, alpha: number): void { this.look(dt, alpha); }
  private look(dt: number, alpha: number): void {
    const { sim, ctx } = this, { engine, fx } = ctx, calm = ctx.save.data.settings.calm, a = this.phase === 'race' || this.phase === 'over' ? alpha : 1; if (this.phase === 'intro' && dt) sim.ava = -46 + smooth(this.t / INTRO) * 6;
    for (const f of this.figures) { const r = f.r, x = this.seat(r.id); let d = 1e9; for (const y of this.seats) d = Math.min(d, y.chase.camera.position.distanceToSquared(f.rig.position)); f.update(dt, a, { back: x ? ctx.input.player(x.view).held('recenter') : false, happy: r.done || this.phase === 'intro' && r.id % 2 === 0, far: d > 3600 }); f.rig.visible = d > 8 || !!x; }
    // --- cameras
    let gap = 1e9, top = 0;
    for (const x of this.seats) {
      const { me, chase } = x, p = ctx.input.player(x.view), g = me.prog - sim.ava; gap = Math.min(gap, me.mode === 'lava' ? 0 : g); top = Math.max(top, me.v);
      chase.turn = this.phase === 'intro' ? (this.t < INTRO * 0.55 ? 2.5 + this.t * 0.18 : 0) : this.phase === 'wait' ? 2.5 : me.mode === 'lava' || me.mode === 'out' ? Math.PI : me.done ? 2.55 + Math.sin(this.t * 0.4) * 0.3 : p.held('recenter') ? Math.PI : 0;
      const lavaShake = nearness(g) ** 2 * 0.45; chase.update(me, dt, a, Math.max(engine.shakeAmount, calm ? 0 : lavaShake), calm); x.seen.path = me.path; x.seen.s = Math.max(0, me.s - 8); x.rush.update(dt, me.path, me.s, me.v, me.boostT > 0, calm); if (me.v * 3.6 > this.bestSpeed) this.bestSpeed = me.v * 3.6;
      if (g < 13 && me.mode === 'ride' && this.warned <= 0 && sim.t > 6 && !this.endless) { x.dash.shout(s('lastS'), 0.42); this.warned = 9; }
    }
    this.warned -= dt;
    // --- the world around them
    const two = this.eyes.length > 1; this.ribbon.begin(); for (const e of this.eyes) { const pr = this.track.progress(e.path, e.s); this.ribbon.show(0, pr - 64, pr + (two ? 560 : this.endless ? 760 : 900)); for (const b of this.track.branches) if (pr > b.s0 - 700 && pr < b.s1 + 60) { const o = pr < b.s0 ? pr - b.s0 : ((pr - b.s0) / (b.s1 - b.s0)) * b.path.len; this.ribbon.show(b.path.index, o - 64, o + 700); } } this.ribbon.end();
    this.scatter.update(this.eyes); this.stage.update(dt, sim, this.eyes, this.figures); this.wave.update(dt, sim.ava, clamp(nearness(gap) * 1.2 + (this.phase === 'intro' ? 0.5 : 0)), this.phase !== 'wait');
    const lead = this.seats[0], me = lead.me, m = this.track.main, i = Math.min(m.n - 1, Math.max(0, Math.round(me.prog))), zone = m.zone[i], floor = this.track.floorAt(me.prog), cp = lead.chase.camera.position;
    if (this.ocean) { const wet = this.sea !== null && zone > 0.6; this.ocean.setLevel(floor, 0); this.ocean.mesh.visible = !wet; if (this.sea) { this.sea.visible = wet; this.sea.position.set(cp.x, this.seaLevel, cp.z); } } if (this.clouds) this.clouds.position.set(cp.x, floor - 8, cp.z);
    const pa = this.track.paths[me.path], cave = pa.around[me.q.i] === AROUND.cave || pa.ar[me.q.i] > 1.9; this.lamp.intensity = damp(this.lamp.intensity, cave ? (zone > 2.6 && zone < 4.4 ? 90 : 260) : 0, 3, dt); this.lamp.color.setHex(ZONES[Math.round(pa.zone[me.q.i])].lamp); pa.at(me.s + 5, q); this.lamp.position.set(q.px + q.ux * 5.5, q.py + q.uy * 5.5, q.pz + q.uz * 5.5);
    fx.followShadow(w.copy(this.figures[me.id].at).addScaledVector(this.figures[me.id].fwd, 20), this.seats.length > 1 ? 60 : 44);
    this.tailsOut(dt); for (const x of this.seats) x.dash.update(dt, x.chase.camera, this.figures);
    if (this.fireworks > 0 && (this.fwT -= dt) < 0) { this.fwT = 0.35; this.fireworks -= 0.35; const x = this.seats[0], f = this.figures[x.me.id]; w.copy(f.at).addScaledVector(f.fwd, 26 + Math.random() * 20); w.x += (Math.random() - 0.5) * 40; w.z += (Math.random() - 0.5) * 40; w.y += 14 + Math.random() * 10; fx.burst('firework', w, { color: COLORS[Math.floor(Math.random() * 6)] }); ctx.audio.sfx('explosion', { volume: 0.25, pitch: 1.6 }); }
    if (this.loops) { const r = me.mode === 'ride' && this.phase !== 'intro', sp = clamp(top / 50); this.loops.wind.volume(r ? sp * sp * 1.5 : 0.1); this.loops.wind.pitch(0.8 + sp * 0.7); this.loops.board.volume(r && !me.air ? 0.25 + sp * 0.75 : 0.08); this.loops.board.pitch(0.7 + sp * 0.75 + (me.drift ? 0.12 : 0)); this.loops.rumble.volume(0.12 + clamp(nearness(gap)) * 1.3); }
  }
  /** Ribbons of light, jets and what the edge of the board throws up. */
  private tailsOut(dt: number): void {
    const { fx } = this.ctx; if (!dt) return;
    for (const f of this.figures) {
      const r = f.r, t = this.tails[r.id], x = this.seat(r.id), go = r.mode === 'ride' && r.stunT <= 0 && r.v > 17 && this.sim.running, boost = r.boostT > 0; if (go && (x || boost || r.drift || r.air)) { t.trail.life = boost ? 0.55 : 0.34; if (r.driftLv) t.trail.color.copy(r.driftLv === 2 ? HOT : BLUE).multiplyScalar(2.6); else t.trail.color.set(boardById(r.init.board).glow).multiplyScalar(boost ? 2.2 : 0.5); const e = boost || r.driftLv ? 0.2 : 0.38; w.lerpVectors(f.tailL, f.tailR, e); v.lerpVectors(f.tailL, f.tailR, 1 - e); t.trail.push(w, v); } else t.trail.clear();
      t.jet.active = go && boost; if (boost) { t.jet.position.lerpVectors(f.tailL, f.tailR, 0.5); t.jet.dir.copy(f.fwd).negate(); }
      if (!go || r.air) continue; const steer = Math.abs(r.ctl.steer) * 0.5 + (r.drift ? 1 : 0) + (r.slide * r.slide > 9 ? 0.4 : 0) + 0.12; if ((t.spray -= dt * steer * (r.v / 30) * (x ? 26 : 11)) > 0) continue; t.spray = 1;
      const surf = r.q.surf, p = this.tail(r.id); w.copy(f.fwd).multiplyScalar(-0.6).addScaledVector(up, 0.9); if (surf === SURF.metal || r.driftLv) fx.burst('spark', p, { count: 3, color: r.driftLv === 2 ? HOT : r.driftLv === 1 ? BLUE : undefined, dir: w }); if (surf === SURF.snow || surf === SURF.ice) fx.burst('snow_puff', p, { count: 2, scale: 0.9, dir: w }); else if (surf !== SURF.metal) fx.burst('dust', p, { count: 2, scale: 1.1, dir: w, color: DUST[surf] });
    }
  }

  // ------------------------------------------------------------------------------------------------------------ the end
  private result(): ModeResult {
    const { sim, setup } = this, best = this.seats.map((x) => x.me).sort((a, b) => (this.endless ? b.prog - a.prog : a.place - b.place))[0], two = this.seats.length > 1, base: ModeSetup = { ...setup, variant: this.endless ? 'endless' : 'race', track: this.n, level: this.endless ? undefined : this.n }, coins = this.seats.reduce((c, x) => c + x.me.coins, 0), kmh = s('kmh', { n: Math.round(this.bestSpeed) });
    const trick = best.bestTrick ? `×${best.bestTrick}` : s('noTrick');
    if (this.endless) { const far = Math.max(0, Math.round(best.prog - 27)); return { mode: 'slope', setup: base, won: far >= 1500, title: s('outT'), subtitle: s('outS', { m: num(far) }), coins: coins + Math.round(far / 25), rows: [{ label: s('dist'), value: `${num(far)} ${s('m')}` }, { label: s('time'), value: clock(best.time * 1000) }, { label: s('tricks'), value: trick }, { label: s('speed'), value: kmh }], record: { board: 'slope.endless', value: far, better: 'high', format: 'meters' } }; }
    const p = best.place, ms = Math.round(best.time * 1000), cuts = [best.splits[0], best.splits[1] - best.splits[0], best.time - best.splits[1]], k = cuts.indexOf(Math.min(...cuts)), prize = Math.round((PRIZE[p - 1] ?? 10) * (0.7 + this.level * 0.3));
    const rows = sim.order.slice(0, 3).map((r, i) => ({ label: `${i + 1}. ${r.init.name}`, value: clock(r.done ? r.time * 1000 : (sim.t + (this.track.finish - r.prog) / 34) * 1000) })); if (p > 3) rows.push({ label: `${p}. ${best.init.name}`, value: clock(ms) });
    rows.push({ label: s('best'), value: s('leg', { n: k + 1, t: clock(cuts[k] * 1000) }) }, { label: s('tricks'), value: trick }, { label: s('speed'), value: kmh });
    const last = this.n === 3, tougher = Math.min(5, this.level + 1) as SkillLevel, next: ModeResult['next'] = !last ? { label: s('next', { name: s(`t${this.n + 1}` as Key) }), mode: 'slope', setup: { ...base, track: this.n + 1, level: this.n + 1, seed: undefined } } : this.level < 5 ? { label: s('again', { rank: rankName(tougher) }), mode: 'slope', setup: { ...base, track: 1, level: 1, difficulty: tougher, seed: undefined } } : undefined;
    return { mode: 'slope', setup: base, won: p <= 3, title: p === 1 ? s('winT') : p <= 3 ? s('podT') : s('endT'), subtitle: two && p === 1 ? s('p2win', { name: best.init.name }) : `${p <= 3 ? s(`place${p}` as Key) : s('placeN', { n: p })} · ${s(`t${this.n}` as Key)}`, coins: coins + prize, stars: p === 1 ? 3 : p <= 3 ? 2 : 1, rows, record: { board: `slope.t${this.n}`, value: ms, better: 'low', format: 'time' }, next };
  }
  earned(): number { return this.seats.reduce((n, x) => n + x.me.coins, 0); }
  debugState(): Record<string, unknown> {
    const { sim } = this, r = this.seats[0].me, f = (x: number): number => +x.toFixed(1);
    return { phase: this.phase, t: f(sim.t), path: r.path, s: f(r.s), of: Math.round(this.track.finish), x: f(r.air ? r.X : r.x), v: f(r.v), air: r.air, mode: r.mode, stun: r.stun, trick: r.trick, drift: r.driftLv, boost: f(r.boostT), item: r.item, place: r.place, coins: r.coins, lava: f(r.prog - sim.ava), order: sim.order.map((o) => `${o.init.name}:${Math.round(o.prog)}${o.done ? '*' : ''}`).join(' '), wide: f(lipR(r.q)) };
  }
  dispose(): void {
    if (this.loops) for (const l of Object.values(this.loops)) l.stop(); if (this.phase !== 'wait' && this.sim.t > 30 && !this.ctx.save.data.flags.slopeTaught) { this.ctx.save.data.flags.slopeTaught = true; this.ctx.save.commit(); }
    for (const t of this.tails) t.jet.stop(); for (const f of this.figures) f.dispose(); for (const x of this.seats) x.rush.dispose(); this.wave.dispose(); this.stage.dispose(); this.scatter.dispose(); this.ribbon.dispose(); this.orbs.dispose(); for (const o of Object.values(this.mats) as THREE.MeshStandardMaterial[]) { o.map?.dispose(); o.normalMap?.dispose(); o.dispose(); }
  }
}
/** Light from everywhere: sky, ground, strength. */
const FILL: Record<string, [number, number, number]> = { ash: [0xffc9a8, 0xb0705c, 1.5], ice: [0x9fc4ff, 0x4a6f9c, 0.9], mine: [0xffe6c0, 0xb88a5c, 0.5], endless: [0xffd0b4, 0x8c5a58, 1.5] };
const DUST = ['#5f5552', '#e8f2ff', '#e8f2ff', '#a07a50', '#f0d8a4', '#c49a70', '#9aa4b0'];
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
export const create = (): GameMode => new Slope();
