// A large sample of the towers made from a number: endless seeds and a month of runs of the day.
import { beforeAll, expect, it } from 'vitest';
import { initPhysics } from '../../core/physics';
import { hashString } from '../../core/math';
import { chunkOf, daily, Endless, level, type LevelPlan } from './levels';
import { Sim } from './sim';
import type { SkillLevel } from '../../core/types';

beforeAll(() => initPhysics());
const base = level(1), roof = base.items[base.items.length - 1], RANKS: SkillLevel[] = [3, 4, 5];
const all = (plan: LevelPlan, seed: number): void => { const sim = new Sim(plan, RANKS, seed, { lava: false, hearts: 99 }), r = sim.run(300); sim.dispose(); r.times.forEach((t, i) => expect(t, `rank ${RANKS[i]} on ${plan.items.map((x) => x.def.id).join(' ')}`).toBeGreaterThan(0)); };
const FROM = Number(process.env.SEEDS ?? 0); // SEEDS=100 checks another thirty
for (let k = FROM / 5; k < FROM / 5 + 6; k++) it(`endless seeds ${k * 5 + 1}-${k * 5 + 5}`, { timeout: 90000 }, () => {
  for (let seed = k * 5 + 1; seed <= k * 5 + 5; seed++) { const e = new Endless(seed), items = Array.from({ length: 14 }, () => e.next()); all({ ...base, theme: e.theme, seed, mirror: seed % 2 === 0, items: [...items, { def: chunkOf('scaffold'), d: 0 }, roof] }, seed); }
});
it('runs of the day', { timeout: 90000 }, () => { for (let d = 20; d < 32; d++) { const seed = hashString(`2026-12-${d}`); all(daily(seed), seed); } });
it('the same number gives the same tower', () => { const ids = (s: number): string => daily(s).items.map((i) => i.def.id).join(); expect(ids(77)).toBe(ids(77)); expect(ids(77)).not.toBe(ids(78)); });
