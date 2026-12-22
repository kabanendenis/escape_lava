// Every piece on its own, easy and fierce, as built and mirrored: nobody of any rank is ever stuck.
import * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { initPhysics } from '../../core/physics';
import { chunkOf, level } from './levels';
import { CHUNKS } from './chunks/index';
import { Sim } from './sim';
import { topOf } from './nav';
import type { Node } from './build';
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
/** A curious climber: the way to the secret is suddenly the best one. */
for (const id of [...CHUNKS.keys(), 'hand', 'falling']) it(`${id}: the secret can be taken`, { timeout: 60000 }, () => {
  const sim = new Sim({ ...base, theme: 2, seed: 3, items: [{ def: chunkOf(id), d: 0.6, crystal: true }, { def: chunkOf('scaffold'), d: 0 }, roof] }, [4, 5], 3, { lava: false, hearts: 99 });
  const at = sim.race.crystals[0].p, nodes = sim.tower.sections[0].b.nodes, over = (n: Node, m: number): number => Math.hypot(Math.max(0, Math.abs(n.p.x - at.x) - n.hx - m), Math.max(0, Math.abs(n.p.z - at.z) - n.hz - m));
  const spot = nodes.find((n) => !n.at && over(n, 0) < 0.1 && at.y - n.p.y > 0 && at.y - n.p.y < 2.2);
  // Secrets in the air have no floor of their own: some floor must be close enough for a double jump (feet 2.6 below the gem are enough).
  if (!spot) { const p = new THREE.Vector3(); let best = 99; for (const n of nodes) for (let t = 0; t < 12; t += 0.1) { topOf(n, t, p); if (at.y - 2.6 - p.y < 4 && p.y < at.y + 3) best = Math.min(best, Math.hypot(Math.max(0, Math.abs(p.x - at.x) - n.hx), Math.max(0, Math.abs(p.z - at.z) - n.hz))); } sim.dispose(); expect(best).toBeLessThan(5); return; }
  spot.left = 0; spot.by = [0, 0, 0, 0, 0, 0];
  for (const n of nodes) { const gap = Math.hypot(Math.max(0, Math.abs(n.p.x - spot.p.x) - n.hx - spot.hx), Math.max(0, Math.abs(n.p.z - spot.p.z) - n.hz - spot.hz)), dy = spot.p.y - n.p.y, l = n.links.find((q) => q.to === spot); const w = n.links.find((q) => q.kind === 'wind'); if (l) { l.brave = 0; l.cost = -60; l.gap = 8; } else if (w && gap < 6) n.links.push({ ...w, to: spot, cost: -60 }); else if (n !== spot && !n.at && gap > 0.5 && gap < 7 && dy < 4 && dy > -6) n.links.push({ from: n, to: spot, kind: 'jump', gap: 8, cost: -60, brave: 0, hazards: [], wait: null, via: null }); }
  expect(sim.race.crystals.length).toBe(1); while (sim.race.time < 60 && !sim.race.crystals[0].got) sim.step(); const got = sim.race.crystals[0].got; sim.dispose(); expect(got).toBe(true);
});
