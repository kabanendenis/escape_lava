// «Арена»: quick fights, duels for two, and the championship. This file is the running order: board → walk round the
// arena → wheel → 3-2-1 → fight → flight of the last one → next round … → podium.
//   ?mode=arena&arena=ring|ship|frost|gears&allies=1&enemies=2&difficulty=3&players=1&seed=1&rules=0
//   ?mode=arena&variant=cup&cup=1        ?mode=arena&variant=duel&players=2&versus=1
//   &auto=1                              a bot holds the player's buttons (screenshots)
//   ?mode=arena&sim=1&la=3&lb=1          bots on both sides, round after round (tuning; use __game.ff)
import * as THREE from 'three';
import type { Ctx, GameMode, MoveIntent, ModeSetup, SkillLevel } from '../../core/types';
import { readIntent } from '../../core/input';
import { clamp, Rng } from '../../core/math';
import { getLang, num } from '../../core/i18n';
import { tr } from '../../core/catalog';
import { shieldModel, weaponModel } from '../../game/armoury';
import { shieldFor, weaponFor } from '../../game/loadout';
import { Character } from '../../game/character';
import { ARENAS, type ArenaId } from './arenas/base';
import { CUP_COINS, CUP_TROPHY, cupArena, cupLevel, newCup, parseCup, report, rival, standing, TEAMS, type CupId, type CupState } from './cup';
import { Fight, packsOf, type Man } from './fight';
import { fxOf } from './glue';
import { cupBoard, trophyScreen, wheel } from './panel';
import { arenaArmour, arenaWeapon, armsOf, bots, RIVAL_ARMOUR, RIVAL_PLATES, STYLES, type Spec } from './roster';
import { pickRule, RULE_IDS, type RuleId } from './rules';
import { circle, glow, prism, stone } from './stone';
import { line, s, type Key } from './strings';
import { View } from './view';
import { keyCap, type KeyFor } from '../../ui/keys';

type Phase = 'board' | 'intro' | 'wheel' | 'count' | 'fight' | 'ko' | 'between' | 'end' | 'podium' | 'trophy' | 'done';
const LESSON = [['attack', 3, 'tHit'], ['dash', 1, 'tDash'], ['block', 1, 'tBlock']] as const;
let lastArena: ArenaId | null = null;
const GOAL = 3, FLAG = 'arena_cup', _v = new THREE.Vector3();
const level = (v: unknown, d: number): SkillLevel => clamp(Math.round(Number(v ?? d)) || d, 1, 5) as SkillLevel;
const count = (v: unknown, d: number, a: number, b: number): number => { const n = Math.round(Number(v ?? d)); return clamp(Number.isFinite(n) ? n : d, a, b); };

class ArenaMode implements GameMode {
  readonly id = 'arena' as const;
  private ctx!: Ctx; private setup!: ModeSetup; private fight!: Fight; private view!: View; private rng!: Rng; private cup: CupState | null = null; private versus = false; private crazy = false; private sim = false; private place: ArenaId = 'ring';
  private phase: Phase = 'board'; /* nothing moves on before start() */ private t = 0; private rule: RuleId = 'none'; private spin: ReturnType<typeof wheel> | null = null; private sayAt = -9; private time = 0; private closed = false; private humans: Man[] = []; private lens: number[] = [];
  private stage: THREE.Group | null = null; private third: Character | null = null; private readonly sparks: { stop(): void }[] = []; private fireAt = 0;

