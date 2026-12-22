// The race without pictures: tracks are sound, bots of every rank come down, better ranks are faster, races stay close.
import { describe, expect, it } from 'vitest';
import type { SkillLevel } from '../../core/types';
import { Track } from './track';
import { courseTrack, endlessDef, faults } from './tracks';
import { Sim, type RiderInit } from './sim';

const crew = (n: number, level: SkillLevel | ((i: number) => SkillLevel)): RiderInit[] => Array.from({ length: n }, (_, i) => ({ name: `b${i}`, skin: 'hero_knight', board: 'board_basalt', human: false, level: typeof level === 'function' ? level(i) : level }));
function race(track: Track, riders: RiderInit[], seed: number, max = 260): Sim {
  const sim = new Sim({ track, riders, seed }); while (sim.finished < riders.length && sim.t < max) sim.step(1 / 60); return sim;
}
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;

describe('tracks', () => {
  for (const n of [1, 2, 3]) it(`track ${n} is sound`, () => { const t = courseTrack(n); expect(faults(t)).toEqual([]); console.log(`track ${n}: ${t.finish} m, drops ${Math.round(-t.main.P[(t.main.n - 1) * 3 + 1])} m`); });
  it('40 endless seeds are sound', () => { for (let s = 1; s <= 40; s++) expect(faults(new Track(endlessDef(s, 9000))), `seed ${s}`).toEqual([]); });
});

describe('bots', () => {
  const times: Record<number, number[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  for (const level of [1, 2, 3, 4, 5] as SkillLevel[]) it(`rank ${level} finishes every track`, () => {
    for (const n of [1, 2, 3]) for (const seed of [1, 2]) {
      const sim = race(courseTrack(n), crew(6, level), seed), ts = sim.riders.map((r) => r.time).sort((a, b) => a - b);
      expect(sim.finished, `track ${n} seed ${seed}: ${sim.riders.map((r) => Math.round(r.prog))}`).toBe(6);
      times[level].push(mean(ts));
      console.log(`rank ${level} track ${n}: ${ts.map((x) => x.toFixed(1)).join(' ')} · lava ${sim.riders.reduce((s, r) => s + r.tallySwallow, 0)} hits ${sim.riders.reduce((s, r) => s + r.hits, 0)} overtakes ${sim.riders.reduce((s, r) => s + r.overs, 0)} trick ${Math.max(...sim.riders.map((r) => r.bestTrick))} top ${Math.max(...sim.riders.map((r) => r.topV)).toFixed(0)}`);
    }
  });
  it('higher ranks are clearly faster', () => { const m = [1, 2, 3, 4, 5].map((l) => mean(times[l])); console.log('mean', m.map((x) => x.toFixed(1)).join(' ')); for (let i = 1; i < 5; i++) expect(m[i]).toBeLessThan(m[i - 1] - 0.8); });
});
