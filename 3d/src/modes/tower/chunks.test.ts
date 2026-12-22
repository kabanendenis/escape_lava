// Every piece on its own, easy and fierce, as built and mirrored: nobody of any rank is ever stuck.
import { beforeAll, expect, it } from 'vitest';
import { initPhysics } from '../../core/physics';
import { chunkOf, level } from './levels';
import { CHUNKS } from './chunks/index';
import { Sim } from './sim';
import type { SkillLevel } from '../../core/types';

beforeAll(() => initPhysics());
const base = level(1), roof = base.items[base.items.length - 1], RANKS: SkillLevel[] = [1, 2, 3, 4, 5];
it('has at least 24 pieces', () => expect(CHUNKS.size).toBeGreaterThanOrEqual(24));
for (const id of [...CHUNKS.keys(), 'hand', 'falling']) it(id, { timeout: 60000 }, () => {
  for (const [d, mirror] of [[0.15, false], [0.95, true]] as const) {
    const sim = new Sim({ ...base, theme: 4, mirror, seed: 3, items: [{ def: chunkOf(id), d }, { def: chunkOf('scaffold'), d: 0 }, roof] }, RANKS, 3, { lava: false, hearts: 99 }), r = sim.run(100); sim.dispose();
    r.times.forEach((t, i) => expect(t, `rank ${RANKS[i]} at difficulty ${d}`).toBeGreaterThan(0));
  }
});