  async init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void> {
    this.ctx = ctx; this.setup = setup; const seed = Number(setup.seed ?? 0) || (Date.now() % 1e9) + 1; this.rng = new Rng(seed); this.sim = !!Number(setup.sim ?? 0);
    const players = setup.players === 2 ? 2 : 1, diff = level(setup.difficulty, 2), on = (v: unknown): boolean => v === true || v === 1 || v === '1' || v === 'true';
    if (setup.variant === 'cup') this.cup = this.loadCup(setup, players, seed);
    this.versus = !this.cup && players === 2 && (on(setup.versus) || setup.variant === 'duel'); this.crazy = !this.cup && !(setup.rules === false || String(setup.rules) === '0' || String(setup.rules) === 'false');
    const asked = String(setup.arena ?? '') as ArenaId; this.place = this.cup ? cupArena(this.cup) : ARENAS.includes(asked) ? asked : this.rng.pick(ARENAS);
    await ctx.assets.load(packsOf(this.place), (p) => progress(p * 0.7));
    this.fight = new Fight(ctx, { arena: this.place, teams: this.teams(players, diff), seed, crazy: this.crazy, auto: !!Number(setup.auto ?? 0) }); this.fight.build(); progress(0.9);
    this.humans = this.fight.men.filter((m) => m.spec.human !== undefined); this.view = new View(ctx, this.fight, GOAL); this.wire(); if (this.cup?.stage === 2) this.buildPodium();
    this.fight.startRound(this.forced() ?? 'none'); this.view.snap(); if (!this.sim) this.view.intro(); if (!this.sim) this.rehearse(); progress(1);
  }
  private unhide: (() => void) | null = null; private frames = 0;
  /** Everything that will ever be shown is drawn twice behind the loading screen, so that no shader is compiled during a fight. */
  private rehearse(): void {
    const { ctx } = this, was: [THREE.Object3D, boolean, boolean][] = []; ctx.scene.traverse((o) => { if (!o.visible) was.push([o, o.visible, o.frustumCulled]); });
    for (const [o] of was) o.traverse((x) => { if (x.frustumCulled && !was.some((w) => w[0] === x)) was.push([x, x.visible, true]); }); for (const [o] of was) { o.visible = true; o.frustumCulled = false; }
    ctx.fx.decal(_v.set(0, 0.05, 0), new THREE.Vector3(0, 1, 0), { size: 0.02 }); const trail = ctx.fx.trail({ life: 0.5 }); for (let i = 0; i < 4; i++) trail.push(new THREE.Vector3(i * 0.01, 0.1, 0), new THREE.Vector3(i * 0.01, 0.12, 0));
    this.unhide = () => { for (const [o, v, f] of was) { o.visible = v; o.frustumCulled = f; } trail.clear(); this.unhide = null; };
  }
  private forced(): RuleId | null { const r = String(this.setup.rule ?? '') as RuleId; return RULE_IDS.includes(r) ? r : null; }
  private loadCup(o: ModeSetup, players: 1 | 2, seed: number): CupState {
    const old = parseCup(this.ctx.save.data.flags[FLAG]), id = count(o.cup, 1, 1, 3) as CupId;
    if (old && old.cup === id && old.players === players && old.stage < 3 && !old.out && !o.fresh) return old;
    const c = newCup(id, seed, players, count(o.allies, 1, 0, 4 - players)); this.saveCup(c); return c;
  }
  private saveCup(c: CupState | null): void { this.ctx.save.flag(FLAG, c ? JSON.stringify(c) : ''); this.ctx.save.flush(); }

