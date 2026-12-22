// Up the giant on foot: stones that rise out of the lava, his own palms as lifts, and his stone crown with the hot core in the middle.
// Places are written in his own space (he faces +Z, X is his left); toWorld() turns them round.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { Ctx } from '../../core/types';
import { clamp, damp, lerp, Rng, smooth } from '../../core/math';
import { rockMaterial } from '../../fx/materials';
import type { Combat, Target } from '../../game/combat';
import type { Mover } from '../../core/physics';
import type { Emitter } from '../../fx/fx';
import type { ArrowWidget } from '../../ui/hud';
import { slab } from './arena';
import type { Climber } from './climber';
import { HOME, type Colossus, type GIANT } from './colossus';
import { join, tint } from './isle';
import type { Marks } from './marks';
import { key } from './pad';
import type { Shots } from './shots';
import { s } from './strings';

type Script = Generator<void, void, void>;
const DT = 1 / 60, _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), OFF = new THREE.Matrix4().makeScale(0, 0, 0), UP = new THREE.Vector3(0, 1, 0);
export const toWorld = (x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 => out.set(HOME.x - x, HOME.y + y, HOME.z - z);
export const CROWN = 66, INNER = 2.9, OUTER = 12.6;
interface Node { x: number; y: number; z: number; r: number; /** which hand, or -1 */ hand: -1 | 0 | 1; save?: boolean; lo?: THREE.Vector3; hi?: THREE.Vector3; k: number; dir: number; wait: number; mover?: Mover; rise: number; on: number }
const N = (x: number, y: number, z: number, r: number, save = false): Node => ({ x, y, z, r, hand: -1, save, k: 0, dir: 0, wait: 0, rise: 0, on: 0 });
const L = (hand: 0 | 1, lo: THREE.Vector3, hi: THREE.Vector3): Node => ({ ...N(lo.x, lo.y, lo.z, 4.6), hand, lo, hi });
/** The way up. The last place is the crown. */
const WAY = (): Node[] => [N(0, 12, 47, 7, true), N(5, 13.4, 38.5, 2.9), N(11.5, 16, 35, 2.7), L(0, new THREE.Vector3(20, 18, 32), new THREE.Vector3(27, 36, 27)), N(33.5, 38.4, 17.5, 3), N(35, 41.8, 9.5, 2.7), N(34, 45.2, 1.5, 2.7), N(31, 49, -6, 2.8), N(23, 53.6, -1, 4.8, true), N(22, 55.2, 10, 2.7), N(18.6, 56, 17.4, 2.6), N(12.4, 56.8, 22.6, 2.9), L(1, new THREE.Vector3(3, 57.4, 27), new THREE.Vector3(0, 67, 24)), N(0, CROWN, 1.5, OUTER, true)];

export class Climb {
  readonly nodes = WAY(); /** Furthest place reached and the last safe one, per player. */ readonly at = [0, 0]; readonly safe = [0, 0]; on = false; top = false; round = 0; hp = 0; open = false; readonly core = new THREE.Vector3(); wave = 0; cause = 'fall'; private waveV = 0; private waveHit = [false, false]; done = 0;
  onFall: ((p: Climber, to: THREE.Vector3) => void) | null = null; onTop: (() => void) | null = null; onRound: ((n: number) => void) | null = null; onHit: ((at: THREE.Vector3, d: number, by: Climber) => void) | null = null;
  private readonly stones: THREE.InstancedMesh; private readonly runes: THREE.InstancedMesh; private readonly crown = new THREE.Group(); private crownMover: Mover; private readonly coreMesh: THREE.Mesh; private readonly halo: THREE.Mesh; private readonly waveMesh: THREE.Mesh; private readonly fire: Emitter; private script: Script | null = null; private t = 0; private rockT = 5; private coreK = 0; private hurtK = 0; private readonly rng: Rng; private arrows: ArrowWidget[] = []; private readonly col = new THREE.Color(); private stood = 0; private readonly off = new THREE.Vector3(); readonly tray = [new THREE.Vector3(), new THREE.Vector3()]; private grab = 0;

  constructor(private readonly ctx: Ctx, private readonly giant: Colossus, private readonly players: Climber[], combat: Combat, private readonly marks: Marks, private readonly shots: Shots, private readonly tune: (typeof GIANT)[number], private readonly diff: number, seed: number, waveMat: THREE.Material) {
    this.rng = new Rng(seed); const { scene, physics } = ctx, one = slab(0, 3, 0, Math.PI * 2, 0, 0, new Rng(4), 4.2), top = rockMaterial({ dark: '#8d7a66', light: '#e2cda8', cracks: 0, scale: 0.9, relief: 0.6 }), side = rockMaterial({ dark: '#2c2428', light: '#8a786c', cracks: 1.2, crackHeight: 2, scale: 0.8 });
    this.stones = new THREE.InstancedMesh(one.geo, [top, side], this.nodes.length); this.stones.frustumCulled = false; this.stones.castShadow = this.stones.receiveShadow = true; this.stones.visible = false; scene.add(this.stones);
    this.runes = new THREE.InstancedMesh(new THREE.RingGeometry(0.87, 0.93, 40, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), this.nodes.length); this.runes.frustumCulled = false; this.runes.visible = false; this.runes.renderOrder = 4; scene.add(this.runes);
    this.nodes.forEach((n, i) => {
      if (i === this.nodes.length - 1) return; toWorld(n.x, n.y, n.z, _a);
      if (n.hand >= 0) n.mover = physics.mover(null, _a, [RAPIER.ColliderDesc.cuboid(4.7, 0.6, 6).setTranslation(0, -0.6, 0)]); else n.mover = physics.mover(null, _a, [RAPIER.ColliderDesc.cylinder(0.8, n.r - 0.12).setTranslation(0, -0.8, 0)]);
      this.runes.setColorAt(i, this.col.set('#ffb23e')); });
    this.runes.setColorAt(this.nodes.length - 1, this.col);
    // The crown: ten stones in a ring, with gold points; the gate is in front, where his palm comes.
    const parts: THREE.BufferGeometry[] = [], A = Math.PI * 2, crng = new Rng(11); for (let i = 0; i < 10; i++) parts.push(tint(slab(INNER, OUTER, (i / 10) * A, ((i + 1) / 10) * A, 0, 0, crng, 3).geo, '#ffffff')); const g = join(parts), p = g.getAttribute('position'), nr = g.getAttribute('normal'), c = g.getAttribute('color') as THREE.BufferAttribute, hot = new THREE.Color('#d9c29c'), dark = new THREE.Color('#57494a'); for (let i = 0; i < p.count; i++) { const k = p.getY(i) > -0.16 && nr.getY(i) > 0.5 ? hot : dark; c.setXYZ(i, k.r, k.g, k.b); }
    const ring = new THREE.Mesh(g, rockMaterial({ dark: '#7a6d68', light: '#ffffff', cracks: 0, scale: 0.7, relief: 0.7, vertexColors: true })); ring.castShadow = ring.receiveShadow = true; this.crown.add(ring);
    const tip = new THREE.CylinderGeometry(0.12, 1.55, 4.6, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.5).translate(0, 2.2, 0), gold = new THREE.InstancedMesh(tip, new THREE.MeshStandardMaterial({ color: '#ffc23c', metalness: 0.75, roughness: 0.3, emissive: '#7a3c00', emissiveIntensity: 0.5, flatShading: true }), 13), shapes: RAPIER.ColliderDesc[] = []; let k = 0;
    for (let i = 0; i < 12; i++) { const a = (i / 12) * A, h = OUTER * Math.tan(Math.PI / 12); _q.setFromAxisAngle(UP, a); shapes.push(RAPIER.ColliderDesc.cuboid(h, 0.7, (OUTER - INNER) / 2).setTranslation(Math.sin(a) * (OUTER + INNER) / 2, -0.7, Math.cos(a) * (OUTER + INNER) / 2).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })); }
    // The gate looks along the world's -Z.
    for (let i = 0; i < 16; i++) { const a = (i / 16) * A; if (Math.cos(a) < -0.75) continue; _q.setFromEuler(new THREE.Euler(0.16, a, 0, 'YXZ')); gold.setMatrixAt(k++, _m.compose(_a.set(Math.sin(a) * (OUTER - 0.55), -0.1, Math.cos(a) * (OUTER - 0.55)), _q, _s.set(1, i % 2 ? 0.8 : 1.15, 1))); _q.setFromAxisAngle(UP, a); shapes.push(RAPIER.ColliderDesc.cuboid(1.3, 1.5, 0.3).setTranslation(Math.sin(a) * (OUTER - 0.4), 1.4, Math.cos(a) * (OUTER - 0.4)).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })); } gold.count = k; gold.castShadow = true; this.crown.add(gold);
    toWorld(0, CROWN, 1.5, _a); this.crownMover = physics.mover(this.crown, _a, shapes, { tag: { noGrab: false } }); physics.cylinder(_b.copy(_a).setY(_a.y + 1), 2.3, 4); scene.add(this.crown); this.crown.visible = false; toWorld(0, CROWN + 2.4, 1.5, this.core);
    this.coreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(2.5, 1), new THREE.MeshStandardMaterial({ color: '#5a2a1c', emissive: '#ff5410', emissiveIntensity: 0.4, roughness: 0.4, flatShading: true })); this.coreMesh.position.copy(this.core); this.coreMesh.castShadow = true; this.coreMesh.visible = false; scene.add(this.coreMesh);
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(3.7, 0.16, 6, 40), new THREE.MeshBasicMaterial({ color: '#ffd24a' })); this.halo.position.copy(this.core); this.halo.visible = false; scene.add(this.halo);
    this.waveMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.08, 1, 40, 3, true).translate(0, 0.5, 0), waveMat); this.waveMesh.visible = false; this.waveMesh.frustumCulled = false; scene.add(this.waveMesh); this.fire = ctx.fx.emitter('fire', { position: _a.copy(this.core).setY(this.core.y + 0.5), scale: 3.4, rate: 1.4 }); this.fire.active = false;
    const self = this, target: Target = { team: 1, radius: 2.9, get alive() { return self.top; }, center: (o) => o.copy(self.core), hurt: (h) => { const by = players.find((q) => q.fighter === h.by); if (!by) return false; if (!self.open) { ctx.audio.sfx('block', { at: h.at }); ctx.fx.burst('spark', h.at, {}); return false; } self.strike(h.heavy ? 1.7 : 1, h.at, by); return true; } }; combat.targets.push(target);
  }

  // ---- Beginning, going on, losing ----
  /** `from` is a place on the way: 0 the foot, 8 the shoulder, 12 the crown. */
  begin(from: number, round = 1): void {
    this.on = true; this.t = 0; this.stones.visible = this.runes.visible = this.crown.visible = this.coreMesh.visible = true; this.at.fill(from); this.safe.fill(from); this.marks.clear(); this.shots.clear(); this.wave = 0; this.open = false; this.top = false; this.rockT = 6; this.script = null; for (const n of this.nodes) { n.k = 0; n.dir = 0; n.wait = 0; }
    for (const p of this.players) { p.edge = 5; p.mid.copy(toWorld(0, 0, 1.5, _a)); p.groundAt = (x, z) => this.floor(x, z); } if (from === this.nodes.length - 1) this.arrive(round);
  }
  end(): void { this.on = false; this.top = false; this.open = false; this.script = null; this.wave = 0; this.waveMesh.visible = false; this.fire.active = false; this.halo.visible = false; this.marks.clear(); this.shots.clear(); for (const a of this.arrows) a.remove(); this.arrows = []; this.giant.d.offer(0, null); this.giant.d.offer(1, null); }
  hide(): void { this.end(); this.stones.visible = this.runes.visible = this.crown.visible = this.coreMesh.visible = false; }
  widgets(): void { for (const a of this.arrows) a.remove(); this.arrows = this.players.map((p) => this.ctx.ui.hud.arrow({ view: p.id, icon: 'fire', tone: 'gold' })); }
  /** All stones are up already. */ ready(): void { for (const n of this.nodes) n.rise = 1; }
  end_arrows(): void { for (const a of this.arrows) a.remove(); this.arrows = []; }
  /** Where a player stands after a fall. */
  refuge(i: number, out: THREE.Vector3): THREE.Vector3 { const n = this.nodes[this.safe[i]], side = this.players.length > 1 ? (i ? -1.6 : 1.6) : 0; if (this.safe[i] === this.nodes.length - 1) return toWorld(side * 1.4, CROWN + 0.1, 10.2, out); return toWorld(n.x + side, n.y + 0.1, n.z, out); }
  /** Height of the nearest thing to stand on below the hero; NaN never. */
  private floor(x: number, z: number): number { let y = HOME.y; const lx = HOME.x - x, lz = HOME.z - z; for (const n of this.nodes) if (Math.hypot(lx - n.x, lz - n.z) < n.r) y = Math.max(y, HOME.y + n.y); return y; }
  private last(): number { return this.nodes.length - 1; }

  step(dt: number): void {
    if (!this.on) return; this.t += dt; const { players, nodes, giant } = this;
    nodes.forEach((n, i) => { n.rise = Math.min(1, n.rise + dt * 0.9 * (this.t > i * 0.16 ? 1 : 0)); n.on = 0; });
    for (const p of players) {
      const i = p.id; if (!p.up) continue; const lx = HOME.x - p.pos.x, ly = p.pos.y - HOME.y, lz = HOME.z - p.pos.z;
      nodes.forEach((n, j) => { const inside = n.hand >= 0 ? Math.abs(lx - n.x) < 4.9 && Math.abs(lz - n.z) < 6.2 : Math.hypot(lx - n.x, lz - n.z) < n.r + 0.4; if (inside && p.motor.grounded && Math.abs(ly - n.y) < 1.2) { n.on++; if (j > this.at[i] || (n.hand < 0 && j !== this.at[i])) this.at[i] = j; if (n.save && j > this.safe[i]) this.save(p, j); } });
      const base = nodes[this.safe[i]].y, low = this.safe[i] === this.last() ? CROWN - 6 : this.safe[i] > 0 ? base - 11 : 3; if (ly < low) this.onFall?.(p, this.refuge(i, _c));
    }
    nodes.forEach((n) => { if (n.hand >= 0) this.lift(n, dt); });
    if (!this.top && players.some((p) => p.up && this.at[p.id] === this.last() && p.motor.grounded)) this.arrive(1);
    if (this.script?.next().done) this.script = null; if (!this.top) this.stonefall(dt); this.stepWave(dt); void giant;
  }
  private save(p: Climber, j: number): void { this.safe[p.id] = j; if (j === 0) return; const n = this.nodes[j]; p.heal(1); this.ctx.audio.sfx('checkpoint', { at: p.pos }); this.ctx.fx.burst('heal', p.pos, { scale: 1.4 }); this.ctx.fx.ring(toWorld(n.x, n.y + 0.2, n.z, _a), { from: 1, to: Math.min(8, n.r + 2), life: 0.7, color: '#ffd76a', glow: 1.5 }); if (j !== this.last()) this.giant.say('magB', true); }
  /** A palm waits below, carries you up, waits until you are off, and comes back. */
  private lift(n: Node, dt: number): void {
    const need = this.players.some((p) => p.up && Math.abs(this.nodes.indexOf(n) - this.at[p.id]) <= 1); n.wait += dt; if (n.on === 0 && n.k <= 0) n.wait = 0;
    if (n.k <= 0 && n.on > 0 && n.wait > 0.45) { if (n.dir !== 1) { n.dir = 1; this.ctx.audio.sfx('whoosh', { at: toWorld(n.x, n.y, n.z, _a), pitch: 0.5 }); this.giant.d.mood = 0.35; } } if (n.k >= 1) { if (n.on > 0) n.wait = 0; else if (n.wait > 1.4) n.dir = -1; }
    const was = n.k; n.k = clamp(n.k + (n.dir * dt) / 3.4); if (was > 0 && n.k <= 0) { n.dir = 0; n.wait = 0; } const e = smooth(n.k); n.x = lerp(n.lo!.x, n.hi!.x, e); n.y = lerp(n.lo!.y, n.hi!.y, e); n.z = lerp(n.lo!.z, n.hi!.z, e); n.mover!.moveTo(toWorld(n.x, n.y, n.z, _a));
    const show = need || n.on > 0 || n.k > 0; this.giant.d.offer(n.hand as 0 | 1, show || !this.top ? this.tray[n.hand].set(n.x, n.y - 2.75, n.z - 8) : null);
  }
  /** Now and then a stone rolls off his head. The shadow says where. */
  private stonefall(dt: number): void {
    if ((this.rockT -= dt) > 0) return; const up = this.players.filter((p) => p.up); if (!up.length) return; this.rockT = lerp(6.5, 2.4, (this.diff - 1) / 4) * this.rng.range(0.8, 1.2); const p = this.rng.pick(up), i = Math.min(this.last() - 1, this.at[p.id] + (this.rng.chance(0.4) ? 1 : 0)), n = this.nodes[i]; if (n.hand >= 0 && n.k > 0) return;
    toWorld(n.x + this.rng.range(-1, 1), n.y, n.z + this.rng.range(-1, 1), _b); toWorld(n.x * 0.4, 74, n.z * 0.4, _a); this.shots.lob(_a, _b, lerp(2.3, 1.35, (this.diff - 1) / 4), 2.3, 1.1, 7, 'rock'); this.ctx.audio.sfx('crumble', { at: _a, volume: 0.8 });
  }

  // ---- On the crown ----
  private arrive(round: number): void {
    if (this.top) return; this.top = true; this.round = round; this.hp = this.tune.core; for (const p of this.players) if (p.up) { this.at[p.id] = this.last(); this.safe[p.id] = this.last(); if (p.pos.y < HOME.y + CROWN - 3) { p.motor.teleport(this.refuge(p.id, _a)); } } this.onTop?.(); this.script = this.fight(); this.giant.d.offer(1, null); this.giant.d.offer(0, null);
  }
  *wait(t: number): Script { for (let u = 0; u < t; u += DT) yield; }
  private *fight(): Script {
    const { ctx, tune, diff } = this; yield* this.wait(1.6);
    for (;;) {
      const r = this.round, waves = Math.min(4, r + (diff > 3 ? 1 : 0)); 
      if (r !== 2 || diff > 2) for (let i = 0; i < waves; i++) { yield* this.ring(r); yield* this.wait(lerp(1.5, 0.75, (diff - 1) / 4)); }
      if (r >= 2 || diff > 2) { for (let i = 0; i < tune.pops + r; i++) { this.pop(); yield* this.wait(lerp(0.62, 0.32, (diff - 1) / 4)); if (r === 3 && diff > 3 && i === 3) this.script2 = this.ring(r); } yield* this.wait(1.5); }
      this.open = true; this.giant.d.flash(0.5); ctx.audio.sfx('gem_big', { at: this.core }); ctx.ui.banner(s('hitNow'), { tone: 'gold', seconds: 1.2 }); ctx.fx.ring(this.core, { from: 2, to: 9, life: 0.5, color: '#ffe08a', glow: 1.8 });
      for (let u = 0; u < tune.open && this.open; u += DT) { if (this.script2?.next().done) this.script2 = null; yield; }
      if (this.open) { this.open = false; ctx.audio.sfx('ui_back', { volume: 0.7 }); this.giant.d.play('laugh'); this.giant.say('magG'); } yield* this.wait(1.1); while (this.round !== r && this.done < 1.2) { this.done += DT; yield; } this.done = 0;
    }
  }
  private script2: Script | null = null;
  /** A ring of fire runs outwards from the core: jump over it. */
  private *ring(r: number): Script {
    const T = lerp(0.95, 0.6, (this.diff - 1) / 4), m = this.marks.take('ring', this.core.x, HOME.y + CROWN, this.core.z, INNER + 2.4, INNER); this.ctx.audio.sfx('whoosh', { at: this.core, pitch: 0.6 }); for (let u = 0; u < T; u += DT) { m.k = u / T; yield; } this.marks.drop(m); while (this.wave > 0) yield;
    this.wave = INNER; this.waveV = lerp(5.4, 8.2, (this.diff - 1) / 4) + r * 0.4; this.waveHit = [false, false]; this.ctx.audio.sfx('explosion', { at: this.core, pitch: 0.8 }); this.ctx.audio.sfx('giant_slam', { at: this.core, volume: 0.6, pitch: 1.3 }); this.ctx.engine.shake(0.35);
  }
  private stepWave(dt: number): void {
    if (this.wave <= 0) return; this.wave += this.waveV * dt; if (this.wave > OUTER + 0.6) { this.wave = 0; return; }
    for (const p of this.players) { if (!p.up || this.waveHit[p.id]) continue; const d = Math.hypot(p.pos.x - this.core.x, p.pos.z - this.core.z); if (Math.abs(d - this.wave) < 0.62 && p.pos.y < HOME.y + CROWN + 1.0) { this.waveHit[p.id] = true; this.cause = 'wave'; p.hurt(this.core, 7, 'fire'); } }
  }
  private pop(): void { const p = this.rng.pick(this.players), lead = this.rng.chance(0.5) ? 0.5 : 0; _b.copy(p.pos).addScaledVector(p.vel, lead); if (!lead) { _b.x += this.rng.range(-5, 5); _b.z += this.rng.range(-5, 5); } _a.subVectors(_b, this.core).setY(0); const d = clamp(_a.length(), INNER + 2, OUTER - 1.6); _a.normalize().multiplyScalar(d); _b.set(this.core.x + _a.x, HOME.y + CROWN, this.core.z + _a.z); this.shots.lob(_c.copy(this.core), _b, lerp(1.9, 1.15, (this.diff - 1) / 4), 2.3, 0.85, 11); this.ctx.audio.sfx('lava_bubble', { at: this.core, volume: 1 }); }
  private strike(d: number, at: THREE.Vector3, by: Climber): void {
    this.hp -= d; this.hurtK = 1; const { ctx, giant } = this; ctx.audio.sfx('hit_heavy', { at, jitter: 0.1 }); ctx.fx.burst('hit_heavy', at, { scale: 1.3 }); ctx.fx.burst('lava_pop', at, {}); ctx.engine.shake(0.3); giant.d.flash(0.8); this.onHit?.(at, d, by); if (this.hp > 0) return;
    this.open = false; this.done = 0; ctx.engine.hitStop(0.12); ctx.engine.slowmo(0.35, 0.7); ctx.engine.post.pulse({ flash: 0.6, color: '#ffc070' }, 0.5); ctx.fx.burst('explosion', this.core, { scale: 2.4 }); ctx.fx.burst('lava_splash', this.core, { scale: 3 }); ctx.audio.sfx('explosion', { at: this.core }); giant.d.play('hurt', { side: 1 }); const r = this.round++; if (r < 3) { this.hp = this.tune.core; for (const p of this.players) p.heal(1); } else this.script = null; this.onRound?.(r);
  }

  draw(dt: number, playing: boolean): void {
    if (!this.stones.visible) return; this.stood += dt; const next = this.players.length > 1 ? Math.min(...this.players.map((p) => this.at[p.id])) + 1 : this.at[0] + 1;
    this.nodes.forEach((n, i) => { const e = smooth(n.rise), end = i === this.last(); if (n.hand >= 0 || end) this.stones.setMatrixAt(i, OFF); else { const k = (n.r / 3) * (0.6 + 0.4 * e); _q.setFromAxisAngle(UP, i * 1.7); toWorld(n.x, lerp(-8, n.y, e), n.z, _a); this.stones.setMatrixAt(i, _m.compose(_a, _q, _s.set(k, i === 0 ? 1 : 0.62, k))); }
      const hot = i === next && playing; const r = (end ? 0 : n.hand >= 0 ? 4 : n.r) * (hot ? 1 + Math.sin(this.stood * 6) * 0.05 : 1); toWorld(n.x, n.y + 0.1, n.z, _a); this.runes.setMatrixAt(i, r && e > 0.95 ? _m.compose(_a, _q.identity(), _s.set(r, 1, r)) : OFF); this.runes.setColorAt(i, this.col.set(hot ? '#ffe27a' : i <= this.at[0] ? '#5fd6ff' : '#c98a3a').multiplyScalar(hot ? 1.6 : 0.8)); });
    this.stones.instanceMatrix.needsUpdate = this.runes.instanceMatrix.needsUpdate = true; if (this.runes.instanceColor) this.runes.instanceColor.needsUpdate = true;
    this.coreK = damp(this.coreK, this.open ? 1 : 0, 9, dt); this.hurtK = damp(this.hurtK, 0, 7, dt); const m = this.coreMesh.material as THREE.MeshStandardMaterial, w = 1 + Math.sin(this.stood * 7) * 0.05 * this.coreK + this.hurtK * 0.2; this.coreMesh.scale.setScalar(lerp(0.82, 1.1, this.coreK) * w); this.coreMesh.rotation.y += dt * (0.4 + this.coreK * 2.4); m.emissiveIntensity = 0.35 + this.coreK * (1.7 + Math.sin(this.stood * 7) * 0.5) + this.hurtK * 2.5; m.color.set('#5a2a1c').lerp(this.col.set('#ffc04a'), this.coreK); this.halo.visible = this.coreK > 0.05; this.halo.scale.setScalar(this.coreK * (1 + Math.sin(this.stood * 9) * 0.06)); this.halo.rotation.set(Math.PI / 2 + Math.sin(this.stood * 2) * 0.35, this.stood * 1.5, 0); this.fire.active = this.top;
    this.waveMesh.visible = this.wave > 0; if (this.wave > 0) { this.waveMesh.position.set(this.core.x, HOME.y + CROWN - 0.1, this.core.z); this.waveMesh.scale.set(this.wave, 1.5, this.wave); }
    for (const p of this.players) { const a = this.arrows[p.id]; if (!a) continue; if (!playing || this.top) { a.hide(); continue; } const n = this.nodes[Math.min(this.last(), this.at[p.id] + 1)]; toWorld(n.x, n.y + 2, n.z, _a).project(p.cam.camera); a.at(_a.x, _a.y, _a.z > 1); } void this.grab;
  }
  /** What the camera of a player looks at: the next place, a little past it, and his face. */
  view(p: Climber, out: THREE.Vector3): THREE.Vector3 {
    if (this.top) return out.copy(this.core).setY(this.core.y - 0.6); const n = this.nodes[Math.min(this.last(), this.at[p.id] + 1)]; toWorld(n.x, n.y + 1, n.z, out); _b.subVectors(out, p.pos).setY(0); const d = _b.length(); if (d > 0.5) out.addScaledVector(_b.divideScalar(d), 7); out.lerp(_c.copy(this.giant.head), 0.16); out.y = Math.min(out.y, p.pos.y + 4.5); return out;
  }
  hint(p: Climber): string | null { if (!p.up) return null; if (this.top) return this.open ? s('coreHit', { k: key(this.ctx, p.id, 'attack') }) : null; const n = this.nodes[Math.min(this.last(), this.at[p.id] + 1)]; return n.hand >= 0 && n.k <= 0.02 ? s('grabbed') : this.at[p.id] < 2 && this.t % 14 < 4 ? s('coreRun') : null; }

  // ---- A player made of rules, for the simulation ----
  think(p: Climber, skill: number, dt: number): void {
    const q = p.pad; q.world = true; q.x = q.y = 0; q.jump = q.jumpHeld = q.attack = q.attackHeld = q.dash = q.use = false; if (!p.up || skill <= 0) return; const m = p.motor, wx = p.pos.x, wz = p.pos.z; let tx = wx, tz = wz, run = 0;
    if (!this.top) {
      const i = this.at[p.id], cur = this.nodes[i], nx = this.nodes[Math.min(this.last(), i + 1)], ride = cur.hand >= 0 && cur.k < 0.98, wait = nx.hand >= 0 && nx.k > 0.02 && cur.hand < 0; const go = ride || wait ? cur : nx; toWorld(go.x, go.y, go.z + (go === nx && i + 1 === this.last() ? 9 : 0), _a); tx = _a.x; tz = _a.z; const d = Math.hypot(tx - wx, tz - wz); run = d > 0.7 ? 1 : 0;
      if (go === nx) { toWorld(cur.x, cur.y, cur.z, _b); const lx = Math.abs(wx - _b.x), lz = Math.abs(wz - _b.z), edge = cur.hand >= 0 ? Math.max(lx / 4.7, lz / 6) > 0.8 : Math.hypot(wx - _b.x, wz - _b.z) > cur.r - 0.9; const fwd = (wx - _b.x) * (tx - wx) + (wz - _b.z) * (tz - wz) > 0; if (m.grounded && edge && fwd) q.jump = true; if (!m.grounded && m.vel.y < -1.5 && (d > nx.r - 0.4 ? p.pos.y < _a.y + 3 : p.pos.y < _a.y + 0.2)) q.jump = true; q.jumpHeld = q.jump || !m.grounded; if (!m.grounded && d < 1) run = 0.3; }
    } else {
      const cx = wx - this.core.x, cz = wz - this.core.z, r = Math.hypot(cx, cz) || 1, quick = skill / 5; let want = this.open ? 3.9 : 9; let bx = 0, bz = 0; for (const k of this.marks.list) if (k.on && k.kind === 'disc') { const d = Math.hypot(wx - k.x, wz - k.z); if (d < k.a + 1.2 && k.k > 1 - quick * 0.95) { bx += (wx - k.x) / (d || 1); bz += (wz - k.z) / (d || 1); } }
      if (bx || bz) { tx = wx + bx * 4 - (cz / r) * 1.5; tz = wz + bz * 4 + (cx / r) * 1.5; run = 1; } else { tx = this.core.x + (cx / r) * want; tz = this.core.z + (cz / r) * want; run = Math.hypot(tx - wx, tz - wz) > 0.5 ? 1 : 0; }
      if (this.wave > 0 && this.wave < r && r - this.wave < this.waveV * 0.24 + 0.6 && m.grounded && this.grabbed(p.id, quick)) q.jump = true; q.jumpHeld = q.jump || !m.grounded; if (this.open && r < 5.2) { m.yaw = Math.atan2(-cx, -cz); q.attack = Math.floor(this.t * 60) % Math.round(lerp(26, 12, quick)) === 0; } want = 0;
    }
    const dx = tx - wx, dz = tz - wz, d = Math.hypot(dx, dz) || 1; q.x = (dx / d) * run; q.y = (dz / d) * run; void dt;
  }
  private readonly seen = [0, 0]; private readonly luck = [true, true];
  private grabbed(i: number, quick: number): boolean { const id = Math.floor(this.t / 1.2); if (this.seen[i] !== id) { this.seen[i] = id; this.luck[i] = this.rng.chance(0.45 + quick * 0.52); } return this.luck[i]; }
  dispose(): void { this.stones.dispose(); this.runes.dispose(); void this.off; void this.crownMover; }
}
