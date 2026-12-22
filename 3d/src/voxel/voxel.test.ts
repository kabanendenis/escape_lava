import { describe, expect, it } from 'vitest';
import { B, DEFS } from './blocks';
import { blockName } from './strings';
import { Grid } from './grid';
import { FULL, LavaSim, SEA } from './fluid';
import { boxBlocked, moveBox, raycast } from './physics';
import { Rng } from '../core/math';

/** Flat stone floor at y = 0..1, free above. */
const flat = (w = 32, h = 32, d = 32): Grid => { const g = new Grid({ w, h, d }); for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) { g.set(x, 0, z, B.bedrock); g.set(x, 1, z, B.obsidian); } return g; };
const run = (s: LavaSim, n: number): void => { for (let i = 0; i < n; i++) s.step(); };
const wallBox = (g: Grid, x0: number, z0: number, x1: number, z1: number, h: number, id: number): void => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x === x0 || x === x1 || z === z0 || z === z1) for (let y = 2; y < 2 + h; y++) g.set(x, y, z, id); };

describe('lava', () => {
  it('conserves volume exactly while it spreads, and settles', () => {
    const s = new LavaSim(flat()); s.addSource(s.g.index(16, 6, 16), 240, 240 * 40);
    for (let i = 0; i < 600; i++) { s.step(); expect(s.volume()).toBe(s.poured - s.drained); }
    expect(s.poured).toBe(240 * 40);
    run(s, 1500); const v = s.volume(); expect(v).toBeGreaterThan(240 * 30); expect(v).toBeLessThanOrEqual(240 * 40);
    run(s, 50); expect(s.activeCells).toBe(0); expect(s.step().lava).toBe(0);
  });
  it('is viscous: it needs time to run ten blocks, and stops as a thick puddle', () => {
    const s = new LavaSim(flat()); for (let y = 2; y < 6; y++) s.add(s.g.index(16, y, 16), FULL);
    run(s, 5); expect(s.lava[s.g.index(26, 2, 16)]).toBe(0);
    run(s, 800); let cells = 0; for (const m of s.lava) if (m) { cells++; } expect(cells).toBeLessThan(34);
  });
  it('fills a basin from the bottom up and stays inside walls that do not melt', () => {
    const g = flat(); wallBox(g, 10, 10, 16, 16, 4, B.obsidian); const s = new LavaSim(g);
    s.addSource(g.index(13, 8, 13), 200, FULL * 25 * 3); run(s, 900);
    for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) for (let y = 2; y < 8; y++) if (x < 10 || z < 10 || x > 16 || z > 16) expect(s.lava[g.index(x, y, z)]).toBe(0);
    for (let z = 11; z < 16; z++) for (let x = 11; x < 16; x++) { expect(s.lava[g.index(x, 2, z)]).toBe(FULL); expect(s.lava[g.index(x, 4, z)]).toBeGreaterThan(FULL * 0.8); expect(s.lava[g.index(x, 5, z)]).toBeLessThan(FULL * 0.2); }
  });
  it('pours over an edge', () => {
    const g = flat(); for (let z = 0; z < 32; z++) for (let x = 0; x < 10; x++) for (let y = 2; y < 8; y++) g.set(x, y, z, B.obsidian);
    const s = new LavaSim(g); s.addSource(g.index(7, 9, 16), 200, FULL * 30); run(s, 500);
    let down = 0; for (let z = 0; z < 32; z++) for (let x = 10; x < 32; x++) down += s.lava[g.index(x, 2, z)]; expect(down).toBeGreaterThan(FULL * 10);
  });
  it('never puts lava inside a solid block and never makes volume, whatever happens', () => {
    const rng = new Rng(7), g = flat(24, 24, 24), ids = [B.sand, B.planks, B.snow, B.stone, B.sponge, B.ice, B.log, B.leaves, B.water, B.tnt];
    const s = new LavaSim(g);
    for (let i = 0; i < 1500; i++) {
      const j = g.index(rng.int(0, 23), rng.int(2, 20), rng.int(0, 23));
      if (rng.chance(0.3)) s.add(j, rng.int(1, 240)); if (rng.chance(0.5)) s.setBlock(j, rng.chance(0.4) ? 0 : rng.pick(ids), true);
      if (i % 100 === 50) s.rise(rng.range(0, 12)); s.step();
      expect(s.volume()).toBe(s.poured - s.drained);
    }
    for (let i = 0; i < s.lava.length; i++) if (g.blocks[i] !== 0 && s.lava[i]) throw new Error(`lava in block ${g.blocks[i]}`);
  });
  it('the tide floods what is connected, keeps out of a walled yard, and streams in through a breach', () => {
    const g = flat(); wallBox(g, 10, 10, 20, 20, 6, B.obsidian); const s = new LavaSim(g); s.initSea(2);
    for (let l = 2; l < 5.6; l += 0.05) { s.rise(l); s.step(); } run(s, 60);
    expect(s.lava[g.index(4, 4, 4)]).toBe(SEA); expect(s.lava[g.index(15, 2, 15)]).toBe(0);
    const i = g.index(10, 3, 15); s.setBlock(i, 0, false); run(s, 6); expect(s.lava[g.index(11, 2, 15)]).toBeGreaterThan(0); expect(s.lava[g.index(19, 4, 11)]).toBe(0);
    run(s, 1200); expect(s.lava[g.index(19, 4, 11)]).toBe(SEA); expect(s.lava[g.index(15, 5, 15)]).toBe(SEA); expect(s.lava[g.index(15, 6, 15)]).toBe(0);
    s.rise(1); s.step(); for (let y = 2; y < 10; y++) expect(s.lava[g.index(4, y, 4)]).not.toBe(SEA);
  });
  it('pushes up a shaft dug from below', () => {
    const g = flat(); for (let z = 6; z < 26; z++) for (let x = 6; x < 26; x++) for (let y = 2; y < 12; y++) g.set(x, y, z, B.obsidian);
    for (let x = 6; x <= 15; x++) g.set(x, 2, 15, 0); for (let y = 2; y < 12; y++) g.set(15, y, 15, 0);
    const s = new LavaSim(g); s.initSea(2); for (let l = 2; l < 8.5; l += 0.1) { s.rise(l); s.step(); } run(s, 900);
    expect(s.lava[g.index(15, 7, 15)]).toBe(SEA); expect(s.lava[g.index(15, 9, 15)]).toBe(0);
  });
  it('burns planks, melts placed sand quickly, stone slowly, obsidian never; ice becomes obsidian', () => {
    const time = (id: number): number => {
      const g = flat(16, 16, 16); wallBox(g, 4, 4, 10, 10, 5, B.obsidian); const s = new LavaSim(g), i = g.index(10, 2, 7);
      s.setBlock(i, id, true); for (let z = 5; z < 10; z++) for (let x = 5; x < 10; x++) for (let y = 2; y < 5; y++) s.add(g.index(x, y, z), FULL);
      for (let t = 0; t < 1500; t++) { s.step(); if (g.blocks[i] !== id) return t; } return Infinity;
    };
    expect(time(B.sand)).toBeLessThan(60); expect(time(B.planks)).toBeLessThan(50); expect(time(B.stone)).toBeGreaterThan(300); expect(time(B.stone)).toBeLessThan(700);
    expect(time(B.obsidian)).toBe(Infinity); expect(time(B.ice)).toBeLessThan(40);
    const g = flat(16, 16, 16), s = new LavaSim(g); g.set(8, 2, 8, B.ice); s.add(g.index(7, 2, 8), FULL); run(s, 60); expect(g.get(8, 2, 8)).toBe(B.obsidian);
  });
  it('fire spreads a little and burns out', () => {
    const g = flat(64, 24, 64); for (let z = 0; z < 64; z++) for (let x = 0; x < 64; x++) for (let y = 2; y < 6; y++) g.set(x, y, z, B.leaves);
    const s = new LavaSim(g); s.add(g.index(32, 8, 32), FULL); run(s, 900); let left = 0; for (const b of g.blocks) if (b === B.leaves) left++;
    expect(s.burning).toBe(0); expect(left).toBeGreaterThan(64 * 64 * 4 * 0.85); expect(left).toBeLessThan(64 * 64 * 4);
  });
});

