// A race without a screen: the real physics, the real rules and the real bots, but models are only their measured boxes.
// Used by the tests; the game never imports it.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import type { Ctx, SkillLevel } from '../../core/types';
import { Rng } from '../../core/math';
import { Physics } from '../../core/physics';
import { CharacterMotor } from '../../game/motor';
import { Combat } from '../../game/combat';
import type { Character } from '../../game/character';
import type { LevelPlan } from './levels';
import { Brain } from './bot';
import { Race, Runner } from './race';
import { Tower } from './tower';

const loose = (): unknown => { const f = function (): void { /* stands for everything */ }; const p: unknown = new Proxy(f, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : p), apply: () => p, set: () => true }); return p; };

function assets(): unknown {
  const man = JSON.parse(readFileSync('public/assets/manifest.json', 'utf8')) as { packs: Record<string, { models: Record<string, number[]> }> }, all = new Map<string, number[]>();
  for (const p of Object.values(man.packs)) for (const [k, v] of Object.entries(p.models)) if (!all.has(k)) all.set(k, v);
  const find = (n: string): number[] => { const v = all.get(n) ?? all.get(n.replace(/_(red|green|yellow)$/, '_blue')) ?? all.get(n.replace(/_Color\d$/, '')) ?? all.get(n.replace(/^.*\//, '')); if (!v) throw new Error(`no model ${n}`); return v; };
  const geometry = new THREE.BufferGeometry(), material = new THREE.MeshBasicMaterial();
  return {
    part: (n: string) => { const [x, y, z, a, b, c] = find(n); return { geometry, material, materials: [material], size: new THREE.Vector3(x, y, z), min: new THREE.Vector3(a, b, c), max: new THREE.Vector3(a + x, b + y, c + z) }; },
    model: (n: string) => { find(n); return new THREE.Object3D(); }, merged: (items: { name: string }[]) => { for (const i of items) find(i.name); return []; }, instanced: (n: string, k: number) => { find(n); return new THREE.InstancedMesh(geometry, material, k); }, has: (n: string) => { try { find(n); return true; } catch { return false; } }, load: async () => undefined,
  };
}
let shared: unknown = null;
export function stubCtx(): Ctx { shared ??= assets(); const physics = new Physics(); return { physics, scene: new THREE.Scene(), assets: shared, audio: loose(), fx: loose(), engine: loose(), ui: loose(), input: loose(), save: loose(), quality: { tier: 'low', particles: 1, detail: 1 } } as unknown as Ctx; }

export interface Stuck { chunk: string; index: number; from: string; to: string; what: 'fall' | 'burn' | 'idle'; rank: number; t: number }
export interface Report { times: number[]; ranks: number[]; hearts: number[]; out: number; troubles: Stuck[]; height: number; coins: number; perChunk: number[][] }
export class Sim {
  /** Last seconds of everybody, for looking into a failure. */
  trace: ((line: string) => void) | null = null; private readonly past: string[][] = [];
  readonly ctx = stubCtx(); readonly tower: Tower; readonly race: Race; readonly report: Report; private readonly rng: Rng;
  constructor(readonly plan: LevelPlan, ranks: SkillLevel[], seed = 1, o: { lava?: boolean; /** many hearts: is every place climbable at all? */ hearts?: number } = {}) {
    const rng = (this.rng = new Rng(seed)); this.tower = new Tower(this.ctx, { theme: plan.theme, rng: new Rng(plan.seed), mirror: plan.mirror, bare: true }); for (const i of plan.items) this.tower.add(i); this.tower.map();
    const combat = new Combat(this.ctx), race = (this.race = new Race(this.ctx, this.tower, combat, { ...plan.lava, speed: o.lava === false ? 0 : plan.lava.speed }, rng.fork(3)));
    ranks.forEach((rank, i) => {
      const motor = new CharacterMotor(this.ctx.physics, { x: this.tower.start.x + (i - (ranks.length - 1) / 2) * 1.1, y: 0.05, z: this.tower.start.z - 1.5 });
      const f = combat.add({ name: `b${i}`, team: i, motor, character: loose() as Character });
      const r = new Runner(i, `b${i}`, i === 0 /* the lava follows the person */, motor, f, this.tower.sections[0].entry, rank); r.brain = new Brain(race, r, rng.fork(10 + i)); if (o.hearts) r.hearts = o.hearts; race.addRunner(r);
    });
    race.register(); this.report = { times: ranks.map(() => 0), ranks: [...ranks], hearts: [], out: 0, troubles: [], height: this.tower.height, coins: this.tower.sections.reduce((s, q) => s + q.b.kit.coinsTotal, 0), perChunk: ranks.map(() => []) };
    const note = (r: Runner, what: Stuck['what']): void => { const n = r.node, s = this.tower.section(n.chunk), l = r.brain!.link; this.report.troubles.push({ chunk: s?.def.id ?? '?', index: n.chunk, from: s ? `${s.b.nodes.indexOf(n)}` : '?', to: l && s ? `${s.b.nodes.indexOf(l.to as never)}${l.kind}` : '-', what, rank: r.rank, t: race.time }); if (this.trace && s) { this.trace(`--- ${s.def.id} ${what} rank ${r.rank} from ${s.b.nodes.indexOf(n)} t=${race.time.toFixed(2)}\n${(this.past[r.i] ?? []).join('\n')}`); this.past[r.i] = []; } };
    race.on.caught = (r) => note(r, 'fall'); race.on.burn = (r) => note(r, 'burn'); race.on.home = (r) => { this.report.times[r.i] = r.finishedAt; }; this.note = note;
  }
  private readonly note: (r: Runner, what: Stuck['what']) => void;
  step(): void {
    const { race, ctx } = this; ctx.physics.beginStep(); race.running = race.time > 0.5; race.step(1 / 60, (r, w) => r.brain!.think(1 / 60, race.time, w)); ctx.physics.step();
    if (this.trace && Math.round(race.time * 60) % 6 === 0) for (const r of race.runners) { const s = this.tower.section(r.node.chunk); if (!s || r.state !== 'run') continue; const p = s.b.local(r.motor.pos, new THREE.Vector3()), l = r.brain!.link, h = (this.past[r.i] ??= []); h.push(`${race.time.toFixed(1)} n${s.b.nodes.indexOf(r.node)}>${l ? s.b.nodes.indexOf(l.to as never) : '-'} ${r.motor.state[0]}${r.motor.grounded ? 'G' : 'a'} ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} vy${r.motor.vel.y.toFixed(0)} ${r.brain!.mood}`); if (h.length > 40) h.shift(); }
    for (const r of race.runners) { if (r.state === 'run' && r.brain!.idle > 14) { this.note(r, 'idle'); r.brain!.idle = 0; } const c = this.report.perChunk[r.i]; if (c[r.node.chunk] === undefined) c[r.node.chunk] = race.time; }
  }
  run(limit: number): Report { while (this.race.time < limit && this.race.runners.some((r) => r.active)) this.step(); this.report.out = this.race.runners.filter((r) => r.state === 'out').length; this.report.hearts = this.race.runners.map((r) => r.hearts); return this.report; }
  dispose(): void { this.ctx.physics.dispose(); }
}