  private teams(players: 1 | 2, diff: SkillLevel): [Spec[], Spec[]] {
    const { save } = this.ctx, o = this.setup, lang = getLang(), e = save.data.equipped, rng = this.rng.fork(9);
    if (this.sim) { const la = level(o.la, 3), lb = level(o.lb, 3); return [bots(rng, count(o.na, 1, 1, 4), la, lang, RIVAL_ARMOUR[la], []), bots(rng, count(o.nb, 1, 1, 4), lb, lang, RIVAL_ARMOUR[lb], [])]; }
    const weapon = arenaWeapon(weaponFor(e.weapon)), armour = arenaArmour(shieldFor(save)), deco = [e.hat, e.garland, e.trail, e.aura].filter((x): x is string => !!x);
    const me = (i: 0 | 1): Spec => ({ name: i ? s('player2') : save.data.name, skin: i ? (e.skin === 'hero_barbarian' ? 'hero_knight' : 'hero_barbarian') : e.skin, level: 5, style: 'rusher', weapon, armour, plates: save.data.armour, human: i, decorations: i ? [] : deco });
    if (this.cup) {
      const c = this.cup, lv = cupLevel(c), foe = TEAMS[rival(c)], own = TEAMS[0], mate = Math.max(1, lv - 1) as SkillLevel, make = (m: (typeof foe.members)[number], l: SkillLevel, a: number): Spec => ({ name: tr(m.name), skin: m.skin, level: l, style: m.style, armour: a, plates: RIVAL_PLATES[l], decorations: m.wears ? [...m.wears] : [], ...armsOf(m.style, l) });
      const we = [me(0), ...(players === 2 ? [me(1)] : []), ...own.members.filter((m) => m.skin !== e.skin).slice(0, c.allies).map((m) => make(m, mate, RIVAL_ARMOUR[mate]))].slice(0, 4);
      // A big team is made of weaker fighters. In the bronze cup nobody is outnumbered: it is the first trophy.
      return [we, foe.members.slice(0, Math.min(4, we.length + (c.cup === 1 ? 0 : 1))).map((m, i) => make(m, (foe.members.length > we.length && i > 0 ? Math.max(1, lv - 1) : lv) as SkillLevel, RIVAL_ARMOUR[lv])).map((x, i) => (c.stage === 2 && i === 0 ? { ...x, weapon: arenaWeapon(weaponFor(CUP_TROPHY[c.cup])), shield: undefined } : x))]; // the last captain holds what you came for
    }
    const mates = count(o.allies, players === 2 || o.variant === 'duel' ? 0 : 1, 0, this.versus ? 3 : 4 - players), foes = count(o.enemies, this.versus ? 1 : 2, 1, 4), skins = [e.skin, 'hero_barbarian'], ours = bots(rng, mates, diff, lang, RIVAL_ARMOUR[diff], skins), theirs = bots(rng, this.versus ? foes - 1 : foes, diff, lang, RIVAL_ARMOUR[diff], [...skins, ...ours.map((x) => x.skin)]);
    const used = new Set(ours.map((x) => x.name)); for (const t of theirs) { for (let i = 0; i < 40 && used.has(t.name); i++) t.name = bots(rng, 1, diff, lang, 0, [])[0].name; used.add(t.name); }
    return this.versus ? [[me(0), ...ours], [me(1), ...theirs]] : [[me(0), ...(players === 2 ? [me(1)] : []), ...ours], theirs];
  }

  private wire(): void {
    const { fight, view, ctx } = this, c = fight.combat, man = (f: unknown): Man | null => fight.men.find((m) => m.f === f) ?? null;
    c.onHit = (t, h, blocked) => { const v = man(t); view.hit(v, h, blocked, h.damage * (blocked ? 0.12 : 1)); if (h.heavy) fight.arena.cheer(0.35); if (v?.bot && h.heavy && !blocked) this.talk(v, v.f.hp < 40 ? 'say_low' : 'say_hurt', 0.06); if (v && v.f.juggled >= 1 && h.by?.human) view.word(h.at, s('juggle')); };
    c.onParry = (by) => { if (by.human) { view.word(by.motor.pos, s('perfect')); fight.arena.cheer(0.7); } const b = man(by); if (b?.bot) this.talk(b, 'say_guard', 0.15); };
    c.onDodge = (by) => { if (by.human) view.word(by.motor.pos, s('dodge')); }; c.onClash = (a, b) => { if (a.human || b.human) { view.word(_v.copy(a.motor.pos).lerp(b.motor.pos, 0.5), s('clash')); ctx.engine.post.pulse({ flash: 0.12 }); } };
    c.onArmourBreak = (f) => { if (f.human) ctx.ui.toast(s('armourGone'), { icon: 'armor', tone: 'bad' }); else if (f.lastBy?.human) view.word(f.motor.pos, s('broke')); };
    fight.onSay = (b, key) => { const m = man(b.f); if (m) this.talk(m, key, 1); }; fight.onLava = (m) => { if (m.f.human) ctx.ui.toast(s('lavaHot'), { icon: 'lava', tone: 'bad' }); };
    fight.onKo = (m, by, cause) => {
      if (this.sim) return; if (by?.human) { ctx.ui.toast(`${cause === 'hit' ? s('ko') : s('koFar')} ${m.spec.name}`, { icon: 'skull', tone: 'good' }); ctx.engine.hitStop(0.07); } else if (m.f.human) { if (fight.men.some((x) => x.team === m.team && x.f.alive)) ctx.ui.toast(s('watch'), { icon: 'eye', tone: 'info' }); }
      const b = man(by); if (b?.bot) this.talk(b, 'say_ko', 0.35); else if (m.bot && cause !== 'hit') this.talk(m, 'say_fall', 0.4); ctx.audio.sfx('crowd_cheer', { at: m.hero.motor.pos, volume: this.place === 'ring' ? 0.9 : 0.35 });
    };
    fight.onRound = () => { this.lens.push(fight.arena.t); this.go('ko'); if (this.sim) return; const l = fight.lastKo; if (l) { view.fly(l); ctx.engine.slowmo(0.25, 1.5); ctx.engine.post.pulse({ flash: 0.25 }); } };
  }
  private talk(m: Man, key: Key, chance: number): void { if (this.sim || this.time - this.sayAt < 7 || !this.rng.chance(chance)) return; this.sayAt = this.time; this.ctx.ui.say(m.spec.name, line(m === this.fight.giant ? 'say_giant' : key, this.rng.next()), { portrait: m.spec.skin || 'basalt_guardian' }); }
  private go(p: Phase): void { this.phase = p; this.t = 0; }