describe('moveBox', () => {
  const half = { x: 0.5, y: 1.2, z: 0.5 };
  it('lands on the floor and reports it', () => { const r = moveBox(flat(), { x: 8.5, y: 6, z: 8.5 }, half, { x: 0, y: -50, z: 0 }); expect(r.y).toBeCloseTo(3.2, 3); expect(r.grounded).toBe(true); expect(r.hitY).toBe(true); expect(r.ground).toBe(B.obsidian); });
  it('does not tunnel at any speed and slides along a wall', () => {
    const g = flat(); for (let z = 0; z < 32; z++) for (let y = 2; y < 8; y++) g.set(12, y, z, B.stone);
    const r = moveBox(g, { x: 8.5, y: 3.2, z: 8.5 }, half, { x: 20, y: 0, z: 3 }); expect(r.x).toBeCloseTo(11.5, 3); expect(r.z).toBeCloseTo(11.5, 3); expect(r.hitX).toBe(true); expect(r.hitZ).toBe(false);
    const q = moveBox(g, { x: 20.5, y: 3.2, z: 8.5 }, half, { x: -20, y: 0, z: 0 }); expect(q.x).toBeCloseTo(13.5, 3); expect(q.hitX).toBe(true);
  });
  it('steps up one block, not two, and not into a low ceiling', () => {
    const g = flat(); g.set(12, 2, 8, B.stone); const p = { x: 11.4, y: 3.2, z: 8.5 };
    const r = moveBox(g, p, half, { x: 0.3, y: -0.05, z: 0 }, 1.05); expect(r.y).toBeCloseTo(4.2, 3); expect(r.x).toBeCloseTo(11.7, 3); expect(r.hitX).toBe(false); expect(r.stepped).toBeCloseTo(1, 3);
    g.set(12, 3, 8, B.stone); expect(moveBox(g, p, half, { x: 0.3, y: -0.05, z: 0 }, 1.05).x).toBeCloseTo(11.5, 3);
    g.set(12, 3, 8, 0); g.set(12, 5, 8, B.stone); expect(moveBox(g, p, half, { x: 0.3, y: -0.05, z: 0 }, 1.05).x).toBeCloseTo(11.5, 3);
  });
  it('never ends inside a block (random walks)', () => {
    const rng = new Rng(3), g = flat(); for (let i = 0; i < 1800; i++) g.set(rng.int(0, 31), rng.int(2, 14), rng.int(0, 31), B.stone);
    for (let z = 14; z < 18; z++) for (let x = 14; x < 18; x++) for (let y = 15; y < 22; y++) g.set(x, y, z, 0);
    const pos = { x: 16, y: 18, z: 16 }, half2 = { x: 0.45, y: 0.9, z: 0.45 }, r = moveBox(g, pos, half2, { x: 0, y: 0, z: 0 });
    for (let i = 0; i < 20000; i++) { moveBox(g, pos, half2, { x: rng.range(-2, 2), y: rng.range(-1.5, 1.2), z: rng.range(-2, 2) }, rng.chance(0.5) ? 1.05 : 0, r); pos.x = r.x; pos.y = r.y; pos.z = r.z; if (boxBlocked(g, pos.x, pos.y, pos.z, half2.x, half2.y, half2.z)) throw new Error(`stuck at step ${i}: ${JSON.stringify(pos)}`); }
  });
});

