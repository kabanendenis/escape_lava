// What every arena can do: a floor that changes with round time, hazards that push, lava below, places to stand, and
// warnings the bots can read (the same ones people see).
import * as THREE from 'three';
import type { Ctx } from '../../../core/types';
import type { PackId } from '../../../core/assets';
import type { SkillLevel } from '../../../core/types';
import type { Tag } from '../../../core/physics';
import { clamp, type Rng } from '../../../core/math';
import type { Combat, Fighter, Hit } from '../../../game/combat';
import type { Kit } from '../../../game/kit';
import type { Lava } from '../../../fx/lava';
import type { Slabs } from '../slabs';
import { Nav } from '../nav';

export type ArenaId = 'ring' | 'ship' | 'frost' | 'gears';
export const ARENAS: readonly ArenaId[] = ['ring', 'ship', 'frost', 'gears'];
export interface ArenaDeps { ctx: Ctx; kit: Kit; combat: Combat; rng: Rng; /** How many fight: small duels start on a smaller floor. */ crowd: number; level: SkillLevel }
/** A place that will hurt: bots with quick eyes leave it. */
export interface Threat { x: number; z: number; r: number; /** Seconds until it strikes; 0 = now. */ soon: number; /** Low enough to jump over. */ low?: boolean }

/** Something that swings, rolls or falls and pushes whoever it meets. Hits keep the credit of the last attacker. */
export class Hazard {
  on = true; readonly balls: { p: THREE.Vector3; r: number }[] = []; private readonly cool = new Map<Fighter, number>();
  constructor(readonly object: THREE.Object3D, public power: number, public up: number, public damage: number) {}
  ball(x: number, y: number, z: number, r: number): this { this.balls.push({ p: new THREE.Vector3(x, y, z), r }); return this; }
  touch(combat: Combat, vel?: THREE.Vector3): void {
    if (!this.on) return; this.object.updateMatrixWorld();
    for (const f of combat.fighters) {
      if (!f.alive || f.invuln > 0 || (this.cool.get(f) ?? -9) > combat.time) continue; const m = f.motor;
      for (const b of this.balls) {
        _p.copy(b.p).applyMatrix4(this.object.matrixWorld);
        const dx = m.pos.x - _p.x, dz = m.pos.z - _p.z, y = clamp(_p.y, m.pos.y, m.pos.y + 2.2) - _p.y, r = b.r + 0.4; if (dx * dx + dz * dz + y * y > r * r) continue;
        const l = Math.hypot(dx, dz) || 1; _hit.damage = this.damage; _hit.knock.set((dx / l) * this.power + (vel ? vel.x * 0.5 : 0), this.power * this.up, (dz / l) * this.power + (vel ? vel.z * 0.5 : 0)); _hit.at.copy(m.pos).setY(m.pos.y + 1.1);
        const by = f.lastBy, at = f.lastByAt; if (f.hurt(_hit)) { f.lastBy = by; f.lastByAt = at; this.cool.set(f, combat.time + 0.7); } break;
      }
    }
  }
}
const _p = new THREE.Vector3(); const _hit: Hit = { by: null, damage: 0, knock: new THREE.Vector3(), at: new THREE.Vector3(), heavy: true, sweeping: true, lag: 0.09 };

export abstract class Arena {
  abstract readonly id: ArenaId; abstract readonly env: string; /** Options of fx.environment. */ readonly sky: object = {}; static packs: PackId[] = ['heroes', 'skeletons', 'weapons', 'platformer', 'nature', 'dungeon'];
  readonly nav: Nav; readonly hazards: Hazard[] = []; readonly threats: Threat[] = []; readonly slabs: Slabs[] = [];
  /** Tags of the floor, for the rule "everything is ice". */ readonly floors: Tag[] = [];
  lava!: Lava; protected readonly group = new THREE.Group();
  /** Seconds since the round began. */ t = 0;
  /** Lava surface: base, now and where it goes. */ protected base = -5; level = -5;
  /** Beyond this radius the spring walls stand. */ radius = 14;
  /** Camera distance that shows this place well. */ view = 10.4;
  /** Free air round the middle: beyond it stand trees, walls and the audience. */ air = 0;
  protected time = 0;
  constructor(protected readonly d: ArenaDeps, half = 18) { this.nav = new Nav(d.ctx.physics, half); d.ctx.scene.add(this.group); }
  abstract build(): void;
  protected abstract phase(dt: number): void;
  /** Where fighter i of n of a team begins. */ abstract spawn(team: number, i: number, n: number, out: THREE.Vector3): number;
  setLava(y: number): void { this.level = y; (this.lava as unknown as { setLevel?(y: number, s?: number): void }).setLevel?.(y, 1); }
  lavaAt(x: number, z: number): number { return Math.max(this.level - 0.25, this.lava.heightAt(x, z)); }
  reset(): void { this.t = 0; for (const s of this.slabs) s.reset(); this.setLava(this.base); this.threats.length = 0; }
  /** Before the characters move. */
  step(dt: number, running: boolean): void { this.time += dt; if (running) this.t += dt; this.threats.length = 0; this.phase(dt); for (const s of this.slabs) s.step(dt); this.nav.step(); }
  touch(): void { for (const h of this.hazards) h.touch(this.d.combat); }
  draw(_dt: number): void { for (const s of this.slabs) s.draw(this.time); }
  /** Someone struck the floor. */ quake(_at: THREE.Vector3, _r: number): void {}
  /** The crowd or the place answers to something big, 0..1. */ cheer(_k: number): void {}
  dispose(): void {}
  protected slab(s: Slabs): Slabs { this.slabs.push(s); for (const x of s.list) this.floors.push(x.tag); return s; }
  protected add<T extends THREE.Object3D>(o: T, shadow = true): T { o.traverse((n) => { if ((n as THREE.Mesh).isMesh) { n.castShadow = shadow; n.receiveShadow = true; } }); this.group.add(o); return o; }
  protected threat(x: number, z: number, r: number, soon: number, low = false): void { this.threats.push({ x, z, r, soon, low }); }
}
/** Two teams face each other across the middle, in an arc. */
export function face(team: number, i: number, n: number, r: number, out: THREE.Vector3, axis = 0): number {
  const a = axis + (team === 0 ? Math.PI : 0) + (i - (n - 1) / 2) * Math.min(0.5, 1.5 / Math.max(1, n - 1)) ; out.set(Math.sin(a) * r, 0.1, Math.cos(a) * r); return Math.atan2(-out.x, -out.z);
}
