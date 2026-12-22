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
      const sum = (f: (r: (typeof sim.riders)[number]) => number): number => sim.riders.reduce((s, r) => s + f(r), 0);
      expect(ts[5] - ts[0], 'close finish').toBeLessThan(9); expect(sum((r) => r.overs), 'overtakes').toBeGreaterThan(20); expect(sum((r) => r.tallySwallow), 'the lava is not a wall').toBeLessThan(14);
      times[level].push(mean(ts));
      console.log(`rank ${level} track ${n}: ${ts.map((x) => x.toFixed(1)).join(' ')} · lava ${sim.riders.reduce((s, r) => s + r.tallySwallow, 0)} hits ${sim.riders.reduce((s, r) => s + r.hits, 0)} overtakes ${sim.riders.reduce((s, r) => s + r.overs, 0)} trick ${Math.max(...sim.riders.map((r) => r.bestTrick))} top ${Math.max(...sim.riders.map((r) => r.topV)).toFixed(0)}`);
    }
  });
  it('higher ranks are clearly faster', () => { const m = [1, 2, 3, 4, 5].map((l) => mean(times[l])); console.log('mean', m.map((x) => x.toFixed(1)).join(' ')); for (let i = 1; i < 5; i++) expect(m[i]).toBeLessThan(m[i - 1] - 0.8); });
});

describe('people', () => {
  // A child who looks four times a second, knows only left and right, and never touches an item.
  const child = (sim: Sim): void => { const r = sim.riders[3]; if (Math.floor(sim.t * 60) % 15) return; const p = sim.track.paths[r.path], e = -r.x - r.slide * 0.2 + p.kh[Math.min(p.n - 1, Math.round(r.s + 8))] * 150; r.ctl.steer = e > 2 ? 1 : e < -2 ? -1 : 0; };
  it('a child keeps up with the Noobs, and even sleeping hands come down', () => {
    const places: number[] = [];
    for (const n of [1, 2, 3]) for (const seed of [3, 4]) for (const asleep of [false, true]) {
      const riders = crew(6, 1); riders[3].human = true; const sim = new Sim({ track: courseTrack(n), riders, seed }), me = sim.riders[3]; while (!me.done && sim.t < 200) { if (!asleep) child(sim); sim.step(1 / 60); }
      expect(me.done).toBe(true); expect(me.time).toBeLessThan(130); if (!asleep) places.push(me.place);
    }
    console.log('child among Noobs:', places.join(' ')); expect(Math.min(...places)).toBe(1); expect(mean(places)).toBeLessThan(4);
  });
  it('endless gets everybody in the end, better riders later', () => {
    const far = ([1, 3, 5] as SkillLevel[]).map((level) => mean([5, 6].map((seed) => {
      const riders = crew(6, level); riders[3].human = true; const sim = new Sim({ track: new Track(endlessDef(seed)), riders, seed, endless: true }), me = sim.riders[3]; me.auto = true;
      while (me.mode !== 'out' && sim.t < 900 && me.prog < sim.track.main.len - 900) sim.step(1 / 60); expect(me.mode, `rank ${level} seed ${seed} at ${Math.round(me.prog)}`).toBe('out'); return me.prog;
    })));
    console.log('endless metres, ranks 1 3 5:', far.map(Math.round).join(' ')); expect(far[2]).toBeGreaterThan(far[0]);
  });
});