  start(): void {
    this.ctx.audio.music(this.cup?.stage === 2 ? 'boss' : 'battle'); if (this.sim) { this.go('fight'); this.fight.running = true; return; }
    if (this.cup) { this.go('board'); this.ctx.input.enabled = false; void cupBoard(this.ctx.ui, this.cup, this.fight.setup.teams[1].length).then(() => { if (this.closed) return; this.ctx.input.enabled = true; this.ctx.input.flush(); this.present(); }); } else this.present();
  }
  private present(): void { this.go('intro'); if (this.ctx.again && !this.cup && lastArena === this.place) this.t = 2; lastArena = this.place; this.view.intro(); this.ctx.ui.banner(s(this.place).toUpperCase(), { sub: s(`${this.place}S` as Key), seconds: this.t > 0 ? 0.7 : 2.4, tone: this.place === 'frost' ? 'ice' : 'lava' }); }
  private countIn(): void {
    this.go('count'); this.view.play(); this.view.snap(); this.ctx.input.flush(); const { score, round } = this.fight, last = score[0] === GOAL - 1 && score[1] === GOAL - 1; this.ctx.ui.banner(last ? s('final') : s('round', { n: round }), { seconds: 0.9, tone: 'gold' }); void this.ctx.ui.countdown(s('fight'));
  }

