// A scripted player. It has the same hands as a person: an eye ray, buttons and legs, nothing else. Scripts are generator
// functions: every `yield` is one step of the game. Runs in the tests and, for watching, in the browser.
import { B, SOLID, newRayHit } from '../../voxel';
import type { Game } from './game';
import type { Miner } from './miner';
import { Walker, standable } from './path';

export type Script = (p: Pilot) => Generator<void, void, void>;
const hit = newRayHit(), FACES = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]];
export class Pilot {
  readonly walker: Walker; dt = 1 / 60; private run: Generator<void, void, void> | null; log: string[] = [];
  constructor(readonly g: Game, script: Script, readonly m: Miner = g.miners[0]) { this.walker = new Walker(g.world, m.motor); this.run = script(this); }
  step(dt: number): void { const w = this.m.intent; w.x = w.z = 0; w.jump = w.jumpHeld = w.dash = w.attack = w.attackHeld = w.block = w.use = false; this.m.assist = false; this.dt = dt; this.eye(); if (this.run?.next().done) this.run = null; }
  get done(): boolean { return this.run === null; }
  private eye(): void { const p = this.m.motor.pos; this.m.eye.set(p.x, p.y + 1.72, p.z); }
  look(x: number, y: number, z: number): void { this.m.look.set(x, y, z).sub(this.m.eye).normalize(); }
  select(id: number): void { const i = this.m.slots.findIndex((q) => q.id === id); if (i >= 0) this.m.select(i); }
  dist(x: number, y: number, z: number): number { const p = this.m.motor.pos; return Math.hypot(p.x - x - 0.5, p.y - y, p.z - z - 0.5); }
  *wait(s: number | (() => boolean), max = 60): Generator<void, void, void> { let t = typeof s === 'number' ? s : max; while (t > 0 && !(typeof s === 'function' && s())) { t -= this.dt; yield; } }
  /** Walk there. Digs or builds its way when it is stuck for long, as a child would. */
  *go(x: number, y: number, z: number, near = 1, max = 40): Generator<void, boolean, void> {
    let t = max, think = 0, bad = 0; while (t > 0) {
      t -= this.dt; if (this.dist(x, y, z) < near + 0.9 && this.m.motor.grounded) return true;
      if ((think -= this.dt) <= 0) { think = 0.8; if (!this.walker.seek(x + 0.5, y, z + 0.5, near) && this.walker.path.done) bad += 0.8; else bad = 0; if (bad > 3) return false; }
      if (this.walker.drive(this.dt, this.m.intent) === 'stuck') think = 0; const i = this.m.intent, l = Math.hypot(i.x, i.z); if (l > 0.3) this.look(this.m.eye.x + i.x / l * 5, this.m.eye.y - 1, this.m.eye.z + i.z / l * 5); yield;
    } return false;
  }
  *dig(x: number, y: number, z: number, max = 12): Generator<void, boolean, void> {
    const w = this.g.world; let t = max; while (SOLID[w.get(x, y, z)] && t > 0) { t -= this.dt; this.look(x + 0.5, y + 0.5, z + 0.5); this.m.intent.attackHeld = true; this.m.intent.attack = true; yield; } return !SOLID[w.get(x, y, z)];
  }
  /** Put a block into a cell, from wherever a face of a neighbour can be seen. */
  *put(x: number, y: number, z: number, id: number, max = 3): Generator<void, boolean, void> {
    const w = this.g.world; this.select(id); let t = max; while (!SOLID[w.get(x, y, z)] && t > 0) {
      t -= this.dt; let ok = false; for (const [a, b, c] of FACES) { const X = x - a, Y = y - b, Z = z - c; if (!SOLID[w.get(X, Y, Z)]) continue; this.look(X + 0.5 + a * 0.49, Y + 0.5 + b * 0.49, Z + 0.5 + c * 0.49); w.raycast(this.m.eye, this.m.look, 9, hit); if (hit.hit && hit.x === X && hit.y === Y && hit.z === Z && hit.nx === a && hit.ny === b && hit.nz === c) { ok = true; break; } }
      this.m.intent.block = ok; yield; this.m.intent.block = false; if (!ok) t -= 0.3;
    } return SOLID[w.get(x, y, z)] === 1;
  }
  /** Run straight with the build button held and a look at the feet: that is how bridges are made. */
  *bridge(x: number, z: number, id: number, max = 20): Generator<void, boolean, void> {
    this.select(id); let t = max; while (t > 0) { t -= this.dt; const p = this.m.motor.pos, dx = x + 0.5 - p.x, dz = z + 0.5 - p.z, d = Math.hypot(dx, dz); if (d < 0.6) return true; const w = this.m.intent; w.x = dx / d * 0.8; w.z = dz / d * 0.8; this.look(p.x + dx / d * 1.6, p.y, p.z + dz / d * 1.6); w.block = true; yield; } return false;
  }
  /** Straight up on one's own blocks: jump and build held together. */
  *pillar(toY: number, id: number, max = 60): Generator<void, boolean, void> { this.select(id); let t = max; while (!(this.m.motor.pos.y > toY - 0.06 && this.m.motor.grounded) && t > 0) { t -= this.dt; const p = this.m.motor.pos; this.look(p.x + 0.01, p.y - 2, p.z); this.m.intent.block = this.m.intent.jumpHeld = true; yield; } return this.m.motor.pos.y > toY - 0.06; }
  /** Dig a staircase in one direction until `until` says stop. */
  *stairs(dx: number, dz: number, until: () => boolean, max = 60): Generator<void, void, void> {
    let t = max; while (!until() && t > 0) { const p = this.m.motor.pos, x = Math.floor(p.x), y = Math.floor(p.y + 0.05), z = Math.floor(p.z); for (const [X, Y, Z] of [[x, y + 2, z], [x + dx, y + 1, z + dz], [x + dx, y + 2, z + dz]]) yield* this.dig(X, Y, Z, 6); if (!SOLID[this.g.world.get(x + dx, y, z + dz)]) yield* this.put(x + dx, y, z + dz, B.dirt); yield* this.go(x + dx, y + 1, z + dz, 0, 3); t -= 1; yield; }
  }
  stand(x: number, y: number, z: number): boolean { return standable(this.g.world, x, y, z); }
}
