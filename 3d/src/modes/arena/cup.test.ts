import { describe, expect, it } from 'vitest';
import { cupArena, cupLevel, newCup, parseCup, report, rival, standing, TEAMS, type CupId } from './cup';
import { itemById } from '../../core/catalog';
import { CUP_TROPHY } from './cup';

describe('championship', () => {
  it('has eight teams of known skins and three real trophies', () => {
    expect(TEAMS).toHaveLength(8); for (const t of TEAMS) for (const m of t.members) expect(itemById(m.skin)?.kind, m.skin).toBe('skin');
    expect(new Set(TEAMS.map((t) => t.members.length)).size).toBeGreaterThan(2); for (const id of Object.values(CUP_TROPHY)) expect(itemById(id)).toBeTruthy();
  });
  it('every bracket holds each team once and gets harder', () => {
    for (let seed = 1; seed < 200; seed++) for (const cup of [1, 2, 3] as CupId[]) {
      const c = newCup(cup, seed, 1, 1); expect([...c.slots].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]); const seen: number[] = [], tiers: number[] = [], levels: number[] = [];
      for (let i = 0; i < 3; i++) { const r = rival(c); expect(r).toBeGreaterThan(0); expect(seen).not.toContain(r); seen.push(r); tiers.push(TEAMS[r].tier); levels.push(cupLevel(c)); if (i === 2) expect(cupArena(c)).toBe('ring'); expect(report(c, 3, 1)).toBe(i === 2 ? 'champion' : 'next'); }
      expect(tiers).toEqual([0, 1, 2]); expect(levels[2]).toBeGreaterThanOrEqual(levels[0]); expect(standing(c, 3)).toEqual([0]);
    }
  });
  it('gives one second chance', () => {
    const c = newCup(2, 5, 1, 0), foe = rival(c); expect(report(c, 1, 3)).toBe('retry'); expect(rival(c)).toBe(foe); expect(report(c, 2, 3)).toBe('out'); expect(c.out).toBe(true); expect(standing(c, 1)[0]).toBe(foe);
  });
  it('survives the save and refuses rubbish', () => {
    const c = newCup(3, 9, 2, 2); report(c, 3, 0); expect(parseCup(JSON.stringify(c))).toEqual(c); for (const bad of [null, 4, '', '{}', '{"v":1,"cup":9}', '[]', '{"v":1,"cup":1,"slots":[0,1,2,3,4,5,6,99],"rounds":[],"stage":0}']) expect(parseCup(bad)).toBeNull();
  });
});