  fixedUpdate(dt: number): void {
    this.t += dt; this.time += dt; const { fight } = this;
    if (this.phase !== 'podium' && this.phase !== 'trophy' && !(this.phase === 'done' && this.stage?.visible)) fight.step(dt, this.steer); else fight.arena.step(dt, false);
    const t = this.t; // read after the fight's step: a round that ends there starts a new phase
    switch (this.phase) {
      case 'intro': if (t > 2.9 || (t > 0.4 && this.skip())) this.countIn(); break;
      case 'wheel': if (t > 2.05 && t - dt <= 2.05) { this.spin?.reveal(); this.ctx.audio.sfx('bell'); } if (t > 3.5) { this.spin?.remove(); this.spin = null; this.countIn(); } break;
      case 'count': if (t > 2.25) { this.go('fight'); fight.running = true; this.ctx.audio.sfx('bell', { pitch: 0.8 }); const foes = fight.men.filter((m) => m.bot && m.f.alive && m.team > 0); if (foes.length) this.talk(this.rng.pick(foes), 'say_start', fight.rule === 'giant' ? 1 : 0.55); } break;
      case 'fight': this.prompts(); break;
      case 'ko': if (t > (this.sim ? 0.6 : 1.5)) this.afterRound(); break;
      case 'between': if (t > 1.5) this.nextRound(); break;
      case 'end': if (t > 3) this.over(); break;
      case 'podium': this.raise(dt); if (t > 7) this.trophy(); break;
      case 'done': if (this.stage?.visible) this.raise(dt); break;
    }
  }
  private readonly steer = (m: Man, out: MoveIntent): void => { readIntent(this.ctx.input.player(m.spec.human!), m.hero.camera!.yaw, out); };
  private skip(): boolean { for (const m of this.humans) { const p = this.ctx.input.player(m.spec.human!); if (p.pressed('attack') || p.pressed('jump')) return true; } return false; }
  private prompts(): void {
    for (const m of this.humans) {
      const v = m.spec.human!, p = this.ctx.input.player(v), held = this.fight.items.carried(m.f), near = !held && m.f.alive && this.fight.items.bombNear(m.f), key = (a: KeyFor): string => keyCap(p, v, this.humans.length === 2, a);
      this.ctx.ui.prompt(held ? s('throwIt', { k: key('use') }) : near ? s('use', { k: key('use') }) : m.f.alive ? this.lesson(v, key) : null, v);
    }
  }
  /** The first fight: hit, dash, block. Each line goes as soon as it has been done. */
  private readonly learn: [step: number, score: number, down: boolean][] = [[0, 0, false], [0, 0, false]];
  private lesson(v: 0 | 1, key: (a: KeyFor) => string): string | null {
    const l = this.learn[v], p = this.ctx.input.player(v), flags = this.ctx.save.data.flags; if (flags.arenaTaught || l[0] > 2 || this.setup.auto) return null; l[1] += 1 / 60;
    const [a, times, text] = LESSON[l[0]]; const down = p.held(a); if (down && !l[2]) l[1] += 100; l[2] = down; // a hundred per press, seconds in the rest
    if (l[1] >= times * 100 || l[1] % 100 > 12) { l[0]++; l[1] = 0; l[2] = true; if (l[0] > 2 && v === 0) { flags.arenaTaught = true; this.ctx.save.commit(); } return null; }
    return s(text, { k: key(a) });
  }

