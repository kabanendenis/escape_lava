// The twelve climbs with the real rules and the lava on: everybody who should can get to the top, and a Legend is far ahead of a Fighter.
import { beforeAll, expect, it } from 'vitest';
import { initPhysics } from '../../core/physics';
import { level, LEVELS } from './levels';
import { Sim } from './sim';
import type { SkillLevel } from '../../core/types';

beforeAll(() => initPhysics());
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
const climb = (n: number, rank: SkillLevel, seed: number): { home: number[]; coins: number } => { const sim = new Sim(level(n), [rank, rank, rank], seed), r = sim.run(240); sim.dispose(); return { home: r.times.filter((t) => t > 0), coins: r.coins }; };

for (let n = 1; n <= LEVELS; n++) it(`level ${n}`, { timeout: 60000 }, () => {
  const by = ([2, 3, 4, 5] as SkillLevel[]).map((rank) => { const a = climb(n, rank, 5), home = a.home.length ? a.home : climb(n, rank, 9).home; expect(home.length, `rank ${rank} reaches the top`).toBeGreaterThan(0); expect(a.coins).toBeGreaterThanOrEqual(30); return mean(home); });
  expect(by[3], 'rank 5 is clearly faster than rank 2').toBeLessThan(by[0] * 0.87);
  expect(by[3]).toBeGreaterThan(45); expect(by[0]).toBeLessThan(140);
});
