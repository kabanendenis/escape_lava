// The people of the valley. They wait to be fetched, follow, run from lava, complain when there is no way, and cheer.
// Whoever is caught by lava is carried off by a red balloon: a pity for the score, but nobody is hurt.
import * as THREE from 'three';
import type { MoveIntent } from '../../core/types';
import { emptyIntent } from '../../core/types';
import type { HeroId } from '../../core/assets';
import type { Character } from '../../game/character';
import { VoxelMotor } from './motor';
import { Walker, footing } from './path';
import type { Game } from './game';
import type { Miner } from './miner';
import type { Airship } from './props';
import { s, type Key } from './strings';

export type FolkState = 'wait' | 'follow' | 'go' | 'home' | 'lost';
export interface FolkOptions { hero: HeroId; name: Key; at: THREE.Vector3Like; yaw?: number; scale?: number; /** Where this person wants to be in the end. */ home?: THREE.Vector3Like; /** Words when found. */ hello?: Key }
const _v = new THREE.Vector3(), _step = new THREE.Vector3();

export class Folk {
  readonly motor: VoxelMotor; readonly walker: Walker; readonly intent: MoveIntent = emptyIntent(); state: FolkState = 'wait'; readonly home = new THREE.Vector3(); readonly goal = new THREE.Vector3();
  leader: Miner | null = null; private think = 0; private noWay = 0; private reach = 13; private lostFor = 0; private talkT = 0; private wave = 0; /** Height the balloon has carried them. */ away = 0; panic = false; hurry = 0; private slot: number;
  constructor(readonly game: Game, readonly body: Character, readonly o: FolkOptions, readonly index: number) {
    this.motor = new VoxelMotor(game.world, o.at, { speed: 8.6 }); this.motor.yaw = this.motor.prevYaw = o.yaw ?? 0; this.walker = new Walker(game.world, this.motor); this.home.copy((o.home ?? o.at) as THREE.Vector3); this.think = index * 0.13; this.slot = index;
  }
  get name(): string { return s(this.o.name); }
  get saved(): boolean { return this.state === 'home'; }
  say(k: Key, force = false): void { if (this.talkT > 0 && !force) return; this.talkT = 7; this.game.say(this.name, s(k), this.o.hero); }
  follow(m: Miner): void { this.leader = m; if (this.state === 'wait') { this.say(this.o.hello ?? 'hello1', true); this.game.sfx('npc_voice', this.motor.pos); this.body.anim.once('Cheering', { seconds: 0.8 }); } this.state = 'follow'; this.think = 0; }
  /** Climb on deck: safe for good, and flies away with the ship. */
  private ship: Airship | null = null;
  board(ship: Airship): void { const p = this.motor.pos; this.game.ctx.fx.burst('snow_puff', p); this.ship = ship; ship.deck(this.index, p); this.motor.prev.copy(p); this.motor.vel.set(0, 0, 0); this.motor.yaw = this.motor.prevYaw = 0; this.game.ctx.fx.burst('snow_puff', p); this.game.sfx('double_jump', p, 0.7); this.body.anim.once('Cheering', { seconds: 1.2 }); }
  goTo(p: THREE.Vector3Like): void { this.goal.copy(p as THREE.Vector3); this.state = 'go'; this.think = 0; }