  private afterRound(): void {
    const [a, b] = this.fight.score; if (this.sim) { this.reshuffle(); this.fight.startRound(this.forced() ?? 'none'); this.fight.running = true; this.go('fight'); return; }
    this.view.play(); for (const m of this.humans) this.ctx.ui.prompt(null, m.spec.human!); const w = this.fight.men.find((m) => m.f.alive && m.team < 2)?.team ?? -1, { ui, audio } = this.ctx, both = !this.fight.lastKo || w < 0;
    if (a >= GOAL || b >= GOAL) { this.go('end'); const won = a >= GOAL; for (const m of this.fight.men) if (m.f.alive && m.team === w) m.hero.character.anim.once('Cheering', { seconds: 1.6, hold: 3 }); this.fight.arena.cheer(1); audio.sfx('crowd_cheer'); ui.banner(this.versus ? s(won ? 'winDuel1' : 'winDuel2') : s(won ? 'win' : 'lose'), { tone: won || this.versus ? 'gold' : 'ice', seconds: 2.6, sub: s('score', { a, b }) }); if (won || this.versus) this.party(); return; }
    this.go('between'); if (both) ui.banner(s('draw'), { tone: 'ice', seconds: 1.3 }); else { ui.banner(this.versus ? s(w === 0 ? 'p1' : 'p2') : s(w === 0 ? 'roundWon' : 'roundLost'), { tone: this.versus || w === 0 ? 'gold' : 'ice', seconds: 1.3, sub: s('score', { a, b }) }); audio.sfx(w === 0 || this.versus ? 'win' : 'lose', { volume: 0.7 }); }
    for (const m of this.fight.men) if (m.f.alive && m.team === w) m.hero.character.anim.once('Cheering', { seconds: 1.5 });
  }
  /** Tuning: other styles and weapons every round, so that ranks are compared and not weapons. */
  private readonly styleWins: Record<string, [number, number]> = {};
  private readonly table: Record<string, { win: number; n: number; lens: number[]; hit: number; off: number; own: number }> = {}; private pair = 0;
  private reshuffle(): void {
    const pairs = String(this.setup.pairs ?? '').split(',').filter((x) => /^[1-5]{2,}$/.test(x)), side = (i: number): number => Number(pairs[this.pair % pairs.length][i]);
    if (pairs.length) {
      const win = this.fight.men.find((m) => m.f.alive && m.team < 2)?.team ?? -1, c = (this.table[pairs[this.pair % pairs.length]] ??= { win: 0, n: 0, lens: [], hit: 0, off: 0, own: 0 }); if (win >= 0) { c.n++; if (win === 0) c.win++; c.lens.push(Math.round(this.lens.at(-1)!)); } for (const d of this.fight.deaths) if (d.cause === 'hit') c.hit++; else if (d.by) c.off++; else c.own++; this.fight.deaths.length = 0;
      this.pair++; for (const m of this.fight.men) if (m.team < 2) { m.spec.level = side(m.team) as SkillLevel; m.f.maxArmour = m.spec.armour = RIVAL_ARMOUR[m.spec.level]; }
    }
    const w = this.fight.men.find((m) => m.f.alive && m.team < 2)?.team; for (const m of this.fight.men) if (m.team < 2) { const c = (this.styleWins[m.spec.style] ??= [0, 0]); c[1]++; if (m.team === w) c[0]++; m.spec.style = this.rng.pick(STYLES); const arms = armsOf(m.spec.style, m.spec.level); m.weapon = m.spec.weapon = arms.weapon; m.hero.character.hold('l', arms.shield ? shieldModel(this.ctx.assets, arms.shield) : null); }
  }
  private nextRound(): void {
    const rule = this.forced() ?? (this.crazy ? pickRule(this.rng, this.place, this.rule) : 'none'); this.rule = rule; this.fight.startRound(rule); if (!this.crazy) { this.countIn(); return; }
    this.go('wheel'); this.view.intro(); this.view.t = 1; this.spin = wheel(this.ctx.ui, rule);
  }
  private party(): void { for (let i = 0; i < 4; i++) { const a = this.rng.range(0, 6.28); this.ctx.fx.burst('confetti', _v.set(Math.sin(a) * 4, 5, Math.cos(a) * 4), { count: 40 }); } }

  /** The last round is over: count, save, show. */
  private over(): void {
    const [a, b] = this.fight.score, won = a >= GOAL, me = this.humans[0].f, list = this.humans.map((m) => m.f), kos = list.reduce((n, f) => n + f.kos, 0), cup = this.cup, lost = b, diff = this.fight.setup.teams[1][this.fight.setup.teams[1].length - 1].level, { ctx } = this; if (this.phase === 'done') return;
    const rows = this.humans.length === 2 ? this.humans.flatMap((m) => [{ label: s('kosP', { name: m.spec.name }), value: num(m.f.kos) }, { label: s('dmgP', { name: m.spec.name }), value: num(Math.round(m.f.dealt)) }]) : [{ label: s('kos'), value: num(kos) }, { label: s('damage'), value: num(Math.round(me.dealt)) }, { label: s('best'), value: num(Math.round(me.best)) }, { label: s('parries'), value: num(me.parries) }];
    const score = s(won || this.versus ? 'score' : 'loseS', { a, b });
    if (cup) {
      const got = report(cup, a, b), c = CUP_COINS[cup.cup], base = { mode: 'arena' as const, setup: { ...this.setup, level: cup.cup, cup: cup.cup, fresh: undefined }, rows };
      if (got === 'champion') { const fresh = ctx.save.grant(CUP_TROPHY[cup.cup]); this.saveCup(null); /* saved before the show: leaving it early loses nothing */ this.ending = { fresh, won: true, coins: c.fight + c.trophy, score: cup.points, rows }; this.go('podium'); this.showPodium(); return; }
      this.saveCup(got === 'out' ? null : cup); this.go('done'); const label = got === 'retry' ? s('rematch') : got === 'next' ? s('next') : s('newCup');
      ctx.finish({ ...base, won, title: s(got === 'next' ? 'passed' : got === 'retry' ? 'retryT' : 'cupOutT'), subtitle: got === 'next' ? `${score} · ${s(`stage${cup.stage}` as Key)}` : s(got === 'retry' ? 'retryS' : 'cupOut'), coins: won ? c.fight + kos * 3 : Math.round(c.fight / 3) + kos * 2, next: { label, mode: 'arena', setup: base.setup } }); return;
    }
    this.go('done'); const places = ARENAS.filter((x) => x !== this.place), next = { ...this.setup, arena: this.rng.pick(places), seed: undefined, rule: undefined };
    ctx.finish({ mode: 'arena', setup: { ...this.setup, seed: undefined }, won: won || this.versus, title: s(won || this.versus ? 'winT' : 'lose'), subtitle: this.versus ? `${s(won ? 'winDuel1' : 'winDuel2')} ${score}` : score, coins: this.versus ? 20 : won ? 12 + diff * 9 + this.fight.setup.teams[1].length * 4 + kos * 2 : 4 + kos * 2, stars: this.versus ? undefined : won ? 3 - Math.min(2, lost) : 0, rows, next: { label: s('next'), mode: 'arena', setup: next } });
  }
  private ending: { fresh: boolean; won: boolean; coins: number; score: number; rows: { label: string; value: string }[] } | null = null;

