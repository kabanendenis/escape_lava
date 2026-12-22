// Остров: the menu you can run around in. Portals to every world, a shop, records, a train, a cannon, football and a lot of silly secrets.
import * as THREE from 'three';
import type { Ctx, GameMode, ModeSetup } from '../../core/types';
import { emptyIntent } from '../../core/types';
import { RAPIER, type Loose } from '../../core/physics';
import { readIntent } from '../../core/input';
import { clamp, damp, Rng, wrapAngle } from '../../core/math';
import { getLang, onLang } from '../../core/i18n';
import { Hero } from '../../game/hero';
import { Kit } from '../../game/kit';
import { Combat } from '../../game/combat';
import { separate, type CharacterMotor } from '../../game/motor';
import { weaponFor } from '../../game/loadout';
import { patchMaterial } from '../../fx/materials';
import { iskraCameo, loadDragon, loadMagnus, magnusCameo, type IskraCameo, type MagnusCameo } from '../../creatures';
import { makeBoard } from '../../game/boards';
import { BOARDS } from '../../core/catalog';
import type { EnvPreset } from '../../fx/sky';
import type { ArrowWidget, CounterWidget } from '../../ui/hud';
import { groundMaterial } from './ground';
import { buildSea, buildTerrain, heightAt } from './terrain';
import { decorate, lights } from './props';
import { clearDiscs, dropSign, fonts, portalDisc, sign, tickDiscs } from './portal';
import { Train } from './train';
import { FIELD, JETTY, NEST, PORTALS, RECORDS, RIVER, SHOP, START, TREE, VOLCANO, type PortalId } from './layout';
import { s } from './strings';

type Key = Parameters<typeof s>[0];
interface Spot { x: number; y: number; z: number; r: number; prompt: Key; act: () => void }
interface Npc { hero: Hero; name: Key; lines: Key[]; home: THREE.Vector3; yaw: number; next: number; i: number; busy: number; pose?: string; wander?: number; goal: THREE.Vector3 }
interface Gate { id: PortalId; pos: THREE.Vector3; yaw: number; disc: ReturnType<typeof portalDisc>; near: number }
const COOKIES: [number, number, number][] = [ // x, z, height above ground
  [0, -64.5, 1.4], [-22, -38, 0.6], [52, 12, 0.6], [-52, -12, 0.6], [-14, 12.5, 0.6], [22, 45, 0.8], [-38, 38, 0.6], [30, -44, 0.6], [4, 63, 2], [-11, 52, 0.8], [46, 50, 0.8], [-31, 20.6, 3.5],
];
const CANNON = { x: 13.5, z: -7 }, SUMMIT = { x: VOLCANO.x - 1, z: VOLCANO.z - VOLCANO.crater - 3.4 };
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

class Hub implements GameMode {
  readonly id = 'hub' as const;
  private ctx!: Ctx; private kit!: Kit; private combat!: Combat; private me!: Hero; private train!: Train; 
  private npcs: Npc[] = []; private motors: CharacterMotor[] = []; private gates: Gate[] = []; private spots: Spot[] = []; private signs: { sprite: THREE.Sprite; title: Key; sub: Key | null; color: string; width: number; at: THREE.Vector3 }[] = [];
  private cookies: { o: THREE.Object3D; i: number; got: boolean }[] = []; private balls: { l: Loose; home: THREE.Vector3; r: number }[] = []; private goals = 0; private goalWait = 0;
  private wind = { value: 0 }; private t = 0; private rng = new Rng(3); private current: Spot | null = null; private open = false; private portalWait = 1;
  private flight: { t: number; from: THREE.Vector3; to: THREE.Vector3; dur: number; peak: number } | null = null; private cannon!: THREE.Object3D; private wet = 0; private smoke = 0; private unLang: (() => void) | null = null; private live = false; private readonly eye = new THREE.Vector3();
  /** The first visit: hands learn running, looking and jumping, and an arrow shows where to go: the present, then the tower. */
  private purse: CounterWidget | null = null; private pointer: { w: ArrowWidget; to: THREE.Vector3 } | null = null; private lesson = 0; private lessonT = 0; private looked = 0; private jumps = 0; private held = false; private told: string | null = null; private gift!: Spot;

  /** 1 = the camera circles the island behind the title, 0 = it hangs behind the hero. */
  private far = 0; private farGoal = 0; private farT = 0.4; private readonly fp = new THREE.Vector3(); private readonly fq = new THREE.Quaternion(); private readonly fm = new THREE.Matrix4();

