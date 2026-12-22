// Skeletons with pickaxes. They come for the presents: walk where they can, dig where they cannot, and run off with the
// loot. A good hit makes them drop it; lava turns them into a puff of bones.
import * as THREE from 'three';
import type { MoveIntent } from '../../core/types';
import { emptyIntent } from '../../core/types';
import type { Character } from '../../game/character';
import type { Fighter } from '../../game/combat';
import { B, HARDNESS, SOLID } from '../../voxel';
import { VoxelMotor } from './motor';
import { Walker } from './path';
import type { Game } from './game';

const _v = new THREE.Vector3();
export class Raider {
  readonly motor: VoxelMotor; readonly walker: Walker; readonly intent: MoveIntent = emptyIntent(); fighter!: Fighter;
  active = false; /** Carries a present. */ loot = false; readonly goal = new THREE.Vector3(); readonly exit = new THREE.Vector3(); private think = 0; private digT = 0; private hit = 0; private gone = 0; private stuck = 0; mad = false; by: 'none' | 'hit' | 'lava' = 'none';
  constructor(readonly game: Game, readonly body: Character, readonly index: number) { this.motor = new VoxelMotor(game.world, { x: 1, y: 90, z: 1 }, { speed: 6.2 }); this.motor.state = 'off'; this.walker = new Walker(game.world, this.motor); }
  spawn(at: THREE.Vector3Like, goal: THREE.Vector3Like, hp: number, speed: number): void {
    this.active = true; this.loot = false; this.gone = 0; this.stuck = 0; this.by = 'none'; this.motor.tuning.speed = speed; this.motor.teleport(at); this.goal.copy(goal as THREE.Vector3); this.exit.copy(at as THREE.Vector3); this.think = this.index * 0.17; this.fighter.maxHp = hp; this.fighter.revive(at); this.fighter.invuln = 0.3; this.body.visible = true; this.body.anim.once('Skeletons_Spawn_Ground', { seconds: 1.1 }); this.motor.state = 'frozen'; this.fighter.frozen = 1; this.game.ctx.fx.burst('dust', this.motor.pos); this.game.sfx('dig', this.motor.pos, 0.7, 0.7);
  }
  step(dt: number): void {
    if (!this.active) return; const { motor: m, intent: w, game: g, fighter: f } = this; w.x = w.z = 0; w.jump = w.jumpHeld = w.attack = w.attackHeld = false;
    if (!f.alive) { this.gone += dt; m.step(dt, w); if (this.gone > 1.6) { g.ctx.fx.burst('smoke_puff', m.pos); this.active = false; this.body.visible = false; m.state = 'off'; } return; }
    if (g.world.lavaDepth(m.pos.x, m.pos.y + 0.05, m.pos.z) > 0.1) { this.by = 'lava'; g.ctx.fx.burst('lava_splash', m.pos); g.ctx.fx.burst('ko_stars', m.pos); g.sfx('splash_lava', m.pos, 0.8); g.sfx('ko', m.pos, 0.7); g.combat.ko(f, 'lava'); this.gone = 1.7; return; }
    const target = this.loot ? this.exit : this.goal, far = _v.copy(target).sub(m.pos).length(), foe = g.nearestMiner(m.pos), fd = foe ? foe.motor.pos.distanceTo(m.pos) : 99;
    if (!this.loot && foe && fd < 3.4 && Math.abs(foe.motor.pos.y - m.pos.y) < 2) { // a duel comes first
      const dx = foe.motor.pos.x - m.pos.x, dz = foe.motor.pos.z - m.pos.z; if (fd > 1.7) { w.x = dx / fd * 0.8; w.z = dz / fd * 0.8; } else m.yaw = Math.atan2(dx, dz);
      if ((this.hit -= dt) <= 0 && fd < 2.2) { this.hit = 1.5; this.body.anim.once('Melee_1H_Attack_Chop', { seconds: 0.55, arms: true }); this.windup = 0.3; }
    } else {
      if ((this.think -= dt) <= 0) { this.think = 0.9 + this.index * 0.03; if (g.pathBudget()) this.walker.seek(target.x, target.y, target.z, 1); }
      const r = this.walker.drive(dt, w); if (r === 'stuck') this.think = 0;
      if ((r === 'done' && far > 2.2) || this.stuck > 0.8) this.tunnel(dt, target); else this.digT = 0;
      this.stuck = m.pace < 0.08 && far > 2.2 ? this.stuck + dt : Math.max(0, this.stuck - dt * 2);
    }
    if (this.windup > 0 && (this.windup -= dt) <= 0 && foe && fd < 2.6) foe.hurt((foe.motor.pos.x - m.pos.x) * 4, 7, (foe.motor.pos.z - m.pos.z) * 4);
    if (far < 2.2 && !this.loot && g.onRaid?.(this)) { this.loot = true; this.think = 0; m.tuning.speed *= 0.62; }
    else if (far < 2.4 && this.loot) { g.onEscape?.(this); g.ctx.fx.burst('smoke_puff', m.pos); this.active = false; this.body.visible = false; m.state = 'off'; f.alive = false; return; }
    g.combat.control(f, w, dt); m.step(dt, w); m.push.set(0, 0, 0);
  }
  private windup = 0;
  /** No way: straight on through whatever is there, one block at a time. */
  private tunnel(dt: number, target: THREE.Vector3): void {
    const { motor: m, game: g } = this, W = g.world, dx = target.x - m.pos.x, dz = target.z - m.pos.z, d = Math.hypot(dx, dz) || 1, y = Math.floor(m.pos.y + 0.05), ax = Math.abs(dx) > Math.abs(dz), sx = ax ? Math.sign(dx) : 0, sz = ax ? 0 : Math.sign(dz), x = Math.floor(m.pos.x) + sx, z = Math.floor(m.pos.z) + sz, rise = target.y - m.pos.y > 1.5 ? 1 : 0;
    m.yaw = Math.atan2(dx, dz); this.intent.x = dx / d * 0.5; this.intent.z = dz / d * 0.5;
    for (const k of [1 + rise, rise, 2 + rise, 0]) { const id = W.get(x, y + k, z); if (!SOLID[id] || HARDNESS[id] === Infinity || id === B.obsidian || (k === 0 && rise)) continue; if (this.digT <= 0) this.digT = Math.max(0.35, HARDNESS[id] * 1.15) / g.raidDig; this.digT -= dt; if (Math.random() < dt * 5) { W.cubes.chip(id, x + 0.5, y + k + 0.5, z + 0.5, -sx, 0, -sz); g.sfx('dig', m.pos, 0.35, 0.9); } this.body.anim.once('Pickaxe', { arms: true, seconds: 0.45 }); if (this.digT <= 0) { W.break(x, y + k, z, 8); g.sfx('break_block', m.pos, 0.6); this.think = 0; } return; }
    if (m.grounded && this.stuck > 1.5) { this.intent.jump = this.intent.jumpHeld = true; this.stuck = 0; }
  }
}