describe('raycast', () => {
  it('finds the block, the face and the exact point', () => {
    const g = flat(); g.set(10, 5, 8, B.stone); const r = raycast(g, { x: 5.25, y: 5.5, z: 8.5 }, { x: 1, y: 0, z: 0 }, 20);
    expect(r).toMatchObject({ hit: true, id: B.stone, x: 10, y: 5, z: 8, nx: -1, ny: 0, nz: 0 }); expect(r.t).toBeCloseTo(4.75, 6); expect(r.px).toBeCloseTo(10, 6);
    expect(raycast(g, { x: 5.5, y: 5.5, z: 8.5 }, { x: 1, y: 0, z: 0 }, 4).hit).toBe(false);
  });
  it('looks down onto the floor from the air at an angle', () => { const r = raycast(flat(), { x: 8.5, y: 10, z: 8.5 }, { x: 1, y: -2, z: 0.5 }, 30); expect(r).toMatchObject({ hit: true, y: 1, ny: 1, id: B.obsidian }); expect(r.py).toBeCloseTo(2, 5); });
  it('agrees with small steps along the ray', () => {
    const rng = new Rng(9), g = flat(); for (let i = 0; i < 2500; i++) g.set(rng.int(0, 31), rng.int(2, 28), rng.int(0, 31), B.stone);
    for (let k = 0; k < 300; k++) {
      const o = { x: rng.range(2, 30), y: rng.range(3, 28), z: rng.range(2, 30) }; if (g.get(Math.floor(o.x), Math.floor(o.y), Math.floor(o.z))) continue;
      const a = rng.range(0, 6.28), e = rng.range(-1, 1), d = { x: Math.cos(a) * Math.cos(e), y: Math.sin(e), z: Math.sin(a) * Math.cos(e) }, r = raycast(g, o, d, 25);
      for (let t = 0; t < r.t - 0.002; t += 0.01) { const X = Math.floor(o.x + d.x * t), Y = Math.floor(o.y + d.y * t), Z = Math.floor(o.z + d.z * t); if (g.inside(X, Y, Z) && g.get(X, Y, Z)) throw new Error('passed through a block'); }
    }
  });
});

describe('names', () => {
  it('every block has a name', () => { for (const d of DEFS) if (d.id) expect(blockName(d.id), d.name).toMatch(/[а-яё]/i); });
});