  // ---- The podium ----
  private buildPodium(): void {
    const { ctx } = this, g = (this.stage = new THREE.Group()), mat = stone('pave', { tint: '#e6cfa8' }), trim = glow('#ffb23a', 1.5); for (const [x, h, w] of [[0, 2.2, 1.9], [-3.4, 1.4, 1.5], [3.4, 0.9, 1.5]]) { const b = new THREE.Mesh(prism(circle(w, 8), { top: h, height: h + 3, bevel: 0.14, uv: 0.3 }), mat), r = new THREE.Mesh(prism(circle(w + 0.05, 8), { top: h - 0.35, height: 0.14 }), trim); b.position.x = r.position.x = x; b.castShadow = b.receiveShadow = true; g.add(b, r); }
    const axe = weaponModel(ctx.assets, CUP_TROPHY[this.cup!.cup])!; axe.scale.setScalar(1.4); axe.position.set(0, 6.4, 0); axe.name = 'prize'; g.add(axe); g.position.y = -6; g.visible = false; ctx.scene.add(g);
    const semi = standing(this.cup!, 1), last = standing(this.cup!, 2), beaten = semi.find((id) => id !== undefined && id !== 0 && !last.includes(id)); if (beaten !== undefined) { this.third = new Character(ctx, { skin: TEAMS[beaten].members[0].skin, marker: false }); this.third.root.visible = false; }
  }
  private showPodium(): void {
    const { fight, ctx } = this; fight.startRound('none', true); this.stage!.visible = true; this.view.podium(); ctx.ui.banner(s('champion'), { tone: 'gold', sub: s('championS', { cup: s(`cup${this.cup!.cup}` as Key) }), seconds: 2.6 }); ctx.audio.sfx('win'); ctx.audio.sfx('crowd_cheer'); if (this.third) this.third.root.visible = true;
    for (const x of [-7, 7]) this.sparks.push(ctx.fx.emitter('torch', { position: new THREE.Vector3(x, 1, 0), scale: 2.2 }));
    const seat = (m: Man, x: number, y: number, z: number, clip: string): void => { m.hero.motor.teleport(_v.set(x, y, z), 0); m.hero.motor.state = 'off'; m.hero.motor.grounded = true; m.hero.motor.pace = 0; m.hero.character.anim.once(clip, { seconds: 1.7, hold: 30 }); }; const we = fight.men.filter((m) => m.team === 0), they = fight.men.filter((m) => m.team === 1);
    we.forEach((m, i) => seat(m, i === 0 ? 0 : (i % 2 ? -1 : 1) * 1.05 * Math.ceil(i / 2), 2.2, i ? -0.5 : 0.4, 'Cheering')); they.forEach((m, i) => seat(m, -3.4 + (i - (they.length - 1) / 2) * 1.1, 1.4, 0, 'Waving'));
  }
  /** Rises out of the floor in the first second and a half; confetti and rockets until the player has had enough. */
  private raise(dt: number): void {
    const { fight, ctx, stage } = this, up = this.phase === 'done' ? 1 : clamp(this.t / 1.5), y = -6 * (1 - up) ** 3; stage!.position.y = y; const prize = stage!.getObjectByName('prize')!; prize.rotation.y += dt * 1.6; prize.position.y = 5.35 + Math.sin(this.time * 2) * 0.15;
    for (const m of fight.men) if (m.gone < 90 && m.team < 2) { const base = m.team === 0 ? 2.2 : 1.4; m.hero.motor.prev.y = m.hero.motor.pos.y; m.hero.motor.pos.y = base + y; if (!m.hero.character.anim.busy || Math.floor(this.time / 1.8) !== Math.floor((this.time - dt) / 1.8)) m.hero.character.anim.once(m.team === 0 ? 'Cheering' : 'Waving', { seconds: 1.7, hold: 2 }); }
    if (this.third) { this.third.root.position.set(3.4, 0.9 + y, 0); this.third.anim.loop('Idle_B'); }
    if (this.time > this.fireAt) { this.fireAt = this.time + this.rng.range(0.25, 0.6); const a = this.rng.range(-1.1, 1.1) + Math.PI; fxOf(ctx).burst('firework', _v.set(Math.sin(a) * 16, this.rng.range(8, 14), Math.cos(a) * 16), { color: this.rng.pick([0xffcc3d, 0xff5a2a, 0x6fe3f2, 0x8ed94f]) }); if (this.rng.chance(0.5)) ctx.fx.burst('confetti', _v.set(this.rng.range(-5, 5), 7, this.rng.range(-1, 3)), { count: 30 }); if (this.rng.chance(0.4)) fight.arena.cheer(1); }
  }
  private trophy(): void {
    const cup = this.cup!, id = CUP_TROPHY[cup.cup], { ctx } = this, end = this.ending!; this.go('trophy'); ctx.audio.sfx('chest'); ctx.input.enabled = false;
    void trophyScreen(ctx.ui, cup, end.fresh).then((r) => {
      if (this.closed) return; if (r === 'wield') ctx.save.equip(id); this.go('done');
      ctx.finish({ mode: 'arena', setup: { ...this.setup, level: cup.cup, cup: cup.cup }, won: true, title: s('champion'), subtitle: s('championS', { cup: s(`cup${cup.cup}` as Key) }), coins: end.coins, stars: cup.retried ? 2 : 3, rows: end.rows, record: { board: 'arena.cup', value: cup.cup * 1000 + end.score, better: 'high', format: 'number' }, next: cup.cup < 3 ? { label: s('nextCup'), mode: 'arena', setup: { ...this.setup, variant: 'cup', cup: cup.cup + 1, seed: undefined } } : undefined });
    });
  }

