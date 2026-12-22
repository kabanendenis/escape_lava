import { beforeAll, it } from 'vitest';
import { initPhysics } from '../../core/physics';
import { chunkOf, level } from './levels';
import { CHUNKS } from './chunks/index';
import { Sim } from './sim';
import type { SkillLevel } from '../../core/types';
import { appendFileSync } from 'node:fs';
const log = (...a: unknown[]): void => appendFileSync(process.env.OUT!, a.join(' ') + '\n');
beforeAll(() => initPhysics());
const ids = (process.env.C ?? [...CHUNKS.keys(), 'hand', 'falling'].join(' ')).split(' ');
if (!process.env.L) it('chunks', () => {
  for (const id of ids) for (const d of (process.env.D ?? '0.2 0.9').split(' ').map(Number)) {
    const p = level(1), t = process.env.T ? +process.env.T : 4, ranks = (process.env.R ?? '1 2 3 4 5').split(' ').map(Number) as SkillLevel[], acc: Record<string, number> = {}, tm: number[][] = ranks.map(() => []); let falls: number[] = ranks.map(() => 0);
    for (let s = 1; s <= +(process.env.N ?? 4); s++) {
      const sim = new Sim({ ...p, theme: t as 1, mirror: s % 2 === 0, seed: s, items: [{ def: chunkOf(id), d }, { def: chunkOf(id), d }, { def: chunkOf('scaffold'), d: 0 }, p.items[p.items.length - 1]] }, ranks, s, { lava: false }); if (process.env.TR) sim.trace = (l) => log(l); const r = sim.run(60);
      r.times.forEach((x, i) => tm[i].push(x || 60)); for (const q of r.troubles) { const k = `${q.what}@${q.from}>${q.to}`; acc[k] = (acc[k] ?? 0) + 1; falls[ranks.indexOf(q.rank as 1)]++; } sim.dispose();
    }
    log(id.padEnd(12), d, 'avg', tm.map((a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1)).join(' '), 'max', tm.map((a) => Math.max(...a).toFixed(0)).join(' '), 'trouble', falls.join('/'), JSON.stringify(acc));
  }
}, 600000);
if (process.env.L) it('levels', () => {
  for (const l of process.env.L!.split(' ').map(Number)) for (const R of (process.env.R ?? '2 3 4 5').split(' ')) { const ranks = [R, R, R].map(Number) as SkillLevel[], sim = new Sim(level(l), ranks, 5), r = sim.run(300), acc: Record<string, number> = {}; for (const q of r.troubles) { const k = `${q.chunk}:${q.what}@${q.from}>${q.to}`; acc[k] = (acc[k] ?? 0) + 1; } log('L', l, 'rank', R, r.times.map((x) => x.toFixed(0)).join(' '), 'hearts', r.hearts.join(''), 'h', r.height, 'coins', r.coins, JSON.stringify(acc)); sim.dispose(); }
}, 600000);
if (process.env.CN) it('cannon', () => { const p = level(1), sim = new Sim({ ...p, items: [{ def: chunkOf('cannon'), d: 0 }, p.items[p.items.length - 1]] }, [5], 1, { lava: false }); const r = sim.race.runners[0], b = sim.tower.sections[0].b; for (let i = 0; i < 420; i++) { sim.step(); if (i % 6 === 0) { const q = b.local(r.motor.pos, r.motor.pos.clone()); log(i, r.state, r.motor.state, b.nodes.indexOf(r.node), q.toArray().map((x) => x.toFixed(1)).join(','), 'v', r.motor.vel.toArray().map((x) => x.toFixed(1)).join(',')); } } });