  async init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void> {
    this.ctx = ctx; const { assets, scene, save } = ctx;
    await Promise.all([assets.load(['nature', 'holiday', 'dungeon', 'platformer', 'blocks', 'resources'], (p) => progress(p * 0.8)), fonts(), loadDragon(), loadMagnus()]);
    // The island keeps the player's own time: mornings are bright, evenings glow, nights have stars.
    const hour = new Date().getHours(), env = (setup.env as EnvPreset) ?? (hour >= 8 && hour < 16 ? 'islandDay' : hour >= 16 && hour < 20 ? 'sunset' : 'night');
    ctx.fx.environment(env, { noVolcano: true, fog: 0.62 });
    buildTerrain(ctx, groundMaterial);
    buildSea(ctx, env === 'night' ? 1 : env === 'sunset' ? 0.5 : 0);
    ctx.fx.createLava({ shape: 'circle', size: VOLCANO.crater * 2 + 0.8, center: [VOLCANO.x, VOLCANO.z], level: VOLCANO.floor, open: 0.6, light: false }); // no lava light on the whole island: only the crater glows
    const glow = new THREE.PointLight(0xff6a20, 900, 34, 1.6); glow.position.set(VOLCANO.x, VOLCANO.floor + 5, VOLCANO.z); scene.add(glow);
    // The river hugs the ground: many points, each a little above the bed, down to the waves.
    const bed: THREE.Vector3[] = []; for (let i = 0; i + 1 < RIVER.length; i++) for (let k = 0; k < 8; k++) { const x = RIVER[i].x + ((RIVER[i + 1].x - RIVER[i].x) * k) / 8, z = RIVER[i].z + ((RIVER[i + 1].z - RIVER[i].z) * k) / 8; bed.push(new THREE.Vector3(x, i === 0 ? Math.max(VOLCANO.floor - 0.1, heightAt(x, z) + 0.5) : heightAt(x, z) + 0.75, z)); }
    const wet = bed.findIndex((p) => p.y < 0.75), run = wet > 0 ? bed.slice(0, wet + 1) : bed; run[run.length - 1].y = -0.25; for (let i = 1; i < run.length; i++) run[i].y = Math.min(run[i].y, run[i - 1].y - 0.05);
    ctx.fx.createLavafall({ points: run, width: 4.4, widthEnd: 7.5, speed: 3, open: 0.6, thickness: 0.05 }); ctx.fx.emitter('steam', { position: run[run.length - 1], scale: 2.2, area: 4 });
    const kit = (this.kit = new Kit(ctx)); this.combat = new Combat(ctx);
    decorate(ctx, kit, this.wind); lights(ctx, env === 'night' ? 1 : env === 'sunset' ? 0.7 : 0); progress(0.86);
    this.train = new Train(ctx);
    for (const p of PORTALS) this.gate(p);
    this.label('shop', null, '#ffc247', SHOP.x, SHOP.h + 6.6, SHOP.z, 7); this.label('records', null, '#ffc247', RECORDS.x, RECORDS.h + 6.4, RECORDS.z, 8);
    const f = Math.atan2(-SHOP.x, -SHOP.z), g = Math.atan2(-RECORDS.x, -RECORDS.z);
    this.spot(SHOP.x + Math.sin(f) * 3.4, SHOP.z + Math.cos(f) * 3.4, 3, 'openShop', () => this.menu('shop'));
    this.spot(RECORDS.x + Math.sin(g) * 2.4, RECORDS.z + Math.cos(g) * 2.4, 3, 'openRecords', () => this.menu('records'));
    this.gift = this.spot(TREE.x, TREE.z - 3.6, 2.6, save.data.flags.gift ? 'readLetter' : 'openGift', () => void this.present());
    this.guests(); this.toys(); this.treasure(); kit.finish(); progress(0.9);

    const back = save.data.flags.portal as PortalId | undefined, from = PORTALS.find((p) => p.id === back);
    const out = back === 'dragon' ? 8 : 9.4, at = from ? { x: from.px + Math.sin(from.yaw) * out, z: from.pz + Math.cos(from.yaw) * out } : START, yaw = from ? from.yaw : 0;
    this.me = new Hero(ctx, { at: { x: at.x, y: heightAt(at.x, at.z) + 0.3, z: at.z }, yaw, skin: save.data.equipped.skin, decorations: this.worn(), armour: save.data.armour, view: 0 });
    this.me.fighter = this.combat.add({ name: save.data.name, team: 0, motor: this.me.motor, character: this.me.character, weapon: weaponFor(save.data.equipped.weapon), human: true });
    this.motors.push(this.me.motor);
    kit.bodies.push({ motor: this.me.motor, coin: (v) => save.addCoins(v) });
    this.people(); progress(0.97);
    this.me.camera!.snap(this.me.motor, yaw); ctx.engine.setViews([this.me.camera!.camera]);
    if (setup.title) this.far = this.farGoal = 1;
    this.purse = ctx.ui.hud.counter({ zone: 'tl' }); this.lesson = save.data.flags.walked ? 9 : 0; this.point();
    this.unLang = onLang(() => this.relabel());
  }
  /** Does the mirror of this gate hide the hero from the camera? */
  private between(g: Gate): boolean {
    const sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), p = this.me.motor.pos, a = (this.eye.x - g.pos.x) * sn + (this.eye.z - g.pos.z) * cs, b = (p.x - g.pos.x) * sn + (p.z - g.pos.z) * cs;
    if (Math.abs(b) > 14 || (a > 0.7) === (b > 0)) return false;
    const k = clamp(a / (a - b)), x = this.eye.x + (p.x - this.eye.x) * k - g.pos.x, z = this.eye.z + (p.z - this.eye.z) * k - g.pos.z;
    return Math.abs(x * cs - z * sn) < 4.5 && Math.abs(p.y - g.pos.y) < 8;
  }
  private worn(): string[] { const e = this.ctx.save.data.equipped; return [e.hat, e.garland, e.trail, e.aura].filter((x): x is string => !!x); }
  private label(title: Key, sub: Key | null, color: string, x: number, y: number, z: number, width: number): void {
    const sprite = sign(s(title), sub ? s(sub) : null, color, width); sprite.position.set(x, y, z); this.ctx.scene.add(sprite); this.signs.push({ sprite, title, sub, color, width, at: sprite.position.clone() });
  }
  private relabel(): void { for (const l of this.signs) { dropSign(l.sprite); l.sprite = sign(s(l.title), l.sub ? s(l.sub) : null, l.color, l.width); l.sprite.position.copy(l.at); this.ctx.scene.add(l.sprite); } }
  private spot(x: number, z: number, r: number, prompt: Key, act: () => void): Spot { const o = { x, y: heightAt(x, z), z, r, prompt, act }; this.spots.push(o); return o; }
  private gate(p: (typeof PORTALS)[number]): void {
    const disc = portalDisc(2.55, p.color, p.color2); disc.position.set(p.px, p.h + 2.95, p.pz); disc.rotation.y = p.yaw; this.ctx.scene.add(disc);
    this.gates.push({ id: p.id, pos: new THREE.Vector3(p.px, p.h, p.pz), yaw: p.yaw, disc, near: 0 });
    this.label(p.id, `${p.id}Sub` as Key, p.color, p.px, p.h + 9, p.pz, 9.5);
  }

  /** The six hoverboards hang on both sides of the way to the slope: something to want before the first race. */
  private readonly boards: THREE.Object3D[] = [];
  private boardAlley(): void {
    const p = PORTALS.find((g) => g.id === 'slope')!, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    BOARDS.forEach((b, i) => {
      const dx = (i % 2 ? 1 : -1) * 3.7, dz = 5.2 + Math.floor(i / 2) * 2.5, x = p.x + c * dx + s * dz, z = p.z - s * dx + c * dz, o = new THREE.Group(), m = makeBoard(b.id);
      m.rotation.x = -1.32; o.add(m); o.position.set(x, heightAt(x, z) + 1.75, z); o.userData.y = o.position.y; o.rotation.y = p.yaw + (i % 2 ? -0.9 : 0.9); this.ctx.scene.add(o); this.boards.push(o);
    });
  }
  /** Искра circles the volcano while she is wild and sleeps in her nest once she is tame; Magnus looks out of the crater, or snores in it. */
  private iskra!: IskraCameo; private magnus!: MagnusCameo;
  private guests(): void {
    const { scene, audio, save } = this.ctx, fl = save.data.flags, patch = (m: THREE.Material): void => { patchMaterial(m, { snow: false }); };
    this.iskra = iskraCameo({ scene, audio, patch, nest: new THREE.Vector3(NEST.x, NEST.h, NEST.z), yaw: Math.atan2(-NEST.x - 8, -NEST.z), scale: 0.95, tame: () => !!fl.dragon, centre: new THREE.Vector3(VOLCANO.x, 0, VOLCANO.z - 26), radius: 58, height: 32 });
    this.magnus = magnusCameo({ scene, audio, patch, at: new THREE.Vector3(VOLCANO.x, VOLCANO.floor, VOLCANO.z), yaw: Math.PI, scale: 0.36, peek: 0.75, every: 22, asleep: () => !!fl.magnus });
    if (fl.dragon) this.spot(NEST.x - 1, NEST.z - 2, 7.5, 'fly', () => { this.open = true; this.ctx.ui.prompt(null); this.ctx.audio.sfx('dragon_roar', { pitch: 1.4, volume: 0.6 }); fl.portal = 'dragon'; save.commit(); this.ctx.goTo('dragon', { variant: 'fly' }); });
  }
  private toys(): void {
    const { assets, scene, physics } = this.ctx; this.boardAlley();
    for (const [n, x, z, r] of [['football', FIELD.x, FIELD.z, 0.75], ['basketball', -9, -6, 0.72]] as const) {
      const o = new THREE.Group(), m = assets.model(n), part = assets.part(n); m.scale.setScalar((r * 2) / part.size.x); o.add(m); m.castShadow = true; o.traverse((c) => { c.castShadow = true; });
      const home = new THREE.Vector3(x, heightAt(x, z) + 1.5, z); o.position.copy(home); scene.add(o);
      this.balls.push({ l: physics.dynamic(o, RAPIER.ColliderDesc.ball(r), { density: 0.12, restitution: 0.72, friction: 0.5, damping: 0.35 }), home, r });
    }
    // Two gates made of candy and net.
    const post = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), geo: THREE.BufferGeometry[] = [];
    for (const k of [-1, 1]) {
      const x = FIELD.x + k * 9.6, y = heightAt(x, FIELD.z), grp = new THREE.Group(); grp.position.set(x, y, FIELD.z);
      for (const z of [-2.6, 2.6]) { const g = new THREE.CylinderGeometry(0.14, 0.14, 3.2, 10); geo.push(g); const m = new THREE.Mesh(g, post); m.position.set(0, 1.6, z); m.castShadow = true; grp.add(m); physics.cylinder({ x, y: y + 1.6, z: FIELD.z + z }, 0.16, 3.2); }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 5.4, 10).rotateX(Math.PI / 2), post); bar.position.y = 3.2; bar.castShadow = true; grp.add(bar);
      const net = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.2, 13, 8).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.45 })); net.position.set(k * 1.5, 1.6, 0); grp.add(net); scene.add(grp);
      physics.box({ x: x + k * 1.7, y: y + 1.6, z: FIELD.z }, { x: 0.3, y: 3.2, z: 5.4 });
    }
    // The cannon by the square.
    const o = (this.cannon = assets.model('cannon_base_red')), y = heightAt(CANNON.x, CANNON.z); o.position.set(CANNON.x, y, CANNON.z); o.scale.setScalar(1.15); o.rotation.y = Math.atan2(SUMMIT.x - CANNON.x, SUMMIT.z - CANNON.z); o.traverse((m) => { m.castShadow = true; }); scene.add(o);
    physics.cylinder({ x: CANNON.x, y: y + 1.4, z: CANNON.z }, 1.5, 2.8, { surface: 'metal' });
    this.spot(CANNON.x, CANNON.z, 3.6, 'ride', () => this.launch());
    // Spring pads hidden about, each with something above it.
    for (const [x, z, p] of [[-20, -6.5, 26], [21, -9, 24], [-7, 30, 29], [26, 24, 26], [-44, -8, 28]]) { const h = heightAt(x, z); this.kit.pad({ x, y: h - 0.1, z }, p); this.kit.coinLine({ x, y: h + 4, z }, { x, y: h + 3 + (p * p) / 95, z }, 4); }
    this.kit.moving('floor_wood_4x4', [{ x: JETTY.x + 5, y: 0.9, z: JETTY.z - 20 }, { x: JETTY.x + 26, y: 0.9, z: JETTY.z - 14 }], 14);
    this.kit.coinLine({ x: 8, y: 2.4, z: JETTY.z - 19 }, { x: 24, y: 2.4, z: JETTY.z - 14.6 }, 6);
  }
  private treasure(): void {
    const day = new Date().toDateString(), fl = this.ctx.save.data.flags;
    if (fl.coinsDay !== day) { for (const p of [[0, -40, 0, -27], [-10, -5, -24, -5.5], [10, -4, 24, -4.5], [-10, 9, -20, 17], [10, 9, 20, 19]]) this.line(p[0], p[1], p[2], p[3], 6); fl.coinsDay = day; }
    const got = Number(fl.cookies ?? 0);
    COOKIES.forEach(([x, z, up], i) => {
      if (got & (1 << i)) return;
      const o = new THREE.Group(), m = this.ctx.assets.model('gingerbread_man'); m.scale.setScalar(2.1); m.rotation.x = Math.PI / 2; m.traverse((c) => { c.castShadow = true; }); o.add(m); o.position.set(x, Math.max(0, heightAt(x, z)) + up + 0.9, z); this.ctx.scene.add(o); this.cookies.push({ o, i, got: false });
    });
  }
  private line(ax: number, az: number, bx: number, bz: number, n: number): void { for (let i = 0; i < n; i++) { const k = i / (n - 1), x = ax + (bx - ax) * k, z = az + (bz - az) * k; this.kit.coin({ x, y: heightAt(x, z) + 1.2, z }); } }

  private people(): void {
    const fl0 = this.ctx.save.data.flags;
    const add = (skin: string, name: Key, lines: Key[], x: number, z: number, look: { x: number; z: number }, o: { pose?: string; wander?: number; weapon?: string } = {}): Npc => {
      const yaw = Math.atan2(look.x - x, look.z - z), hero = new Hero(this.ctx, { at: { x, y: heightAt(x, z) + 0.2, z }, yaw, skin });
      hero.fighter = this.combat.add({ name: s(name), team: 1, motor: hero.motor, character: hero.character, weapon: weaponFor(o.weapon) }); if (!o.weapon) hero.character.idle = 'Idle_A';
      const n: Npc = { hero, name, lines, home: new THREE.Vector3(x, 0, z), yaw, next: 0, i: 0, busy: 0, goal: new THREE.Vector3(x, 0, z), ...o }; this.npcs.push(n); this.motors.push(hero.motor); return n;
    };
    const f = Math.atan2(-SHOP.x, -SHOP.z), a = PORTALS.find((p) => p.id === 'arena')!, sl = PORTALS.find((p) => p.id === 'slope')!, fl = PORTALS.find((p) => p.id === 'flood')!;
    const by = (p: { px: number; pz: number; yaw: number }, side: number, out: number): [number, number] => [p.px + Math.sin(p.yaw) * out + Math.cos(p.yaw) * side, p.pz + Math.cos(p.yaw) * out - Math.sin(p.yaw) * side];
    add('hero_skeleton_minion', 'keeper', ['k1', 'k2', 'k3', 'k4'], SHOP.x - Math.sin(f) * 0.9, SHOP.z - Math.cos(f) * 0.9, { x: 0, z: 0 });
    add('hero_druid', 'guide', [...(fl0.gift ? [] : ['g0' as const]), fl0.dragon ? 'g5' : 'g1', ...(fl0.magnus ? ['g6' as const] : []), 'g3', 'g4', ...(fl0.dragon ? [] : ['g2' as const])], -3.1, -8, START);
    add('hero_skeleton_warrior', 'ref', ['r1', 'r2'], ...by(a, 6.4, 3.2), { x: 0, z: 0 }, { weapon: 'axe_iron' });
    add('lava_surfer', 'rider', ['d1', 'd2'], ...by(sl, -5.6, 3.2), { x: 0, z: 0 });
    add('hero_engineer', 'digger', ['b1', 'b2'], ...by(fl, 4.6, 3.4), { x: 0, z: 0 });
    add('hero_mage', 'guide', [], 6, 16.5, TREE, { wander: 7 }); add('hero_barbarian', 'guide', [], -12, -2, TREE, { wander: 9 });
  }

  start(): void { this.live = true; this.ctx.audio.music('hub'); this.portalWait = 0.6; }
  signal(name: string): void {
    if (name === 'play') this.farGoal = 0;
    if (name === 'dressed') { const e = this.ctx.save.data.equipped, f = this.me.fighter!; f.weapon = weaponFor(e.weapon); this.me.redress({ skin: e.skin, decorations: this.worn(), armour: this.ctx.save.data.armour }); this.me.character.anim.once('Cheering', { seconds: 1.4 }); this.ctx.fx.burst('level_up', this.me.motor.pos); }
  }
  private circle(dt: number, camera: THREE.PerspectiveCamera): void {
    this.farT += dt * 0.055; this.far = this.farGoal > this.far ? 1 : Math.max(0, this.far - dt / 2.4); if (this.far <= 0) return;
    const a = Math.PI + Math.sin(this.farT) * 0.95, r = 96, k = 1 - Math.pow(1 - this.far, 3) * (this.far < 1 ? 1 : 0), e = this.far * this.far * (3 - 2 * this.far); void k;
    this.fp.set(Math.sin(a) * r, 34 + Math.sin(this.farT * 1.7) * 7, 24 + Math.cos(a) * r); this.fm.lookAt(this.fp, _w.set(0, 13, 26), camera.up); this.fq.setFromRotationMatrix(this.fm);
    camera.position.lerp(this.fp, e); camera.quaternion.slerp(this.fq, e); camera.updateMatrixWorld();
  }
  private async menu(kind: 'shop' | 'records' | 'gift'): Promise<void> { if (this.open) return; this.open = true; this.ctx.ui.prompt(null); this.current = null; this.told = null; await this.ctx.menu(kind); this.open = false; }
  private async present(): Promise<void> {
    const first = !this.ctx.save.data.flags.gift; await this.menu('gift'); if (!first) return;
    this.gift.prompt = 'readLetter'; this.point(); this.ctx.ui.say(s('guide'), s('gGo'), { seconds: 7, portrait: 'hero_druid' });
    if (!this.ctx.save.data.flags.portal) { this.line(-3, 3, -18, 13.5, 6); this.line(-20.5, 15.5, -28, 23.5, 5); } // a trail of coins to the first adventure
  }
  /** Only until the first portal has been used. */
  private point(): void {
    const f = this.ctx.save.data.flags, p = PORTALS[1], to = !f.gift ? { x: TREE.x, y: 4, z: TREE.z, icon: 'gift' as const } : !f.portal ? { x: p.px, y: p.h + 4, z: p.pz, icon: 'flag' as const } : null;
    this.pointer?.w.remove(); this.pointer = to && { w: this.ctx.ui.hud.arrow({ icon: to.icon, tone: 'gold', pin: true }), to: new THREE.Vector3(to.x, to.y, to.z) };
  }
  /** One short line at a time, gone as soon as it is done. */
  private teach(dt: number): Key | null {
    if (this.lesson > 2) return null; const m = this.me.motor, dev = this.ctx.ui.device, done = (): void => { this.lesson++; this.lessonT = 0; if (this.lesson > 2) { this.ctx.save.data.flags.walked = true; this.ctx.save.commit(); } };
    this.lessonT += dt; const look = this.ctx.input.player(0).look; this.looked += Math.abs(look.x) + Math.abs(look.y); const down = this.ctx.input.player(0).held('jump'); if (down && !this.held) this.jumps++; this.held = down;
    if (this.lesson === 0) { if (Math.hypot(m.pos.x - START.x, m.pos.z - START.z) > 5) done(); } else if (this.lesson === 1) { if (this.lessonT > 1.5 && this.looked > 0.6 || this.lessonT > 7) done(); } else if (this.jumps > 1 && this.lessonT > 1.5 || this.lessonT > 9) done();
    return this.lesson > 2 ? null : (`${['move', 'look', 'jump'][this.lesson]}${dev === 'gamepad' ? 'Pad' : dev === 'touch' ? 'Touch' : ''}` as Key);
  }
  private async enter(g: Gate): Promise<void> {
    if (this.open) return; this.open = true; this.ctx.ui.prompt(null); this.current = null; this.told = null;
    this.ctx.audio.sfx('portal', { at: g.pos }); this.ctx.engine.post.pulse({ flash: 0.35, chroma: 0.6 }, 0.5); this.ctx.save.data.flags.portal = g.id; this.ctx.save.commit(); this.point();
    await this.ctx.menu('setup', g.id); this.open = false; this.portalWait = 1.2;
    if (this.me.motor.pos.distanceTo(g.pos) < 5) this.me.motor.knock(Math.sin(g.yaw) * 9, 7, Math.cos(g.yaw) * 9, 0.35); // changed your mind? the mirror spits you out
  }
  private launch(): void {
    const m = this.me.motor, y = heightAt(SUMMIT.x, SUMMIT.z);
    this.flight = { t: -0.7, from: new THREE.Vector3(CANNON.x, heightAt(CANNON.x, CANNON.z) + 3.4, CANNON.z), to: new THREE.Vector3(SUMMIT.x, y + 0.4, SUMMIT.z), dur: 2.6, peak: 26 }; m.state = 'off'; this.ctx.ui.prompt(null); this.current = null; this.told = null; this.me.camera!.yaw = this.cannon.rotation.y;
  }
  private fly(dt: number): void {
    const f = this.flight!, m = this.me.motor; f.t += dt;
    if (f.t < 0) { _v.copy(f.from).setY(f.from.y - 1.4 - Math.sin(f.t * 40) * 0.05); m.teleport(_v, this.cannon.rotation.y); m.state = 'off'; this.me.character.visible = f.t < -0.5; this.cannon.scale.setScalar(1.15 + (f.t + 0.7) * 0.25); return; }
    if (f.t - dt < 0) { this.me.character.visible = true; this.cannon.scale.setScalar(1.15); this.ctx.audio.sfx('explosion', { at: f.from }); this.ctx.fx.burst('explosion', f.from); this.ctx.engine.shake(0.7); this.ctx.ui.banner(s('cannon'), { tone: 'gold', seconds: 1.4 }); }
    const k = Math.min(1, f.t / f.dur); _v.lerpVectors(f.from, f.to, k); _v.y += Math.sin(k * Math.PI) * f.peak; m.prev.copy(m.pos); m.pos.copy(_v); m.vel.set(0, k < 0.5 ? 9 : -9, 0); m.body.setNextKinematicTranslation({ x: _v.x, y: _v.y + 1.1, z: _v.z });
    if (k >= 1) { m.teleport(f.to, Math.PI + m.yaw); this.flight = null; this.ctx.audio.sfx('land', { at: f.to }); this.ctx.fx.burst('dust', f.to); this.ctx.ui.toast(s('summit'), { icon: 'crown', tone: 'good' }); }
  }

  fixedUpdate(dt: number): void {
    const { input, save } = this.ctx, me = this.me, m = me.motor; this.t += dt;
    this.kit.step(dt); this.train.step(dt, this.motors); this.combat.step(dt);
    const w = readIntent(input.player(0), me.camera!.yaw, me.intent), use = w.use; if (this.farGoal > 0) Object.assign(w, emptyIntent());
    if (this.flight) this.fly(dt);
    else {
      const wade = m.pos.y < -0.35; m.speedMult = 1;
      if (this.current && use) this.current.act();
      this.combat.control(me.fighter!, w, dt); if (wade) m.speedMult *= 0.6;
      m.step(dt, w); m.push.set(0, 0, 0);
      const out = Math.hypot(m.pos.x, m.pos.z - 22); if (out > 92) m.push.set((-m.pos.x / out) * (out - 92) * 3, 0, (-(m.pos.z - 22) / out) * (out - 92) * 3);
      if (wade && this.wet <= 0 && m.vel.y < -4) { this.ctx.fx.burst('snow_puff', _v.copy(m.pos).setY(0.1), { color: 0xc8f4ff, scale: 1.4 }); this.ctx.audio.sfx('lava_bubble', { at: m.pos, pitch: 1.6, volume: 1.2 }); this.wet = 0.6; } this.wet -= dt;
      const dc = Math.hypot(m.pos.x - VOLCANO.x, m.pos.z - VOLCANO.z);
      if (dc < VOLCANO.crater + 3 && m.pos.y < VOLCANO.floor + 0.3) { this.ctx.fx.burst('lava_splash', m.pos); this.ctx.audio.sfx('splash_lava', { at: m.pos }); m.knock(0, 0, 0, 0.2); m.bounce(36); m.vel.x = -6; m.vel.z = -26; }
      if (m.pos.y < -8) m.teleport({ x: START.x, y: 5, z: START.z });
    }
    for (const n of this.npcs) this.npc(n, dt);
    separate(this.motors); this.kit.touch(dt); this.play(dt);

    for (const c of this.cookies) if (!c.got && c.o.position.distanceToSquared(_v.copy(m.pos).setY(m.pos.y + 1.1)) < 3.2) {
      c.got = true; c.o.visible = false; const bits = Number(save.data.flags.cookies ?? 0) | (1 << c.i); save.data.flags.cookies = bits; let n = 0; for (let b = bits; b; b &= b - 1) n++;
      save.addCoins(50); this.ctx.audio.sfx('crystal', { at: c.o.position }); this.ctx.fx.burst('coin', c.o.position, { count: 20 }); this.ctx.ui.toast(s('cookie', { n, all: COOKIES.length }), { icon: 'gift', tone: 'good' });
      if (n === COOKIES.length) { save.addCoins(1500); this.ctx.ui.banner(s('cookies', { n: 1500 }), { tone: 'gold', seconds: 4 }); this.ctx.audio.sfx('win'); } save.commit();
    }
    this.portalWait -= dt;
    if (this.live && !this.open && !this.flight && this.far <= 0) {
      for (const g of this.gates) if (this.portalWait <= 0 && Math.abs(m.pos.y - g.pos.y) < 4) { const dx = m.pos.x - g.pos.x, dz = m.pos.z - g.pos.z, along = dx * Math.sin(g.yaw) + dz * Math.cos(g.yaw), side = dx * Math.cos(g.yaw) - dz * Math.sin(g.yaw); if (Math.abs(along) < 0.75 && Math.abs(side) < 2.3) { void this.enter(g); break; } }
      let best: Spot | null = null, bd = 1e9; for (const p of this.spots) { const d = Math.hypot(m.pos.x - p.x, m.pos.z - p.z); if (d < p.r && d < bd && Math.abs(m.pos.y - p.y) < 3.5) { best = p; bd = d; } }
      const hint = this.teach(dt), text = best?.prompt ?? hint; this.current = best;
      if (text !== this.told && !this.open) { this.told = text; this.ctx.ui.prompt(best ? `${this.ctx.ui.device === 'gamepad' ? 'Y' : 'E'} — ${s(best.prompt)}` : hint && s(hint)); }
    }
  }
  private npc(n: Npc, dt: number): void {
    const h = n.hero, m = h.motor, me = this.me.motor.pos, d = Math.hypot(me.x - m.pos.x, me.z - m.pos.z), w = Object.assign(h.intent, emptyIntent()); n.next -= dt; n.busy -= dt;
    if (n.wander) {
      if (n.next <= 0) { n.next = this.rng.range(2, 5); const a = this.rng.range(0, 6.28), r = this.rng.range(0, n.wander); n.goal.set(n.home.x + Math.sin(a) * r, 0, n.home.z + Math.cos(a) * r); if (this.rng.next() < 0.3) w.jump = true; }
      const gx = n.goal.x - m.pos.x, gz = n.goal.z - m.pos.z, l = Math.hypot(gx, gz); if (l > 0.8) { w.x = (gx / l) * 0.5; w.z = (gz / l) * 0.5; }
    } else {
      const bx = n.home.x - m.pos.x, bz = n.home.z - m.pos.z, l = Math.hypot(bx, bz); if (l > 0.7) { w.x = (bx / l) * 0.6; w.z = (bz / l) * 0.6; }
      else { const want = d < 9 ? Math.atan2(me.x - m.pos.x, me.z - m.pos.z) : n.yaw; m.yaw = wrapAngle(m.yaw + clamp(wrapAngle(want - m.yaw), -4 * dt, 4 * dt)); }
      if (d < 4.6 && n.next <= 0 && this.live && !this.open && n.lines.length) { n.next = 14; const line = n.lines[n.i++ % n.lines.length]; this.ctx.ui.say(s(n.name), s(line), { seconds: 5 }); h.character.anim.once('Waving', { arms: false, seconds: 1.6 }); }
      if (d < 16 && d > 10 && n.busy <= 0) { n.busy = 7; h.character.anim.once('Waving', { seconds: 1.6 }); }
    }
    this.combat.control(h.fighter!, w, dt); if (!h.fighter!.alive) { h.fighter!.revive({ x: n.home.x, y: heightAt(n.home.x, n.home.z) + 0.3, z: n.home.z }, n.yaw); }
    m.step(dt, w); m.push.set(0, 0, 0);
  }
  /** Balls get kicked by whoever runs into them; between the posts it is a goal. */
  private play(dt: number): void {
    this.goalWait -= dt;
    for (const b of this.balls) {
      for (const m of this.motors) {
        _v.copy(b.l.pos).sub(m.pos); const flat = Math.hypot(_v.x, _v.z); if (flat > b.r + 0.75 || _v.y > 2.6 || _v.y < -0.6) continue;
        const v = b.l.body.linvel(), sp = Math.max(4, Math.hypot(m.vel.x, m.vel.z) * 1.55), inv = 1 / (flat || 1); if ((v.x * _v.x + v.z * _v.z) * inv > sp * 0.8) continue;
        b.l.body.setLinvel({ x: _v.x * inv * sp + m.vel.x * 0.3, y: Math.max(v.y, 2.5 + sp * 0.28), z: _v.z * inv * sp + m.vel.z * 0.3 }, true); b.l.body.setAngvel({ x: _v.z * 6, y: 0, z: -_v.x * 6 }, true); this.ctx.audio.sfx('hit', { at: b.l.pos, volume: 0.6, pitch: 0.75, jitter: 0.1 });
      }
      const p = b.l.pos, dx = Math.abs(p.x - FIELD.x);
      if (this.goalWait <= 0 && dx > 9.7 && dx < 11.4 && Math.abs(p.z - FIELD.z) < 2.6 && p.y < heightAt(FIELD.x, FIELD.z) + 3.4) { this.goals++; this.goalWait = 2.2; this.ctx.ui.banner(s('goal'), { sub: s('goals', { n: this.goals }), tone: 'gold', seconds: 1.8 }); this.ctx.audio.sfx('win'); this.ctx.fx.burst('confetti', p); if (this.goals <= 10) this.ctx.save.addCoins(5); }
      if (this.goalWait > 0 && this.goalWait - dt <= 0 && b === this.balls[0] || p.y < -0.6 || Math.hypot(p.x - b.home.x, p.z - b.home.z) > 40) { b.l.body.setTranslation(b.home, true); b.l.body.setLinvel({ x: 0, y: 0, z: 0 }, true); b.l.pos.copy(b.home); b.l.prevPos.copy(b.home); }
    }
  }

  update(dt: number, alpha: number): void {
    const cam = this.me.camera!, { fx } = this.ctx, now = this.t; this.wind.value = now;
    cam.update(dt, alpha, this.me.motor, this.ctx.input.player(0)); if (this.far > 0) this.circle(dt, cam.camera); cam.camera.getWorldPosition(this.eye);
    this.me.draw(dt, alpha, this.eye); for (const n of this.npcs) n.hero.draw(dt, alpha, this.eye);
    this.iskra.update(dt, cam.camera, this.me.motor.pos); this.magnus.update(dt, cam.camera, this.me.motor.pos);
    this.kit.update(dt); tickDiscs(now); fx.followShadow(this.me.character.root.position);
    if (this.purse) { this.purse.set(this.ctx.save.data.coins); const v = this.far > 0 ? 'hidden' : ''; if (this.purse.el.style.visibility !== v) this.purse.el.style.visibility = v; } if (this.pointer) { _v.copy(this.pointer.to).project(cam.camera); if (this.far > 0 || this.open) this.pointer.w.hide(); else this.pointer.w.at(_v.x, _v.y, _v.z > 1); }
    for (const g of this.gates) { g.near = damp(g.near, clamp(1 - (this.me.motor.pos.distanceTo(g.pos) - 3) / 9), 5, dt); const u = g.disc.material.uniforms; u.power.value = g.near; u.veil.value = damp(u.veil.value as number, this.between(g) ? 0.1 : 1, 9, dt); const k = 1 + g.near * 0.05 + Math.sin(now * 2 + g.pos.x) * 0.012; g.disc.scale.set(k, k, 1); }
    for (const l of this.signs) { const d = l.sprite.position.distanceTo(this.eye); l.sprite.position.y = l.at.y + Math.sin(now * 1.3 + l.at.x) * 0.18; l.sprite.scale.set(l.width, l.sprite.scale.y * (l.width / l.sprite.scale.x), 1).multiplyScalar(clamp(d / 34, 0.72, 1.7)); (l.sprite.material as THREE.SpriteMaterial).opacity = clamp((d - 4) / 5) * (1 - this.far); }
    for (let i = 0; i < this.boards.length; i++) { const b = this.boards[i]; b.position.y = (b.userData.y as number) + Math.sin(now * 1.7 + i) * 0.13; b.children[0].rotation.z = Math.sin(now * 0.9 + i * 1.3) * 0.12; }
    for (const c of this.cookies) if (!c.got) { c.o.rotation.y = now * 1.8 + c.i; c.o.children[0].position.y = Math.sin(now * 2.4 + c.i) * 0.14; }
    this.smoke -= dt; if (this.smoke <= 0) { this.smoke = 0.22; fx.burst('smoke_puff', this.train.chimney, { count: 1, scale: 0.8 }); }
    if (this.flight && this.flight.t > 0) fx.burst('dash', this.me.character.root.position, { count: 2 });
  }
  debugState(): Record<string, unknown> { const m = this.me.motor; return { pos: m.pos.toArray().map((v) => +v.toFixed(2)), grounded: m.grounded, state: m.state, prompt: this.current?.prompt ?? null, open: this.open, coins: this.ctx.save.data.coins, goals: this.goals, train: this.train.lead.toArray().map((v) => +v.toFixed(1)), flying: !!this.flight }; }
  dispose(): void { this.iskra?.dispose(); this.magnus?.dispose(); this.unLang?.(); this.me?.dispose(); for (const n of this.npcs) n.hero.dispose(); for (const l of this.signs) dropSign(l.sprite); clearDiscs(); this.ctx.ui.prompt(null); }
}
export const create = (): GameMode => new Hub();
