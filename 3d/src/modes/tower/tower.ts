// Puts chunks on top of each other round the core, wakes the ones that matter, forgets the ones under the lava.
import * as THREE from 'three';
import type { Ctx, SkillLevel } from '../../core/types';
import { SKILL } from '../../game/bots';
import type { Rng } from '../../core/math';
import type { CharacterMotor } from '../../game/motor';
import { Builder, LANE, SIDE, type Frame, type Node, type PowerKind } from './build';
import { solve } from './nav';
import { Shell } from './shell';
import { THEMES, type Theme } from './theme';
import type { ChunkDef } from './chunks/index';

export interface PlanItem { def: ChunkDef; d: number; crystal?: boolean; bonus?: PowerKind; surge?: boolean; theme?: Theme['id'] }
export interface Floor extends Builder { }
export interface Section { b: Builder; def: ChunkDef; item: PlanItem; y0: number; y1: number; entry: Node; awake: boolean; /** seconds since it began to fall */ fall: number; crystal: THREE.Vector3 | null; bonus: { kind: PowerKind; p: THREE.Vector3 } | null }

const _c = new THREE.Vector3();
const HP = Math.PI / 2, RANKS: SkillLevel[] = [1, 2, 3, 4, 5];
export class Tower {
  readonly sections: Section[] = []; readonly shell: Shell;
  /** Where the race ends: the ring on the tail, or for an endless tower the highest landing so far. */
  goal!: Node; height = 0; readonly start: THREE.Vector3; readonly startYaw: number;
  private next: Builder; private entry: Node; private index = 0;
  private readonly theme: Theme;

  constructor(readonly ctx: Ctx, o: { theme: Theme['id']; rng: Rng; mirror?: boolean; bare?: boolean }) {
    this.theme = THEMES[o.theme]; this.rng = o.rng; this.bare = !!o.bare; const m = o.mirror ? -1 : 1;
    this.shell = new Shell(ctx, this.theme, o.rng.fork(77), -24, this.bare);
    const f: Frame = { x: LANE * m, y: 0, z: -LANE, yaw: 0, m }; this.next = this.builder(f, this.theme); this.entry = this.landing(this.next, true); this.goal = this.entry; this.start = new THREE.Vector3(f.x, 0, f.z); this.startYaw = 0;
  }
  private readonly rng: Rng; private readonly bare: boolean;
  private builder(f: Frame, theme: Theme): Builder { const b = new Builder(this.ctx, f, theme, this.rng.fork(this.index + 1), 0, this.index); this.ctx.scene.add(b.group); return b; }
  private landing(b: Builder, first = false): Node {
    const n = b.slab(0, 0, 0, 6, 6, { thick: 1.6 }); if (first) { b.slab(0, 0, -5, 6, 4, { thick: 1.6, node: false }); b.nodes.pop(); n.hz += 0; }
    if (!this.bare) b.theme.landing(b); return n;
  }
  add(item: PlanItem): Section {
    const b = this.next, def = item.def, f = b.frame, E = this.entry, last = def.id === 'roof'; b.d = item.d; this.index++;
    const y1 = f.y + def.h, end = b.to(def.exit === 'across' ? -SIDE : 0, def.h, SIDE), yaw = f.yaw - HP * f.m * (def.exit === 'across' ? 2 : 1); let X = E;
    if (!last) { this.next = this.builder({ x: Math.round(end.x), y: end.y, z: Math.round(end.z), yaw, m: f.m }, item.theme ? THEMES[item.theme] : this.theme); X = this.landing(this.next); this.entry = X; }
    if (def.exit === 'across') { this.shell.hall(f.y - 1, y1 + 6); def.build(b, E, X); const floor = b.node(-LANE, -1, LANE, 22, 22); b.link(floor, E.links[0].to as Node, { kind: 'jump', gap: 3 }); }
    else { this.shell.solid(last ? y1 - 1 : Math.max(f.y - 1, y1 - 1)); def.build(b, E, X); }
    if (!this.bare) b.theme.dress(b, def.h); if (this.theme.id === 1) this.shell.outer(y1 + 20);
    const s: Section = { b, def, item, y0: f.y, y1, entry: E, awake: false, fall: 0, crystal: item.crystal ? b.crystals[0] ?? null : null, bonus: item.bonus && b.bonuses[0] ? { kind: item.bonus, p: b.bonuses[0] } : null };
    if (item.crystal && !s.crystal) throw new Error(`tower: chunk ${def.id} has no hidden place`);
    b.finish(); this.sections.push(s); this.height = y1; this.goal = last ? b.nodes[b.nodes.length - 1] : X; return s;
  }
  /** Fills in "seconds to the goal" for every place. */
  map(): void { const all: Node[] = []; for (const s of this.sections) all.push(...s.b.nodes); if (!all.includes(this.goal)) all.push(this.goal); for (const r of RANKS) { solve(all, this.goal, SKILL[r].risk); for (const n of all) (n.by ??= [])[r] = n.left; } solve(all, this.goal); }
  section(i: number): Section | undefined { const o = this.sections[0]?.b.index ?? 0; return this.sections[i - o]; }

  /** Machines near a runner run; the rest sleep. They depend only on the time, so nothing is lost. */
  step(t: number, dt: number, runners: readonly { motor: CharacterMotor; active: boolean }[]): void {
    for (const s of this.sections) {
      let on = false; for (const r of runners) if (r.active && r.motor.pos.y > s.y0 - 14 && r.motor.pos.y < s.y1 + 12) { on = true; break; }
      if (on) {
        s.b.kit.time = t - dt; s.b.kit.step(dt);
        if (!s.awake) for (const m of s.b.movers) { m.prevPos.copy(m.pos); m.prevQuat.copy(m.quat); }
      }
      s.awake = on;
    }
  }
  touch(dt: number): void { for (const s of this.sections) if (s.awake) s.b.kit.touch(dt); }
  /** For the escape: everything below y leans over and sinks. */
  collapse(y: number, axis: number): void { this.shell.collapse(y, axis); for (const s of this.sections) if (s.y1 <= y && !s.fall) { s.fall = 0.02; s.b.group.userData.axis = axis + s.b.index; } }
  forget(y: number): void { while (this.sections.length > 3 && this.sections[0].y1 < y) { this.sections.shift()!.b.dispose(); } this.shell.forget(y); }
  update(dt: number, eyes: readonly THREE.Vector3[], lava: number): void {
    this.shell.update(dt, eyes, lava);
    for (const s of this.sections) if (s.fall) { s.fall += dt * (0.5 + s.fall * 1.4); const a = s.b.group.userData.axis as number, g = s.b.group, k = s.fall * 0.1; g.rotation.set(Math.cos(a) * k, 0, Math.sin(a) * k); g.position.set(0, -s.fall * s.fall * 1.8, 0).sub(_c.set(0, s.y0, 0).applyEuler(g.rotation)).add(_c.set(0, s.y0, 0)); }
    for (const s of this.sections) { let near = false; for (const e of eyes) if (s.y1 > e.y - 46 && s.y0 < e.y + 48) near = true; s.b.group.visible = near && s.y1 + 8 > lava; if (near && s.awake) s.b.kit.update(dt); }
  }
}