  update(dt: number, alpha: number): void {
    if (this.unhide && ++this.frames > 3) this.unhide();
    if (this.sim && !this.setup.show) return; this.view.update(dt, alpha); this.third?.anim.update(dt); }
  debugState(): Record<string, unknown> {
    const f = this.fight, r = (n: number): number => Math.round(n * 100) / 100;
    return { phase: this.phase, round: f.round, score: f.score, rule: f.rule, arena: this.place, t: r(f.arena.t), lens: this.lens.map(r), styles: this.styleWins, table: this.table, deaths: f.deaths, men: f.men.filter((m) => m.gone < 99).map((m) => ({ n: m.spec.name, team: m.team, lv: m.spec.level, st: m.spec.style, p: m.hero.motor.pos.toArray().map(r), hp: Math.round(m.f.hp), ar: Math.round(m.f.armour), alive: m.f.alive, state: m.hero.motor.state, plan: m.bot?.note, kos: m.f.kos, dealt: Math.round(m.f.dealt) })) };
  }
  dispose(): void { this.closed = true; this.spin?.remove(); for (const e of this.sparks) e.stop(); this.third?.dispose(); this.fight?.dispose(); this.ctx.ui.screens.clear(); this.ctx.input.enabled = true; }
}
export const create = (): GameMode => new ArenaMode();