  step(dt: number): void {
    const { motor: m, intent: w, game: g } = this; w.x = w.z = 0; w.jump = w.jumpHeld = false; this.talkT = Math.max(0, this.talkT - dt);
    if (this.state === 'lost') { this.away += dt; m.prev.copy(m.pos); m.pos.y += Math.min(6, this.away * 5) * dt; m.pos.x += Math.sin(this.away * 1.3) * dt * 0.8; if (this.away > 9) this.body.visible = false; return; }
    if (this.ship) { m.prev.copy(m.pos); this.ship.deck(this.index, m.pos); if ((this.wave -= dt) <= 0) { this.wave = 2.5 + this.index * 0.7; this.body.anim.once(this.index & 1 ? 'Cheering' : 'Waving', { seconds: 1.2 }); } return; }
    if (g.world.lavaDepth(m.pos.x, m.pos.y + 0.05, m.pos.z) > 0.15) { this.lose(); return; }
    const near = g.nearestMiner(m.pos), d = near ? near.motor.pos.distanceTo(m.pos) : 99;
    if (this.state === 'wait') {
      if (near && d < 10) m.faceYaw = Math.atan2(near.motor.pos.x - m.pos.x, near.motor.pos.z - m.pos.z);
      if ((this.wave -= dt) <= 0 && m.grounded) { this.wave = 3 + this.index; this.body.anim.once(this.panic ? 'Cheering' : 'Waving', { seconds: 1.4 }); if (d < 24) g.sfx('npc_voice', m.pos, 0.7); }
      const danger = g.world.seaLevel > m.pos.y - 0.4 || this.lavaClose(); if (danger) { this.flee(dt); if (!this.panic) { this.panic = true; this.say('panic'); } } else this.panic = false;
      if (danger && this.walker.drive(dt, w) === 'stuck') this.think = 0;
    } else m.faceYaw = null;
    if (this.state === 'follow' || this.state === 'go') this.travel(dt, d);
    if (this.state === 'home') { const t = this.walker.drive(dt, w, 0.7); if (t !== 'walk' && (this.wave -= dt) <= 0) { this.wave = 2.5 + this.index * 0.7; this.body.anim.once(this.index & 1 ? 'Cheering' : 'Waving', { seconds: 1.2 }); } }
    m.step(dt, w); m.push.set(0, 0, 0);
  }
  private lavaClose(): boolean { const w = this.game.world, p = this.motor.pos; for (let k = 0; k < 8; k++) if (w.lavaAt(Math.floor(p.x + NX[k] * 2), Math.floor(p.y), Math.floor(p.z + NZ[k] * 2))) return true; return false; }
  /** To the driest place nearby. */
  private flee(dt: number): void {
    if ((this.think -= dt) > 0) return; this.think = 1.2; const w = this.game.world, p = this.motor.pos; let best = -1, by = p.y;
    for (let k = 0; k < 8; k++) for (const r of [4, 8, 12]) { const f = footing(w, p.x + NX[k] * r, p.y + 3, p.z + NZ[k] * r, 0); if (f < 0) continue; const y = (f / w.grid.sy) | 0; if (y > by + 0.5) { by = y; best = f; } }
    if (best >= 0) this.walker.seek((best % w.grid.w) + 0.5, by, (((best / w.grid.w) | 0) % w.grid.d) + 0.5, 1);
  }
  private travel(dt: number, d: number): void {
    const { motor: m, walker: k, game: g } = this, target = this.state === 'go' ? this.goal : this.leader!.motor.pos, far = _v.copy(target).sub(m.pos).length(), keep = this.state === 'go' ? 1 : 2.2 + this.slot * 0.9;
    if ((this.think -= dt) <= 0 && (this.state === 'go' ? far > 0.8 : far > keep)) {
      this.think = 0.55 + this.index * 0.07; _step.copy(target); if (this.state === 'follow' && far > 15) this.leader!.footprint(m.pos, this.reach, _step); const ok = g.pathBudget() && k.seek(_step.x, _step.y, _step.z, this.state === 'go' ? 0 : 1);
      this.reach = ok ? Math.min(13, this.reach + 2) : this.reach > 3 ? this.reach * 0.6 : 13;
      // Lost for good behind a ledge: a brave hop along the footsteps of the leader.
      if (ok || far < 14) this.lostFor = 0; else if (this.state === 'follow' && (this.lostFor += this.think) > 5 && this.leader!.ahead(m.pos, _step)) { this.lostFor = 3; m.pos.copy(_step); m.prev.copy(_step); g.sfx('double_jump', m.pos); g.ctx.fx.burst('snow_puff', m.pos); }
      if (!ok && far > 6) { this.noWay += this.think; if (this.noWay > 5 && d < 26) { this.noWay = -6; this.say('noWay', true); } } else this.noWay = Math.max(0, this.noWay - 1);
    }
    if (this.state === 'follow' && far < keep) { k.stop(); this.intent.x = this.intent.z = 0; return; }
    const r = k.drive(dt, this.intent, far < 5 && this.state === 'follow' ? 0.8 : 1); if (r === 'stuck') this.think = 0;
    if (this.state === 'go' && far < 1.3) { this.state = 'home'; k.stop(); this.game.onHome?.(this); }
  }
  lose(): void { if (this.state === 'lost') return; this.state = 'lost'; this.away = 0; const p = this.motor.pos; this.game.sfx('splash_lava', p, 0.8); this.game.sfx('double_jump', p); this.game.ctx.fx.burst('lava_splash', p); this.say('balloon', true); this.motor.pos.y += 1; this.body.pose = 'Jump_Idle'; this.game.onLost?.(this); }
}
const NX = [1, -1, 0, 0, 0.7, 0.7, -0.7, -0.7], NZ = [0, 0, 1, -1, 0.7, -0.7, 0.7, -0.7];
